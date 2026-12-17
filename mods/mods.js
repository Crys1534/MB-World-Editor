// =====================================================================
// 🧩 MODS (4.1 - Mods Update): la lista de mods, instalar / quitar, Pausa > Mods y lo que se ve desde afuera (window.mbwPlay.mods)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        FPS, S, W, bd, bpBrowsing, bpPlaceCancel, chestPartner, fuelOf, hud, hurtMob, isAdminMe, isVill, isWither, lockBtnHide, lockPopClose, moreFuelTable,
        mpSend, myNameNet, pickBlock, roomHost, scanPickClose, scanPickOpen, scanSet, shopBuy, shopCancel, shopClose, shopCollect, shopOpen, shopSell,
        shopTable, thirstVal, tickReplant, tr, vBreedTick, vNet, vThink, vTrade, vWinClose, vWinOpen, witherArmored, witherCheck, zoneShopClose, zoneShopOpen,
        zoneTable
    } = K;

    // ================================================================== 🧩 MODS (4.1 - Mods Update)
    //  El anfitrión del mapa / servidor (o tú, si juegas solo) instala o quita mods en Pausa > Server settings > Mods (o Pausa > Mods).
    //  Se guardan en el mundo (mbweMods: { id: true }) y en multijugador valen para todos los jugadores.
    // 📁 la carpeta de cada mod (mods/<carpeta>/) y cuántas fotos de ejemplo trae (screenshot-1.png, screenshot-2.png...)
    const MOD_DIRS = { treecap: 'Tree Capitator', privchest: 'Privated Chest', myzone: 'My Zone', orange: "Annoying Orangen't", swim: "Let's Swimm", morefuel: 'More Fuel', dmgnum: 'Damage Numbers',
        dblchest: 'Double Chests', thirst: 'Thirst', replant: 'Replant', orescan: 'Ore Scanner', buildthis: 'Build This', healthbars: 'Health Bars', npcs: 'NPCs', doublejump: 'Double Jump', shop: 'Shop',
        villagers: 'Villagers', megamanx: 'MegaMan X', wither: 'Wither', backgrounds: 'Backgrounds', betterf3: 'Better F3', bettermobs: 'Better Mobs', mcmobs: 'MC Mobs', books: 'Book and Quill' };
    const MOD_SHOTS = { treecap: 1, privchest: 1, myzone: 1, orange: 1, swim: 1, morefuel: 1, dmgnum: 1, dblchest: 1, thirst: 1, replant: 1, orescan: 1, buildthis: 1, healthbars: 1, npcs: 1, doublejump: 1, shop: 1, villagers: 2, megamanx: 2, wither: 1, backgrounds: 1, betterf3: 1, bettermobs: 2, mcmobs: 1 , books: 1 };   // 🖼 fotos de ejemplo: mods/<carpeta>/screenshot-N.png
    const MODS = [
        { id: 'treecap', icon: ['IronAxe'], name: ['mod_treecap', 'Tree Capitator'], desc: ['mod_treecap_d', 'Break one log of a natural tree and the whole trunk falls by itself. Wood in your buildings is never cut down.'] },
        { id: 'privchest', icon: ['chest'], name: ['mod_privchest', 'Privated Chest'], desc: ['mod_privchest_d', 'Protect chests, furnaces, crafting tables and more with a sign: only you can open them.'] },
        { id: 'myzone', icon: ['b'], name: ['mod_myzone', 'My Zone'], desc: ['mod_myzone_d', 'A shop to buy protection blocks with XP levels (5x5, 10x10, 20x20). Nobody else can break or place blocks in your zone.'] },
        { id: 'orange', icon: ['or'], name: ['mod_orange', 'Annoying Orangen\'t'], desc: ['mod_orange_d', 'Your health and hunger bars show exactly how much the food in your hand restores. Golden apples work like in Minecraft, and you can craft the Enchanted Golden Apple (8 gold blocks + 1 apple).'] },
        { id: 'swim', icon: ['fi'], name: ['mod_swim', 'Let\'s Swimm'], desc: ['mod_swim_d', 'Swim lying face down and faster in the water. Your air runs out twice as fast.'] },
        { id: 'morefuel', icon: ['cl'], name: ['mod_morefuel', 'More Fuel'], desc: ['mod_morefuel_d', 'Everything made only of wood, sticks or bamboo burns in the furnace.'] },
        { id: 'dmgnum', icon: ['IronSword'], name: ['mod_dmgnum', 'Damage Numbers'], desc: ['mod_dmgnum_d', 'Every hit shows a floating number with the damage it did, over mobs and players.'] },
        { id: 'dblchest', icon: ['chest'], name: ['mod_dblchest', 'Double Chests'], desc: ['mod_dblchest_d', 'Two chests side by side become one large chest with 54 slots.'] },
        { id: 'thirst', icon: ['potion', { type: 'water' }], name: ['mod_thirst', 'Thirst'], desc: ['mod_thirst_d', 'A thirst bar: drink water bottles, juices, milk or soup, or click water with an empty hand. If it runs out you get hurt.'] },
        { id: 'replant', icon: ['seed'], name: ['mod_replant', 'Replant'], desc: ['mod_replant_d', 'When you harvest a ripe crop, a second later one of the seeds it dropped plants itself again.'] },
        { id: 'orescan', icon: ['compass'], name: ['mod_orescan', 'Ore Scanner'], desc: ['mod_orescan_d', 'Choose the ore you are looking for and the ones near you glow, even through walls and in the dark.'] },
        { id: 'buildthis', icon: ['craft'], name: ['mod_buildthis', 'Build This'], desc: ['mod_buildthis_d', 'Choose a structure in the Structures Browser and place it as a gray ghost blueprint. Stand inside it and right-click with the materials to build it block by block.'] },
        { id: 'healthbars', icon: ['potion', { type: 'healing' }], name: ['mod_healthbars', 'Health Bars'], desc: ['mod_healthbars_d', 'Point at a mob or a player to see their health (and a player\'s hunger). The ones you hit show it for 3 seconds. Without this mod, no bars are shown.'] },
        { id: 'npcs', icon: ['DiamondSword'], name: ['mod_npcs', 'NPCs'], desc: ['mod_npcs_d', 'Fake players that make the server feel alive: random names, skins, armor and items. They show up near online players, walk around, pick up items and come back after dying. They eat, chop, mine, use chests and furnaces, and earn achievements. Only the host can open their inventory.'] },
        { id: 'doublejump', icon: ['feather'], name: ['mod_doublejump', 'Double Jump'], desc: ['mod_doublejump_d', 'Jump again in the air: press jump a second time while you are jumping or falling. One extra jump each time before you land.'] },
        { id: 'shop', icon: ['gi'], name: ['mod_shop', 'Shop'], desc: ['mod_shop_d', 'Players put items from their inventory on sale and the price is another item: a trade! What buyers pay waits for the seller to collect it.'] },
        { id: 'villagers', icon: ['topaz'], name: ['mod_villagers', 'Villagers'], desc: ['mod_villagers_d', 'Villagers that get a job from a nearby job block and trade with you for topaz. They level up, have babies if there are beds, and zombies can infect them. Iron Golems protect the villages (or build one: 4 iron blocks in a T and a pumpkin).'] },
        { id: 'megamanx', icon: ['bow'], name: ['mod_megamanx', 'MegaMan X'], desc: ['mod_megamanx_d', 'X (skin 21575) and Zero (skin 40150) from Mega Man X. Put them in the world from the Mob Browser (MegaMan X tab) or with /summon x and /summon zero: they fight the hostile mobs and climb walls. Or play as one of them (Pause > Play as): X shoots energy with 3 charge levels, Zero slashes with his green saber and can charge it. Arrows walk, X jumps (wall kick against a wall), Z dashes, C attacks (hold to charge).'] },
        { id: 'wither', icon: ['ssd'], name: ['mod_wither', 'Wither'], desc: ['mod_wither_d', 'The Wither boss from Minecraft. Build a T of 4 soul sand and put 3 mob heads on top: it charges up, explodes and flies after everything that is not undead, shooting wither skulls. Below half health it gets armor (arrows bounce off). Drops an Ender Gem and lots of experience.'] },
        { id: 'backgrounds', icon: ['bdr'], name: ['mod_backgrounds', 'Backgrounds'], desc: ['mod_backgrounds_d', 'A background layer behind the blocks: put any block there (it looks 33% darker, except the Backdrop blocks). Switch layers with the button next to the hotbar (or B). It is not saved in the world file (the original game never sees it): only this editor shows it.'] },
        { id: 'betterf3', icon: ['clock'], name: ['mod_betterf3', 'Better F3'], desc: ['mod_betterf3_d', 'Press F3 while playing to see the debug screen: version, FPS, coordinates, speed, state, the blocks around you, what you hold, the day, the seed, every entity and the world size.'] },
        { id: 'bettermobs', icon: ['rf'], name: ['mod_bettermobs', 'Better Mobs'], desc: ['mod_bettermobs_d', 'Smarter monsters: zombies lunge, grab you and bite (press left-right quickly to push them away), spiders make long jumps and stick to you until you hit them, endermen can throw you up into the air, and creepers sometimes make a huge explosion (with pixel art effects).'] },
        { id: 'mcmobs', icon: ['egg'], name: ['mod_mcmobs', 'MC Mobs'], desc: ['mod_mcmobs_d', 'Minecraft mobs: witch, chicken jockey, drowned, piglin (barter with gold), silverfish, cat (tame it with fish) and ocelot. They act like in Minecraft and spawn on their own. Also includes everything from the Villagers and Wither mods.'] },
        { id: 'books', icon: ['book', { type: 'quill' }], name: ['mod_books', 'Book and Quill'], desc: ['mod_books_d', 'Craft a Book and Quill (book + ink sac + feather) and write up to 50 pages. Sign it with a title and anyone can read it: drop it, lend it or keep it in a chest.'] },
    ];
    const MOD_IDS = {}; MODS.forEach(function (m) { MOD_IDS[m.id] = 1; });
    function cleanMods(m) { const o = {}; if (m && typeof m === 'object') Object.keys(m).forEach(function (k) { if (MOD_IDS[k] && m[k]) o[k] = true; }); return o; }
    function modTable() {
        const w = W(); if (!w) return {};
        if (!w.mbweMods || typeof w.mbweMods !== 'object') {
            w.mbweMods = {};
            // (mundos de antes: si ya había cofres protegidos, el mod de cofres privados queda instalado)
            const L = w.mbweLocks; if (L && typeof L === 'object' && Object.keys(L).length) w.mbweMods.privchest = true;
        }
        return w.mbweMods;
    }
    function modOn(id) { return !!modTable()[id]; }
    function modBoss() { return !S.mp || roomHost() || isAdminMe(); }       // (👑 solo el anfitrión del mapa / servidor)
    function modsChanged() {
        hud.dirty = true;
        if (!modOn('privchest')) { lockBtnHide(); lockPopClose(); }
        if (!modOn('myzone')) zoneShopClose();
        if (!modOn('swim')) S.swimming = false;
        if (!modOn('orescan')) { S.scan = null; S.scanHits = null; scanPickClose(); }
        if (!modOn('replant')) S.replant = null;
        if (!modOn('villagers')) vWinClose();
        if (!modOn('shop') && S.shop) shopClose();
        if (!modOn('buildthis')) { bpPlaceCancel(); if (bpBrowsing() && typeof window.closeModal === 'function') window.closeModal('structures-modal'); }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    function setMod(id, on) {
        if (!MOD_IDS[id] || !modBoss()) return false;
        const T = modTable();
        if (on) T[id] = true; else delete T[id];
        if (S.mp) mpSend({ tipo: 'juego_mods', m: cleanMods(T) });
        modsChanged();
        const m = MODS.filter(function (q) { return q.id === id; })[0];
        if (m && S.mp) mpSend({ tipo: 'juego_sys', autor: myNameNet(), k: 'say', t: (on ? '🧩 ' + tr('mod_installed_msg', 'Mod installed: {name}') : '🧩 ' + tr('mod_removed_msg', 'Mod uninstalled: {name}')).replace('{name}', tr(m.name[0], m.name[1])) });
        return true;
    }

    window.mbwPlay.mods = {
        list: function () { return MODS.map(function (m) { const dir = MOD_DIRS[m.id] || m.id, n = MOD_SHOTS[m.id] || 0, shots = []; for (let i = 1; i <= n; i++) shots.push('mods/' + encodeURIComponent(dir) + '/screenshot-' + i + '.png'); return { id: m.id, icon: m.icon, name: tr(m.name[0], m.name[1]), desc: tr(m.desc[0], m.desc[1]), on: modOn(m.id), dir: dir, shots: shots }; }); },
        on: modOn, set: setMod, canEdit: modBoss,
        zoneShop: zoneShopOpen, zones: function () { return JSON.parse(JSON.stringify(zoneTable())); }, fuelOf: fuelOf,
        scanPick: scanPickOpen, scan: function (id) { if (id !== undefined) scanSet(id); return { ore: S.scan, hits: (S.scanHits || []).map(function (h) { return [h[0], h[1]]; }) }; },
        thirst: function (v) { if (v != null) { W().mbweThirst = Number(v); hud.dirty = true; } return thirstVal(); }, dmgNums: function () { return MI.DN.list.map(function (d) { return d.n; }); },
        hbDrawn: function () { return (S.hbDrawn || []).slice(); }, pickBlock: function () { return pickBlock(); },
        shop: { open: shopOpen, close: shopClose, sell: function (a, b, c) { return shopSell(a, b, c); }, buy: function (id) { return shopBuy(id); }, cancel: function (id) { return shopCancel(id); }, collect: function () { return shopCollect(); }, table: function () { return shopTable(); } },
        partner: chestPartner, villTrade: vTrade, villOpen: vWinOpen, villThink: function (id) { const m = mbwom.mobs[id]; if (isVill(m)) vThink(id, m); }, villBreed: function () { const t = S.tick; S.tick = FPS * 20 + 7 - (FPS * 20) * 0; try { vBreedTick(); } finally { S.tick = t; } }, replantTick: function () { S.replant && S.replant.forEach(function (r) { r.at = 0; }); tickReplant(); }
    };
    window.mbwPlay.villNet = vNet;                                    // 🎮 (scripts/mp-play.js: juego_vill)
    window.mbwPlay.wither = { check: witherCheck, is: isWither, armored: witherArmored, hp: MI.WTH_HP, spawnTicks: MI.WTH_SPAWN, hurt: function (id, n, cause, by) { hurtMob(id, n, cause, by); } };   // 💀 (lo usan las pruebas)
    window.mbwPlay.extraFuel = function (id) { return !!(S.playing && modOn('morefuel') && !bd(String(id), 'fuel') && moreFuelTable()[String(id)]); };

    K.def({
        cleanMods: cleanMods, modBoss: modBoss, modOn: modOn, modTable: modTable, modsChanged: modsChanged
    });
})();
