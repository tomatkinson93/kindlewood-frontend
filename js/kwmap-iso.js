// ══════════════════════════════════════════════════════════════════════════
//  KWMap IsometricRenderer — Phase 2: iso ground plane + projection + hit-test
//  Spec: 09_SPEC_..._REFINED.md §2, §3.1 GROUND, §4, §6.7, §8.2 (partial).
//
//  Load order: AFTER kwmap-core.js + kwmap-assets.js, BEFORE main.js is fine
//  (classic scripts share global scope; every call happens at runtime). This
//  file NEVER references main.js symbols at load time.
//
//  What Phase 2 draws:
//    • fog cloud backdrop (reuses _fogImg exactly as top-down does)
//    • GROUND content via the provider pipeline — terrain faces + skirts +
//      water recesses (terrain provider) and claim borders (claims provider),
//      composited into a cached world-pixel GROUND buffer.
//    • temporary flat markers for settlements/outposts (disc + emoji) so the
//      map stays playable — these become real depth-sorted sprites in Phase 3.
//    • hover/selection uifx strokes, iso-projected (renderUiFx hook).
//
//  Non-negotiables honored: game logic stays axial; screen math lives here;
//  no Math.random (fog drift + placeholders are deterministic); no apiFetch;
//  no writes to worldMapData/gameData/tickResources. Core geometry
//  (geomParams/firstVisibleCopyXY) is NOT touched — the iso forward/inverse
//  transforms are pure functions defined below.
// ══════════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  const KW = window.KWMap;
  const L = KW.L;

  // ── Constants (spec §2.2) — attached to the KWMap namespace, per the brief.
  //    Defined here (not in core) so the frozen core file is untouched.
  KW.ISO = { K: 0.60, ELEV_PX: 14, SKIRT_PX: 6 };
  KW.ELEVATION = {
    mountain: 2.5, hills: 1.25, ruins: 0.5,
    plains: 0, forest: 0, marsh: -0.3, river: -0.6,
  };
  const ISO = KW.ISO, ELEVATION = KW.ELEVATION;
  const ELEV_PLANES = [2.5, 1.25, 0.5];    // descending elevations in use (§4.3)

  const elevationOf = (terrain) => (terrain && ELEVATION[terrain] != null) ? ELEVATION[terrain] : 0;

  // ── Geometry (matches core's hex constants; iso squashes Y by ISO.K) ──────
  function geo(W, H) {
    const z = KW.zoom ? KW.zoom.factor() : 1;     // iso zoom (wheel / pinch / ＋－)
    const tpx = Math.round(TILE_PX() * z);
    const hexW = tpx;
    const hexH = Math.round(tpx * 1.1547);
    const hexVert = Math.round(hexH * 0.75);
    const faceH = Math.round(hexH * ISO.K);
    const cx = W / 2, cy = H / 2;
    const camPxX = hexW * (camera.q + camera.r / 2);
    const camPxY = hexVert * ISO.K * camera.r;
    // ep / sp: elevation step and skirt height in px, scaled with the zoom.
    return { tpx, hexW, hexH, hexVert, faceH, cx, cy, camPxX, camPxY, W, H, ep: ISO.ELEV_PX * tpx / TILE_PX(), sp: ISO.SKIRT_PX * tpx / TILE_PX() };
  }

  // Forward transform (spec §2.3) — world-pixel ground plane (no elevation).
  const isoGroundX = (aq, ar, g) => g.hexW * (aq + ar / 2);
  const isoGroundY = (aq, ar, g) => g.hexVert * ISO.K * ar;

  // Base inverse (spec §2.4): screen px → wrap-normalized axial, ignoring
  // elevation. One added division vs. top-down's _canvasPixelToHex.
  function baseInverse(px, py, g) {
    const worldX = px - g.W / 2 + g.camPxX;
    const worldY = (py - g.H / 2 + g.camPxY) / ISO.K;      // ← the only new line
    const fr = worldY / g.hexVert;
    const fq = worldX / g.hexW - fr / 2;
    const fs = -fq - fr;
    let rq = Math.round(fq), rr = Math.round(fr), rs = Math.round(fs);
    const dq = Math.abs(rq - fq), dr = Math.abs(rr - fr), ds = Math.abs(rs - fs);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    const wq = ((rq % HEX_MAP_W) + HEX_MAP_W) % HEX_MAP_W;
    const wr = ((rr % HEX_MAP_H) + HEX_MAP_H) % HEX_MAP_H;
    return { wq, wr };
  }

  // ── Tile lookup (for elevation-aware hit-testing + provider draws) ────────
  // Cached key→tile map. Terrain edits patch tile objects in place, so the
  // ref map stays valid; rebuilt on invalidate('all') / data swap.
  let _tileMap = null, _tileMapData = null;
  function tileMapFor(data) {
    if (_tileMap && _tileMapData === data) return _tileMap;
    const m = new Map();
    if (data && data.tiles) for (const t of data.tiles) m.set(t.q + ',' + t.r, t);
    _tileMap = m; _tileMapData = data;
    return m;
  }
  function terrainAt(wq, wr) {
    const m = tileMapFor(worldMapData);
    const t = m.get(wq + ',' + wr);
    return t ? t.terrain : null;
  }

  // ── First-visible-copy under iso projection ───────────────────────────────
  // Mirrors core.firstVisibleCopyXY's scan (window, order, dedup) but with the
  // iso Y squash. Returns the DRAWN copy's face top-left + centre in screen px.
  // elevInclude=true lifts the face by its terrain elevation (markers sit on
  // the lifted face); false gives the ground-plane position (overlays, §2.3).
  function isoScan(W, H, g) {
    const rowsVisible = Math.ceil(H / (g.hexVert * ISO.K)) + 10;
    const colsVisible = Math.ceil(W / g.hexW) + rowsVisible + 4;
    const qStart = camera.q - Math.ceil(colsVisible / 2);
    const rStart = camera.r - Math.ceil(rowsVisible / 2);
    return { rowsVisible, colsVisible, qStart, rStart };
  }

  function isoFirstVisibleCopy(wq, wr, W, H, elevInclude) {
    const g = geo(W, H);
    const s = isoScan(W, H, g);
    for (let dr = 0; dr < s.rowsVisible; dr++) {
      for (let dq = 0; dq < s.colsVisible; dq++) {
        const aq = s.qStart + dq, ar = s.rStart + dr;
        const cq = ((aq % HEX_MAP_W) + HEX_MAP_W) % HEX_MAP_W;
        const cr = ((ar % HEX_MAP_H) + HEX_MAP_H) % HEX_MAP_H;
        if (cq !== wq || cr !== wr) continue;
        const elev = elevInclude ? elevationOf(terrainAt(cq, cr)) : 0;
        const x = g.cx + isoGroundX(aq, ar, g) - g.camPxX - g.hexW / 2;
        const y = g.cy + isoGroundY(aq, ar, g) - g.camPxY - g.faceH / 2 - elev * g.ep;
        if (x < -g.hexW * 2 || x > W + g.hexW || y < -g.hexH * 2 || y > H + g.hexH) continue;
        return { x: Math.round(x), y: Math.round(y), cx: Math.round(x + g.hexW / 2), cy: Math.round(y + g.faceH / 2), hexW: g.hexW, faceH: g.faceH, g };
      }
    }
    return null;
  }

  // ── Iso hex path (squashed pointy-top face) + skirt polygon ───────────────
  function isoHexPath(ctx, x, y, w, h) {
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h * 0.25);
    ctx.lineTo(x + w, y + h * 0.75);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h * 0.75);
    ctx.lineTo(x, y + h * 0.25);
    ctx.closePath();
  }
  // Endpoints of the face edge facing axial direction `dir` (0–5, the
  // ClanTerritory.AXIAL_DIRS order). Same six vertices as isoHexPath, so an
  // edge and the face outline can never disagree.
  function isoHexEdge(x, y, w, h, dir) {
    return window.ClanTerritory ? window.ClanTerritory.hexEdge(x, y, w, h, dir) : null;
  }
  function skirtPath(ctx, x, y, w, h, skirtH) {
    // Front wall: lower-left → bottom → lower-right, extruded down by skirtH.
    const ll = [x, y + h * 0.75], bot = [x + w / 2, y + h], lr = [x + w, y + h * 0.75];
    ctx.beginPath();
    ctx.moveTo(ll[0], ll[1]);
    ctx.lineTo(bot[0], bot[1]);
    ctx.lineTo(lr[0], lr[1]);
    ctx.lineTo(lr[0], lr[1] + skirtH);
    ctx.lineTo(bot[0], bot[1] + skirtH);
    ctx.lineTo(ll[0], ll[1] + skirtH);
    ctx.closePath();
  }

  // Visible tiles covering the BUFFER region, deduped in window/scan order.
  // Shared by the GROUND and TALL rebuilds. Each entry carries the face
  // top-left in buffer-pixel space on the ground plane (elevation applied
  // per-tile by the consumer).
  function _collectVisible(g, bufWX, bufWY, bwCss, bhCss, seasonId) {
    const rowsVisible = Math.ceil(bhCss / (g.hexVert * ISO.K)) + 12;
    const colsVisible = Math.ceil(bwCss / g.hexW) + rowsVisible + 4;
    const centreWX = bufWX + bwCss / 2, centreWY = bufWY + bhCss / 2;
    const centreR = centreWY / (g.hexVert * ISO.K);
    const centreQ = centreWX / g.hexW - centreR / 2;
    const qStart = Math.round(centreQ) - Math.ceil(colsVisible / 2);
    const rStart = Math.round(centreR) - Math.ceil(rowsVisible / 2);
    const seen = new Set();
    const visible = [];
    for (let dr = 0; dr < rowsVisible; dr++) {
      for (let dq = 0; dq < colsVisible; dq++) {
        const aq = qStart + dq, ar = rStart + dr;
        const wq = ((aq % HEX_MAP_W) + HEX_MAP_W) % HEX_MAP_W;
        const wr = ((ar % HEX_MAP_H) + HEX_MAP_H) % HEX_MAP_H;
        const key = wq + ',' + wr;
        if (seen.has(key)) continue;
        const gx = isoGroundX(aq, ar, g) - g.hexW / 2 - bufWX;
        const gy = isoGroundY(aq, ar, g) - g.faceH / 2 - bufWY;
        if (gx < -g.hexW * 2 || gx > bwCss + g.hexW || gy < -g.hexH * 2 || gy > bhCss + g.hexH) continue;
        seen.add(key);
        visible.push({ wq, wr, aq, ar, gx, gy });
      }
    }
    const view = { qStart, rStart, rowsVisible, colsVisible, g, seasonId, visible };
    return { visible, view };
  }

  // Collect TALL drawables across every registered tall-layer provider for the
  // visible window, tag each with its tile's projected geometry, and return them
  // depth-sorted by (drawn-copy ground-Y, layer, x) — spec §3.2.
  function _collectTallItems(g, visible, view, data) {
    const map = tileMapFor(data);
    const posByKey = new Map();
    for (const vt of visible) posByKey.set(vt.wq + ',' + vt.wr, vt);
    // TALL group = tall drawables from feature / building / outpost / NPC /
    // player providers, plus TALL decor (L.DECOR). A drawable may carry a
    // per-prop pixel offset (ox, oy) — decor scatters within the face.
    const providers = KW.controller.listProviders()
      .filter(p => p.space !== 'screen' && (isTallLayer(p.layer) || p.layer === L.DECOR));

    const items = [];
    for (const p of providers) {
      if (typeof p.collect !== 'function') continue;
      const drawables = p.collect(view, data) || [];
      for (const d of drawables) {
        const tall = d.tall !== undefined ? d.tall : isTallLayer(p.layer);
        if (!tall) continue;                       // flat content → GROUND buffer
        const draw = d.draw || p.draw;
        if (typeof draw !== 'function') continue;
        const vt = posByKey.get(d.wq + ',' + d.wr);
        if (!vt) continue;
        const t = d.t || map.get(d.wq + ',' + d.wr);
        if (!t) continue;
        const elev = elevationOf(t.terrain);
        const ox = d.ox || 0, oy = d.oy || 0;
        const cx = vt.gx + g.hexW / 2 + ox;
        const groundCentreY = vt.gy + g.faceH / 2 + oy;         // ground plane → sort + shadow
        const faceCentreY = groundCentreY - elev * g.ep;  // lifted face → sprite anchor
        items.push({
          wq: d.wq, wr: d.wr, groundY: groundCentreY, layer: p.layer, x: cx,
          cx, cy: faceCentreY, groundCentreY, draw,
          ctx3: { g, seasonId: view.seasonId, t, heightPx: d.heightPx || 0, d },
        });
      }
    }
    // depth sort: back→front, layer tie-break within a ground position, then x
    items.sort((a, b) => (a.groundY - b.groundY) || (a.layer - b.layer) || (a.x - b.x));
    return items;
  }

  // Cheap FNV-style signature of the mutable, render-affecting tile fields.
  // Changes when terrain / settlement / outpost / claim state changes, so the
  // buffered iso view refreshes without the frozen main.js firing invalidate.
  function _contentSig(data) {
    if (!data || !data.tiles) return 0;
    let h = 2166136261 >>> 0;
    for (const t of data.tiles) {
      let c = 0;
      if (t.settlement) {
        const s = t.settlement;
        c |= 1 | (s.isOwn ? 2 : 0) | (s.is_kingdom ? 4 : 0)
          | (s.settlement_type === 'npc' ? 8 : 0)
          | (s.settlement_type === 'hostile' ? 16 : 0)
          | (s.settlement_type === 'kingdom' ? 32 : 0);
      }
      if (t.outpost) c |= 64 | (t.outpost.mine ? 128 : 0);
      if (t.claimed_by_me) c |= 256;
      if (t.claim_owner) c |= 512;
      // Clan territory (spec 016): owner, mine flag and banner look, so a
      // claim or banner edit rebuilds the buffered ground.
      if (t.clan_territory) {
        c ^= (1024 | (t.clan_territory.mine ? 2048 : 0)) + t.clan_territory.clan_id * 4096;
        if (window.ClanTerritory) c ^= window.ClanTerritory.bannerHash(t.clan_territory);   // banner edits
      }
      const tc = t.terrain ? t.terrain.charCodeAt(0) : 0;
      h = (h ^ (((t.q * 73856093) ^ (t.r * 19349663) ^ (c * 97 + tc)) >>> 0)) >>> 0;
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  // Soft contact-shadow ellipse under a TALL drawable (spec §7). Sells the lift.
  function _contactShadow(ctx, cx, cy, g) {
    const rx = g.hexW * 0.34, ry = g.faceH * 0.30;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const grd = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    grd.addColorStop(0, 'rgba(0,0,0,0.24)');
    grd.addColorStop(0.65, 'rgba(0,0,0,0.12)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ── Placeholder TALL sprites (deterministic canvas primitives — no pixelart
  //    dependency, so they render identically in node and browser). Anchored at
  //    the tile's lifted face centre (cx, cy), rising upward. ─────────────────
  function _drawCanopy(ctx, cx, cy, g) {
    // trunk hint
    ctx.fillStyle = 'rgba(58,40,22,0.9)';
    ctx.fillRect(cx - 1.5, cy - 5, 3, 8);
    // foliage mass — layered blobs (dark → light), wide enough to read as canopy
    const blobs = [
      [-8, -7, 9, '#26401a'], [8, -7, 9, '#26401a'], [0, -9, 11, '#2b491d'],
      [-5, -15, 8, '#345520'], [5, -15, 8, '#345520'], [0, -21, 9, '#3f6628'],
      [-2, -25, 5, '#4c7832'],
    ];
    for (const [dx, dy, r, col] of blobs) {
      ctx.beginPath(); ctx.fillStyle = col; ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); ctx.fill();
    }
    // top-left highlight (light baked top-left, spec §7)
    ctx.beginPath(); ctx.fillStyle = 'rgba(140,178,96,0.5)';
    ctx.arc(cx - 4, cy - 24, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  function _drawMassif(ctx, cx, cy, g) {
    // rocky peak rising above the (already lifted) mountain face
    const apexY = cy - 32, baseY = cy + 3, hw = 14;
    ctx.beginPath();
    ctx.moveTo(cx, apexY); ctx.lineTo(cx + hw, baseY); ctx.lineTo(cx - hw, baseY); ctx.closePath();
    ctx.fillStyle = '#463f38'; ctx.fill();
    // lit left face
    ctx.beginPath();
    ctx.moveTo(cx, apexY); ctx.lineTo(cx - hw, baseY); ctx.lineTo(cx - 2, baseY); ctx.closePath();
    ctx.fillStyle = '#5e564c'; ctx.fill();
    // snow cap
    ctx.beginPath();
    ctx.moveTo(cx, apexY); ctx.lineTo(cx + 6, apexY + 12); ctx.lineTo(cx - 6, apexY + 12); ctx.closePath();
    ctx.fillStyle = '#eef2f5'; ctx.fill();
  }
  function _drawRelief(ctx, cx, cy, g) {
    // low rounded rise for hills — modest vertical presence over the face
    ctx.beginPath();
    ctx.moveTo(cx - 15, cy + 3);
    ctx.quadraticCurveTo(cx - 7, cy - 12, cx + 2, cy - 9);
    ctx.quadraticCurveTo(cx + 12, cy - 6, cx + 15, cy + 3);
    ctx.closePath();
    ctx.fillStyle = 'rgba(122,96,56,0.92)'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 15, cy + 3);
    ctx.quadraticCurveTo(cx - 9, cy - 9, cx - 2, cy - 8);
    ctx.lineTo(cx - 4, cy + 3); ctx.closePath();
    ctx.fillStyle = 'rgba(160,132,88,0.55)'; ctx.fill();   // top-left light
  }
  // Settlement / outpost token (disc + emoji), now a shadowed TALL drawable.
  function _drawSettlementToken(ctx, cx, cy, ctx3) {
    const { g, t } = ctx3;
    // Tiered miniature (js/kwmap-settlements.js), footed just below the face
    // centre so it sits on the tile; the disc token below is the fallback.
    if (window.KWSettlements) { window.KWSettlements.draw(ctx, t, cx, cy + g.faceH * 0.22, g.hexW); return; }
    const s = t.settlement;
    const sType = s.settlement_type || (s.is_kingdom ? 'kingdom' : s.disposition === 'hostile' ? 'hostile' : (s.isOwn ? 'player' : 'npc'));
    let fill = 'rgba(60,90,150,0.9)', ring = 'rgba(255,210,120,0.95)', glyph = 'village';
    if (sType === 'kingdom') { fill = 'rgba(140,100,5,0.9)'; ring = 'rgba(255,215,50,0.98)'; glyph = 'crown'; }
    else if (sType === 'hostile') { fill = 'rgba(100,8,8,0.9)'; ring = 'rgba(240,50,30,0.95)'; glyph = 'skull'; }
    else if (sType === 'npc') { fill = 'rgba(20,110,80,0.9)'; ring = 'rgba(60,220,150,0.95)'; glyph = 'home'; }
    const r = Math.min(g.hexW, g.faceH) * 0.72;
    const dy = -r * 0.35;                        // sit the token slightly up
    ctx.beginPath(); ctx.arc(cx, cy + dy, r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = ring; ctx.lineWidth = 2.2; ctx.stroke();
    if (g.hexW >= 36) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = Math.round(g.faceH * 0.72) + 'px serif';
      KWIcon.paint(ctx, glyph, cx, cy + dy, Math.round(g.faceH * 0.84));
    }
  }
  function _drawOutpostToken(ctx, cx, cy, ctx3) {
    const { g, t } = ctx3;
    const op = t.outpost;
    const r = Math.min(g.hexW, g.faceH) * 0.44;
    const dy = -r * 0.35;
    ctx.beginPath(); ctx.arc(cx, cy + dy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40,30,18,0.82)'; ctx.fill();
    ctx.strokeStyle = op.mine ? 'rgba(230,190,90,0.9)' : 'rgba(150,140,120,0.6)';
    ctx.lineWidth = op.mine ? 2 : 1.4; ctx.stroke();
    if (g.hexW >= 36) {
      const glyph = (typeof OUTPOST_ICONS !== 'undefined' && OUTPOST_ICONS[op.terrain]) || 'tent';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = Math.round(g.faceH * 0.55) + 'px serif';
      KWIcon.paint(ctx, glyph, cx, cy + dy, Math.round(g.faceH * 0.64));
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  Built-in GROUND providers (spec §3.0/§3.1) — registered on the layer
  //  stack so the registry is exercised, not decorative. Read-only consumers.
  // ══════════════════════════════════════════════════════════════════════════

  // terrain: face + skirt + (recess for negative-elevation water). heightPx 0.
  const terrainProvider = {
    id: 'terrain', layer: L.TERRAIN, space: 'world',
    collect(view, mapState) {
      const out = [];
      if (!mapState || !mapState.tiles) return out;
      for (const t of mapState.tiles) {
        if (!t || t.terrain === 'fog') continue;   // fog tiles draw no face
        out.push({ wq: t.q, wr: t.r, layer: L.TERRAIN, heightPx: 0, t });
      }
      return out;
    },
    draw(ctx, x, y, ctx3) {
      const { t, g, seasonId } = ctx3;
      const terrain = t.terrain;
      const elev = elevationOf(terrain);
      const face = KWMap.assets.terrainFace(terrain, t.q, t.r, seasonId);
      const skirtH = g.sp + Math.max(0, elev) * g.ep;

      // Skirt (side wall) behind the face.
      if (skirtH > 0.5) {
        ctx.save();
        skirtPath(ctx, x, y, g.hexW, g.faceH, skirtH);
        ctx.fillStyle = face.skirt;
        ctx.fill();
        ctx.restore();
      }
      // Sunken water sits |elev|·ep below ground, deeper than the neighbours'
      // skirts reach (SKIRT_PX), which left a strip of bare parchment under
      // the tiles behind a river. Line the recess: fill the ground-level
      // footprint in the bank colour, but only where nothing is drawn yet
      // (destination-over), so neighbouring faces and skirts are untouched.
      if (elev < 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over';
        isoHexPath(ctx, x, y + elev * g.ep, g.hexW, g.faceH);
        ctx.fillStyle = face.skirt;
        ctx.fill();
        ctx.restore();
      }
      // Top face — squashed art clipped to the iso hex, 1px overdraw kills seams.
      ctx.save();
      isoHexPath(ctx, x, y, g.hexW, g.faceH);
      ctx.clip();
      const src = face.canvas;
      if (src && (src.width || src.naturalWidth)) {
        ctx.drawImage(src, x - 1, y - 1, g.hexW + 2, g.faceH + 2);
      } else {
        ctx.fillStyle = (typeof TERRAIN_COLORS !== 'undefined' && TERRAIN_COLORS[terrain]) || '#2a2010';
        ctx.fill();
      }
      // Recessed water: darken toward the low edge to read as sunken.
      if (elev < 0) {
        ctx.fillStyle = 'rgba(20,34,44,0.35)';
        ctx.fill();
      }
      ctx.restore();
    },
  };

  // claims: quiet ink border, clipped to the face (same language as top-down).
  const claimsProvider = {
    id: 'claims', layer: L.CLAIM_BORDER, space: 'world',
    collect(view, mapState) {
      const out = [];
      if (!mapState || !mapState.tiles) return out;
      for (const t of mapState.tiles) {
        if (!t || t.terrain === 'fog') continue;
        if (t.claimed_by_me || t.claim_owner) out.push({ wq: t.q, wr: t.r, layer: L.CLAIM_BORDER, heightPx: 0, t });
      }
      return out;
    },
    draw(ctx, x, y, ctx3) {
      const { t, g } = ctx3;
      ctx.save();
      isoHexPath(ctx, x, y, g.hexW, g.faceH);
      ctx.clip();
      isoHexPath(ctx, x, y, g.hexW, g.faceH);
      ctx.strokeStyle = t.claimed_by_me ? 'rgba(212,175,80,0.60)' : 'rgba(145,155,165,0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    },
  };

  // clan-territory (spec 016 §6.5): banner-colour frontier on outer edges.
  // Same layer as outpost claims and registered after them (the sort is
  // stable), so the frontier paints over the outpost ring.
  const clanTerritoryProvider = {
    id: 'clan-territory', layer: L.CLAIM_BORDER, space: 'world',
    collect(view, mapState) {
      const out = [];
      const CT = window.ClanTerritory;
      if (!CT || !mapState || !mapState.tiles) return out;
      const map = tileMapFor(mapState);
      const lookup = (q, r) => map.get(q + ',' + r);
      for (const t of mapState.tiles) {
        if (!t || !t.clan_territory || t.terrain === 'fog') continue;
        out.push({ wq: t.q, wr: t.r, layer: L.CLAIM_BORDER, heightPx: 0, t,
                   edges: CT.territoryEdges(t.q, t.r, lookup) });
      }
      return out;
    },
    draw(ctx, x, y, ctx3) {
      const { t, g, d } = ctx3;
      window.ClanTerritory.drawTerritory(ctx, x, y, g.hexW, g.faceH, t.clan_territory, d.edges, isoHexPath);
    },
  };

  // clan-emblem: one emblem per connected patch of clan land, laid flat on
  // the ground (squashed by ISO.K) and clipped to the patch's lifted faces.
  // Anchored on the patch tile nearest its centroid, so it draws whenever
  // that tile is in the ground buffer. Registered before clan-territory so
  // the frontier strokes sit on top.
  const clanEmblemProvider = {
    id: 'clan-emblem', layer: L.CLAIM_BORDER, space: 'world',
    collect(view, mapState) {
      const CT = window.ClanTerritory;
      if (!CT || !mapState || !mapState.tiles) return [];
      return CT.territoryGroups(mapState.tiles).map(grp =>
        ({ wq: grp.anchor.q, wr: grp.anchor.r, layer: L.CLAIM_BORDER, heightPx: 0, t: grp.anchor, grp }));
    },
    draw(ctx, x, y, ctx3) {
      const { g, d } = ctx3;
      const grp = d.grp, base = elevationOf(grp.anchor.terrain);
      const elev = new Map(grp.tiles.map(m => [m.dq + ',' + m.dr, elevationOf(m.t.terrain)]));
      const rowStep = g.hexVert * ISO.K;
      const place = (dq, dr) => ({
        x: x + g.hexW * (dq + dr / 2),
        y: y + rowStep * dr - ((elev.get(dq + ',' + dr) ?? base) - base) * g.ep,
      });
      window.ClanTerritory.drawEmblem(ctx, grp, place, g.hexW, g.faceH, rowStep, ISO.K);
    },
  };

  // ── Built-in TALL providers (spec §3.1) — depth-sorted into the TALL buffer.
  // terrain-features: the terrain's tall body (canopy / massif / hill relief).
  const terrainFeaturesProvider = {
    id: 'terrain-features', layer: L.TERRAIN_FEATURE, space: 'world',
    collect(view, mapState) {
      const out = [];
      if (!mapState || !mapState.tiles) return out;
      for (const t of mapState.tiles) {
        if (!t) continue;
        if (t.terrain === 'forest') out.push({ wq: t.q, wr: t.r, heightPx: 30, t });
        else if (t.terrain === 'mountain') out.push({ wq: t.q, wr: t.r, heightPx: 40, t });
        else if (t.terrain === 'hills') out.push({ wq: t.q, wr: t.r, heightPx: 14, t });
      }
      return out;
    },
    draw(ctx, cx, cy, ctx3) {
      const terrain = ctx3.t.terrain;
      if (terrain === 'forest') _drawCanopy(ctx, cx, cy, ctx3.g);
      else if (terrain === 'mountain') _drawMassif(ctx, cx, cy, ctx3.g);
      else if (terrain === 'hills') _drawRelief(ctx, cx, cy, ctx3.g);
    },
  };

  // settlements: player / NPC / kingdom / hostile buildings.
  const settlementsProvider = {
    id: 'settlements', layer: L.BUILDING, space: 'world',
    collect(view, mapState) {
      const out = [];
      if (!mapState || !mapState.tiles) return out;
      for (const t of mapState.tiles) if (t && t.settlement) out.push({ wq: t.q, wr: t.r, heightPx: 18, t });
      return out;
    },
    draw(ctx, cx, cy, ctx3) { _drawSettlementToken(ctx, cx, cy, ctx3); },
  };

  // outposts: outpost stamps (only where there is no settlement).
  const outpostsProvider = {
    id: 'outposts', layer: L.OUTPOST, space: 'world',
    collect(view, mapState) {
      const out = [];
      if (!mapState || !mapState.tiles) return out;
      for (const t of mapState.tiles) if (t && t.outpost && !t.settlement) out.push({ wq: t.q, wr: t.r, heightPx: 12, t });
      return out;
    },
    draw(ctx, cx, cy, ctx3) { _drawOutpostToken(ctx, cx, cy, ctx3); },
  };

  // Register with the controller (dedup-safe; layer-sorted). The iso renderer
  // consumes controller.listProviders() filtered to the ground / tall groups.
  KW.controller.register(terrainProvider);
  KW.controller.register(claimsProvider);
  KW.controller.register(clanEmblemProvider);
  KW.controller.register(clanTerritoryProvider);
  KW.controller.register(terrainFeaturesProvider);
  KW.controller.register(settlementsProvider);
  KW.controller.register(outpostsProvider);

  const GROUND_LAYERS = [L.TERRAIN, L.ROAD, L.RIVER_OVERLAY, L.CLAIM_BORDER];   // + flat DECOR later
  const isGroundLayer = (layer) => GROUND_LAYERS.indexOf(layer) !== -1;
  // TALL group (spec §3.1): terrain features, tall decor (Phase 4), buildings,
  // outposts, quest markers, NPC, player. Depth-sorted, contact-shadowed.
  const TALL_LAYERS = [L.TERRAIN_FEATURE, L.BUILDING, L.OUTPOST, L.QUEST_MARKER, L.NPC, L.PLAYER];
  const isTallLayer = (layer) => TALL_LAYERS.indexOf(layer) !== -1;

  // ══════════════════════════════════════════════════════════════════════════
  //  The renderer
  // ══════════════════════════════════════════════════════════════════════════
  // ── Performance: device tier, buffer margin, degradation ladder (spec §6) ──
  // The ladder reacts to REBUILD time (the buffered renderer's cost lives in
  // rebuilds, not per-frame blits): sustained slow rebuilds step detail DOWN,
  // sustained fast rebuilds recover slowly. Drop order (spec §6.6): particles
  // (season-atmosphere's own adaptive) → decor ×0.5 → decor 0 → haze off →
  // shadows off → suggest top-down (never auto-switch).
  const _deviceTier = (() => {
    try {
      const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
      const small = (typeof screen !== 'undefined') && Math.min(screen.width, screen.height) < 760;
      return (small || cores <= 4) ? 'low' : 'high';
    } catch (e) { return 'high'; }
  })();

  const PERF = {
    tier: _deviceTier,
    // px per side. Bigger = rarer but slower rebuilds; since the per-rebuild
    // spike is the hitch, keep it moderate and let the ladder cut content.
    margin: _deviceTier === 'low' ? 96 : 150,
    budget: _deviceTier === 'low' ? 50 : 16,     // rebuild-ms target
    level: 0,                                    // 0 full … 5 minimal (auto-adapted)
    lowDetail: (() => { try { return localStorage.getItem('kw_map_low_detail') === '1'; } catch (e) { return false; } })(),
    _slow: 0, _fast: 0,
  };

  // Effective ladder level = max(auto, pinned-by-toggle). The "Reduce map
  // detail" toggle pins the ladder ≥ step 2 (spec §9).
  function effLevel() { return Math.max(PERF.level, PERF.lowDetail ? 2 : 0); }
  function detail() {
    const lvl = effLevel();
    return {
      level: lvl,
      decorScale: lvl >= 2 ? 0 : (lvl >= 1 ? 0.5 : 1),
      haze: lvl < 3,
      shadows: lvl < 4,
      suggestTopdown: lvl >= 5,
    };
  }
  // React to a rebuild's cost. Slow ⇒ step down after 2; fast ⇒ recover after 6.
  function adaptPerf(ms) {
    if (ms > PERF.budget * 1.35) { PERF._slow++; PERF._fast = 0; if (PERF._slow >= 2) { PERF.level = Math.min(5, PERF.level + 1); PERF._slow = 0; } }
    else if (ms < PERF.budget * 0.6) { PERF._fast++; PERF._slow = 0; if (PERF._fast >= 6) { PERF.level = Math.max(0, PERF.level - 1); PERF._fast = 0; } }
    else { PERF._slow = 0; PERF._fast = 0; }
  }

  const IsometricRenderer = {
    id: 'iso',
    _ground: null,                    // { canvas, ctx, bufWX, bufWY, bwCss, bhCss, camWX0, camWY0, dpr, W, H, seasonKey }
    _rebuildCount: 0,
    _lastRebuildMs: 0,
    _lastFrameMs: 0,
    _invalid: true,                   // force a rebuild
    _hud: null,
    _hazeOn: true,                    // haze/vignette (Phase 6 ladder may disable)
    _tall: null,                      // depth-sorted TALL buffer

    camWX() { const g = geo(1, 1); return g.camPxX; },   // camera world-x (size-independent)
    camWY() { const g = geo(1, 1); return g.camPxY; },

    // ── render one frame ────────────────────────────────────────────────────
    render(frame) {
      const { ctx, W, H, dpr } = frame;
      const data = frame.data;
      if (!data || !data.tiles) return;
      const t0 = (typeof performance !== 'undefined' ? performance.now() : 0);
      const g = geo(W, H);
      const seasonId = data.seasonId || _currentSeasonId();

      // Content signature — cheap read-only pass so buffered ground/tall content
      // (claims, settlements, outposts, terrain edits) refreshes on change even
      // though the frozen main.js never calls invalidate('tiles'). Phase 4a
      // wires real invalidation and this can drop away.
      const sig = _contentSig(data);
      if (sig !== this._sig) { this._sig = sig; this._invalid = true; }

      // Current detail level (degradation ladder). Drives decor density, haze,
      // and contact shadows this frame.
      const det = detail();
      this._detail = det;

      // 1. Clear to the unified border tone (same as top-down's clear).
      ctx.fillStyle = '#3a2e22';
      ctx.fillRect(0, 0, W, H);

      // 2. Fog of war — the uncharted-map chart, anchored to the world and
      //    squashed onto the ground plane (kwmap-atmosphere.js). Legacy
      //    drifting fog texture as the fallback.
      const atmo = KW.atmosphere;
      if (!(atmo && atmo.drawBackdrop(ctx, W, H, g.camPxX, g.camPxY, { yScale: ISO.K }))) {
        _drawFogBackdrop(ctx, W, H);
      }

      // 3. GROUND + TALL buffers — rebuild if needed, then blit in order.
      this._ensureBuffers(g, W, H, dpr, seasonId, data, det);
      const gr = this._ground;
      if (gr) {
        const blitX = Math.round(g.cx + gr.bufWX - g.camPxX);
        const blitY = Math.round(g.cy + gr.bufWY - g.camPxY);
        this._blit = { x: blitX, y: blitY, g };
        ctx.drawImage(gr.canvas, blitX, blitY, gr.bwCss, gr.bhCss);           // ground
        if (this._tall && this._tall.canvas)
          ctx.drawImage(this._tall.canvas, blitX, blitY, gr.bwCss, gr.bhCss); // tall (depth-sorted)
      }

      // 4. Atmospheric haze + vignette — one radial gradient per frame (spec §7).
      //    Ladder step 3 disables it (and the explicit _hazeOn override).
      if (this._hazeOn && det.haze) _drawHaze(ctx, W, H);

      // 5. Clouds drifting above the map (with ground shadows) — above the
      //    haze, since they sit between the land and the viewer.
      if (atmo) atmo.drawClouds(ctx, W, H, g.camPxX, g.camPxY, frame.now, { yScale: ISO.K });

      // 6. Night lighting (kwmap-daylight.js, spec 021 §3) — after clouds, never
      //    baked into the buffers; a no-op by day. Positions: the TALL buffer's
      //    drawables + this frame's blit offset (visibleSettlements()).
      if (window.KWDaylight) window.KWDaylight.draw(ctx, W, H, dpr, this, frame.now);
      // 7. Happening visuals (kwmap-happening-fx.js) — last; a no-op when none run.
      if (window.KWHappeningFX) window.KWHappeningFX.draw(ctx, W, H, dpr, this, frame.now);
      if (window.KWHappeningFX && window.KWHappeningFX.drawFestivals) window.KWHappeningFX.drawFestivals(ctx, W, H, this, frame.now);   // a town's festival

      this._lastFrameMs = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
      if (_debug) this._drawHud(g, seasonId);
    },

    // ── GROUND + TALL buffer lifecycle ────────────────────────────────────
    // Both buffers share one origin/size/scan and rebuild in lockstep on the
    // same triggers (margin-cross / resize / dpr / season / invalidate).
    _ensureBuffers(g, W, H, dpr, seasonId, data, det) {
      det = det || detail();
      const camWX = g.camPxX, camWY = g.camPxY;
      const gr = this._ground;
      const bwCss = W + 2 * PERF.margin, bhCss = H + 2 * PERF.margin;
      const need = this._invalid || !gr
        || gr.W !== W || gr.H !== H || gr.dpr !== dpr
        || gr.seasonKey !== seasonId
        || gr.tpx !== g.tpx                             // zoom changed
        || gr.detailLevel !== det.level                 // ladder changed → repaint
        || Math.abs(camWX - gr.camWX0) > PERF.margin
        || Math.abs(camWY - gr.camWY0) > PERF.margin;
      if (!need) return;

      const t0 = (typeof performance !== 'undefined' ? performance.now() : 0);
      const bufWX = camWX - g.cx - PERF.margin;
      const bufWY = camWY - g.cy - PERF.margin;

      // One visible-tile scan shared by both buffers. `detail` rides on the view
      // so providers can trim (decor density) at the current ladder level.
      const { visible, view } = _collectVisible(g, bufWX, bufWY, bwCss, bhCss, seasonId);
      view.detail = det;

      const gc = this._makeBuf(gr && gr.canvas, bwCss, bhCss, dpr);
      gc.ctx.clearRect(0, 0, bwCss, bhCss);
      this._rebuildGround(gc.ctx, g, visible, view, data);

      const tc = this._makeBuf(this._tall && this._tall.canvas, bwCss, bhCss, dpr);
      tc.ctx.clearRect(0, 0, bwCss, bhCss);
      this._rebuildTall(tc.ctx, g, visible, view, data);

      this._ground = {
        canvas: gc.canvas, ctx: gc.ctx, bufWX, bufWY, bwCss, bhCss,
        camWX0: camWX, camWY0: camWY, dpr, W, H, seasonKey: seasonId, detailLevel: det.level, tpx: g.tpx,
      };
      this._tall = { canvas: tc.canvas, ctx: tc.ctx };
      this._invalid = false;
      this._rebuildCount++;
      this._lastRebuildMs = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
      adaptPerf(this._lastRebuildMs);                   // step the ladder for next rebuild
    },

    // Create (or reuse when same size) an offscreen buffer canvas.
    _makeBuf(existing, bwCss, bhCss, dpr) {
      const pw = Math.round(bwCss * dpr), ph = Math.round(bhCss * dpr);
      let canvas;
      if (existing && existing.width === pw && existing.height === ph) canvas = existing;
      else { canvas = document.createElement('canvas'); canvas.width = pw; canvas.height = ph; }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { canvas, ctx };
    },

    // GROUND group (spec §3.1): terrain faces + skirts, then claim borders, in
    // layer order. Within terrain, scan order (row-ascending = back→front) so
    // raised faces overlap the tiles behind them.
    _rebuildGround(bctx, g, visible, view, data) {
      const map = tileMapFor(data);
      // GROUND group = flat drawables from terrain / road / river / claim
      // providers, plus FLAT decor (L.DECOR). Drawn in layer order; within a
      // layer, scan order (back→front) for correct terrain overlap.
      const providers = KW.controller.listProviders()
        .filter(p => p.space !== 'screen' && (isGroundLayer(p.layer) || p.layer === L.DECOR))
        .sort((a, b) => a.layer - b.layer);
      const ctx3base = { g, seasonId: view.seasonId, frame: null };
      for (const p of providers) {
        if (typeof p.collect !== 'function') continue;
        const drawables = p.collect(view, data) || [];
        // group flat drawables by tile (a tile may carry several, e.g. decor)
        const byTile = new Map();
        for (const d of drawables) {
          const tall = d.tall !== undefined ? d.tall : isTallLayer(p.layer);
          if (tall) continue;                       // tall content → TALL buffer
          const k = d.wq + ',' + d.wr;
          let arr = byTile.get(k); if (!arr) { arr = []; byTile.set(k, arr); }
          arr.push(d);
        }
        for (const vt of visible) {      // scan order → correct overlap
          const arr = byTile.get(vt.wq + ',' + vt.wr);
          if (!arr) continue;
          const t = map.get(vt.wq + ',' + vt.wr);
          if (!t) continue;
          const elev = elevationOf(t.terrain);
          const x = vt.gx, y = vt.gy - elev * g.ep;   // face top-left (lifted)
          ctx3base.t = t; ctx3base.wq = vt.wq; ctx3base.wr = vt.wr;
          for (const d of arr) {
            ctx3base.d = d;
            if (typeof d.draw === 'function') {
              // self-drawing, centre-anchored drawable (decor) — pass the prop
              // centre + offset on the lifted face, matching the TALL convention.
              // Clip to the tile's face so a prop placed near the edge can't
              // spill over the cliff/skirt of the tile in front of it.
              const cx = vt.gx + g.hexW / 2 + (d.ox || 0);
              const cy = y + g.faceH / 2 + (d.oy || 0);
              bctx.save();
              isoHexPath(bctx, x, y, g.hexW, g.faceH);
              bctx.clip();
              d.draw(bctx, cx, cy, ctx3base);
              bctx.restore();
            } else if (typeof p.draw === 'function') {
              p.draw(bctx, x, y, ctx3base);          // face top-left (terrain / claims)
            }
          }
        }
      }
    },

    // TALL group (spec §3.1/§3.2): terrain features, buildings, outposts (+
    // future NPC/player) collected across providers, then ONE depth-sorted pass
    // by (drawn-copy ground-Y, layer, x) — back→front with layer as the within-
    // position tie-breaker. Each drawable gets a contact-shadow ellipse before
    // its sprite. Sprites anchor at the tile's (lifted) face centre and rise up.
    _rebuildTall(tctx, g, visible, view, data) {
      const shadows = !view.detail || view.detail.shadows;   // ladder step 4 off
      const items = _collectTallItems(g, visible, view, data);
      this._tallItems = items;                               // read by visibleSettlements()
      for (const it of items) {
        if (shadows) _contactShadow(tctx, it.cx, it.groundCentreY, g);
        it.draw(tctx, it.cx, it.cy, it.ctx3);
      }
    },

    // Test/debug affordance: the depth-sorted TALL draw order for the current
    // camera as [{wq, wr, layer}], back→front. Used by the layer-contract
    // proofs (§12.10). No side effects.
    _computeTallOrder(W, H, data) {
      const g = geo(W, H);
      const bwCss = W + 2 * PERF.margin, bhCss = H + 2 * PERF.margin;
      const bufWX = g.camPxX - g.cx - PERF.margin, bufWY = g.camPxY - g.cy - PERF.margin;
      const { visible, view } = _collectVisible(g, bufWX, bufWY, bwCss, bhCss, null);
      return _collectTallItems(g, visible, view, data).map(it => ({ wq: it.wq, wr: it.wr, layer: it.layer }));
    },

    // Read-only: settlement / outpost drawables from the last TALL rebuild, at
    // the screen position this frame blitted them (buffer px + blit offset).
    // baseY = the footing _drawSettlementToken passed to KWSettlements.draw().
    visibleSettlements() {
      const items = this._tallItems, b = this._blit;
      if (!items || !b) return [];
      const out = [];
      for (const it of items) {
        if (it.layer !== L.BUILDING && it.layer !== L.OUTPOST) continue;
        const cx = it.cx + b.x, cy = it.cy + b.y;
        out.push({ wq: it.wq, wr: it.wr, t: it.ctx3.t, cx, cy, baseY: cy + b.g.faceH * 0.22, hexW: b.g.hexW, ys: ISO.K });
      }
      return out;
    },

    // ── Interaction ─────────────────────────────────────────────────────────
    // Ground-plane base-footprint picking with an elevation-compensated scan
    // for raised terrain top faces (spec §4.3). Feature/object sprites never
    // capture clicks.
    screenToHex(px, py, cam, W, H) {
      const g = geo(W, H);
      for (const e of ELEV_PLANES) {
        const cand = baseInverse(px, py + e * g.ep, g);
        if (cand && elevationOf(terrainAt(cand.wq, cand.wr)) >= e) return cand;
      }
      return baseInverse(px, py, g);       // flat/recessed ground plane
    },

    // Settlement footing on screen (lifted by elevation, matching where the
    // settlement miniature is drawn) — nameplate anchoring.
    labelAnchor(wq, wr, cam, W, H) {
      const p = isoFirstVisibleCopy(wq, wr, W, H, true);
      return p ? { x: p.cx, y: p.cy + p.faceH * 0.22, hexW: p.hexW } : null;
    },

    // Ground-plane centre of an UNWRAPPED axial coordinate, no culling — the
    // travel path layer (kwmap-travel.js) projects whole paths with it.
    projectAxial(aq, ar, cam, W, H) {
      const g = geo(W, H);
      return { x: g.cx + isoGroundX(aq, ar, g) - g.camPxX, y: g.cy + isoGroundY(aq, ar, g) - g.camPxY, hexW: g.hexW };
    },

    // Ground-plane tile centre (no elevation) — overlay/panel anchoring (§2.3).
    hexToScreen(wq, wr, cam, W, H) {
      const p = isoFirstVisibleCopy(wq, wr, W, H, false);
      return p ? { x: p.cx, y: p.cy } : null;
    },

    // uifx strokes (hover / selection / fog-selection), iso-projected onto each
    // tile's DRAWN face — i.e. lifted by its terrain elevation (elevInclude=
    // true), so the outline hugs the visible top face of raised terrain instead
    // of floating at the ground plane below it. (hexToScreen stays ground-plane
    // for external overlay/panel anchoring per §2.3; only the stroke lifts.)
    // Mirrors the top-down conditions/styles (isOwn suppression, selFog-beats-
    // hover on the same tile). Runs on the uifx canvas.
    renderUiFx(ctx, W, H, ui, cam) {
      if (!ui) return;
      const tm = tileMapFor(worldMapData);
      const strokeHex = (p) => isoHexPath(ctx, p.x, p.y, p.hexW, p.faceH);

      // selection ring
      if (ui.selected) {
        const t = tm.get(ui.selected.wq + ',' + ui.selected.wr);
        const p = isoFirstVisibleCopy(ui.selected.wq, ui.selected.wr, W, H, true);
        if (p) {
          if (!(t && t.settlement && t.settlement.isOwn)) {
            strokeHex(p);
            ctx.strokeStyle = 'rgba(255,220,80,0.95)'; ctx.lineWidth = 2.5; ctx.stroke();
            ctx.fillStyle = 'rgba(255,220,80,0.08)'; ctx.fill();
          }
          // Selection beacon — a small pin above the tile on the uifx canvas
          // (always on top), so a selection stays locatable even when the tile
          // body is occluded by a canopy/massif in front (occlusion relief).
          _drawBeacon(ctx, p.cx, p.y - 3);
        }
      }
      // fog selection
      if (ui.selectedFog) {
        const t = tm.get(ui.selectedFog.wx + ',' + ui.selectedFog.wy);
        if (!(t && t.settlement && t.settlement.isOwn)) {
          const p = isoFirstVisibleCopy(ui.selectedFog.wx, ui.selectedFog.wy, W, H, true);
          if (p) { strokeHex(p); ctx.strokeStyle = 'rgba(220,175,60,0.85)'; ctx.lineWidth = 2; ctx.stroke(); }
        }
      }
      // hover (selFog on the same tile wins → suppress hover there)
      if (ui.hovered) {
        const sf = ui.selectedFog;
        const dup = sf && sf.wx === ui.hovered.wq && sf.wy === ui.hovered.wr;
        const t = tm.get(ui.hovered.wq + ',' + ui.hovered.wr);
        if (!dup && !(t && t.settlement && t.settlement.isOwn)) {
          const p = isoFirstVisibleCopy(ui.hovered.wq, ui.hovered.wr, W, H, true);
          if (p) {
            const isFog = !t || t.terrain === 'fog';
            ctx.save(); strokeHex(p); ctx.clip();
            if (!isFog) {
              strokeHex(p); ctx.strokeStyle = 'rgba(255,210,80,0.9)'; ctx.lineWidth = 3; ctx.stroke();
            } else {
              ctx.fillStyle = 'rgba(210,160,50,0.18)'; ctx.fill();
              strokeHex(p); ctx.strokeStyle = 'rgba(220,175,60,0.85)'; ctx.lineWidth = 3; ctx.stroke();
            }
            ctx.restore();
          }
        }
      }
    },

    invalidate(scope) {
      this._invalid = true;
      if (scope === 'all') { _tileMap = null; _tileMapData = null; }
    },
    destroy() { this._ground = null; },

    // ── Dev HUD (?kwmapdebug=1) ───────────────────────────────────────────
    _drawHud(g, seasonId) {
      const el = _ensureHud();
      if (!el) return;
      const lvl = effLevel();
      el.textContent =
        `iso · frame ${this._lastFrameMs.toFixed(1)}ms · rebuild ${this._lastRebuildMs.toFixed(1)}ms · ` +
        `rebuilds ${this._rebuildCount} · season ${seasonId || '—'} · ` +
        `${PERF.tier}/m${PERF.margin} · detail ${lvl}${PERF.lowDetail ? '(low)' : ''}`;
    },
  };

  // ── Public perf surface (Phase 7 settings UI + debugging) ─────────────────
  KW.perf = {
    get tier() { return PERF.tier; },
    get level() { return effLevel(); },
    get lowDetail() { return PERF.lowDetail; },
    get margin() { return PERF.margin; },
    get budget() { return PERF.budget; },
    detail,
    _adapt: adaptPerf,                 // test hook
    _raw: PERF,                        // debug
    setLowDetail(on) {
      PERF.lowDetail = !!on;
      try { localStorage.setItem('kw_map_low_detail', on ? '1' : '0'); } catch (e) {}
      IsometricRenderer._invalid = true;
      KW.controller.requestRender();
    },
  };

  // ── Selection beacon (occlusion relief) — a small map-pin above the tile. ─
  function _drawBeacon(ctx, x, tipY) {
    const h = 12, w = 9;
    const headY = tipY - h - 5;
    ctx.save();
    // downward spike
    ctx.beginPath();
    ctx.moveTo(x, tipY); ctx.lineTo(x - w * 0.42, tipY - h); ctx.lineTo(x + w * 0.42, tipY - h); ctx.closePath();
    ctx.fillStyle = 'rgba(255,205,60,0.95)'; ctx.fill();
    // head
    ctx.beginPath(); ctx.arc(x, headY, w * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,218,88,0.96)'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,10,0.55)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, headY, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(90,60,10,0.9)'; ctx.fill();
    ctx.restore();
  }

  // ── Atmospheric haze + vignette (spec §7) ─────────────────────────────────
  // One radial gradient per frame: transparent out to ~35% radius, then a low-
  // alpha warm-grey wash toward the corners — depth cue + vignette in one cheap
  // fill. Deliberately NOT baked into the buffers (that would force a rebuild
  // every pan); one gradient reads the same at zero rebuild cost.
  function _drawHaze(ctx, W, H) {
    // Aspect-fitted elliptical vignette so ALL edges darken evenly (a circular
    // gradient sized to max(W,H) barely touches the short edges on a wide map).
    // Transparent out to ~42% then a warm-dark wash toward the corners.
    const mx = Math.max(W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(W / mx, H / mx);
    const rad = mx / 2;
    const grd = ctx.createRadialGradient(0, 0, rad * 0.42, 0, 0, rad * 1.02);
    grd.addColorStop(0, 'rgba(44,34,22,0)');
    grd.addColorStop(1, 'rgba(36,27,17,0.34)');
    ctx.fillStyle = grd;
    ctx.fillRect(-mx * 2, -mx * 2, mx * 4, mx * 4);
    ctx.restore();
  }

  // ── Fog backdrop (reused verbatim from top-down's treatment) ──────────────
  function _drawFogBackdrop(ctx, W, H) {
    if (typeof _fogImg === 'undefined' || !_fogImg.complete || !_fogImg.naturalWidth) return;
    const driftRange = Math.max(W, H) * 0.08;
    const drawSize = Math.max(W, H) + driftRange * 2;
    const off = (typeof _fogOffset !== 'undefined') ? _fogOffset : 0;
    const driftX = Math.sin(off * 0.0012) * driftRange;
    const driftY = Math.cos(off * 0.0008) * driftRange;
    ctx.globalAlpha = _fogImg._painted ? 0.94 : 0.58;
    ctx.drawImage(_fogImg, (W - drawSize) / 2 + driftX, (H - drawSize) / 2 + driftY, drawSize, drawSize);
    ctx.globalAlpha = 1;
  }

  // ── Season id (DOM-class-driven, decoupled like season-atmosphere.js) ─────
  function _currentSeasonId() {
    const sg = document.getElementById('screen-game');
    if (!sg) return null;
    const m = sg.className.match(/season-(spring|summer|autumn|winter)/);
    return m ? m[1] : null;
  }

  // ── Dev flags ─────────────────────────────────────────────────────────────
  const _params = (() => {
    try { return new URLSearchParams((window.location && window.location.search) || ''); }
    catch (e) { return { get: () => null }; }
  })();
  const _debug = _params.get('kwmapdebug') === '1';

  let _hudEl = null;
  function _ensureHud() {
    if (_hudEl) return _hudEl;
    if (typeof document === 'undefined' || !document.body) return null;
    const el = document.createElement('div');
    el.id = 'kwmap-dev-hud';
    el.style.cssText = 'position:absolute;top:6px;left:6px;z-index:9999;font:11px/1.4 monospace;' +
      'background:rgba(0,0,0,0.62);color:#9fe;padding:4px 7px;border-radius:4px;pointer-events:none;white-space:nowrap;';
    (document.getElementById('map-frame') || document.body).appendChild(el);
    _hudEl = el;
    return el;
  }

  // ── Register + activate ────────────────────────────────────────────────────
  KW.controller.registerRenderer('iso', IsometricRenderer);

  // Temporary URL flag to test the iso view before the Phase 7 settings UI.
  // Persists via setRenderer so it survives the map's async load; clear with
  // ?kwmapview=topdown or by switching in the (future) settings panel.
  function _applyViewFlag() {
    const v = _params.get('kwmapview');
    if (v === 'iso' || v === 'topdown') KW.controller.setRenderer(v);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _applyViewFlag);
  } else {
    _applyViewFlag();
  }
})();
