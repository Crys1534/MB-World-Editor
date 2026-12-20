// =====================================================================
// 🤖 NPCs (mod)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        D, FPS, FR, OPTS, PLAYER_ID, RP, S, W, addDrop, addPart, bd, blockSnd, cleanMods, colTop, crumbCol, effLv, empty, fg, flashMsg, fuelOf, hoverMob,
        isAdminMe, isEmpty, isGolem, isPl, isRemoteId, isVill, isWither, isZVill, lockAt, lockMeUid, maxHealth, maxStack, modBoss, modOn, modTable, mpFollow,
        mpHost, mpSend, myNameNet, netMark, plPos, reduceSelected, remoteOf, roomHost, sameExtras, say, setBlock, skinSheet, sndAt, solidAt, spawnMob, tmpOf,
        tr, vName, vWinOpen, zonesHere, zvCureStart
    } = K;

    // ------------------------------------------------------------------ 🤖 NPCs (mod)
    //  "Jugadores" de mentira para que el servidor se vea vivo. Por dentro son spawnskins (un mob) con sus datos en mbweNPC,
    //  pero jugando se dibujan como jugadores (su skin con animación, armadura, lo que traen en la mano y su nombre).
    //  · Nombre y skin al azar, únicos. Aparecen con armadura e items al azar (cosas que se consiguen jugando).
    //  · Solo aparecen cerca de jugadores conectados; si se quedan lejos de todos un rato, se van ("left the game").
    //  · Caminan, a veces se acercan a los jugadores, recogen lo que hay en el suelo, se ponen lo mejor que tienen y comen.
    //  · Al morir sueltan todo lo que traen y después de un rato vuelven (con otras cosas al azar).
    //  · Salen en la lista de jugadores como uno más; solo el anfitrión puede abrir su inventario (nadie ve que son NPCs).
    //  · No cuentan para el límite de jugadores; en la lista de servidores sí se suman a los que hay.
    //  Datos: mundo.mbweNpcCfg { n: cuántos, diff } · mundo.mbweNPCs { id: { n, sk, inv, armors, sel, fd, on, s, back, kills, deaths } }
    //         el mob: { type: 'spawnskin', skin, mbweNPC: { id } }
    const npcOn = () => modOn('npcs');
    const isNpc = (m) => !!(m && m.type === 'spawnskin' && m.mbweNPC && typeof m.mbweNPC === 'object' && m.mbweNPC.id);
    function npcCfg() {
        const c = (W() && W().mbweNpcCfg) || {}, n = c.n == null ? 3 : Number(c.n);
        return { n: Math.max(0, Math.min(10, isFinite(n) ? n | 0 : 3)), diff: /^(easy|normal|hard)$/.test(c.diff) ? c.diff : 'normal' };
    }
    function npcSetCfg(c) {
        if (!modBoss() || !c) return false;
        const cur = npcCfg();
        const nc = { n: c.n != null && isFinite(Number(c.n)) ? Math.max(0, Math.min(10, Number(c.n) | 0)) : cur.n, diff: /^(easy|normal|hard)$/.test(c.diff) ? c.diff : cur.diff };
        W().mbweNpcCfg = nc;
        if (S.mp) mpSend({ tipo: 'juego_mods', m: cleanMods(modTable()), npc: nc });
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        npcRoomCount();
        return true;
    }
    function npcRoster() { const w = W(); if (!w.mbweNPCs || typeof w.mbweNPCs !== 'object') w.mbweNPCs = {}; return w.mbweNPCs; }
    const npcRand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    const npcPick = (L) => L[Math.floor(Math.random() * L.length)];
    // 🏷 nombres al azar (como los de la gente de verdad), sin repetir con otros NPCs ni con jugadores
    const NPC_A = ['Shadow', 'Pixel', 'Dark', 'Epic', 'Blaze', 'Frost', 'Ender', 'Turbo', 'Lucky', 'Cyber', 'Crafty', 'Ninja', 'Storm', 'Toxic', 'Rocky', 'Lava', 'Iron', 'Night', 'Super', 'Mega', 'Silent', 'Golden', 'Crazy', 'Wild', 'Tiny', 'Sky', 'Red', 'Blue', 'Green', 'Diamond', 'Block', 'Cookie', 'Ghost', 'Rapid', 'Hyper', 'Cool', 'Happy', 'Angry', 'Sneaky', 'Fire'];
    const NPC_B = ['Wolf', 'Gamer', 'Miner', 'Slayer', 'Builder', 'Hunter', 'King', 'Craft', 'Fox', 'Dragon', 'Pro', 'Panda', 'Knight', 'Rider', 'Cat', 'Boss', 'Blade', 'Bear', 'Hawk', 'Shark', 'Tiger', 'Wizard', 'Player', 'Pickaxe', 'Sword', 'Bunny', 'Owl', 'Lion', 'Llama', 'Taco', 'Potato', 'Noodle', 'Penguin', 'Frog', 'Duck', 'Viking'];
    function npcTaken() {
        const t = {}, add = (n) => { if (n) t[String(n).toLowerCase()] = 1; };
        add(myNameNet());
        const R = npcRoster(); Object.keys(R).forEach(function (k) { add(R[k] && R[k].n); });
        const P = W().mbwePlayers || {}; Object.keys(P).forEach(function (k) { add(P[k] && P[k].name); });
        const N = window.mbwMpPlay; if (N && N.remotes) Object.keys(N.remotes).forEach(function (k) { add(N.remotes[k].name); });
        (window.roomPlayers || []).forEach(function (p) { add(p && (p.name || p.username)); });
        return t;
    }
    function npcName() {
        const taken = npcTaken();
        for (let i = 0; i < 60; i++) {
            const a = npcPick(NPC_A), b = npcPick(NPC_B), d = npcRand(1, 999), f = Math.random();
            let n = f < .28 ? a + b : f < .5 ? a + '_' + b + (d % 100) : f < .7 ? (a + b).toLowerCase() + d : f < .82 ? 'xX' + a + b + 'Xx' : f < .92 ? b + a + (d % 10) : a.toLowerCase() + '_' + b.toLowerCase();
            n = n.slice(0, 16);
            if (!taken[n.toLowerCase()]) return n;
        }
        return 'Player' + npcRand(1000, 99999);
    }
    // 🧑 skin al azar de Mine Blocks (si una no existe, se cambia por otra; nunca una de aldeano)
    function npcSkin() {
        const used = {}; const R = npcRoster(); Object.keys(R).forEach(function (k) { if (R[k] && R[k].sk) used[R[k].sk] = 1; });
        const vs = {}; Object.keys(MI.VSKIN).forEach(function (k) { vs[MI.VSKIN[k]] = 1; }); vs[MI.VSKIN_BABY] = 1;
        for (let i = 0; i < 30; i++) { const s = String(npcRand(1000, 76000)); if (!used[s] && !vs[s]) return s; }
        return String(npcRand(1000, 76000));
    }
    // 🎒 lo que traen: armadura e items al azar (todo se puede conseguir jugando: nada de bloques especiales)
    const NPC_TIER = [['Leather', 30], ['Gold', 15], ['Iron', 30], ['Diamond', 14]];
    const NPC_ARMP = ['Cap', 'Shirt', 'Pants', 'Shoes'];
    const NPC_WEAP = ['WoodenSword', 'StoneSword', 'StoneSword', 'IronSword', 'IronSword', 'GoldSword', 'DiamondSword', 'StoneAxe', 'IronAxe'];
    const NPC_TOOL = ['WoodenPickaxe', 'StonePickaxe', 'StonePickaxe', 'IronPickaxe', 'DiamondPickaxe', 'WoodenAxe', 'StoneAxe', 'IronAxe'];
    const NPC_FOOD = [['bread', 2, 10], ['cbeef', 2, 8], ['cpork', 2, 8], ['cchicken', 2, 8], ['ap', 1, 6], ['cookie', 4, 16], ['carrot', 3, 12]];
    const NPC_BLK = [['dt', 16, 64], ['cs', 16, 64], ['wp', 8, 48], ['wd', 4, 24], ['sd', 8, 32], ['r', 8, 32]];
    const NPC_MISC = [['th', 4, 24], ['cl', 2, 16], ['ii', 1, 8], ['gi', 1, 6], ['dm', 1, 3], ['arrow', 4, 24], ['bow', 1, 1], ['st', 4, 16], ['ladder', 2, 12], ['topaz', 1, 5], ['fiber', 2, 12], ['feather', 1, 8], ['bone', 1, 6], ['gs', 4, 16]];
    const npcIt = (id, n) => [id, Math.max(1, Math.min(maxStack(id), n | 0)), 0, {}];
    function npcKit() {
        const inv = []; for (let i = 0; i < 45; i++) inv.push(empty());
        const tier = () => { let r = Math.random() * 89; for (const t of NPC_TIER) { r -= t[1]; if (r <= 0) return t[0]; } return 'Iron'; };
        const armors = NPC_ARMP.map(function (p) { return Math.random() < .68 ? [tier() + p, 0, {}] : ['air', 0, {}]; });
        if (Math.random() < .9) inv[0] = npcIt(npcPick(NPC_WEAP), 1);
        if (Math.random() < .75) inv[1] = npcIt(npcPick(NPC_TOOL), 1);
        const fd = npcPick(NPC_FOOD); inv[2] = npcIt(fd[0], npcRand(fd[1], fd[2]));
        const bl = npcPick(NPC_BLK); inv[3] = npcIt(bl[0], npcRand(bl[1], bl[2]));
        if (Math.random() < .5) { const f2 = npcPick(NPC_FOOD); inv[4] = npcIt(f2[0], npcRand(f2[1], f2[2])); }
        const n = npcRand(2, 7);
        for (let i = 0; i < n; i++) { const q = npcPick(NPC_MISC); const slot = npcRand(9, 44); if (isEmpty(inv[slot])) inv[slot] = npcIt(q[0], npcRand(q[1], q[2])); }
        return { inv: inv, armors: armors };
    }
    function npcNew() {
        const k = npcKit();
        return { n: npcName(), sk: npcSkin(), inv: k.inv, armors: k.armors, sel: 0, fd: 20, on: 0, s: 1, back: 0, kills: 0, deaths: 0, born: Date.now() };
    }
    // ⚔ lo mejor que traen: el arma que más pega en la mano, la mejor armadura puesta
    const NPC_ARM_RANK = { Leather: 1, Gold: 2, Iron: 3, Diamond: 4, Dragon: 5 };
    const armRank = (id) => { const m = /^(Leather|Gold|Iron|Diamond|Dragon)(Cap|Shirt|Pants|Shoes)$/.exec(String(id || '')); return m ? NPC_ARM_RANK[m[1]] : 0; };
    const armPart = (id) => { const m = /(Cap|Shirt|Pants|Shoes)$/.exec(String(id || '')); return m ? NPC_ARMP.indexOf(m[1]) : -1; };
    const hitOf = (id) => { const h = bd(id, 'hitStrength'); return h == null ? 0 : Number(h) || 0; };
    function npcFood(id) { const fd = bd(id, 'food'); return fd && !MI.VNOFOOD[id] ? { f: (Number(fd.hunger) || 0) / 50, h: Number(fd.health) || 0 } : null; }
    function npcEquip(R, keepSel) {
        const inv = R.inv; let best = -1, bh = 0;
        for (let i = 0; i < 45; i++) { const it = inv[i]; if (isEmpty(it)) continue; const h = hitOf(it[0]); if (h > bh) { bh = h; best = i; } }
        if (best >= 9 && !keepSel) { const sw = inv[0]; inv[0] = inv[best]; inv[best] = sw; best = 0; }   // (a la hotbar)
        if (!keepSel) R.sel = best >= 0 ? best : (R.sel | 0);
        for (let i = 0; i < 45; i++) {                                    // (armadura mejor que la puesta: se la pone)
            const it = inv[i]; if (isEmpty(it)) continue;
            const p = armPart(it[0]); if (p < 0) continue;
            const cur = R.armors[p]; const cr = cur && cur[0] !== 'air' ? armRank(cur[0]) : 0;
            if (armRank(it[0]) > cr) { inv[i] = cr ? [cur[0], 1, cur[1] || 0, cur[2] || {}] : empty(); R.armors[p] = [it[0], it[2] || 0, it[3] || {}]; }
        }
    }
    // (del registro al mob: armadura, lo de la mano, cuánto pega)
    function npcSync(m) {
        const R = npcRoster()[m.mbweNPC.id]; if (!R) return;
        m.skin = R.sk;
        m.armor = R.armors.map(function (a) { return a && a[0] && a[0] !== 'air' ? [a[0], 1, a[1] || 0, a[2] || {}] : null; });
        const h = R.inv[R.sel | 0];
        m.handItems = [isEmpty(h) ? null : [h[0], 1, h[2] || 0, h[3] || {}], null];
        m.handDropChances = [0, 0]; m.armorDropChances = [0, 0, 0, 0]; m.defaultDrops = false; m.drops = [];
        m.attackDamage = Math.max(1, Math.round((hitOf(h && h[0]) || 1) * npcDiff().dmg));   // (⚔ con la dificultad de los NPCs)
        m.name = undefined;
        m.mbweNPC.n = R.n; m.mbweNPC.fd = R.fd;                           // (los demás jugadores no tienen la lista: su nombre va en el mob)
    }
    function npcGive(R, id, n, dmg, ex) {                                // (como addToInventory, pero en el suyo)
        const L = R.inv, max = maxStack(id); let left = n | 0;
        for (let i = 0; i < 45 && left > 0; i++) { const it = L[i]; if (!isEmpty(it) && it[0] === id && (Number(it[2]) || 0) === (Number(dmg) || 0) && sameExtras(it[3], ex) && it[1] < max) { const q = Math.min(left, max - it[1]); it[1] += q; left -= q; } }
        for (let i = 0; i < 45 && left > 0; i++) if (isEmpty(L[i])) { const q = Math.min(left, max); L[i] = [id, q, dmg || 0, JSON.parse(JSON.stringify(ex || {}))]; left -= q; }
        return left;
    }
    // 👥 jugadores de verdad (yo y los demás) en esta dimensión
    function npcReal() {
        const w = W(), out = [];
        let me = 'me'; try { me = localStorage.getItem('mbw_uid') || 'me'; } catch (e) { /* nada */ }
        if (S.playing && !(w.dead > 0) && w.gamemode != 3) out.push({ id: PLAYER_ID, x: Number(w.worldX), y: Number(w.worldY), uid: me });
        const N = window.mbwMpPlay;
        if (S.mp && N && N.remotes) Object.keys(N.remotes).forEach(function (k) { const r = remoteOf(RP + k); if (r) out.push({ id: RP + k, x: Number(r.tx), y: Number(r.ty), name: r.name, uid: (N.remotes[k] && N.remotes[k].uid) || '' }); });
        return out;
    }
    function npcMobOf(key) { for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (isNpc(m) && m.mbweNPC.id === key) return id; } return null; }
    function npcAnnounce(name, joined) {
        const t = joined ? '→ ' + tr('mpplay_joined', '{name} joined the game').replace('{name}', name) : '← ' + tr('mpplay_left', '{name} left the game').replace('{name}', name);
        say(t);
        if (S.mp) mpSend({ tipo: 'juego_sys', autor: name, k: 'npc', t: t });
    }
    // 📍 dónde aparece: entre 16 y 30 bloques de un jugador de verdad, en el suelo (nada de agua ni lava)
    function npcSpawnSpot(p) {
        for (let i = 0; i < 14; i++) {
            const x = Math.floor(p.x + (Math.random() < .5 ? -1 : 1) * npcRand(16, 30));
            if (x < 2 || !mbwom.scene[x]) continue;
            const top = colTop(x); if (top < 2) continue;
            const below = fg(x, top - 1);
            if (!below || below === 'air' || bd(below, 'liquidCollision') == 1 || below === 'la' || below === 'fire' || below === 'ct') continue;
            if (Math.abs(top - (-p.y)) > 25) continue;                     // (no en lo alto de una montaña lejos ni en un hoyo)
            return { x: x + .5, y: -top };
        }
        return null;
    }
    function npcSpawn(key, R, p) {
        const sp = npcSpawnSpot(p); if (!sp) return null;
        npcEquip(R);
        const id = spawnMob('spawnskin', sp.x, sp.y, { skin: R.sk, aggro: 'passive', mbweNPC: { id: key } });
        const m = mbwom.mobs[id]; if (!m) return null;
        m.health = isFinite(Number(R.hp)) && R.hp > 0 ? Math.min(20, Number(R.hp)) : 20;
        npcSync(m);
        const respawn = !!R.dead; R.dead = 0;
        R.on = 1; R.s = mbwom.currentScene || 1; R.far = 0;
        if (R.dth) tmpOf(id).npcBack = Date.now() + npcRand(2, 5) * 1000;   // (↩ en un momento escribe /back)
        if (!(R.ach2 > 0)) { R.ach2 = 1; tmpOf(id).achInv = Date.now() + npcRand(3, 9) * 1000; }   // (🏆 "Open the inventory")
        if (!respawn) npcAnnounce(R.n, true);                             // (reaparecer después de morir no es "entrar")
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return id;
    }
    function npcDespawn(id, m, R) {
        R.hp = Number(m.health) || 20; R.on = 0; R.dead = 0; if (m.mbweNPC) delete npcLast[m.mbweNPC.id];
        delete mbwom.mobs[id]; S.tmp.delete(id);
        if (S.mp && window.mbwMpPlay && window.mbwMpPlay.mobGone) window.mbwMpPlay.mobGone(id);
        npcAnnounce(R.n, false);
    }
    // ⏱ cada 2 s (el que lleva la partida): que estén los que tienen que estar, cerca de los jugadores
    function tickNpcs() {
        if (S.tick % (FPS * 5) === 13) npcRoomCount();                 // (la lista de servidores: si cambió)
        if (!npcOn() || mpFollow() || S.tick % (FPS * 2) !== 11) return;
        const cfg = npcCfg(), R = npcRoster(), sc = mbwom.currentScene || 1, now = Date.now();
        // (ahora llevo yo la partida: los NPCs que ya andan por aquí se quedan con su nombre, no salen otros nuevos en su lugar)
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (isNpc(m) && !R[m.mbweNPC.id] && m.mbweNPC.n && !(m.dead > 0)) npcAdopt(m); }
        let keys = Object.keys(R).sort(function (a, b) { return (npcMobOf(b) ? 1 : 0) - (npcMobOf(a) ? 1 : 0); });   // (si sobran, se van primero los que no están)
        while (keys.length < cfg.n) { const k = 'npc' + npcRand(100000, 999999); if (!R[k]) { R[k] = npcNew(); keys.push(k); } }
        if (keys.length > cfg.n) {                                          // (bajaron cuántos: se van los que sobran)
            keys.slice(cfg.n).forEach(function (k) { const mid = npcMobOf(k); if (mid) npcDespawn(mid, mbwom.mobs[mid], R[k]); delete R[k]; });
            keys = keys.slice(0, cfg.n);
        }
        const P = npcReal(), PL = P.slice();
        // ✏ Crystal editando en vivo: donde está mirando también cuenta (los NPCs de por ahí no se van)
        const LB = window.mbwMpPlay && window.mbwMpPlay.liveBy;
        if (LB && now - LB.t < 15000 && isFinite(LB.x) && isFinite(LB.y) && (LB.s || 1) === sc) PL.push({ id: 'live', x: LB.x, y: LB.y });
        keys.forEach(function (k) {
            const E = R[k]; if (!E) return;
            const mid = npcMobOf(k);
            if (mid) {
                const m = mbwom.mobs[mid];
                const near = PL.some(function (p) { return Math.abs(p.x - m.x) < 90 && Math.abs(p.y - m.y) < 60; });
                E.far = near ? 0 : (E.far | 0) + 2;
                if (E.far >= 60 && !(m.dead > 0)) npcDespawn(mid, m, E);
                return;
            }
            if (E.on && E.s !== sc) return;                                // (está en otra dimensión)
            if (E.on && E.s === sc && !E.dead) E.on = 0;                   // (su mob ya no está: se fue; si murió, sigue conectado y reaparece)
            if (!P.length || (E.back || 0) > now) return;
            if (Math.random() < .5) npcSpawn(k, E, npcPick(P));           // (no todos a la vez)
        });
    }
    // (un NPC que anda por aquí pero no está en mi lista: lo anoto con lo que trae puesto y en la mano)
    function npcAdopt(m) {
        const k = npcKit();
        if (Array.isArray(m.armor)) m.armor.forEach(function (a, i) { if (i < 4) k.armors[i] = a && a[0] ? [a[0], a[2] || 0, a[3] || {}] : ['air', 0, {}]; });
        const h = Array.isArray(m.handItems) && m.handItems[0]; if (h && h[0]) k.inv[0] = [h[0], 1, h[2] || 0, h[3] || {}];
        return (npcRoster()[m.mbweNPC.id] = { n: String(m.mbweNPC.n), sk: String(m.skin || npcSkin()), inv: k.inv, armors: k.armors, sel: 0, fd: Number(m.mbweNPC.fd) || 20, on: 1, s: mbwom.currentScene || 1, back: 0, kills: 0, deaths: 0, born: Date.now(), hp: Number(m.health) || 20 });
    }
    // 🧠 cada segundo, cada uno: recoger, comer, a dónde ir
    // 💝 GRATITUD: si un jugador le regala algo (lo tira cerca y el NPC lo recoge, o se lo pone en su inventario), el NPC lo recuerda
    //    (más si es comida). Después, cuando ese jugador anda cerca, de vez en cuando le tira minerales: carbón, hierro, oro,
    //    topacio y, si le dio mucho, diamantes. Primero de lo que él trae; si no tiene, lo que "encontró". Cada regalo gasta gratitud.
    //    Se guarda con el mundo: R.thx { uid: puntos }.
    const NPC_GIFTS = [['cl', 3, 2, 6], ['ii', 4, 1, 3], ['topaz', 5, 1, 2], ['gi', 6, 1, 2], ['dm', 10, 1, 1]];   // [objeto, cuánta gratitud gasta, mín, máx]
    function npcThank(R, m, uid, item, n) {
        if (!uid || !R) return;
        if (!R.thx || typeof R.thx !== 'object') R.thx = {};
        const pts = (npcFood(item) ? 3 : 1) * Math.max(1, Math.min(16, n | 0));
        R.thx[uid] = Math.min(60, (Number(R.thx[uid]) || 0) + pts);
        for (let i = 0; i < 6; i++) addPart({ x: m.x + (Math.random() - .5) * .8, y: -m.y + 1.6 + Math.random() * .4, vx: (Math.random() - .5) * .02, vy: .02 + Math.random() * .02, g: -.0005, life: 30 + (Math.random() * 14 | 0), size: .12, col: i % 2 ? '#ff5d8f' : '#ff9dbb', glow: true });   // (corazoncitos)
        sndAt('pop', m.x, m.y, { vary: .2 });
    }
    function npcHelp(m, d, R, now) {
        const T = R.thx; if (!T || typeof T !== 'object') return;
        if (d.giftAt && now < d.giftAt) return;
        const P = npcReal().filter(function (p) { return p.uid && (Number(T[p.uid]) || 0) >= 3 && Math.abs(p.x - m.x) < 10 && Math.abs(p.y - m.y) < 5; });
        if (!P.length) { d.giftAt = now + 3000; return; }
        const p = npcPick(P), pts = Number(T[p.uid]) || 0;
        const can = NPC_GIFTS.filter(function (g) { return g[1] <= pts; });
        let g = can[can.length - 1];
        if (g[0] === 'dm' && Math.random() < .6) g = can[can.length - 2] || g;   // (el diamante: no siempre)
        if (Math.random() < .35) g = npcPick(can);
        let n = npcRand(g[2], g[3]);
        // (de lo suyo, si tiene)
        let own = 0; for (let i = 0; i < 45 && own < n; i++) { const q = R.inv[i]; if (!isEmpty(q) && q[0] === g[0]) { const k = Math.min(n - own, q[1] | 0); q[1] -= k; own += k; if (q[1] <= 0) R.inv[i] = empty(); } }
        const dx = p.x - m.x, dy = (-p.y) - (-m.y), h = dy > 0 ? dy + .6 : .6;
        addDrop(g[0], m.x, m.y - 1.2, n, 0, {}, { vx: Math.max(-4, Math.min(4, dx)) * 3, vy: -Math.sqrt(30 * h) });
        const gd = S.drops[S.drops.length - 1]; if (gd && gd.id === g[0]) gd.npcGift = 1;
        T[p.uid] = Math.max(0, pts - g[1]);
        if (T[p.uid] <= 0) delete T[p.uid];
        sndAt('pop', m.x, m.y, { vary: .3 });
        d.npcPlan = { who: p.id, until: now + 6000 };                      // (se queda un ratito con él)
        d.giftAt = now + npcRand(20000, 40000);
    }
    function npcThink(id, m) {
        let R = npcRoster()[m.mbweNPC.id];
        if (!R) {                                                          // (ahora llevo yo la partida y no lo tenía: lo anoto)
            if (!m.mbweNPC.n) { delete mbwom.mobs[id]; S.tmp.delete(id); return; }
            R = npcAdopt(m);
        }
        const d = tmpOf(id), now = Date.now();
        // (la skin no existe: otra)
        try { const im = typeof window.getSpawnskinImage === 'function' ? window.getSpawnskinImage(R.sk) : null; if (im && im.hasFailed && (R.skt | 0) < 6) { R.skt = (R.skt | 0) + 1; R.sk = npcSkin(); m.skin = R.sk; } } catch (e) { /* nada */ }
        // 🍗 hambre y vida: comen cuando tienen hambre o poca vida; con la panza llena se curan solos
        d.nt = (d.nt | 0) + 1;
        if (d.nt % 30 === 0) R.fd = Math.max(0, (R.fd == null ? 20 : R.fd) - 1);
        if ((R.fd < 14 || m.health < 12) && !d.eat && !(d.eatAt > now) && (!d.fight || m.health < 8)) npcEatStart(id, m, d, R);
        if (R.fd >= 17 && m.health < maxHealth(m) && d.nt % 4 === 0) m.health = Math.min(maxHealth(m), m.health + 1);
        // 🧲 lo que hay en el suelo, cerca: se lo lleva
        let goDrop = null, gd2 = 64;
        for (let j = S.drops.length - 1; j >= 0; j--) {
            const q = S.drops[j]; if (!q || (q.age | 0) < FPS * .4 || q.npcGift) continue;   // (💎 lo que regaló no lo vuelve a tomar)
            const dx = q.x - m.x, dy = q.y - (m.y - .5), dd = dx * dx + dy * dy;
            if (dd < 2.6) {
                const left = npcGive(R, q.id, q.n, q.dmg, q.ex);
                if (left < q.n && q.by) npcThank(R, m, q.by, q.id, q.n - left);   // 💝 un regalo de un jugador: lo recuerda
                if (left < q.n) {
                    q.n = left; if (q.n <= 0) S.drops.splice(j, 1);
                    if (S.mp && q.nid) mpSend({ tipo: 'juego_tomado', nid: q.nid, n: Math.max(0, q.n) });
                    sndAt('pop', m.x, m.y, { vary: .4 });
                }
            } else if (dd < gd2 && Math.abs(dy) < 4) { gd2 = dd; goDrop = q; }
        }
        npcEquip(R, !!d.eat); npcSync(m);
        if (d.dig) m.handItems = d.dig.tool ? [[d.dig.tool, 1, 0, {}], null] : [null, null];   // (⛏ picando: sigue con la herramienta correcta en la mano)
        R.hp = m.health;
        if (d.eat) { d.npcGo = null; return; }                            // 🍗 comiendo: quieto, como un jugador
        npcBackThink(id, m, d, R);                                         // ↩ /back (al morir)
        if (!d.fight && d.nt % 5 === 2) npcCraft(R, m);                    // 🛠 craftea lo que le sirve (con mesa de crafteo)
        // 🚶 a dónde va: ⚔ peleando, tras el jugador; si no, a lo que hay en el suelo; 🪓⛏📦 lo que esté haciendo; a veces con
        //    un jugador; si no, pasea
        if (npcFightThink(id, m, d, now)) return;
        if (!d.dig) npcHelp(m, d, R, now);                                 // 💎 ayuda a los que fueron buenos con él
        let go = null;
        if (goDrop && !d.dig && !(d.act && d.act.k === 'mine')) go = { x: goDrop.x, y: goDrop.y, max: 12, min: .3 };   // (minando no se sale del pozo)
        else if (npcActThink(id, m, d, R, now)) return;
        else {
            if (!d.npcPlan || now > d.npcPlan.until) {
                const P = npcReal(), near = P.filter(function (p) { return Math.abs(p.x - m.x) < 26 && Math.abs(p.y - m.y) < 8; });
                if (near.length && Math.random() < .4) d.npcPlan = { who: npcPick(near).id, until: now + npcRand(8000, 20000) };
                else d.npcPlan = { x: m.x + (Math.random() < .5 ? -1 : 1) * npcRand(3, 14), until: now + npcRand(4000, 10000) };
            }
            const pl = d.npcPlan;
            if (pl.who) { const pp = plPos(pl.who); if (pp) go = { x: pp.x, y: pp.y, max: 26, min: npcRand(2, 5) }; else d.npcPlan = null; }
            else if (pl.x != null) go = { x: pl.x, y: m.y, max: 20, min: .8 };
        }
        d.npcGo = go;
    }
    function npcSteer(id, m, d) {
        const g = d.npcGo; if (!g) return;
        d.following = true; d.isFrightened = false; d.followPoint.x = g.x; d.followPoint.y = g.y; d.followMax = g.max; d.followMin = g.min;
    }
    function npcMobHook(id, c, d) {                                      // (lo llama el ciclo de los mobs)
        if ((S.tick + (d.salt | 0) * 5) % FPS === 0 || (d.npcGo === undefined && !(d.nextThink > S.tick))) npcThink(id, c);
        if (npcEatStep(id, c, d)) return;                                  // 🍗 comiendo: quieto
        if (npcDigStep(id, c, d)) return;                                  // ⛏ picando: quieto
        if (d.fight) npcFightBuild(id, c, d);                              // ⚔ torre / puente
        npcSteer(id, c, d);
    }
    // 💀 al morir: suelta todo y vuelve en un rato con otras cosas
    function npcDied(id, m) {
        const R = npcRoster()[m.mbweNPC.id]; if (!R) return;
        const drop = (it) => { if (!isEmpty(it)) addDrop(it[0], m.x + (Math.random() - .5) * .6, m.y - .5, it[1] | 0, it[2] || 0, it[3] || {}); };
        R.inv.forEach(drop);
        R.armors.forEach(function (a) { if (a && a[0] && a[0] !== 'air') drop([a[0], 1, a[1] || 0, a[2] || {}]); });
        m.handItems = []; m.armor = []; m.drops = []; m.defaultDrops = false;
        let by = null; const L = m.lastDamageID;
        if (L === PLAYER_ID) by = myNameNet(); else if (isRemoteId(L)) { const r = remoteOf(L); by = r && r.name; } else if (L && mbwom.mobs[L]) { const k = mbwom.mobs[L]; by = isNpc(k) ? (npcRoster()[k.mbweNPC.id] || {}).n : (D.mobs[k.type] && D.mobs[k.type].name) || k.type; }
        if (by && L && mbwom.mobs[L] && isNpc(mbwom.mobs[L])) { const KR = npcRoster()[mbwom.mobs[L].mbweNPC.id]; if (KR) KR.kills = (KR.kills | 0) + 1; }
        const t = '☠ ' + (by ? tr('npc_slain', '{name} was slain by {by}').replace('{name}', R.n).replace('{by}', by) : tr('npc_died', '{name} died').replace('{name}', R.n));
        say(t); if (S.mp) mpSend({ tipo: 'juego_sys', autor: R.n, k: 'npc', t: t });
        const k = npcKit(); R.inv = k.inv; R.armors = k.armors; R.sel = 0; R.fd = 20; R.hp = 20;
        R.deaths = (R.deaths | 0) + 1; R.dead = 1; R.back = Date.now() + npcRand(8, 16) * 1000;   // (vuelve rápido; sigue "conectado" mientras reaparece, como un jugador)
        // ↩ dónde murió: al volver usa /back para ir por sus cosas (si no murió en lava, en el vacío o ahogado)
        const fx = Math.floor(m.x), fy = Math.floor(-m.y + .5), bad = (t0) => t0 === 'la' || bd(t0, 'liquid') == 1;
        R.dth = (fy < 3 || bad(fg(fx, fy)) || bad(fg(fx, fy + 1)) || bad(fg(fx, fy - 1))) ? null : { x: Number(m.x), y: Number(m.y), s: mbwom.currentScene || 1, t: Date.now() };
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    // ⚔ (NPCs, parte 2) peleas: SOLO A VECES atacan a un jugador de verdad que tengan cerca (más seguido en difícil), y siempre
    //    se defienden si les pegan. Nunca a otro NPC ni a alguien en creativo o espectador. Mientras pelean ponen bloques para
    //    subir a donde estás o para cruzar un hueco (los bloques se quedan). Nada dentro de una zona protegida (My Zone).
    const NPC_DIFF = { easy: { p: .05, dmg: .6, reach: 9, cd: 2 }, normal: { p: .1, dmg: 1, reach: 12, cd: 1.5 }, hard: { p: .2, dmg: 1.3, reach: 16, cd: 1.1 } };   // (cd: segundos entre golpes, como un jugador)
    const npcDiff = () => NPC_DIFF[npcCfg().diff] || NPC_DIFF.normal;
    const NPC_BUILD = { dt: 1, cs: 1, wp: 1, wd: 1, r: 1, gs: 1 };
    function npcZoned(x, y) {
        if (!modOn('myzone')) return false;
        const L = zonesHere();
        for (let i = 0; i < L.length; i++) { const rc = L[i].rc; if (x >= rc.x0 && x <= rc.x1 && y >= rc.y0 && y <= rc.y1) return true; }
        return false;
    }
    function npcCanHit(pid) {                                            // (¿a ese jugador se le puede pelear?)
        if (pid === PLAYER_ID) { const w = W(); return S.playing && !(w.dead > 0) && (w.gamemode == 0 || w.gamemode == 2) && !effLv('invisibility'); }
        const r = remoteOf(pid); return !!(r && (r.gm == 0 || r.gm == 2));
    }
    function npcFightStart(id, m, d, who, secs) {
        d.fight = { who: who, until: Date.now() + secs * 1000 };
        m.aggro = 'hostile'; m.target = who; m.focus = who; m.aggressiveness = 1;
    }
    function npcFightEnd(m, d) {
        d.fight = null; d.fightCd = Date.now() + npcRand(30, 70) * 1000;
        m.aggro = 'passive'; m.target = null; m.focus = null; m.aggressiveness = 0;
    }
    // (cada segundo) ¿pelea? true = está peleando (y ya sabe a dónde ir)
    function npcFightThink(id, m, d, now) {
        const hb = d.npcHitBy;
        if (hb && now - hb.at < 4000 && isPl(hb.who) && npcCanHit(hb.who) && (!d.fight || d.fight.who !== hb.who)) npcFightStart(id, m, d, hb.who, npcRand(20, 40));   // (le pegaron: se defiende)
        d.npcHitBy = null;
        if (!d.fight && !(d.fightCd > now) && now - (d.fightRoll || 0) >= 1000) {   // (se decide una vez por segundo)
            d.fightRoll = now;
            const D0 = npcDiff();
            const P = npcReal().filter(function (p) { return Math.abs(p.x - m.x) < D0.reach && Math.abs(p.y - m.y) < 6 && npcCanHit(p.id); });
            if (P.length && Math.random() < D0.p / 6) npcFightStart(id, m, d, npcPick(P).id, npcRand(15, 40));
        }
        const F = d.fight; if (!F) return false;
        const tp = plPos(F.who);
        if (!tp || !npcCanHit(F.who) || now > F.until || Math.abs(tp.x - m.x) > 32 || Math.abs(tp.y - m.y) > 20) { npcFightEnd(m, d); return false; }
        m.aggro = 'hostile'; m.target = F.who; m.focus = F.who; m.aggressiveness = 1;
        d.npcGo = { x: tp.x, y: tp.y, max: 32, min: .3 };
        return true;
    }
    function npcBuildItem(R) { for (let i = 0; i < 45; i++) { const it = R.inv[i]; if (!isEmpty(it) && NPC_BUILD[it[0]]) return i; } return -1; }
    function npcPut(R, x, y) {                                           // (pone un bloque suyo; false = no pudo)
        if (x < 0 || y < 1 || fg(x, y) !== 'air' || npcZoned(x, y)) return false;
        const i = npcBuildItem(R); if (i < 0) return false;
        const it = R.inv[i];
        setBlock(x, y, it[0]); blockSnd(it[0], 'place', x, y);
        it[1]--; if (it[1] <= 0) R.inv[i] = empty();
        npcAch(R, 1);                                                      // 🏆 "Place a block"
        return true;
    }
    // (cada paso, peleando) subir a donde está el jugador o cruzar un hueco poniendo bloques
    function npcFightBuild(id, m, d) {
        const F = d.fight; if (!F || (d.putAt | 0) > S.tick || m.dead > 0) return;
        const tp = plPos(F.who); if (!tp) return;
        const R = npcRoster()[m.mbweNPC.id]; if (!R) return;
        const bx = Math.floor(m.x), fy = Math.floor(-m.y + .5), ty = Math.floor(-tp.y + .1), dx = tp.x - m.x;
        const onGround = solidAt(bx, fy - 1);
        // ⬆ está arriba de mí (2 o más) y cerca: torre debajo de mí
        if (ty - fy >= 2 && Math.abs(dx) < 3 && onGround && !solidAt(bx, fy + 1) && !solidAt(bx, fy + 2) && fg(bx, fy) === 'air') {
            m.y -= 1; m.speedY = 0;
            if (npcPut(R, bx, fy)) { d.putAt = S.tick + Math.round(FPS * .45); d.swing = 8; return; }
            m.y += 1; return;
        }
        // ➡ un hueco enfrente (y el jugador más o menos a mi altura, del otro lado): puente
        const dir = dx > 0 ? 1 : -1, nx = bx + dir;
        if (Math.abs(dx) > 1.5 && Math.abs(ty - fy) <= 2 && onGround && !solidAt(nx, fy - 1) && !solidAt(nx, fy - 2) && fg(nx, fy) === 'air' && fg(nx, fy + 1) === 'air') {
            if (npcPut(R, nx, fy - 1)) { d.putAt = S.tick + Math.round(FPS * .45); d.swing = 8; }
        }
    }
    // 🪓⛏📦 (NPCs, parte 3) cuando hay un jugador de verdad cerca: talan árboles, hacen pozos para bajar a minar (y buscan
    //    minerales en túneles), y abren cofres para tomar o dejar cosas. Solo rompen bloques NATURALES (troncos, hojas, tierra,
    //    piedra, minerales, arena, grava, nieve): nunca lo que construyen los jugadores, nada dentro de una zona protegida
    //    (My Zone) y no abren cofres con candado (Privated Chest).
    const NPC_NAT = { dt: 1, dtg: 1, r: 1, sd: 1, gv: 1, snow: 1, clore: 1, in: 1, gd: 1, dmore: 1, rs: 1, lap: 1, to: 1, wd: 1, wd1: 1, lv: 1, lv1: 1, lv2: 1, lv3: 1, lv4: 1 };
    const NPC_ORE = { clore: 1, in: 1, gd: 1, dmore: 1, rs: 1, lap: 1, to: 1 };
    const NPC_LOG = { wd: 1, wd1: 1 };
    const npcToolFor = (t) => NPC_LOG[t] || /^lv/.test(t) ? /Axe$/ : (t === 'dt' || t === 'dtg' || t === 'sd' || t === 'gv' || t === 'snow') ? /Shovel$/ : /Pickaxe$/;
    function npcTool(R, t) {                                             // (la mejor herramienta para ese bloque, si tiene)
        const re = npcToolFor(t), mi = bd(t === 'dtg' ? 'dt' : t, 'mining') || {}; let best = null, bf = Infinity;
        for (let i = 0; i < 45; i++) { const it = R.inv[i]; if (isEmpty(it) || !re.test(it[0]) || /Hoe$/.test(it[0])) continue; const f = mi[it[0]]; if (f != null && f < bf) { bf = f; best = it[0]; } }
        return best;
    }
    function npcDigTime(t, tool) {
        const mi = bd(t === 'dtg' ? 'dt' : t, 'mining'); if (!mi) return -1;   // (el pasto se pica como la tierra)
        const f = tool && mi[tool] != null ? mi[tool] : mi.None; if (f == null) return -1;
        return Math.max(4, (Math.max(1, Math.floor(f)) / 25 * FPS) | 0);
    }
    function npcCanDig(R, x, y) {
        const t = fg(x, y);
        if (!NPC_NAT[t] || y < 3 || npcZoned(x, y)) return false;
        if (/^(r|clore|in|gd|dmore|rs|lap|to)$/.test(t) && !npcTool(R, t)) return false;   // (piedra y minerales: con pico)
        for (const q of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const n = fg(x + q[0], y + q[1]); if (bd(n, 'liquid') == 1 || n === 'la' || n === 'wr') return false; }   // (nada de agua ni lava)
        return true;
    }
    function npcStartDig(id, m, d, R, x, y) {
        const t = fg(x, y), tool = npcTool(R, t), n = npcDigTime(t, tool);
        if (n < 0) return false;
        d.dig = { x: x, y: y, t: t, left: n, tool: tool };
        // (🛠 la herramienta que va con ese bloque: pico para piedra, pala para tierra, hacha para madera; si no tiene, con la mano)
        if (tool) { const i = R.inv.findIndex(function (q) { return !isEmpty(q) && q[0] === tool; }); m.handItems = [[tool, 1, 0, {}], null]; d.digSlot = i; }
        else { m.handItems = [null, null]; d.digSlot = -1; }
        return true;
    }
    function npcBreak(R, x, y, tool) {                                   // (como si lo picara un jugador: suelta lo suyo)
        const t = fg(x, y); if (!NPC_NAT[t]) return;
        if (NPC_LOG[t]) npcAch(R, 0); else if (t === 'gd') npcAch(R, 28); else if (t === 'dmore') npcAch(R, 29);   // 🏆
        blockSnd(t, 'break', x, y);
        setBlock(x, y, null);
        const dw = bd(t, 'dropsWith'); if (dw && !dw[tool]) return;
        let drop = bd(t, 'dropDifferent'); if (drop === 'na') drop = null; else if (drop == null) drop = t === 'dtg' ? 'dt' : t;
        if (/^lv/.test(t)) { const fruit = { lv1: 'ap', lv2: 'or', lv3: 'gap', lv4: 'lemon' }[t]; if (fruit) addDrop(fruit, x + .5, -y - .5, 1, 0, {}); drop = Math.random() < 1 / 12 ? 'sl' : null; }
        if (Array.isArray(drop)) drop = drop[0];
        if (drop) addDrop(drop, x + .5, -y - .5, 1, 0, {});
    }
    // (cada paso) picando: si se alejó o ya no está el bloque, lo deja
    function npcDigStep(id, m, d) {
        const g = d.dig; if (!g) return false;
        const R = npcRoster()[m.mbweNPC.id];
        const reach = Math.abs(g.x + .5 - m.x) <= 2.4 && g.y - Math.floor(-m.y + .5) >= -2 && g.y - Math.floor(-m.y + .5) <= 3;
        if (!R || fg(g.x, g.y) !== g.t || !reach || m.dead > 0 || d.fight) { d.dig = null; if (R) npcSync(m); return false; }
        d.keys.left = d.keys.right = false; d.following = false;
        m.direction = g.x + .5 > m.x ? 1 : 0;
        d.swing = 6;
        if (g.left % 13 === 0) blockSnd(g.t, 'mine', g.x, g.y);
        if (--g.left > 0) return true;
        npcBreak(R, g.x, g.y, g.tool);
        d.dig = null; npcSync(m);
        d.npcGo = undefined; d.nextThink = S.tick + 6;                    // (enseguida piensa qué sigue: el siguiente bloque)
        return true;
    }
    function npcNearest(m, r, ry, fn) {                                  // (el bloque más cercano que cumple)
        const bx = Math.floor(m.x), by = Math.floor(-m.y + .5); let best = null, bd2 = Infinity;
        for (let y = by - ry; y <= by + ry; y++) for (let x = bx - r; x <= bx + r; x++) { if (!fn(fg(x, y), x, y)) continue; const dd = (x - bx) * (x - bx) + (y - by) * (y - by) * 2; if (dd < bd2) { bd2 = dd; best = [x, y]; } }
        return best;
    }
    // 📦 abrir un cofre: tomar algo o dejar algo
    function npcChest(m, R, x, y) {
        if (S.openBoxAt && S.openBoxAt.x === x && S.openBoxAt.y === y) return;   // (lo tengo abierto yo)
        const st0 = mbwom.getBlockState(x, y); if (!st0 || st0.type !== 'chest') return;
        const L = Array.isArray(st0.chests) ? JSON.parse(JSON.stringify(st0.chests)) : []; while (L.length < 27) L.push(empty());
        sndAt('chestopen', x + .5, -(y + .5));
        const full = L.map(function (q, i) { return isEmpty(q) ? -1 : i; }).filter(function (i) { return i >= 0; });
        const junk = R.inv.findIndex(function (q, i) { return i >= 9 && !isEmpty(q) && !hitOf(q[0]) && armPart(q[0]) < 0 && !npcFood(q[0]); });
        if (full.length && (Math.random() < .7 || junk < 0)) {          // (toma 1 o 2 cosas; si no trae nada que dejar, toma)
            for (let k = 0; k < npcRand(1, 2) && full.length; k++) {
                const i = full.splice(Math.floor(Math.random() * full.length), 1)[0], it = L[i];
                const take = Math.max(1, Math.ceil(it[1] * (Math.random() < .5 ? 1 : .5)));
                const left = npcGive(R, it[0], take, it[2], it[3]); const got = take - left;
                if (got > 0) { it[1] -= got; if (it[1] <= 0) L[i] = empty(); }
            }
        } else {                                                          // (deja algo que no le sirve)
            const j = junk;
            const e = L.findIndex(isEmpty);
            if (j >= 0 && e >= 0) { const it = R.inv[j], n = Math.max(1, Math.ceil(it[1] / 2)); L[e] = [it[0], n, it[2] || 0, it[3] || {}]; it[1] -= n; if (it[1] <= 0) R.inv[j] = empty(); }
        }
        mbwom.setBlockState(x, y, Object.assign({}, st0, { chests: L }));
        R.chestAt = R.chestAt || {}; R.chestAt[x + ',' + y] = Date.now();
    }
    // (cada segundo, sin pelear) ¿qué hace? true = ya tiene algo que hacer
    function npcActThink(id, m, d, R, now) {
        if (d.dig) return true;
        const P = npcReal(); if (!P.some(function (p) { return Math.abs(p.x - m.x) < 40 && Math.abs(p.y - m.y) < 30; })) { d.act = null; return false; }   // (solo con alguien cerca)
        const bx = Math.floor(m.x), fy = Math.floor(-m.y + .5);
        if (!d.act || now > d.act.until) {
            const r = Math.random();
            d.act = null;
            if (r < .3) { const t = npcNearest(m, 12, 4, function (t0, x, y) { return NPC_LOG[t0] && !npcZoned(x, y); }); if (t) d.act = { k: 'chop', x: t[0], until: now + 30000 }; }
            else if (r < .55 && R.inv.some(function (q) { return !isEmpty(q) && /Pickaxe$/.test(q[0]); })) d.act = { k: 'mine', y0: fy, depth: npcRand(8, 22), dir: Math.random() < .5 ? -1 : 1, until: now + npcRand(30, 60) * 1000 };
            else if (r < .72) {
                const c = npcNearest(m, 10, 3, function (t0, x, y) { return t0 === 'chest' && !npcZoned(x, y) && !(MI.LOCKABLE.chest && lockAt(x, y)) && !((R.chestAt || {})[x + ',' + y] > now - 120000); });
                if (c) d.act = { k: 'chest', x: c[0], y: c[1], until: now + 20000 };
            }
            if (!d.act && r >= .55) d.act = npcOvenPlan(m, R, now);           // 🔥 fundir lo que trae (o recoger lo que ya está)
            if (!d.act) return false;
        }
        const A = d.act;
        if (A.k === 'chop') {                                              // 🪓 el tronco: de abajo hacia arriba lo que alcanza
            let t = null;
            for (let y = fy - 1; y <= fy + 4 && !t; y++) for (const x of [A.x, A.x - 1, A.x + 1]) if (NPC_LOG[fg(x, y)] && npcCanDig(R, x, y)) { t = [x, y]; break; }
            if (t && NPC_GROUND[fg(t[0], t[1] - 1)] && (A.by == null || t[1] < A.by)) { A.bx = t[0]; A.by = t[1]; }   // (🌱 la base del tronco)
            if (!t) {
                const far = npcNearest(m, 3, 6, function (t0, x, y) { return NPC_LOG[t0] && Math.abs(x - A.x) <= 1; });
                if (!far) { d.act = A.by != null && npcHas(R, 'sl') ? { k: 'plant', x: A.bx, y: A.by, until: now + 12000 } : null; return !!d.act; }   // (🌱 terminó: replanta)
                d.npcGo = { x: far[0] + .5 + (m.x < far[0] ? -1 : 1), y: m.y, max: 16, min: .4 }; return true;
            }
            if (Math.abs(t[0] + .5 - m.x) > 2) { d.npcGo = { x: t[0] + .5 + (m.x < t[0] ? -1.2 : 1.2), y: m.y, max: 16, min: .4 }; return true; }
            npcStartDig(id, m, d, R, t[0], t[1]); return true;
        }
        if (A.k === 'mine') {                                              // ⛏ un pozo hacia abajo y luego un túnel buscando minerales
            const ore = npcNearest(m, 2, 2, function (t0, x, y) { return NPC_ORE[t0] && npcCanDig(R, x, y); });
            if (ore) { npcStartDig(id, m, d, R, ore[0], ore[1]); return true; }
            if (!solidAt(bx, fy - 1) || m.falling) return true;               // (va cayendo por el pozo: espera)
            if (A.y0 - fy < A.depth && fy > 6) {
                if (npcCanDig(R, bx, fy - 1)) { d.npcGo = null; d.following = false; m.x = bx + .5; m.speedX = 0; npcStartDig(id, m, d, R, bx, fy - 1); return true; }   // (centrado en el pozo, para caer)
                if (A.y0 - fy < 3) { d.act = null; return false; }           // (aquí no se puede hacer un pozo)
                A.depth = A.y0 - fy;                                       // (abajo no se puede: aquí empieza el túnel)
            }
            const nx = bx + A.dir;
            if (fg(bx, fy) === 'air' && solidAt(bx, fy - 1) && !npcZoned(bx, fy) && npcHas(R, 'th') && (A.tx == null || Math.abs(bx - A.tx) + Math.abs(fy - A.ty) >= 8)) {   // (🕯 una antorcha cada tanto)
                setBlock(bx, fy, 'th'); blockSnd('th', 'place', bx, fy); npcTake(R, 'th', 1); A.tx = bx; A.ty = fy; d.swing = 6;
            }
            for (const y of [fy + 1, fy]) if (solidAt(nx, y)) { if (npcCanDig(R, nx, y)) { npcStartDig(id, m, d, R, nx, y); return true; } A.dir = -A.dir; return true; }
            d.npcGo = { x: nx + .5, y: m.y, max: 6, min: .2 };
            return true;
        }
        if (A.k === 'plant') {                                             // 🌱 un retoño donde estaba el árbol
            if (fg(A.x, A.y) !== 'air' || !NPC_GROUND[fg(A.x, A.y - 1)] || npcZoned(A.x, A.y) || !npcHas(R, 'sl')) { d.act = null; return false; }
            if (Math.abs(A.x + .5 - m.x) > 2.2 || Math.abs(A.y - fy) > 2) { d.npcGo = { x: A.x + .5 + (m.x < A.x ? -1.2 : 1.2), y: -A.y, max: 14, min: .4 }; return true; }
            if (fg(A.x, A.y - 1) === 'dtg') setBlock(A.x, A.y - 1, 'dt');      // (para que crezca, como el juego: sobre tierra)
            setBlock(A.x, A.y, 'sl'); blockSnd('sl', 'place', A.x, A.y); npcTake(R, 'sl', 1); d.swing = 8;
            m.direction = A.x + .5 > m.x ? 1 : 0;
            d.act = null; return false;
        }
        if (A.k === 'oven') return npcOvenAct(id, m, d, R, A, now);        // 🔥
        if (A.k === 'chest') {                                             // 📦
            if (fg(A.x, A.y) !== 'chest') { d.act = null; return false; }
            if (Math.abs(A.x + .5 - m.x) > 1.8 || Math.abs(-(A.y) - m.y) > 3) { d.npcGo = { x: A.x + .5, y: -A.y, max: 14, min: .8 }; return true; }
            npcChest(m, R, A.x, A.y); d.act = null; return false;
        }
        return false;
    }
    // ------------------------------------------------------------------ 🤖 (NPCs, parte 4) como un jugador de verdad
    //  🍗 comen con la comida en la mano (pasan la comida a la hotbar, la seleccionan, mordiditas, migajas y al final se la comen)
    //  ↩ al morir vuelven en 8–16 s y al rato usan /back para ir por sus cosas · 🌱 replantan retoños donde talaron
    //  🛠 craftean (tablas, palos, picos, espada, antorchas, horno) · 🔥 usan hornos (meten mineral / carne cruda y combustible,
    //  y vuelven por lo que salió) · 🕯 ponen antorchas en sus túneles · 🏆 ganan logros (salen en la lista como los de cualquiera)
    const NPC_GROUND = { dt: 1, dtg: 1, cdt: 1 };
    const npcCount = (R, id) => { let n = 0; for (let i = 0; i < 45; i++) { const q = R.inv[i]; if (!isEmpty(q) && q[0] === id) n += q[1] | 0; } return n; };
    const npcHas = (R, id) => npcCount(R, id) > 0;
    function npcTake(R, id, n) { for (let i = 44; i >= 0 && n > 0; i--) { const q = R.inv[i]; if (isEmpty(q) || q[0] !== id) continue; const k = Math.min(n, q[1] | 0); q[1] -= k; n -= k; if (q[1] <= 0) R.inv[i] = empty(); } return n <= 0; }
    function npcKeyOf(R) { const L = npcRoster(); for (const k in L) if (L[k] === R) return k; return null; }
    function npcAch(R, i) {                                              // 🏆 (como cualquier jugador: aviso arriba y en la lista de logros)
        try { const k = npcKeyOf(R); if (k && window.mbwAch && window.mbwAch.other) window.mbwAch.other('npc_' + k, R.n, i); } catch (e) { /* nada */ }
    }
    function npcCrumbs(m, id) {
        if (OPTS.particles === 'none') return;
        const cols = crumbCol[id] || ['#b5793b', '#8a5a2b', '#d9a066'], dir = m.direction === 1 ? 1 : -1;
        for (let i = 0; i < 3; i++) addPart({ x: m.x + dir * .35 + (Math.random() - .5) * .2, y: -m.y + 1.3, vx: dir * Math.random() * .04, vy: Math.random() * .05, g: .006, life: 18, size: .07, col: cols[Math.random() * cols.length | 0] });
    }
    function npcEatStart(id, m, d, R) {
        let i = -1, best = 0;
        for (let k = 0; k < 45; k++) { const it = R.inv[k]; if (isEmpty(it)) continue; const fd = npcFood(it[0]); if (!fd || !(fd.f > 0)) continue; const v = fd.f + fd.h * (m.health < 12 ? 2 : 0); if (v > best) { best = v; i = k; } }
        if (i < 0) { d.eatAt = Date.now() + 5000; return false; }
        if (i >= 9) {                                                      // (a la hotbar: un hueco, o el último que no sea su arma)
            let h = R.inv.findIndex(function (q, k) { return k < 9 && isEmpty(q); });
            if (h < 0) h = R.sel === 8 ? 7 : 8;
            const sw = R.inv[h]; R.inv[h] = R.inv[i]; R.inv[i] = sw; i = h;
        }
        const it = R.inv[i];
        d.eat = { slot: i, id: it[0], left: Math.max(10, ((bd(it[0], 'timerToUse') || 50) / 25 * FPS) | 0), prev: R.sel | 0 };
        R.sel = i; d.dig = null; d.npcGo = null; npcSync(m);
        return true;
    }
    function npcEatStep(id, m, d) {
        const e = d.eat; if (!e) return false;
        const R = npcRoster()[m.mbweNPC.id], it = R && R.inv[e.slot];
        if (!R || m.dead > 0 || isEmpty(it) || it[0] !== e.id) { d.eat = null; if (R) { R.sel = e.prev; npcEquip(R); npcSync(m); } return false; }
        d.keys.left = d.keys.right = false; d.following = false;
        if (e.left % 20 === 0) sndAt('eat' + ((Math.random() * 2 | 0) + 1), m.x, m.y, { vol: .3 });
        if (e.left % 6 === 0) npcCrumbs(m, e.id);
        if (--e.left > 0) return true;
        const fd = npcFood(e.id);
        sndAt('eat' + ((Math.random() * 4 | 0) + 1), m.x, m.y);
        it[1]--; if (it[1] <= 0) R.inv[e.slot] = empty();
        if (fd) { R.fd = Math.min(20, (R.fd | 0) + Math.max(1, Math.round(fd.f))); if (fd.h) m.health = Math.min(maxHealth(m), m.health + fd.h); }
        if (e.id === 'rabbitsoup' || e.id === 'beetsoup' || e.id === 'soup' || e.id === 'icec') npcGive(R, 'bowl', 1, 0, {});
        npcAch(R, 25);
        d.eat = null; d.eatAt = Date.now() + 1500; R.sel = e.prev; npcEquip(R); npcSync(m); R.hp = m.health;
        d.npcGo = undefined;
        return true;
    }
    // ↩ /back: un momento después de volver, va a donde murió (si sigue habiendo alguien por ahí) para recoger sus cosas
    function npcBackThink(id, m, d, R) {
        if (d.achInv && Date.now() > d.achInv) { d.achInv = 0; npcAch(R, 2); }
        if (!d.npcBack || Date.now() < d.npcBack) return;
        d.npcBack = 0;
        const B = R.dth; R.dth = null;
        if (!B || B.s !== (mbwom.currentScene || 1) || Date.now() - B.t > 180000 || d.fight) return;
        if (!npcReal().some(function (p) { return Math.abs(p.x - B.x) < 80 && Math.abs(p.y - B.y) < 50; })) return;
        let x = B.x, y = B.y; const bx = Math.floor(x);
        for (let k = 0; k < 4 && (solidAt(bx, Math.floor(-y + .5)) || solidAt(bx, Math.floor(-y + .5) + 1)); k++) y -= 1;   // (que no quede adentro de un bloque)
        for (let i = 0; i < 12; i++) addPart({ x: m.x + (Math.random() - .5) * .8, y: -m.y + Math.random() * 2, vy: .02, life: 22, size: .1, col: '#c86bff', glow: true });
        m.x = x; m.y = y; m.speedX = 0; m.speedY = 0; d.npcGo = undefined; d.npcPlan = null; d.act = null;
        sndAt('tp' + ((Math.random() * 2 | 0) + 1), m.x, m.y, { vol: .5 });
        for (let i = 0; i < 12; i++) addPart({ x: m.x + (Math.random() - .5) * .8, y: -m.y + Math.random() * 2, vy: .02, life: 22, size: .1, col: '#c86bff', glow: true });
    }
    // 🛠 crafteo (lo que haría un jugador con su inventario y una mesa)
    const PICK_RANK = { WoodenPickaxe: 1, GoldPickaxe: 1, StonePickaxe: 2, IronPickaxe: 3, DiamondPickaxe: 4, ObsidianPickaxe: 5 };
    // 🛠 craftear (como un jugador): tablas, palos y antorchas se pueden hacer en el inventario (2x2); los picos, las espadas y el
    //    horno NECESITAN una mesa de crafteo cerca (4 bloques). Si no hay ninguna: hace una (4 tablas) y la pone a su lado.
    function npcTableNear(m) { return !!(m && npcNearest(m, 4, 3, function (t0, x, y) { return t0 === 'craft' && !npcZoned(x, y); })); }
    function npcPlaceBeside(m, R, id) {
        const bx = Math.floor(m.x), fy = Math.floor(-m.y + .5);
        const m0 = npcMobOf(npcKeyOf(R)), act = m0 ? tmpOf(m0).act : null;   // (🌱 no encima de donde va a replantar)
        for (const dx of [1, -1, 2, -2]) {
            const x = bx + dx;
            if (act && act.x != null && Math.abs(act.x - x) < 1) continue;
            if (fg(x, fy) === 'air' && solidAt(x, fy - 1) && !npcZoned(x, fy) && Math.abs(x + .5 - m.x) > .9) {
                setBlock(x, fy, id); blockSnd(id, 'place', x, fy); npcTake(R, id, 1); npcAch(R, 1);
                const mid = npcMobOf(npcKeyOf(R)); if (mid) tmpOf(mid).swing = 8;
                return true;
            }
        }
        return false;
    }
    function npcCraft(R, m) {
        if (!m) { const mid = npcMobOf(npcKeyOf(R)); m = mid ? mbwom.mobs[mid] : null; }
        const made = (id, n, a) => { npcGive(R, id, n, 0, {}); if (a != null) npcAch(R, a); };
        const logs = () => npcCount(R, 'wd') + npcCount(R, 'wd1');
        for (let k = 0; k < 2 && npcCount(R, 'wp') < 12 && logs() > 0; k++) { if (!npcTake(R, npcHas(R, 'wd') ? 'wd' : 'wd1', 1)) break; made('wp', 4); }
        const keep = !npcTableNear(m) && !npcHas(R, 'craft') ? 4 : 0;      // (guarda 4 tablas para la mesa de crafteo)
        if (npcCount(R, 'st') < 4 && npcCount(R, 'wp') >= 2 + keep) { npcTake(R, 'wp', 2); made('st', 4); }
        if (npcCount(R, 'th') < 8 && npcCount(R, 'st') >= 1 && (npcHas(R, 'cl') || npcHas(R, 'cl2'))) { npcTake(R, npcHas(R, 'cl') ? 'cl' : 'cl2', 1); npcTake(R, 'st', 1); made('th', 4, 9); }
        // ¿quiere hacer algo que necesita mesa?
        let pr = 0; for (let i = 0; i < 45; i++) { const q = R.inv[i]; if (!isEmpty(q) && PICK_RANK[q[0]]) pr = Math.max(pr, PICK_RANK[q[0]]); }
        let wh = 0; for (let i = 0; i < 45; i++) { const q = R.inv[i]; if (!isEmpty(q) && /(Sword|Axe)$/.test(q[0])) wh = Math.max(wh, hitOf(q[0])); }
        const st2 = npcCount(R, 'st') >= 2, st1 = npcCount(R, 'st') >= 1;
        const pick = pr < 4 && npcCount(R, 'dm') >= 3 && st2 ? ['DiamondPickaxe', 'dm', null] : pr < 3 && npcCount(R, 'ii') >= 3 && st2 ? ['IronPickaxe', 'ii', 6] : pr < 2 && npcCount(R, 'cs') >= 3 && st2 ? ['StonePickaxe', 'cs', 5] : pr < 1 && npcCount(R, 'wp') >= 3 && st2 ? ['WoodenPickaxe', 'wp', 4] : null;
        const sword = wh < hitOf('IronSword') && npcCount(R, 'ii') >= 2 && st1 ? ['IronSword', 'ii'] : wh < hitOf('StoneSword') && npcCount(R, 'cs') >= 2 && st1 ? ['StoneSword', 'cs'] : null;
        const oven = !npcHas(R, 'oven') && npcCount(R, 'cs') >= 12 && npcSmeltable(R) >= 0;
        if (!pick && !sword && !oven) return;
        if (!npcTableNear(m)) {                                            // (no hay mesa cerca: hace una y la pone)
            if (!m) return;
            if (!npcHas(R, 'craft')) { if (npcCount(R, 'wp') < 4 + (pick && pick[1] === 'wp' ? 3 : 0)) return; npcTake(R, 'wp', 4); made('craft', 1, 3); }
            if (!npcPlaceBeside(m, R, 'craft')) return;
        }
        if (pick) { npcTake(R, pick[1], 3); npcTake(R, 'st', 2); made(pick[0], 1, pick[2]); }
        else if (sword) { npcTake(R, sword[1], 2); npcTake(R, 'st', 1); made(sword[0], 1); }
        if (oven && npcCount(R, 'cs') >= 12) { npcTake(R, 'cs', 8); made('oven', 1, 7); }
    }
    // 🔥 hornos
    const NPC_SMELT = ['in', 'gd', 'beef', 'pork', 'chicken', 'mutton', 'rabbit', 'potato', 'fi', 'salmon', 'sd'];
    function npcSmeltable(R) { for (let k = 0; k < NPC_SMELT.length; k++) if (npcHas(R, NPC_SMELT[k])) return k; return -1; }
    function npcFuel(R) { let best = null, bv = 0; for (let i = 0; i < 45; i++) { const q = R.inv[i]; if (isEmpty(q) || NPC_SMELT.indexOf(q[0]) >= 0 || hitOf(q[0]) || armPart(q[0]) >= 0 || /Pickaxe$/.test(q[0])) continue; const v = fuelOf(q[0]); if (v > bv) { bv = v; best = q[0]; } } return best; }
    const ovenKey = (x, y) => 'blockX' + x + 'Y' + y;
    function ovenData(x, y, make) {
        let T = mbwom.toSmelt;
        if (!T || typeof T !== 'object') { if (!make) return null; T = mbwom.toSmelt = {}; if (W()) W()['toSmelt' + (mbwom.currentScene || 1)] = T; }
        let l = T[ovenKey(x, y)];
        if (!l || typeof l !== 'object') { if (!make) return null; l = T[ovenKey(x, y)] = { input: empty(), fuel: empty(), output: empty(), fuelTimer: 0, fuelTimerTotal: 0, smeltTimer: 0 }; }
        return l;
    }
    function npcOvenPlan(m, R, now) {
        const okOven = (t0, x, y) => t0 === 'oven' && !npcZoned(x, y) && !lockAt(x, y);
        const P = R.ov;                                                    // (ya dejó algo fundiéndose: vuelve por ello)
        if (P && now > P.t && P.s === (mbwom.currentScene || 1) && okOven(fg(P.x, P.y), P.x, P.y) && Math.abs(P.x - m.x) < 40 && Math.abs(-P.y - m.y) < 25) return { k: 'oven', x: P.x, y: P.y, until: now + 25000 };
        if (P && now > P.t + 600000) R.ov = null;
        if (npcSmeltable(R) < 0 || !npcFuel(R)) return null;
        const o = npcNearest(m, 12, 4, okOven);
        if (o) return { k: 'oven', x: o[0], y: o[1], until: now + 25000 };
        if (npcHas(R, 'oven')) return { k: 'oven', x: null, until: now + 25000 };   // (pone el suyo)
        return null;
    }
    function npcOvenAct(id, m, d, R, A, now) {
        const bx = Math.floor(m.x), fy = Math.floor(-m.y + .5);
        if (A.x == null) {                                                 // (pone su horno al lado)
            for (const dx of [1, -1, 2, -2]) {
                const x = bx + dx;
                if (fg(x, fy) === 'air' && solidAt(x, fy - 1) && !npcZoned(x, fy) && Math.abs(x + .5 - m.x) > .9) {
                    setBlock(x, fy, 'oven'); blockSnd('oven', 'place', x, fy); npcTake(R, 'oven', 1); npcAch(R, 1); d.swing = 8;
                    A.x = x; A.y = fy; break;
                }
            }
            if (A.x == null) { d.act = null; return false; }
        }
        if (fg(A.x, A.y) !== 'oven' || lockAt(A.x, A.y)) { d.act = null; if (R.ov && R.ov.x === A.x && R.ov.y === A.y) R.ov = null; return false; }
        if (Math.abs(A.x + .5 - m.x) > 1.9 || Math.abs(A.y - fy) > 2) { d.npcGo = { x: A.x + .5 + (m.x < A.x ? -1.1 : 1.1), y: -A.y, max: 14, min: .4 }; return true; }
        if (S.openBoxAt && S.openBoxAt.x === A.x && S.openBoxAt.y === A.y) { d.act = null; return false; }   // (lo tengo abierto yo)
        const l = ovenData(A.x, A.y, true);
        ['input', 'fuel', 'output'].forEach(function (q) { if (!Array.isArray(l[q]) || isEmpty(l[q])) l[q] = empty(); });
        m.direction = A.x + .5 > m.x ? 1 : 0; d.swing = 6;
        // lo que ya salió
        if (!isEmpty(l.output)) { const o = l.output, left = npcGive(R, o[0], o[1] | 0, o[2] || 0, o[3] || {}); if (o[0] === 'ii' && left < o[1]) npcAch(R, 8); if (left <= 0) l.output = empty(); else o[1] = left; }
        // meter algo para fundir
        if (isEmpty(l.input)) { const k = npcSmeltable(R); if (k >= 0) { const id2 = NPC_SMELT[k], n = Math.min(16, npcCount(R, id2)); npcTake(R, id2, n); l.input = [id2, n, 0, {}]; } }
        else if (npcHas(R, l.input[0]) && l.input[1] < 64) { const n = Math.min(64 - l.input[1], npcCount(R, l.input[0])); npcTake(R, l.input[0], n); l.input[1] += n; }
        // y combustible
        if (!isEmpty(l.input) && isEmpty(l.fuel) && !(l.fuelTimer > 0)) { const f = npcFuel(R); if (f) { const n = Math.min(fuelOf(f) >= 40 ? 2 : 6, npcCount(R, f)); npcTake(R, f, n); l.fuel = [f, n, 0, {}]; } }
        netMark(A.x, A.y);
        if (typeof window.playerInvFurnaceTick === 'function') { try { window.playerInvFurnaceTick(); } catch (e) { /* nada */ } }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        R.ov = isEmpty(l.input) ? null : { x: A.x, y: A.y, s: mbwom.currentScene || 1, t: now + Math.min(90, 11 * (l.input[1] | 0)) * 1000 };
        npcEquip(R); npcSync(m);
        d.act = null; return false;
    }
    // 🖌 jugando se dibujan como jugadores (main.js no los dibuja como mobs)
    function drawNpcs(c2) {
        if (!npcOn() && !Object.keys(mbwom.mobs).some(function (k) { return isNpc(mbwom.mobs[k]); })) return;
        const frank = window.mbwPlay && window.mbwPlay.frank; if (!(frank && frank.complete && frank.naturalWidth >= 272)) return;
        const ts = tileSize, pw = ts * 16 / 11, ph = ts * 2, host = !S.mp || roomHost() || mpHost() || isAdminMe();
        const R = npcRoster();
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (!isNpc(m)) continue;
            const sx = (Number(m.x) - camera.x) * ts, sy = canvas.height - (-Number(m.y) - camera.y) * ts;
            if (sx < -pw * 2 || sx > canvas.width + pw * 2 || sy < -ph || sy > canvas.height + ph * 2) continue;
            const d = tmpOf(id), last = d.animX === undefined ? m.x : d.animX; d.animX = m.x;
            d.walkDist = (d.walkDist || 0) + Math.abs(m.x - last);
            const moving = Math.abs(m.x - last) > .002;
            let a = 'idle';
            if (m.dead > 0 || d.hurt > 0) a = 'hurt'; else if (d.swing > 0) a = 'mine'; else if (m.falling && Math.abs(Number(m.speedY) || 0) > .01) a = 'jump'; else if (moving) a = 'walk';
            const L = FR[a]; const fi = a === 'walk' ? L[Math.floor(d.walkDist / .32) % L.length] : a === 'mine' ? L[Math.floor(S.tick / 3) % L.length] : L[0];
            if (d.swing > 0) d.swing--;
            const sheet = skinSheet(m.skin) || frank;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(sx, sy);
            if (m.dead > 0) { c2.globalAlpha = Math.max(0, 1 - m.dead / 40); c2.rotate(Math.min(1.4, m.dead / 12) * (m.direction === 1 ? -1 : 1)); }
            c2.save();
            if (m.direction === 1) c2.scale(-1, 1);
            const nf = Math.max(1, Math.floor((sheet.naturalWidth || sheet.width) / 16)), ff = fi < nf ? fi : 0;
            if (window.mbwPlay.frameOf) c2.drawImage(window.mbwPlay.frameOf(sheet, ff), 0, 0, 16, 22, -pw / 2, -ph, pw, ph); else c2.drawImage(sheet, ff * 16, 0, 16, 22, -pw / 2, -ph, pw, ph);
            if (typeof drawMobArmorOverlay === 'function') { try { drawMobArmorOverlay(c2, m, -pw / 2, -ph, pw, ph, ff === 8 ? 'all' : (ff >= 1 && ff <= 3) ? 1 : 0); } catch (e) { /* nada */ } }
            const h = Array.isArray(m.handItems) && m.handItems[0];
            if (h && h[0] && window.mbwPlay.drawHeld) { try { window.mbwPlay.drawHeld(c2, h[0], fi, pw, ph); } catch (e) { /* nada */ } }
            if (d.hurt > 0) { c2.globalCompositeOperation = 'source-atop'; c2.fillStyle = 'rgba(255,0,0,0.35)'; c2.fillRect(-pw / 2, -ph, pw, ph); }
            c2.restore();
            if (!(m.dead > 0)) {
                const E = R[m.mbweNPC.id], nm = (E && E.n) || m.mbweNPC.n || 'Player', label = nm;
                const fs = Math.max(10, Math.round(ts * 0.42));
                c2.font = 'bold ' + fs + 'px Arial, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'bottom';
                const tw = c2.measureText(label).width;
                c2.fillStyle = 'rgba(0,0,0,0.45)'; c2.fillRect(-tw / 2 - 4, -ph - fs - 8, tw + 8, fs + 5);
                c2.fillStyle = '#fff'; c2.fillText(label, 0, -ph - 5);
            }
            c2.restore();
        }
    }
    // 📋 para las listas de jugadores (Tab, pausa): los NPCs que andan por aquí
    const npcLast = {};                                                  // (los que vi hace poco: muertos y reapareciendo siguen en la lista)
    function npcList() {
        const R = npcRoster(), out = [], seen = {}, now = Date.now();
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (!isNpc(m) || m.dead > 0) continue; const E = R[m.mbweNPC.id] || m.mbweNPC; if (!E.n || seen[m.mbweNPC.id]) continue; seen[m.mbweNPC.id] = 1; npcLast[m.mbweNPC.id] = { n: E.n, t: now, sk: String(m.skin || E.sk || '') }; out.push({ key: m.mbweNPC.id, mob: id, name: E.n, hp: m.health, fd: E.fd, sk: String(m.skin || E.sk || '') }); }
        const cap = Math.max(0, Number(npcCfg().n) || 0);                // (nunca más de los que hay configurados: los que se fueron de verdad no se quedan)
        for (const k in R) { const E = R[k]; if (!seen[k] && E && E.dead && E.on && E.n && out.length < cap) { seen[k] = 1; out.push({ key: k, mob: null, name: E.n, hp: 0, fd: E.fd, dead: true, sk: String(E.sk || '') }); } }
        for (const k in npcLast) { const L = npcLast[k]; if (seen[k]) continue; if (now - L.t < 25000 && out.length < cap) out.push({ key: k, mob: null, name: L.n, hp: 0, dead: true, sk: L.sk || '' }); else delete npcLast[k]; }
        return out;
    }
    // 🖥 en la lista de servidores: cuántos NPCs se suman (el anfitrión de la sala lo pone en la sala)
    function npcRoomCount() {
        try { const v = npcOn() ? npcCfg().n : 0; if (S.mp && typeof isHost !== 'undefined' && isHost && window.myRoomRef && S.npcRoomV !== v) { S.npcRoomV = v; window.myRoomRef.update({ npcs: v }); } } catch (e) { /* nada */ }
    }
    window.mbwPlay.npc = {
        on: npcOn, cfg: npcCfg, setCfg: npcSetCfg, list: npcList, roster: npcRoster, isNpc: isNpc,
        hostView: function () { return !S.mp || roomHost() || mpHost() || isAdminMe(); },     // (👑 solo el anfitrión sabe que son NPCs)
        canEdit: function () { return S.playing && (!S.mp || mpHost()) && (!S.mp || roomHost() || isAdminMe() || mpHost()); },   // (🎒 su inventario: quien lleva la partida)
        rec: function (key) { return npcRoster()[key] || null; },
        thank: function (key, uid, item, n) { const R = npcRoster()[key], mid = npcMobOf(key); if (R && mid) npcThank(R, mbwom.mobs[mid], uid, item, n); },   // (🎒 se lo dieron desde su inventario)
        changed: function (key) { const mid = npcMobOf(key); const R = npcRoster()[key]; if (mid && R) { npcEquip(R); npcSync(mbwom.mobs[mid]); } if (typeof worldDirty !== 'undefined') worldDirty = true; },
        tick: function () { const t = S.tick; S.tick = FPS * 2 * 1000 + 11; try { tickNpcs(); } finally { S.tick = t; } },
        think: function (id) { const m = mbwom.mobs[id]; if (isNpc(m)) npcThink(id, m); },
        craft: function (key) { const R = npcRoster()[key]; if (R) npcCraft(R); return R; },
        roomCount: npcRoomCount, name: npcName, kit: npcKit
    };
    window.mbwNpcHide = function (m) { return !!(window.mbwPlaying && (isNpc(m) || isGolem(m) || (window.mbwMMX && window.mbwMMX.isMob(m)))); };   // (main.js: jugando no se dibujan como mobs: 🤖 NPCs y 🛡 gólems)
    // 🍎 clic derecho sobre un aldeano / un aldeano zombie
    function villUse(mid, m, id) {
        if (isVill(m)) return vWinOpen(mid);
        if (isZVill(m) && id === 'gap') {
            const Z = m.mbweZV;
            if (!(Z.wk > Date.now()) || Z.cure) { if (!Z.cure) flashMsg(tr('vill_zv_hint', 'First throw a splash potion of weakness at him, then give him a golden apple.')); return !!Z.cure; }
            if (W().gamemode != 1) reduceSelected(1);
            if (mpFollow()) mpSend({ tipo: 'juego_vill', op: 'cure', id: mid, uid: lockMeUid(), s: mbwom.currentScene || 1 });
            else zvCureStart(m, lockMeUid());
            flashMsg('✨ ' + tr('vill_curing', 'The zombie villager is being cured... wait a moment.'));
            return true;
        }
        return false;
    }
    // (main.js) los aldeanos esconden su nombre hasta que les pasas el mouse por encima
    window.mbwMobLabelHide = function (m) {
        if (!m || !window.mbwPlaying) return false;
        if (isWither(m) || isGolem(m)) return true;                      // 💀 (su nombre va en la barra de jefe) · 🛡 (sin nombre, como en el juego)
        const on = (function () { try { const T = modTable(); return !!(T.villagers || T.mcmobs); } catch (e) { return false; } })();
        if (!on) return false;
        const vil = isVill(m) || isZVill(m) || (m.type === 'spawnskin' && !m.mbweNPC && (String(m.skin) === MI.VSKIN_BABY || Object.keys(MI.VSKIN).some(function (k) { return String(m.skin) === MI.VSKIN[k]; })));
        if (!vil) return false;
        const h = hoverMob(); return !(h && mbwom.mobs[h] === m);
    };
    // (main.js) el nombre que se ve arriba de los mobs
    window.mbwMobLabel = function (m) {
        if (!m) return null;
        const on = (function () { try { const T = modTable(); return !!(T.villagers || T.mcmobs); } catch (e) { return false; } })();
        if (isVill(m) && on) return vName(m).toUpperCase();
        if (on && m.type === 'spawnskin' && !m.mbweVillager) { if (String(m.skin) === MI.VSKIN_BABY) return tr('vill_baby', 'Baby Villager').toUpperCase(); for (const k in MI.VSKIN) if (String(m.skin) === MI.VSKIN[k]) return (k === 'nitwit' ? tr('vill_nitwit', 'Nitwit') : MI.VPROF[k] ? tr(MI.VPROF[k].name[0], MI.VPROF[k].name[1]) : tr('vill_villager', 'Villager')).toUpperCase(); }
        if (isZVill(m)) return tr('vill_zombie', 'Zombie Villager').toUpperCase();
        return null;
    };
    // (main.js) el aldeano bebé se ve más chico; el aldeano zombie, con la skin de aldeano en verde
    const ZVIMG = {}, ZV_SKIN = '71344';
    window.mbwVillDraw = function (m) {
        if (isGolem(m)) return { scale: 1.5 };                           // 🛡 1.5 veces más grande
        if (isWither(m)) { const W0 = m.mbweWither; return { scale: 1.75 * (W0.ph !== 1 ? .92 + .08 * Math.sin((W0.sp | 0) / 4) : 1) }; }   // 💀 grandote (apareciendo, palpita)
        if (isVill(m) && m.mbweVillager.bb > Date.now()) return { scale: .6 };
        if (isZVill(m)) {                                                // 🧟‍♂️ el aldeano zombie: su skin (71344)
            const zi = typeof window.getSpawnskinImage === 'function' ? window.getSpawnskinImage(ZV_SKIN) : null;
            if (zi && zi.naturalWidth && !zi.hasFailed) return { img: zi };
            const sk = String(m.mbweZV.skin || MI.VSKIN.none), c = ZVIMG[sk];
            if (c) return c.img ? { img: c.img } : null;
            const im = typeof window.getSpawnskinImage === 'function' ? window.getSpawnskinImage(sk) : null;
            if (!im || !im.naturalWidth || im.hasFailed) return null;
            if (im.__tainted) { ZVIMG[sk] = { img: null }; return null; }
            try {
                const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
                const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
                const D2 = g.getImageData(0, 0, cv.width, cv.height), p = D2.data;
                for (let i = 0; i < p.length; i += 4) { const r = p[i], gg = p[i + 1], b = p[i + 2]; p[i] = r * .45; p[i + 1] = Math.min(255, gg * .75 + 60); p[i + 2] = b * .4; }
                g.putImageData(D2, 0, 0);
                const out = new Image(); ZVIMG[sk] = { img: null }; out.onload = function () { ZVIMG[sk].img = out; }; out.src = cv.toDataURL('image/png');
            } catch (e) { ZVIMG[sk] = { img: null }; }
            return null;
        }
        return null;
    };
    window.mbwVillagersOn = function () { try { const M0 = mbwom && mbwom.world && mbwom.world.mbweMods; return !!(M0 && (M0.villagers || M0.mcmobs)); } catch (e) { return false; } };

    K.def({
        drawNpcs: drawNpcs, isNpc: isNpc, npcAch: npcAch, npcCanHit: npcCanHit, npcDied: npcDied, npcDiff: npcDiff, npcMobHook: npcMobHook, npcOn: npcOn,
        npcRand: npcRand, npcRoster: npcRoster, npcZoned: npcZoned, tickNpcs: tickNpcs, villUse: villUse
    });
})();
