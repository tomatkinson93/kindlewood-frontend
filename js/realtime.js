// ══════════════════════════════════════════════════════════════════════════
//  REALTIME — Server-Sent Events client
//
//  Opens a long-lived stream to /api/stream and dispatches each pushed
//  event to a handler. The handlers refresh whatever client state the
//  event implies: pending battles, quest list, bell feed.
//
//  Why EventSource:
//    - Native browser API. Handles reconnection on transient drops with
//      exponential backoff. We don't have to manage timers or backoff.
//    - Carries the auth cookie automatically when withCredentials is set.
//
//  Limitations we have to work around:
//    - The EventSource constructor cannot set custom headers, so we cannot
//      attach the Authorization: Bearer header that apiFetch uses. We rely
//      on the auth cookie set at login. If the user has no cookie (rare
//      but possible if storage was wiped), we fall back to a ?token=...
//      query param.
//    - There is one stream per tab. Multiple open tabs → multiple streams,
//      one per page. That's fine — the bus fan-outs handle it.
//    - EventSource only retries on network errors. If the server returns
//      a 4xx (e.g. expired token), the browser STOPS retrying. So we
//      detect the error event and trigger an explicit reconnect.
// ══════════════════════════════════════════════════════════════════════════

(function (global) {
  'use strict';

  let _es = null;
  let _reconnectTimer = null;
  let _reconnectAttempts = 0;
  let _disabled = false;

  // Map of event.type → handler(event). Handlers are intentionally tiny —
  // each one knows what to refresh on the relevant change. The server
  // doesn't send full state; it sends "something changed, go fetch it."
  const HANDLERS = {
    // The first event the server sends — useful for confirming the stream
    // is wired up. We log once and reset the reconnect backoff.
    connected(ev) {
      _reconnectAttempts = 0;
      console.log('[realtime] connected to settlement', ev.settlement_id, 'clan', ev.clan_id);
      // Events may have been missed while disconnected (phones suspend
      // EventSource in the background) — catch the clan panel up.
      if (global.ClanUI && ev.clan_id) global.ClanUI.onClanEvent({ type: 'reconnected' });
      if (global.ChatHub) global.ChatHub.onReconnect();
    },

    // A quest finished — completed or failed. Reload quest list so the
    // collectible cards appear; the quests poller's toast/dedupe set will
    // fire its "they returned!" toast on the refreshed data.
    quest_resolved(ev) {
      if (global.KWHome) global.KWHome.note('quest_resolved', ev);   // a bubble on the tavern (js/home-scene.js)
      if (global.KWTravel) global.KWTravel.soon();
      if (typeof refreshActiveQuests === 'function') {
        // refreshActiveQuests is async. The wrapping try/catch only catches
        // sync throws, so we attach .then to surface async rejections —
        // those would otherwise be silent and very hard to debug.
        try {
          const p = refreshActiveQuests();
          if (p && typeof p.then === 'function') {
            p.catch(err => console.error('[realtime] refreshActiveQuests rejected', err));
          }
        } catch(e) { console.error('[realtime] refreshActiveQuests threw sync', e); }
      } else {
        console.warn('[realtime] refreshActiveQuests not defined');
      }
      // The bell feed also needs to refresh so the chronicle entry shows up
      // and the badge updates. (Function is `loadEvents`, not `loadEventsFeed`.)
      if (typeof loadEvents === 'function') {
        try { loadEvents(); } catch(e) {}
      }
    },

    // A new battle is awaiting the player. Refresh the battles badge so
    // the red dot appears, and reload quests so the quest's timer freezes
    // and shows "⚔ Awaiting combat".
    combat_pending(ev) {
      if (typeof refreshBattleBadge === 'function') {
        try { refreshBattleBadge(); } catch(e) {}
      }
      if (typeof refreshActiveQuests === 'function') {
        try { refreshActiveQuests(); } catch(e) {}
      }
    },

    // A battle finished (auto-resolved or manually). Refresh badges and
    // quest list. We don't fire a toast directly from this handler — the
    // quest_resolved event (when the quest also ended in defeat) handles
    // that path, and victories just resume the quest with no toast.
    combat_resolved(ev) {
      if (typeof refreshBattleBadge === 'function') {
        try { refreshBattleBadge(); } catch(e) {}
      }
      if (typeof refreshActiveQuests === 'function') {
        try { refreshActiveQuests(); } catch(e) {}
      }
    },

    // ── Clans (spec 016). These arrive on the settlement channel. ──

    // Joined, left, kicked, founded or disbanded. The stream's subscription
    // set is fixed at connect time, so reconnect to pick up (or drop) the
    // clan channel, then refresh the clan panel/badge.
    clan_membership_changed(ev) {
      restart();
      if (global.ChatHub) global.ChatHub.onLevelOrMembership();
      if (global.ClanUI) global.ClanUI.onMembershipChanged(ev);
    },
    clan_invite_received(ev) {
      if (global.ClanUI) global.ClanUI.onInviteReceived(ev);
    },
    // A clan quest you took part in finished (your settlement channel).
    clan_quest_resolved(ev) { if (global.ClanQuests) global.ClanQuests.onResolved(ev); if (global.KWTravel) global.KWTravel.soon(); },
    clan_quest_battle(ev) { if (global.ClanQuests) global.ClanQuests.onBattle(ev); },
    clan_request_declined(ev) {
      if (global.ClanUI && global.ClanUI.onRequestDeclined) global.ClanUI.onRequestDeclined(ev);
    },
    clan_disbanded(ev) {
      if (global.ClanUI) global.ClanUI.onDisbanded(ev);
    },

    // Chat hub (clan channel): chat lines arrive inline; forum changes are
    // notify-then-fetch.
    clan_chat(ev) { if (global.ChatHub) global.ChatHub.onChat(ev); },
    clan_chat_deleted(ev) { if (global.ChatHub) global.ChatHub.onChatDeleted(ev); },
    clan_forum_updated(ev) { if (global.ChatHub) global.ChatHub.onForumUpdated(ev); },
    // Realm channels (Town Square boards + Realm Chat), on the "global" bus key.
    chat_message(ev) { if (global.ChatHub) global.ChatHub.onChat(ev); },
    chat_message_deleted(ev) { if (global.ChatHub) global.ChatHub.onChatDeleted(ev); },
    forum_updated(ev) { if (global.ChatHub) global.ChatHub.onForumUpdated(ev); },
    // Moderation: open-report count for staff (on the "staff" bus key), and
    // a role change, which reconnects to pick up or drop that key.
    mod_reports(ev) { if (global.ChatHub) global.ChatHub.onModReports(ev); },
    // Market (your settlement channel): a lot bought, goods delivered, a
    // merchant home with gold, an order expired. Notify-then-fetch.
    market_purchase(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_delivery(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_return(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_trip_update(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_order_expired(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_pickup_coming(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_sale(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    outpost_haul_home(ev) { if (global.KWOutposts) global.KWOutposts.onEvent(ev); },
    outpost_walk(ev) { if (global.KWOutposts) global.KWOutposts.onEvent(ev); },
    outpost_event(ev) { if (global.KWOutposts) global.KWOutposts.onEvent(ev); },
    moment(ev) { if (global.KWMoments) global.KWMoments.onEvent(ev); },           // Phase 2: a new moment
    moment_resolved(ev) { if (global.KWMoments) global.KWMoments.onEvent(ev); },  // its default was taken
    social(ev) { if (global.KWSocial) global.KWSocial.onEvent(ev); },             // a chat or a praise (here or on another device)
    layout() { if (typeof global._svLayoutLoad === 'function') global._svLayoutLoad(); },   // a building was moved on another device
    construction(ev) { if (global.KWBuild) global.KWBuild.onEvent(ev); },         // building time: ordered, finished, waiting for a builder
    upkeep(ev) { if (global.KWUpkeep) global.KWUpkeep.onEvent(ev); },             // upkeep: something wore, broke or was mended
    lost(ev) { if (global.KWLost) global.KWLost.onEvent(ev); },                   // the day's lost thing was found (here or on another device)
    decor(ev) { if (global.KWDecor) global.KWDecor.onEvent(ev); },                 // a decoration placed, moved or removed (here or on another device)
    merchant(ev) { if (global.KWMerchant) global.KWMerchant.onEvent(ev); },       // the merchant arrived, or a trade was made on another device
    market_porter_home(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_run_update(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_want_filling(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); if (global.KWTravel) global.KWTravel.soon(); },
    market_want_expired(ev) { if (global.MarketUI) global.MarketUI.onEvent(ev); },
    // Careers (js/careers.js): levels, paths, discoveries, finds.
    career_level_up(ev) { if (global.KWCareers) global.KWCareers.onEvent(ev); },
    career_fork(ev) { if (global.KWCareers) global.KWCareers.onEvent(ev); },
    career_milestone(ev) { if (global.KWCareers) global.KWCareers.onEvent(ev); },
    career_find(ev) { if (global.KWCareers) global.KWCareers.onEvent(ev); if (typeof global.loadInventory === 'function') { try { global.loadInventory(); } catch (_) {} } },
    trait_hint(ev) { if (global.KWCareers) global.KWCareers.onEvent(ev); },
    trait_revealed(ev) { if (global.KWCareers) global.KWCareers.onEvent(ev); },
    // Crafting (js/crafting.js): finished pieces, queue changes.
    craft_done(ev) { if (global.KWCrafting) global.KWCrafting.onEvent(ev); if (global.KWHome) global.KWHome.note('craft_done', ev); },
    craft_queue_updated(ev) { if (global.KWCrafting) global.KWCrafting.onEvent(ev); },
    recipe_discovered(ev) { if (global.KWCrafting) global.KWCrafting.onEvent(ev); },
    recipe_learned(ev) { if (global.KWCrafting) global.KWCrafting.onEvent(ev); },
    schematic_found(ev) { if (global.KWCrafting) global.KWCrafting.onEvent(ev); },
    // An expedition's ore sample (js/stores.js): a toast, a card if it's new.
    ore_sample(ev) { if (global.KWStores) global.KWStores.onOreSample(ev); },
    // The Library (js/research.js): a project finished.
    research_done(ev) { if (global.KWLibrary) global.KWLibrary.onEvent(ev); if (global.KWHome) global.KWHome.note('research_done', ev); },
    // What a fight decided for the player left in the stores (js/battles.js): a toast.
    battle_spoils(ev) { if (global.KWBattles && global.KWBattles.onSpoils) global.KWBattles.onSpoils(ev); },
    // Withered raids (js/raids.js): the warning and the outcome.
    raid_warning(ev) { if (global.KWRaids) global.KWRaids.onEvent(ev); },
    raid_resolved(ev) { if (global.KWRaids) global.KWRaids.onEvent(ev); },
    raid_cancelled(ev) { if (global.KWRaids) global.KWRaids.onEvent(ev); },
    raid_reinforced(ev) { if (global.KWRaids) global.KWRaids.onEvent(ev); },
    // A clanmate's spot on clan land is targeted (js/raids.js call to arms).
    clan_call_to_arms(ev) { if (global.KWRaids) global.KWRaids.onEvent(ev); },
    // Letters (js/mail.js): one arrived — badge and toast.
    mail(ev) { if (global.KWMail) global.KWMail.onEvent(ev); },
    // Dungeons on the map (js/dungeons.js): word of a new one has reached the town, or a run of ours ended by itself.
    dungeon_started(ev) { if (global.KWDungeon && global.KWDungeon.onEvent) global.KWDungeon.onEvent({ ...ev, type: 'dungeon_started' }); },
    dungeon_found(ev) { if (global.KWDungeon && global.KWDungeon.onEvent) global.KWDungeon.onEvent(ev); },
    // A party walking home has met something and waits for an answer; or the meeting is settled (js/dungeons.js).
    dungeon_met(ev) { if (global.KWDungeon && global.KWDungeon.onEvent) global.KWDungeon.onEvent({ ...ev, type: 'dungeon_met' }); },
    dungeon_road(ev) { if (global.KWDungeon && global.KWDungeon.onEvent) global.KWDungeon.onEvent({ ...ev, type: 'dungeon_road' }); },
    dungeon_ended(ev) { if (global.KWDungeon && global.KWDungeon.onEvent) global.KWDungeon.onEvent(ev); },
    dungeon_arrived(ev) { if (global.KWDungeon && global.KWDungeon.onEvent) global.KWDungeon.onEvent(ev); },
    dungeon_home(ev) { if (global.KWDungeon && global.KWDungeon.onEvent) global.KWDungeon.onEvent(ev); },
    // A lesson at a class building is finished (js/abilities.js).
    study_done(ev) { if (global.KWAbilities && global.KWAbilities.onEvent) global.KWAbilities.onEvent(ev); },
    site_role_changed(ev) {
      restart();
      if (global.ChatHub) global.ChatHub.onLevelOrMembership();
    },
  };

  // Clan-channel events (clan:<id>) — all notify-then-fetch.
  ['clan_prestige', 'clan_level_up', 'clan_member_joined', 'clan_member_left',
   'clan_member_kicked', 'clan_rank_changed', 'clan_profile_updated',
   'clan_leadership_transferred', 'clan_territory_claimed', 'clan_member_updated', 'clan_join_requested', 'clan_quest_updated'].forEach(type => {
    HANDLERS[type] = ev => {
      if (global.ClanUI) global.ClanUI.onClanEvent(ev);
      // A level-up can unlock the forum / live chat tabs.
      if (type === 'clan_level_up' && global.ChatHub) global.ChatHub.onLevelOrMembership();
    };
  });

  function _buildStreamUrl() {
    // Same API base apiFetch uses. We append the token as a query param
    // because EventSource can't set Authorization headers — the cookie
    // covers it in normal browser flow, but the query param is a belt-and-
    // braces fallback for users without a current cookie.
    const base = typeof API !== 'undefined' ? API : '';
    let url = base + '/api/stream';
    try {
      const token = typeof getStoredToken === 'function' ? getStoredToken() : null;
      if (token) {
        url += (url.indexOf('?') === -1 ? '?' : '&') + 'token=' + encodeURIComponent(token);
      }
    } catch (e) {}
    return url;
  }

  function connect() {
    if (_disabled) return;
    if (_es) {
      try { _es.close(); } catch (e) {}
      _es = null;
    }
    const url = _buildStreamUrl();
    try {
      _es = new EventSource(url, { withCredentials: true });
    } catch (e) {
      console.warn('[realtime] EventSource not supported, falling back to polling.', e);
      _disabled = true;
      return;
    }

    _es.onmessage = (msg) => {
      let payload;
      try { payload = JSON.parse(msg.data); }
      catch (e) { console.warn('[realtime] bad JSON', msg.data); return; }
      // Diagnostic: log every event we receive. The recent quest_resolved
      // regression turned out to be observable only via SSE delivery —
      // having the log on by default catches "events aren't firing"
      // failure modes that don't otherwise surface anywhere. Cheap (a
      // handful of lines per quest cycle); fine to leave in.
      console.log('[realtime] received', payload.type, payload);
      const handler = HANDLERS[payload.type];
      if (handler) {
        try { handler(payload); }
        catch (e) { console.error('[realtime] handler threw for', payload.type, e); }
      } else {
        console.warn('[realtime] no handler for', payload.type);
      }
    };

    _es.onerror = (err) => {
      // EventSource native retries handle transient drops fine. We still
      // step in for 4xx (which stops native retries) by reconnecting with
      // backoff after a delay. The browser's readyState tells us the state:
      //   0 = CONNECTING (transient, native will retry)
      //   1 = OPEN
      //   2 = CLOSED (we need to act)
      if (_es && _es.readyState === 2) {
        const delay = Math.min(30000, 1000 * Math.pow(2, _reconnectAttempts));
        _reconnectAttempts++;
        if (_reconnectTimer) clearTimeout(_reconnectTimer);
        _reconnectTimer = setTimeout(connect, delay);
      }
    };
  }

  function disconnect() {
    _disabled = true;
    if (_reconnectTimer) { clearTimeout(_reconnectTimer); _reconnectTimer = null; }
    if (_es) { try { _es.close(); } catch (e) {} _es = null; }
  }

  // Close and reopen the stream. Unlike stopRealtime(), this leaves the
  // client enabled, so connect() actually runs.
  function restart() {
    _disabled = false;
    if (_reconnectTimer) { clearTimeout(_reconnectTimer); _reconnectTimer = null; }
    connect();
  }

  // Expose globally. start() is called from main.js once gameData is loaded;
  // we don't open the stream during the loading screen because the cookie
  // might not be settled yet on very first session.
  global.startRealtime = connect;
  global.stopRealtime = disconnect;
  global.restartRealtime = restart;
})(typeof window !== 'undefined' ? window : globalThis);
