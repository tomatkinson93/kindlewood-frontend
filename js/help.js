// ══════════════════════════════════════════════════════════════════════════
//  Help: the Help page (the account menu, the More sheet on phones).
//
//  A window of its own (KWWindow), so it opens over whichever screen asked.
//  The topics are listed down the left and the chosen one is read on the
//  right; on a phone it is the list, then the topic. Each topic can carry
//  buttons that open the screen it talks about, when that screen exists. Keep the numbers in step
//  with the server: upkeep (famine.js), careers (career_math), trust
//  (npc_trade), outposts (outposts_config), tavern pay (tavern_pay).
// ══════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';

  const link = (fn, ...args) => [fn, ...args].join('|');   // a button: the function to call, then what to pass it
  const TOPICS = [
    { id: 'start', icon: 'sprout', title: 'Getting started', body: `
      <p>Your settlement grows on its own while you're away. Every hour it gathers food, timber, stone, iron and wealth: the numbers along the top, with the hourly rate beside each.</p>
      <ul><li><b>Build</b> with the Build button on Home. Each building adds production or opens something new.</li>
      <li><b>Give citizens jobs</b> from People, on Home, or by pressing a citizen in town and choosing Change work. A worker at the right building makes far more than an idle one.</li>
      <li><b>Explore</b> from The Land: scout nearby tiles, found outposts, meet the villages around you.</li></ul>
      <p>The five places along the top are <b>Home</b> (your town), <b>Families</b> (your people), <b>The Land</b> (the map), <b>The Road</b> (quests, dungeons, battles and the Market) and <b>The Clan</b>.</p>
      <p>Press any number in the top bar to see exactly where it comes from.</p>`,
      open: [['Where my food comes from', link('openResourceModal', 'food')]] },
    { id: 'home', icon: 'home', title: 'Home: your town', body: `
      <p>Home shows your town in three parts: <b>Town</b>, the <b>Outskirts</b> and the <b>Neighbourhood</b>, where your people live. A signpost at the edge leads to the next part, and the Neighbourhood's own building in Town leads to the homes. Drag to look around.</p>
      <p><b>Zoom.</b> Pinch with two fingers, hold Ctrl (or ⌘) and turn the mouse wheel, or press the two buttons in the corner of the view. The town goes from three quarters of its size to twice its size. Zoomed in, you can drag up and down as well as sideways.</p>
      <p><b>Keys.</b> The arrow keys, or W A S D, move the view. <b>+</b> and <b>-</b> zoom, and <b>0</b> goes back to the normal size. <b>Home</b> and <b>End</b> jump to the two ends of the street. <b>T</b>, <b>O</b> and <b>H</b> go to Town, the Outskirts and the homes. <b>N</b> shows or hides the names. <b>Tab</b> steps through the buildings and then the citizens, and <b>Esc</b> closes a menu. The keys rest while a window is open or you are typing.</p>
      <p><b>Press a building</b> for its menu. <b>Enter</b>, in the middle, opens it. <b>Minimise</b> makes it see-through so you can see behind it. <b>Upgrade</b> and <b>Demolish</b> are there when they apply. <b>Who's here</b> lists everyone inside and says why they are there; a long list comes in pages. Press a name in the list to find them.</p>
      <p><b>Press a citizen</b> for theirs: <b>Inspect</b> opens their profile, <b>Talk to</b> sets up a chat between them and someone you choose, <b>Praise</b> lifts their spirits (a few times a day), <b>Family</b> and <b>House</b> open their family and their home, <b>Change work</b> gives them a job, and <b>Follow</b> keeps the view on them as they go about their day. A citizen with <b>!</b> over their head has something to say to you.</p>
      <p>The buttons at the top left: <b>People</b> lists everyone, <b>Build</b> turns on Build mode, where you put up new buildings and move the ones you have, <b>Names</b> shows or hides the name tags, <b>See through</b> minimises every building at once and <b>Photo</b> hides the buttons for a clean picture.</p>
      <p>A building's name tag also says how many villagers are there now. Point at the building to see their names. A sleeping home shows a sleeper's mark.</p>
      <p><b>Day and night.</b> Citizens walk to work in the morning, take breaks, and go home in the evening. At night most are asleep: a home with someone asleep in it shows <b>Zzz</b> and its windows go dark. A few stay out late, and they still stop to talk now and then, only much less than by day.</p>
      <p><b>Locate</b> (on a profile, in People and in Who's here) takes the view to where someone is. Out of doors, it lands on them and opens their menu. Indoors, the building glows and a name tag hangs over its door: press the tag to call them to the door. Nobody is pulled away from what they are doing until you press it.</p>
      <p>A citizen's <b>profile</b> says what they are doing <b>right now</b> on a line of its own: talking with someone, working, asleep at home, drinking in the Tavern, visiting a shop or a friend, or simply thinking.</p>
      <p><b>Homes.</b> In the Neighbourhood, press a home and Enter to see who lives there, move people in and out and change how it looks. The <b>pencil</b> beside its name renames it: 2 to 30 letters, numbers, spaces, apostrophes, hyphens or full stops, and no two homes may share a name. Leave the box empty and the home is named for its family again. A town with more than one <b>quarter</b> shows their names at the top of the Neighbourhood: press one to walk to that street.</p>` },
    { id: 'food', icon: 'food', title: 'Food and starvation', body: `
      <p>Every adult citizen eats about <b>1 food an hour</b> (children and elders less; more in winter), and each outpost eats 1 an hour per level.</p>
      <p>When the stores start running low a banner appears: <b>Stores dwindling</b>, then <b>Food critical</b>. If they run out, that is <b>Famine</b>: citizens go hungry, then start to starve and lose health.</p>
      <p>Fix it with farmers and fishers, a bigger Farm or Granary, outposts on plains, or by buying food at the Market.</p>`,
      open: [['Food breakdown', link('openResourceModal', 'food')]] },
    { id: 'careers', icon: 'people', title: 'Citizens and careers', body: `
      <p>Each job is a career with its own levels, from 1 to 20. Citizens gain experience by working, and each level makes them better at it.</p>
      <p>At <b>level 10</b> they choose a specialisation: a fork in their skill tree. Some talents only show themselves once a citizen has worked a while.</p>
      <p>Open a citizen's profile and look at the Career tab to see their tree and what's next. A dot on the tab means there is a choice to make or a point to spend.</p>` },
    { id: 'families', icon: 'families', title: 'Families and the turning years', body: `
      <p>A year passes every <b>28 hours</b>. Children (0–6) play; <b>youths</b> (7–11) learn a trade, faster with a mentor of that trade, and help a little with the work. At <b>12</b> they come of age in their trade. <b>Elders</b> (60+) still work, at part strength, and cheer their household.</p>
      <p>Couples have children while there is a <b>free bed in town</b>: build homes in the Neighbourhood (each holds 4). Partners must not be close kin, both must be 14–55, and a couple has at most four children, two years apart.</p>
      <p>From 70 each birthday brings a chance of a peaceful death. Their gear becomes <b>heirlooms</b>, which work a little better in the family, and an heir takes up their things: choose one, or the eldest grown child inherits after a day. The oldest adult heads each family.</p>
      <p>When beds are free, a <b>settler</b> arrives every week, sooner if your town is short of working hands, and starts a new family. <b>Families</b>, along the top, shows each line, its tree and its chronicle. Someone on their own is listed under <b>On their own</b> until a partner or a child makes them a family.</p>
      <p>Its <b>People</b> tab lists every citizen: change a job in place, star someone to keep them first in every list, press a name for their profile, or <b>Locate</b> to have Home open where they are: on them if they are out of doors, on the building they are in if not (press the name tag over its door to call them out). Each row says where they are right now. On Home, the <b>People</b> button opens it.</p>
      <p><b>Needs you</b>, beside the town card on Home, counts everyone with no job, no home or who is unhappy. Elders with no job are left to their rest and are not counted. Press it for the list, or press one count for only those. Each row says what is wrong, and for someone unhappy what weighs on them most. The line goes away when nobody needs you.</p>` },
    { id: 'tiers', icon: 'home', title: 'Buildings and settlement tiers', body: `
      <p>Your settlement grows from <b>Camp</b> to <b>Village</b>, <b>Town</b> and <b>City</b>. Each step needs resources, citizens and buildings, and opens new buildings, higher building levels, more housing and more outposts.</p>
      <p>Higher building levels also need metals (bronze, steel or silver), so the Smelter matters later on.</p>`,
      open: [['Next tier', link('openTierUpgradeModal')]] },
    { id: 'research', icon: 'book', title: 'Research', body: `
      <p>Build a <b>Library</b> and seat Scholars there. They earn research points every hour, which go into the project you're studying.</p>
      <p>Queue several projects and they run one after another. Distant projects show as <b>??</b> until your scholars study what leads to them.</p>
      <p>Research makes more ore, cheaper buildings and faster crafting, and unlocks new metals.</p>`,
      open: [['Open the Library', link('openLibrary')]] },
    { id: 'crafting', icon: 'anvil', title: 'Crafting and the Smelter', body: `
      <p>The <b>Smithy</b>, <b>Workshop</b> and <b>Jeweller</b> turn materials into tools, weapons, armour and trinkets. Better craftsmen make better-quality pieces.</p>
      <p>The <b>Smelter</b> turns ores into metals: copper and tin into bronze, iron and coal into steel (once your Library learns how).</p>
      <p>Open a workshop by pressing its building on Home and choosing Enter. Gear your citizens wear helps them in quests and battles.</p>` },
    { id: 'market', icon: 'market', title: 'The Market and village trade', body: `
      <p>With a <b>Market</b> (The Road, then Market, or its building on Home) you can sell to and buy from other players, post Wanted orders, and trade with villages you're on good terms with.</p>
      <p>Villages trade once you're <b>Familiar</b> (trust 21+); better trust means bigger orders and better prices. Now and then a village posts a special request that pays well and earns extra trust. You'll get a notice when one does.</p>
      <p>Porters carry goods there and back, so trades take a little time.</p>`,
      open: [['Open the Market', link('openMarket')]] },
    { id: 'outposts', icon: 'tent', title: 'Outposts and exploring', body: `
      <p>Found an <b>outpost</b> on a nearby tile to gather what that land offers: food on plains, timber in forests, stone and ores in hills, iron and rare finds in mountains.</p>
      <p>Your tier decides how many outposts you can run and how far away. Outposts can be upgraded to level 3 for more yield. Each level eats a little more food.</p>
      <p>Post a <b>worker</b> at an outpost for +25% yield, or +50% if their trade suits the land (a Miner in the hills, a Woodcutter in the forest). While posted they don't work in town. If the stores can't feed your outposts, they work at <b>half pace</b> until there is food again. Dismantling one gives back about half of what it cost, and its crew carry its store home.</p>
      <p>An outpost sends most of what it makes <b>home by itself</b>: a carter brings 60% (80% along a track, all of it on a paved road), so an outpost you never visit still pays its way. The rest waits in the outpost's <b>own store</b>: 300 of each resource per level. To collect that, <b>Send a porter</b> for one trip. A trip takes about 10 minutes per tile each way; a porter carries 20 weight (more with a Market, and with Porter perks). Raiders who strike an outpost loot its store.</p>
      <p><b>Outposts</b>, on The Land, lists every outpost, its store and who is on the road. <b>Manage</b> opens the outpost's own window.</p>
      <p><b>Buildings:</b> an outpost has building plots: two at level 1, one more per level. A Bunkhouse (one more worker) or Watchfire (+8 defence) suit any land; each land has its own too, such as a Sawpit in the forest or a Smokehouse on the river. They're paid from the town's stores and take an hour or two to go up.</p>
      <p>Workers and guards <b>walk</b> out to a new post and only start once they arrive; brought home, they walk back. You can watch them on the map.</p>
      <p><b>Roads:</b> lay a <b>Track</b> to an outpost (trips 25% faster), then pave it (50%). Cost and time go by the distance. Roads show on the map.</p>
      <p><b>Happenings:</b> now and then something turns up at an outpost: a rich vein, a trader, wolves, a lost traveller, a storm. Choose what to do within 12 hours, or the crew decide for themselves.</p>
      <p><b>Clans:</b> on your clan's land an outpost's store is a quarter bigger, and you can raise a <b>Signal Tower</b> that shares its defence with clanmates further off. Tap a clanmate's outpost to send a porter to <b>help carry</b> its goods home to them. Clans can buy the <b>Outpost Network</b> boon (carters bring 10% more home), and some weekly goals ask members to carry goods home (what carters bring counts too).</p>
      <p>Scouting reveals the map around you; long expeditions sometimes bring back ore samples.</p>` },
    { id: 'expeditions', icon: 'map', title: 'Scouts and expeditions', body: `
      <p>Build a <b>Scout Post</b> and give a citizen the <b>Scout</b> job. Then tap a tile under the fog and <b>Dispatch Scout</b>: they walk there and reveal the land around it when they arrive. Fog is slower to cross than land you know; a bigger Scout Post and a skilled scout are faster.</p>
      <p>Long trips sometimes bring back an <b>ore sample</b> or a <b>schematic</b>.</p>
      <p>Changed your mind? Open <b>Journeys</b> (on The Land) and <b>Recall</b>: the scout turns round and walks home for as long as they have been out. Nothing new is revealed.</p>`,
      open: [['Journeys', link('KWJourneys.open')]] },
    { id: 'travel', icon: 'road', title: 'Journeys and travel', body: `
      <p>Everyone who leaves town walks the map: scouts, envoys, porters and merchants, quest parties and clan quests. Their paths show on the map (Paths hides them).</p>
      <p><b>Journeys</b> (on The Land) lists everyone away with the time left and <b>Show on map</b>, who is posted at your outposts, and what nearby villages are asking for.</p>`,
      open: [['Journeys', link('KWJourneys.open')]] },
    { id: 'stores', icon: 'inventory', title: 'Stores: ores, rare finds and alloys', body: `
      <p>Food, timber, stone, iron and wealth sit in the top bar. Everything else (copper, tin, coal, silver, gems, bronze, steel and more) is in <b>Stores</b>, beside them, once you have found it.</p>
      <p>Undiscovered resources show as <b>??</b>. Mines, hill and mountain outposts and scouts turn up ores; the rarer ones need research first. The Smelter turns ores into alloys.</p>
      <p>Tap any resource for where it comes from and where it goes.</p>` },
    { id: 'wonders', icon: 'wonder', title: 'Festivals, Wonders and upkeep', body: `
      <p>Any town can hold a <b>festival</b>: it costs wealth and food, and for 24 hours brings +10 happiness and +10% production. After one, the town needs 72 hours (from the start) before the next.</p>
      <p>A <b>City</b> whose scholars have learned how to raise great works can build <b>Wonders</b>: five great works, each built in three stages, needing metals and rare materials (the last stage an Ancient Blueprint). A finished wonder gives a permanent bonus.</p>
      <p>Grandeur costs upkeep: each finished wonder, and each City building level above 3, takes wealth every hour. If the treasury runs dry, wonders lie dormant and happiness drops until wealth returns.</p>`,
      open: [['Festivals', link('KWTown.open', 'festival')], ['Wonders', link('KWTown.open', 'wonders')]] },
    { id: 'clans', icon: 'clan', title: 'Clans', body: `
      <p>Build a <b>Guild Hall</b> (a Town building) to found or join a clan. Clans share a hall, a forum and chat, take on clan quests together and earn prestige for the clan rankings.</p>
      <p>Members can give wealth to the clan <b>treasury</b> (up to 2,000 a day, earning prestige). Officers and above spend it on week-long <b>boons</b> for everyone: more food, faster crafting, quicker research, lower Market fees, or an Iron Wall against raids. Clan land pays the treasury every day, and members' outposts on it work harder and are harder to raid.</p>
      <p>Each week brings three clan <b>goals</b>: quests, battles, crafting, gifts, raids repelled. Meeting one pays prestige and treasury; a clan also earns <b>honors</b> for goals, land, levels and Wonders, shown on its profile.</p>`,
      open: [['Clan', link('openClanPanel')]] },
    { id: 'quests', icon: 'quests', title: 'Quests and the Watchtower', body: `
      <p>The tavern's <b>notice board</b> (The Road, then Quests) shows a fresh set of quests every day (it turns over at midnight UTC). Some quests only appear at night or under a full moon, so take them while you can.</p>
      <p>A solo quest can be <b>abandoned</b> while it's under way, as long as no battle has started; the citizen comes home empty-handed.</p>
      <p>A <b>Watchtower</b> (Village) gives Guards and Archers a post: each one on watch cheers the town (+1 happiness, up to +5) and adds to its defence.</p>`,
      open: [['Notice board', link('openNoticeboard')]] },
    { id: 'battles', icon: 'battles', title: 'Battles', body: `
      <p>Quests can lead to a fight. The creatures you meet belong to the land (marsh things in the marsh, ogres in the hills) and some only come out at night. Many have tricks: poison, stuns, shrieks that weaken, healers that patch up their kin.</p>
      <p>A fight is played on a small <b>board</b>: each of your citizens walks and acts, in either order, and may walk on afterwards with whatever steps they have left; then they choose which way to face. Before the first turn you <b>place your party</b> anywhere on your own two rows. A blow from the side lands harder and one from behind harder still, and high ground helps: a shot does more for every level it is loosed from above its target. The <b>ground</b> matters too: mire, shallows and deep snow take two steps to walk into, and standing beside a tree or a rock gives cover from shots that come from its side. The board follows the <b>season</b>: in winter water is ice and can be walked, in spring a stream keeps only one ford, and in autumn a citizen who stands still on fallen leaves is hidden from afar. Every land has its own kind of field (the plains are flat, a forest is thick with trees, mountains tower), and a dungeon's <b>boss</b> is fought in its lair, where it has a <b>trick</b>: the placing screen says what it is. Win and what the foes carried goes straight into your stores, and your fighters gain experience in their class.</p>
      <p>Some rooms are <b>events</b> (${kwi('ask')}): a situation and two or three ways to answer it. Some answers are certain; some are a <b>try</b>, where one of the party tries it and the chance is shown before you choose (the right career makes it far likelier, a good stat a little); a few are plain gambles. A miss always costs something, but nothing in an event takes the last of anyone's health. Events can leave a <b>blessing</b> or a <b>curse</b> that lasts the run, and elites, some treasure rooms and some events give a <b>keepsake</b>: each changes how every fight starts, or the road between them. What the party carries is shown under the path.</p>
      <p>At the door the party draws an <b>omen</b>: one of three cards, face down, a blessing or a curse for as long as it is inside. Citizens who are <b>partners, kin or close friends</b> are bound: with each other in the party they have a little more health, and standing side by side in a fight each takes a tenth less from every hit. At a rest the party can rest in full, or rest a little while <b>two of them talk</b> about a topic you pick, as in the town: if they get along their bond grows, and twice as fast as at home.</p>
      <p>A party can take <b>supplies</b> from your stores: two for each citizen, chosen on the dungeon's card before they set out. A carpenter makes them all at the workshop: <b>bandages</b> (heal one citizen a third, and stand a fallen one up), <b>field rations</b> (everyone heals a tenth), <b>torches</b> (light a dark lair), <b>rope</b> (the first try in an event that misses costs nothing) and <b>tonic</b> (one citizen strikes a fifth harder for a fight). Use them from the path between rooms for nothing, or in a fight from the Pack tab, where it takes that citizen's action. What is not used comes home; a party that is beaten loses it.</p>
      <p>Each citizen fights with the <b>abilities</b> of their class, grouped in a school: <b>Arms</b> for a Guard, <b>Archery</b>, <b>Wild magic</b> for a Wizard, <b>Hearth magic</b> for a Hearthkeeper. They learn more as their class level rises and bring <b>all of it</b> to a battle; anyone else fights as a villager. A citizen who has <b>changed career</b> also brings up to five abilities from the old one, their <b>second school</b>, at three-quarters strength: choose them on the citizen's <b>Abilities</b> tab. An ability a citizen has used about 25 times in battle is <b>mastered</b> (${kwi('spark')}): a fifth stronger in their hands, for good. In a battle the bar under the board shows each of them as a picture: point at one, or tab to it, to read what it does. Everyone also has an <b>Attack</b>, first in the bar: a Guard's blow and an Archer's shot hit well, while a Wizard or Hearthkeeper can only manage a feeble knock. What they <b>carry</b> matters too: a longbow reaches further, a hammer hits harder and slows its wielder, a polearm strikes two tiles away, a dagger doubles a blow from behind, a staff strengthens Wild magic, an ember lantern strengthens Hearth magic, a shield strengthens a block. A hammer, a polearm, a bow and a staff take two hands, so no shield goes with them. The Abilities tab lists what each kind does. A Guard or Archer can <b>study</b> at the Watchtower, a Wizard at the Wizard's Tower and a Hearthkeeper at the Hearth Shrine: extra abilities, and <b>passives</b> such as Brace, Counter and Sure-footed, each for a few hours and a fee. A citizen carries one passive at a time. A child who <b>comes of age</b> is taught one ability by a parent, their family's <b>signature</b> (${kwi('crest')}): theirs for life, whatever work they take up, and handed on in their turn. An <b>Allied village</b> will teach one of your citizens its <b>lore</b> (${kwi('home')}), an ability no class has, for a fee, once a week. The Library's <b>Battlecraft</b> research helps the whole town in battle: further shots, one more use of healing, stronger wards, a harder Attack. You can also leave a quest's fight to be decided for you when you send the party.</p>`,
      open: [['Battles', link('openBattlesModal')]] },
    { id: 'dungeons', icon: 'skull', title: 'Dungeons', body: `
      <p>Dungeons open on the land around every town: a ${kwi('skull')} on the map, ringed in the colour of its <b>skull</b>. Green is for villagers, yellow for novices, orange and red for trained fighters, purple for veterans. Your town's news tells you when word of one arrives, and <b>The Land → Dungeons</b> lists the ones you know.</p>
      <p>Click the skull's tile and send a <b>party of up to four</b> (a dungeon is written for four, so fewer is harder). They <b>walk there</b>, half a minute a tile, and you can call them back on the road. Inside, they walk a path of rooms: fights on the board, a fire to rest by, treasure, and a boss at the end. Wounds carry from one fight to the next, and what they find is carried, not kept, until they come out.</p>
      <p>A run ends one of four ways. <b>Clear it</b> and everything comes home. <b>Turn back</b> between fights and they keep what they have found. <b>Flee</b> a fight and they drop half. <b>Lose</b> a fight and it is all lost. Anyone who went down may come home injured. The party then <b>walks home</b>, and what it carries reaches your stores when it arrives.</p>
      <p>Each dungeon stays for <b>three days</b> and your town goes in <b>once</b>, however it ends. Every town nearby sees the same dungeon. The <b>first town to clear it</b> takes a trophy from its boss home (and a little wealth): it hangs in your <b>trophy hall</b>, at the foot of The Land → Dungeons. There is one trophy for each boss at each skull. Other towns see how many you have, and <b>Rankings → Dungeon Trophies</b> lists who has the most.</p>
      <p><b>Chests.</b> Every boss leaves a gilded chest, every elite an iron-bound one, and a treasure room now and then a wooden one. Each holds one piece of gear: the harder the dungeon and the better the chest, the rarer it is likely to be, and the purple and orange pieces are hard to come by even at the top. Tap a chest to open it. What it holds was settled when it was found, so nothing changes if you open it later. <b>The Road → Dungeons → What chests hold</b> shows the odds.</p>
      <p><b>Choosing a party.</b> Search by name, show one class or only the fighters, and order by level or name. Press a citizen's <b>${kwi('star-o')}</b> to star them: starred citizens are always listed first, wherever citizens are picked.</p>
      <p><b>On the road home.</b> A party walking home with what it found sometimes meets someone on the way: brigands at a bridge, a lost traveller, a storm, wolves, an overturned cart. The party <b>stops and waits for you</b>. Each choice says what it can bring or cost, with its odds; some lead to a fight on the board. At worst a share of the wealth they carry is lost, never more than half. Left for a day, they take the cautious way and walk on.</p>
      <p><b>New to dungeons?</b> The tavern's board begins with <b>a first lesson</b>, The Cellar Under the Hill: five rooms that each teach one thing (walking and striking, sides and high ground, resting, chests, abilities and Defend). It is safe: nobody who falls there is hurt, and a party driven out can go straight back.</p>
      <p><b>Bosses.</b> Every boss has a <b>trick</b>, told before the first turn, and a <b>second form</b>: at half health it shakes off what ails it, its trick sharpens and it uses something it kept back. A boss is also <b>hard to hold</b>: a stun or a shove works once, then not again until it has taken two turns. Each boss has two <b>pieces of its own</b>, a worn one and its weapon, that only its gilded chest gives, more often the harder the dungeon; <b>What chests hold</b> lists them and which your town has won.</p>
      <p><b>The field.</b> Every fight out of doors has a <b>landmark</b> (a camp, standing stones, a ruined tower, a pond, a bridge) and sometimes <b>weather</b>: rain weakens far shots, fog and night shorten how far anyone can aim (a light or a fire mends the night). <b>Brambles</b> scratch whoever ends a turn in them; a unit <b>shoved into a fire</b> burns; <b>rapids</b> carry you a tile downstream. A <b>crate</b> or a <b>barrel</b> can be aimed at: a barrel bursts on everyone beside it. The icons under the board before the first turn say what this field has: hover over one, or tap it.</p>
      <p><b>Block and the other defences.</b> Block is the blue bar over the health bar: it soaks hits until it is used up, and what is left is halved each turn. A <b>ward</b> takes a share off every hit for a few turns, a <b>dodge</b> makes the next hit miss, a Guard's <b>Cover</b> takes a friend's hits for a turn and his <b>Oath</b> shares half of them, and a Hearthkeeper's warmth mends over three turns.</p>
      <p><b>The tavern's board</b> has dungeons of its own, under <b>The Road → Dungeons</b>. Two <b>contracts</b> a day, an easier and a harder one: each says how far off it is and what a clear pays on top of what the party finds, and your town has one go at each. <b>The Lantern Road</b> is a story in three chapters: clear one and the next opens; a chapter that goes badly is on the board again the next day. And once a day you can buy a round and hear a <b>rumour</b> of a dungeon further off than word usually travels, which your party may then walk to.</p>`,
      open: [['Dungeons on the map', link('KWDungeon.listOpen')], ['Dungeons at the tavern', link('KWDungeon.questsOpen')]] },
    { id: 'raids', icon: 'fire', title: 'Villages, trust and raids', body: `
      <p>Trust with a village fades if you never write: after a week without a gift, trade, envoy, quest or tribute it drops a point a day, but never below the band under the best you reached (an old ally can cool to Friendly, no further). The village panel warns you first.</p>
      <p>An <b>Allied</b> village sends a small daily tribute, teaches one of your citizens its lore (an ability no class has), and its militia helps guard your outposts within 4 tiles.</p>
      <p>The <b>Withered</b> sometimes raid towns whose outposts come within 6 tiles of their land. They never raid Camps or brand-new players, and never twice within two days. A red <b>countdown</b> appears in the top bar and a red trail on the map shows where they'll strike; tap the timer for your defences.</p>
      <p><b>Defend</b> with <b>Walls</b> around your town and a <b>fort</b> at each outpost (Palisade, Stockade, Stone Tower; research in the Building path unlocks them), manned by Guards and Archers. Allied militia, clan boons and clanmates' forts on shared clan land add to it.</p>
      <p>An undefended spot loses <b>15% of each resource</b> (at most 2,000 of each), and an outpost sits idle for 12 hours. The closer your defence comes to their strength, the less they take; strong enough, and they take nothing. Anyone at a raided spot is hurt and sent home.</p>
      <p>Raids set out from <b>Withered camps</b> near their villages (${kwi('tent')}${kwi('skull')} on the map). Burn one with a party of up to four and every town within 6 tiles gets 3 days of peace. When raiders are coming you can also <b>sally out</b> to meet them in battle: win and the raid is broken; lose and they come on angrier. Clanmates can answer a <b>call to arms</b> and send Guards and Archers to hold a spot on clan land.</p>
      <p>You can also pay the Withered <b>tribute</b> for 24 hours of peace. It costs more each time you pay within three days, and double to turn back raiders already on their way.</p>` },
    { id: 'tavern', icon: 'tankard', title: 'Tavern games', body: `
      <p>Play <b>Briarwood Court</b> or <b>Squirrel's Stash</b> at the Tavern (press it on Home and choose Enter), alone against the house's courtiers or with other players.</p>
      <p>A win pays <b>4 wealth</b>, for up to 10 wins a day. Every win counts on the rankings.</p>`,
      open: [['Visit the tavern', link('visitTavern')]] },
    { id: 'safety', icon: 'flag', title: 'Letters, chat and reporting', body: `
      <p>Send letters from <b>Messages</b> (the menu under your name), or from another player's profile. Chat lives in the realm channels and your clan hall: The Clan, then Chat.</p>
      <p>If someone is abusive, <b>report</b> it: open the letter and press Report, or use Report on a chat message. Moderators see a copy and can remove it and mute the sender. Reports are private.</p>
      <p>You can also <b>block</b> a player so they can't send you letters.</p>
      <p>Found a bug? Tell us with <b>Feedback</b>.</p>`,
      open: [['Letters', link('KWMail.open')], ['Feedback', link('openFeedback')]] },
  ];

  const ico = n => (global.KWIcon ? global.KWIcon.html(n) : '');   // a drawn icon by name (js/icons.js)
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const topicOf = id => TOPICS.find(t => t.id === id) || null;
  const plain = h => String(h).replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
  let text = null;   // each topic's words, lower case, for the search
  // The topics a search finds, best first: the words in the title, then in the text. Pure.
  function match(q) {
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return TOPICS.map(t => t.id);
    if (!text) text = new Map(TOPICS.map(t => [t.id, { title: t.title.toLowerCase(), body: plain(t.body).toLowerCase() }]));
    const hit = TOPICS.map((t, i) => { const x = text.get(t.id); return { id: t.id, i, inTitle: words.every(w => x.title.includes(w)), any: words.every(w => x.title.includes(w) || x.body.includes(w)) }; }).filter(x => x.any);
    return hit.sort((a, b) => (b.inTitle - a.inTitle) || (a.i - b.i)).map(x => x.id);
  }

  function resolve(name) {
    return String(name).split('.').reduce((o, k) => (o ? o[k] : undefined), global);
  }
  const available = fnName => typeof resolve(fnName) === 'function';

  // The list of topics. `cur`: the one being read.
  function navHtml(cur) {
    return `<nav class="kwhelp-nav" aria-label="Help topics">
      <input type="search" class="kwhelp-find" placeholder="Search help" aria-label="Search help" autocomplete="off">
      <ul class="kwhelp-list">${TOPICS.map(t => `<li data-topic="${t.id}"><button type="button" class="kwhelp-item${t.id === cur ? ' is-on' : ''}" data-action="topic" data-topic="${t.id}"${t.id === cur ? ' aria-current="true"' : ''}><span class="kwhelp-ico" aria-hidden="true">${ico(t.icon)}</span><span class="kwhelp-name">${esc(t.title)}</span></button></li>`).join('')}</ul>
      <p class="kwhelp-none" hidden>Nothing matches. Try another word.</p>
      ${global.KWGuide ? `<div class="kwhelp-tour"><button type="button" class="kw-btn" data-action="tour">Take the tour again</button><span class="kwhelp-tour-note">${global.KWGuide.view && global.KWGuide.view.elder ? esc(global.KWGuide.view.elder.name) + ' walks you through Home once more.' : 'The elder walks you through Home once more.'}</span></div>` : ''}
    </nav>`;
  }
  // One topic, to read: its words, the screens it can open, and the topics either side.
  function topicHtml(id) {
    const t = topicOf(id) || TOPICS[0], i = TOPICS.indexOf(t), prev = TOPICS[i - 1], next = TOPICS[i + 1];
    const opens = (t.open || []).filter(([, to]) => available(to.split('|')[0]));
    return `<article class="kwhelp-page" aria-labelledby="kwhelp-h" tabindex="-1">
      <button type="button" class="kwhelp-back" data-action="list">‹ All topics</button>
      <h3 class="kwhelp-h" id="kwhelp-h"><span class="kwhelp-ico" aria-hidden="true">${ico(t.icon)}</span>${esc(t.title)}</h3>
      <div class="kwhelp-body">${t.body}</div>
      ${opens.length ? `<div class="kwhelp-open">${opens.map(([label, to]) => `<button type="button" class="kw-btn" data-action="go" data-go="${esc(to)}">${label}</button>`).join('')}</div>` : ''}
      <div class="kwhelp-step">
        ${prev ? `<button type="button" class="kwhelp-next" data-action="topic" data-topic="${prev.id}"><span>‹ Before</span><b>${esc(prev.title)}</b></button>` : '<span></span>'}
        ${next ? `<button type="button" class="kwhelp-next is-next" data-action="topic" data-topic="${next.id}"><span>Next ›</span><b>${esc(next.title)}</b></button>` : ''}
      </div>
    </article>`;
  }
  // `st`: { topic, view: 'list' | 'topic' }. The view only matters on a phone, where one of the two shows.
  function html(st = {}) {
    const cur = topicOf(st.topic) ? st.topic : TOPICS[0].id;
    return `<div class="kwhelp" data-view="${st.view === 'list' ? 'list' : 'topic'}">${navHtml(cur)}${topicHtml(cur)}</div>`;
  }

  // Close Help, then open the screen a topic points to.
  function go(name, ...args) {
    const fn = resolve(name);
    if (typeof fn !== 'function') return;
    close();
    const owner = name.includes('.') ? resolve(name.split('.').slice(0, -1).join('.')) : global;
    fn.apply(owner, args);
  }
  function close() { if (global.KWWindow) global.KWWindow.close('help'); }

  // The search box narrows the list as the player types (the list is not drawn again, so the box keeps its place).
  function wire(body, st, w) {
    const box = body.querySelector('.kwhelp-find'), none = body.querySelector('.kwhelp-none');
    if (!box || !box.addEventListener) return;
    const show = () => {
      const ids = match(box.value), list = body.querySelector('.kwhelp-list');
      st.q = box.value;
      const rows = new Map([...list.children].map(li => [li.getAttribute('data-topic'), li]));
      ids.forEach(id => { const li = rows.get(id); if (li) { li.hidden = false; list.appendChild(li); } });
      rows.forEach((li, id) => { if (!ids.includes(id)) li.hidden = true; });
      none.hidden = ids.length > 0;
      return ids;
    };
    box.value = st.q || '';
    if (box.value) show();
    box.addEventListener('input', show);
    box.addEventListener('keydown', e => { if (e.key === 'Enter') { const ids = show(); if (ids[0]) { st.topic = ids[0]; st.view = 'topic'; w.refresh(); focusPage(w); } } });
  }
  function focusPage(w) {
    const pg = w.body && w.body.querySelector('.kwhelp-page');
    if (!pg) return;
    pg.scrollTop = 0;
    try { pg.focus({ preventScroll: true }); } catch (_) { /* old browser */ }
  }

  // `topic`: open on that one (the "?" on a screen). With none: the first topic, and on a phone the list.
  function open(topic) {
    if (!global.KWWindow) return null;
    const known = !!topicOf(topic);
    const was = global.KWWindow.get('help');
    if (was) { if (known) { was.state.topic = topic; was.state.view = 'topic'; } was.focus(); was.refresh(); if (known) focusPage(was); return was; }
    return global.KWWindow.open({
      id: 'help', title: 'Help', subtitle: 'How things work in Kindlewood', icon: 'help', size: 'L',
      state: { topic: known ? topic : TOPICS[0].id, view: known ? 'topic' : 'list', q: '' },
      render(body, st, w) { body.classList.add('kwhelp-wrap'); body.innerHTML = html(st); wire(body, st, w); },
      actions: {
        topic(el, e, w) { w.state.topic = el.getAttribute('data-topic'); w.state.view = 'topic'; w.refresh(); focusPage(w); },
        list(el, e, w) { w.state.view = 'list'; w.refresh(); },
        go(el) { const [fn, ...args] = String(el.getAttribute('data-go') || '').split('|'); go(fn, ...args); },
        tour() { replayTour(); },
      },
    });
  }

  // The guide's tour again (js/guide.js): Help closes, Home opens, and the elder starts over.
  function replayTour() {
    close();
    if (global.KWPlaces && global.KWPlaces.go) global.KWPlaces.go('home');
    if (global.KWGuide && global.KWGuide.replay) global.KWGuide.replay();
  }

  global.KWHelp = { open, close, go, replayTour, TOPICS, html, match };
})(typeof window !== 'undefined' ? window : this);
