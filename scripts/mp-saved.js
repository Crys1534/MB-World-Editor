// ==========================================================
// 💾 SERVIDORES PERMANENTES: 9 LUGARES EN LÍNEA (va después de scripts/mp-extras.js)
//
//  · Hay 9 lugares ("slot1" … "slot9"). Cualquiera que tenga un servidor abierto lo puede volver permanente con la
//    casilla 💾 (menú del servidor o menú de pausa > Servidor), mientras quede un lugar libre.
//  · Cuando ya no queda nadie, el servidor sigue en la lista de servidores y cualquiera que pueda entrar
//    ("Quién puede entrar", baneados) lo ABRE y pasa a ser el anfitrión. Si el anfitrión se va y quedan jugadores,
//    otro sigue de anfitrión (y sigue guardando).
//  · Mientras está abierto, se guarda en Firebase 15 s después de abrirlo, cada minuto (si cambió) y al salir.
//    Jugando (Modo Jugar) se guarda lo que pasó jugando (menos en una prueba 🧪). Solo se guarda UNA copia por lugar.
//  · Su creador lo puede quitar (🗑 en la lista o quitando la casilla) y el lugar queda libre. Crystal (ADMINS) puede
//    quitar cualquiera.
//
//  Firebase:  saved_servers/slotN = datos pequeños para la lista (nombre, dueño, foto, ajustes, rev...)
//             saved_worlds/slotN/r/<rev>/<n> = el mundo, comprimido (gzip) en pedazos de 512 KB
//  (El servidor que antes estaba en "mbweCrystal" se pasa solo al primer lugar libre.)
// ==========================================================
(function () {
    'use strict';
    const META = 'saved_servers', DATA = 'saved_worlds';
    const SLOTS = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7', 'slot8', 'slot9'];
    const LEGACY = 'mbweCrystal';
    // las cuentas de Crystal (Web, APK, Local/Admin, PC, Tablet): pueden quitar cualquier servidor permanente
    const ADMINS = ['usr_7tsrn0vvl', 'usr_4dc3r36gm', 'usr_e6hrzt2ju', 'usr_1ryd13wnc', 'usr_l7jbkwc50'];
    const CHUNK = 512 * 1024;
    const EVERY = 60 * 1000;               // guardar cada minuto (si algo cambió)
    const FIRST = 15 * 1000;               // primer guardado: 15 s después de abrirlo
    const LOCK_MS = 90 * 1000;
    const CLAIM_MS = 3 * 60 * 1000;        // un lugar apartado que nunca llegó a guardarse se vuelve a liberar

    function tr(k, fb, vars) { return typeof window.tmsg === 'function' ? window.tmsg(k, fb, vars) : String(fb).replace(/\{(\w+)\}/g, (m, v) => (vars && vars[v] !== undefined ? vars[v] : m)); }
    function db() { return typeof database !== 'undefined' && database ? database : null; }
    function inMp() { return typeof isMultiplayer !== 'undefined' && !!isMultiplayer; }
    function amHost() { return typeof isHost !== 'undefined' && !!isHost; }
    function myUid() { return localStorage.getItem('mbw_uid'); }
    function myName() { return localStorage.getItem('mbw_username') || 'Player'; }
    function admins() { return ADMINS.concat(Array.isArray(window.MBW_SAVED_ADMINS) ? window.MBW_SAVED_ADMINS : []); }
    function isAdmin() { return admins().indexOf(myUid()) >= 0; }
    function isAdminUid(u) { return !!u && admins().indexOf(String(u)) >= 0; }
    // 👑 ¿soy su CREADOR? (Las cuentas de Crystal cuentan como una sola persona: si lo creó una cuenta de Crystal, cualquier otra
    //    de sus cuentas también.) Cualquiera que lo vea lo puede ABRIR y jugar, pero solo su creador es "el anfitrión" (comandos,
    //    expulsar, ver el mundo en el editor, abrir cofres protegidos...) y solo él juega con el Player del mundo: los demás usan
    //    SU propio jugador (inventario, posición, vida...), guardado en el mundo como los de los invitados (mbwePlayers).
    function isOwner(s) { const me = myUid(); return !!s && (s.ownerUid === me || (isAdminUid(s.ownerUid) && isAdmin())); }
    function canOpen(s) { return !!s && canSee(s); }
    // 👑 ¿tengo los poderes de anfitrión? Fuera de un servidor permanente: el anfitrión de la sala. En uno: solo su creador.
    window.mbwIsBoss = function () {
        if (!inMp()) return true;
        if (!amHost()) return false;
        const o = window.mpSlotOwner;
        if (!mySlot() || !o || !o.uid) return true;
        return isOwner({ ownerUid: o.uid });
    };

    // ✉ ¿puedo invitar gente a este servidor? En un servidor permanente de Crystal: SOLO Crystal (aunque no sea la anfitriona
    //    de la sala en ese momento). En los demás: el anfitrión, como siempre.
    window.mbwCanInvite = function () {
        if (!inMp()) return false;
        const cfg = amHost() ? { slot: window.mpSlot, slotOwner: window.mpSlotOwner } : (window.mpRoomCfg || {});
        if (okSlot(cfg.slot) && cfg.slotOwner && cfg.slotOwner.uid && isAdminUid(cfg.slotOwner.uid)) return isAdmin();
        return amHost();
    };
    window.mbwInviteSlot = function () {                               // (el lugar del servidor permanente en el que estoy, si es uno)
        const cfg = amHost() ? { slot: window.mpSlot } : (window.mpRoomCfg || {});
        return inMp() && okSlot(cfg.slot) ? cfg.slot : null;
    };
    // 👑 ¿soy el CREADOR del servidor permanente en el que estoy? (aunque lo haya abierto otro y yo haya entrado de invitado)
    window.mbwIsSlotOwner = function () {
        if (!inMp()) return false;
        const cfg = amHost() ? { slot: window.mpSlot, slotOwner: window.mpSlotOwner } : (window.mpRoomCfg || {});
        return !!(cfg.slot && cfg.slotOwner && cfg.slotOwner.uid && isOwner({ ownerUid: cfg.slotOwner.uid }));
    };
    // ------------------------------------------------------------------ 🧍 jugar con MI jugador en el servidor de otro
    //  Al abrirlo alguien que no es su creador: el Player del mundo (el del creador) se guarda en mbwePlayers[creador] y se pone
    //  el MÍO (o uno nuevo en el /home, con el inventario vacío). Al subir el mundo se hace al revés solo en lo que se sube:
    //  el Player del archivo sigue siendo siempre el del creador y el mío queda en mbwePlayers[yo].
    const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));
    function playerOf(w) {
        return { x: Number(w.worldX), y: Number(w.worldY), s: (typeof mbwom !== 'undefined' && mbwom.currentScene) || 1, inv: clone(w.inventoryList || []), armors: clone(w.armors || []),
            health: Number(w.health), food: Number(w.food), th: isFinite(Number(w.mbweThirst)) ? Number(w.mbweThirst) : 1000, xp: Number(w.experience) || 0, sel: w.selectedInventoryItem | 0, gm: Number(w.gamemode) || 0, eff: clone(w.effects || {}) };
    }
    function spawnOf(w) {
        const sp = typeof mbwom !== 'undefined' ? mbwom.spawnPoint : null;
        if (Array.isArray(sp) && isFinite(Number(sp[0])) && isFinite(Number(sp[1]))) return { x: Number(sp[0]), y: Number(sp[1]) };
        if (sp && isFinite(Number(sp.x)) && isFinite(Number(sp.y))) return { x: Number(sp.x), y: Number(sp.y) };
        return { x: Number(w.worldX), y: Number(w.worldY) };
    }
    function putPlayer(w, d) {
        const sc = (typeof mbwom !== 'undefined' && mbwom.currentScene) || 1;
        const here = d && isFinite(Number(d.x)) && isFinite(Number(d.y)) && (d.s == null || Number(d.s) === sc);
        const pos = here ? { x: Number(d.x), y: Number(d.y) } : spawnOf(w);
        w.worldX = pos.x; w.worldY = pos.y;
        w.inventoryList = d && Array.isArray(d.inv) ? clone(d.inv) : [];
        while (w.inventoryList.length < 45) w.inventoryList.push(['air', 0, 0, {}]);
        w.armors = d && Array.isArray(d.armors) ? clone(d.armors) : [];
        while (w.armors.length < 4) w.armors.push(['air', 0, {}]);
        w.health = d && Number(d.health) > 0 ? Number(d.health) : 20;
        w.food = d && isFinite(Number(d.food)) ? Number(d.food) : 1000;   // (🍗 nuevo: hambre llena)
        w.mbweThirst = d && isFinite(Number(d.th)) ? Number(d.th) : 1000;   // (🥤 mod Thirst: nuevo = sin sed)
        w.experience = d && isFinite(Number(d.xp)) ? Number(d.xp) : 0;
        w.selectedInventoryItem = d && isFinite(Number(d.sel)) ? Number(d.sel) | 0 : 0;
        // (🎮 jugador nuevo, o datos viejos sin modo: el modo de los NUEVOS del servidor — nunca el del creador)
        const g0 = isFinite(Number(w.mbweNewGm)) && w.mbweNewGm !== null && w.mbweNewGm !== '' ? Number(w.mbweNewGm) | 0 : 0;
        w.gamemode = d && d.gm != null && isFinite(Number(d.gm)) ? Number(d.gm) | 0 : g0;
        if (!d) w.dead = 0;
        w.effects = d && d.eff && typeof d.eff === 'object' ? clone(d.eff) : {};   // (🧪 las pociones de cada quien)
        w.fly = Number(w.gamemode) === 3;
        w.xSpeed = 0; w.ySpeed = 0;
    }
    const asGuest = { owner: null, ownerName: '' };                  // (abierto por alguien que no es el creador)
    function swapInMine(w, ownerUid, ownerName) {
        const me = myUid();
        const P = w.mbwePlayers = (w.mbwePlayers && typeof w.mbwePlayers === 'object') ? w.mbwePlayers : {};
        const prev = P[ownerUid] || {};
        P[ownerUid] = Object.assign(prev, playerOf(w), { name: String(ownerName || prev.name || 'Player'), last: prev.last || Date.now() });
        const mine = P[me];
        putPlayer(w, mine && Array.isArray(mine.inv) ? mine : null);
        P[me] = Object.assign(mine || {}, { name: myName(), last: Date.now() });
        asGuest.owner = ownerUid; asGuest.ownerName = ownerName;
    }
    // (al subirlo) por un momento el Player del mundo vuelve a ser el del creador; lo mío va a mbwePlayers[yo]
    function withOwnerPlayer(w, fn) {
        if (!asGuest.owner || !w) return fn();
        const me = myUid();
        const P = w.mbwePlayers = (w.mbwePlayers && typeof w.mbwePlayers === 'object') ? w.mbwePlayers : {};
        const live = playerOf(w), liveFly = w.fly, liveSpd = [w.xSpeed, w.ySpeed];
        P[me] = Object.assign(P[me] || {}, live, { name: myName(), last: Date.now() });
        const own = P[asGuest.owner];
        putPlayer(w, own && Array.isArray(own.inv) ? own : null);
        try { return fn(); } finally {
            w.worldX = live.x; w.worldY = live.y; w.inventoryList = clone(live.inv); w.armors = clone(live.armors); w.health = live.health; w.food = live.food; w.mbweThirst = live.th;
            w.experience = live.xp; w.selectedInventoryItem = live.sel; w.gamemode = live.gm; w.effects = clone(live.eff || {}); w.fly = liveFly; w.xSpeed = liveSpd[0]; w.ySpeed = liveSpd[1];
        }
    }
    window.mbwSavedAsGuest = function () { return asGuest.owner ? { owner: asGuest.owner, name: asGuest.ownerName } : null; };
    const okSlot = (k) => SLOTS.indexOf(String(k)) >= 0;
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
    function toast(title, body) {
        if (typeof window.mpToast === 'function') window.mpToast(title, body || '');
        else if (typeof showDesktopNotification === 'function') showDesktopNotification(title, body || '', 'assets/default pfp.png');
    }
    function fm() { return window.fileManager || (typeof fileManager !== 'undefined' ? fileManager : null); }

    // ------------------------------------------------------------------ comprimir (gzip + base64)
    async function pack(str) {
        if (typeof CompressionStream === 'undefined') return 'raw:' + str;
        const buf = await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
        const u8 = new Uint8Array(buf); let bin = '';
        for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return 'gz:' + btoa(bin);
    }
    async function unpack(s) {
        s = String(s || '');
        if (s.slice(0, 4) === 'raw:') return s.slice(4);
        if (s.slice(0, 3) !== 'gz:') throw new Error('bad data');
        const bin = atob(s.slice(3)), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    }
    // ✂ GUARDAR SOLO LO QUE CAMBIÓ: el mundo se reparte en pedazos FIJOS por lo que son (no por letras): cada lista grande
    //    (las columnas de bloques de cada dimensión) de 128 en 128 columnas, cada lista de datos grande (agua, estados, cofres...)
    //    en 16 montones según su clave, y lo chico entero. Así poner un bloque cambia 1 pedazo y los demás quedan iguales. Cada
    //    pedazo se guarda comprimido con su "huella" de nombre (saved_worlds/slotN/r/<huella>/0); al guardar solo se suben los
    //    pedazos nuevos y se borran los que ya nadie usa. (Los mundos guardados antes, de un solo bloque, se siguen abriendo igual.)
    const PIECE_BIG = 48 * 1024, LIST_GROUP = 128, DICT_BUCKETS = 16;
    function keyBucket(k) { let h = 0; for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0; return (h >>> 0) % DICT_BUCKETS; }
    function splitWorld(json) {
        const obj = JSON.parse(json), out = [];
        Object.keys(obj).forEach(function (k) {
            const v = obj[k], str = JSON.stringify(v);
            if (str === undefined) return;
            if (str.length < PIECE_BIG || v === null || typeof v !== 'object') { out.push({ k: k, t: 'w', s: str }); return; }
            if (Array.isArray(v)) { for (let i = 0; i < v.length; i += LIST_GROUP) out.push({ k: k, t: 'l', s: JSON.stringify(v.slice(i, i + LIST_GROUP)) }); return; }
            const B = []; for (let b = 0; b < DICT_BUCKETS; b++) B.push({});
            Object.keys(v).forEach(function (kk) { B[keyBucket(kk)][kk] = v[kk]; });
            B.forEach(function (o) { if (Object.keys(o).length) out.push({ k: k, t: 'd', s: JSON.stringify(o) }); });
        });
        return out;
    }
    function pieceId(p) { return 'c' + hash(p).replace(':', 'x'); }
    async function readWorld(k, meta, onProg) {
        const D = db();
        if (meta.pieces && meta.rev) {
            const raw = (await D.ref(DATA + '/' + k + '/r/' + meta.rev + '/0').once('value')).val();
            if (typeof raw !== 'string') throw new Error('missing piece list');
            const list = JSON.parse(raw).map(function (q) { const a = String(q).split('~'); return { t: a[0], k: a[1], id: a[2] }; });
            const uniq = Array.from(new Set(list.map(q => q.id))); let got = 0;
            const map = {};
            for (let i = 0; i < uniq.length; i += 12) {                       // (de 12 en 12)
                await Promise.all(uniq.slice(i, i + 12).map(id => D.ref(DATA + '/' + k + '/r/' + id + '/0').once('value').then(async sn => {
                    const v = sn.val(); if (typeof v !== 'string') throw new Error('missing piece ' + id);
                    map[id] = await unpack(v); got++; if (onProg) onProg(got, uniq.length);
                })));
            }
            const obj = {};
            list.forEach(function (q) {
                const v = JSON.parse(map[q.id]);
                if (q.t === 'l') { if (!Array.isArray(obj[q.k])) obj[q.k] = []; Array.prototype.push.apply(obj[q.k], v); }
                else if (q.t === 'd') { if (!obj[q.k] || typeof obj[q.k] !== 'object') obj[q.k] = {}; Object.assign(obj[q.k], v); }
                else obj[q.k] = v;
            });
            return JSON.stringify(obj);
        }
        if (!meta.rev) throw new Error('no world');
        const n = Math.max(1, Number(meta.chunks) || 1); let got = 0;
        const parts = await Promise.all(Array.from({ length: n }, (_, i) => D.ref(DATA + '/' + k + '/r/' + meta.rev + '/' + i).once('value').then(sn => { got++; if (onProg) onProg(got, n); return sn.val(); })));
        if (parts.some(p => typeof p !== 'string')) throw new Error('missing pieces');
        return await unpack(parts.join(''));
    }
    // sube los pedazos que faltan; devuelve la lista ("tipo~clave~huella") y cuánto se subió
    async function writePieces(k, json, have) {
        const D = db(), pieces = splitWorld(json), list = [], todo = {};
        pieces.forEach(function (p) { const id = pieceId(p.s); list.push(p.t + '~' + p.k + '~' + id); if (!have.has(id)) todo[id] = p.s; });
        const ids = Object.keys(todo); let bytes = 0;
        for (let i = 0; i < ids.length; i += 8) {                             // (de 8 en 8)
            await Promise.all(ids.slice(i, i + 8).map(async function (id) { const data = await pack(todo[id]); bytes += data.length; await D.ref(DATA + '/' + k + '/r/' + id + '/0').set(data); }));
        }
        return { parts: list, ids: Array.from(new Set(list.map(q => q.split('~')[2]))), bytes: bytes, sent: ids.length };
    }
    function hash(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + s.length; }

    // ------------------------------------------------------------------ guardar
    const st = { last: null, lastAt: 0, busy: false, started: 0, status: '', denied: false };
    function mySlot() { return okSlot(window.mpSlot) ? window.mpSlot : null; }
    function canSave() {
        return !st.denied && !!mySlot() && inMp() && amHost() && !window.mpMigrating && !!db() && typeof mbwom !== 'undefined' && !!mbwom.world;
    }
    // 🛡 Lo que se sube es SIEMPRE el mundo de la pestaña del servidor, y solo si ese mundo trae la marca de este lugar
    //    (mbweSlot = "slotN", se pone al abrirlo o al volverlo permanente). Antes se subía el mundo que estuviera a la vista:
    //    si el anfitrión tenía abierta otra pestaña (u otro mundo suyo), ESE mundo reemplazaba al servidor permanente.
    function tabs() { return typeof WorldTabsManager !== 'undefined' ? WorldTabsManager : null; }
    function serverTabGone() { const T = tabs(); return !!(window.mpWorldTabId && T && !T.openWorlds.some(w => w.id === window.mpWorldTabId)); }
    function onServerWorld(fn) {
        if (serverTabGone()) return null;                                   // (la pestaña del servidor ya se cerró: no hay nada que subir)
        return typeof window.mpWithServerTab === 'function' ? window.mpWithServerTab(fn) : fn();
    }
    let warnedAt = 0;
    function refuse(k, why) {
        st.status = 'blocked';
        console.warn('🛡 Servidor permanente ' + k + ': NO se guardó (' + why + ').');
        if (Date.now() - warnedAt > 60000) { warnedAt = Date.now(); toast('🛡 ' + tr('ss_guard_title', 'Permanent server protected'), tr('ss_guard_body', 'The world open now is not the server world, so it was NOT saved over the server.')); }
        return null;
    }
    function worldJson(k) {
        const F = fm(); if (!F || typeof F.prepareNetworkJson !== 'function') return null;
        const r = onServerWorld(function () {
            const w = typeof mbwom !== 'undefined' ? mbwom.world : null;
            if (!w || w.mbweSlot !== k) return { bad: w ? 'the world has no mark of ' + k + (w.mbweSlot ? ' (it is from ' + w.mbweSlot + ')' : '') : 'no world' };
            window.__mbwSaveLive = true;
            try { return withOwnerPlayer(w, function () { const d = F.prepareNetworkJson(); return { json: d && d.json }; }); } finally { window.__mbwSaveLive = false; }
        });
        if (!r) return refuse(k, 'the server tab is closed');
        if (r.bad) return refuse(k, r.bad);
        return r.json || null;
    }
    // la marca del lugar va en el mundo de la pestaña del servidor
    function stamp(k) { onServerWorld(function () { if (typeof mbwom !== 'undefined' && mbwom.world) { if (k) mbwom.world.mbweSlot = k; else delete mbwom.world.mbweSlot; } }); }
    // 👥 LISTA DE TODOS LOS QUE ALGUNA VEZ ENTRARON (saved_servers/slotN/roster/{uid} = { name, last }): no depende del mundo,
    //    así nadie se pierde de la lista del menú de pausa (aunque el mundo se haya reemplazado o lo hayan guardado otros).
    const rosterLocal = {}, rosterSent = {};
    function rosterTick() {
        const k = mySlot(), D = db();
        if (!k || !D || !inMp() || !amHost()) return;
        const now = Date.now(), list = [{ uid: myUid(), name: myName() }].concat(Array.isArray(window.roomPlayers) ? window.roomPlayers : []);
        list.forEach(function (p) {
            if (!p || !p.uid || !/^[\w-]{3,60}$/.test(String(p.uid))) return;
            const nm = String(p.name || p.username || 'Player').slice(0, 40);
            rosterLocal[p.uid] = { name: nm, last: now };
            const key = k + '|' + p.uid;
            if (rosterSent[key] && now - rosterSent[key] < 60000) return;      // (una vez por minuto por jugador)
            rosterSent[key] = now;
            D.ref(META + '/' + k + '/roster/' + p.uid).set({ name: nm, last: now }).catch(() => {});
        });
    }
    setInterval(function () { try { rosterTick(); } catch (e) { /* nada */ } }, 5000);
    function rosterNow() {
        watch();                                                     // (la lista guardada en línea, aunque no se haya abierto la pestaña Multiplayer)
        const k = mySlot() || (window.mpRoomCfg && window.mpRoomCfg.slot) || null;
        if (!okSlot(k)) return {};
        return Object.assign({}, (saved && saved[k] && saved[k].roster) || {}, k === mySlot() ? rosterLocal : {});
    }
    window.mbwIsPermServerWorld = function (w) { return !!(w && okSlot(w.mbweSlot)); };
    async function saveNow(why) {
        if (!canSave() || st.busy) return false;
        const k = mySlot();
        // (todo lo del mundo se toma AHORA, antes de esperar nada: si el anfitrión se está yendo, ya no estará después)
        let json;
        try { json = worldJson(k); } catch (e) { console.warn('💾 saved server: world', e); return false; }
        if (!json) return false;
        const h = hash(json);
        if (h === st.last && why !== 'force') { st.lastAt = Date.now(); return false; }
        const bans = {}; try { const B = mbwom.world.mbweBans; if (B && typeof B === 'object') Object.keys(B).forEach(u => { if (/^[\w-]{4,40}$/.test(u)) bans[u] = true; }); } catch (e) { /* nada */ }
        const owner = window.mpSlotOwner || { uid: myUid(), name: myName() };
        const cfg = {
            mapName: String(window.mpSelectedMapName || 'World').slice(0, 40),
            desc: String(window.mpRoomDesc || '').slice(0, 120),
            access: ['public', 'friends_only', 'private'].indexOf(window.multiplayerAccess) >= 0 ? window.multiplayerAccess : 'public',
            max: Math.max(2, Math.min(12, Number(window.multiplayerPlayerLimit) || 5)),
            perms: Object.assign({}, window.mpEditPerms || {}), levels: Object.assign({}, window.mpPermLevels || {}),
            permWorld: window.mpPermWorldKey || null
        };
        const thumb = String(window.mpSelectedMapThumb || '');
        st.busy = true; st.status = 'saving';
        try {
            const D = db();
            const mref = D.ref(META + '/' + k);
            const old = (await mref.once('value')).val() || {};
            if (old.ownerUid && owner.uid && old.ownerUid !== owner.uid) {      // (el lugar ya es de otro: se quitó y lo tomó alguien más)
                window.mpSlot = null; st.status = 'lost';
                return false;
            }
            let oldParts = [];                                                 // (los pedazos que ya están en línea)
            if (old.pieces && old.rev) { try { const raw = (await D.ref(DATA + '/' + k + '/r/' + old.rev + '/0').once('value')).val(); oldParts = JSON.parse(raw).map(function (q) { return String(q).split('~')[2]; }).filter(Boolean); } catch (e) { oldParts = []; } }
            const W = await writePieces(k, json, new Set(oldParts));          // ✂ solo los pedazos que cambiaron
            const rev = 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), n = W.ids.length, data = { length: W.bytes };
            await D.ref(DATA + '/' + k + '/r/' + rev + '/0').set(JSON.stringify(W.parts));   // (la lista de pedazos de esta versión)
            const meta = Object.assign({}, cfg, {
                ownerUid: old.ownerUid || owner.uid || myUid(), ownerName: String(old.ownerName || owner.name || myName()).slice(0, 40),
                lastHostName: myName().slice(0, 40),
                mapThumb: (thumb.length < 90000 && /^(assets\/|data:image\/(png|jpeg|webp);base64,)/.test(thumb)) ? thumb : (old.mapThumb || null),
                bans: bans, rev: rev, chunks: n, pieces: true, bytes: data.length, rawBytes: json.length,
                roster: Object.assign({}, old.roster || {}, rosterLocal),          // 👥 todos los que alguna vez entraron
                npcs: (function () { try { const w = mbwom.world, on = w && w.mbweMods && w.mbweMods.npcs, c = (w && w.mbweNpcCfg) || {}; return on ? Math.max(0, Math.min(10, c.n == null ? 3 : Number(c.n) | 0)) : 0; } catch (e) { return 0; } })(),   // 🤖 (en la lista se suman)
                savedAt: firebase.database.ServerValue.TIMESTAMP, v: 4
            });
            await mref.set(meta);
            if (old.rev && old.rev !== rev) D.ref(DATA + '/' + k + '/r/' + old.rev).remove().catch(() => {});   // (la versión anterior: su lista de pedazos, o el guardado viejo de un solo bloque)
            const keep = new Set(W.ids);
            oldParts.forEach(function (id) { if (!keep.has(id)) D.ref(DATA + '/' + k + '/r/' + id).remove().catch(() => {}); });   // (pedazos que ya nadie usa)
            st.last = h; st.lastAt = Date.now(); st.status = 'saved';
            console.log('💾 Servidor permanente guardado en línea (' + k + ', subió ' + W.sent + ' de ' + n + ' pedazos, ' + (W.bytes / 1024).toFixed(0) + ' KB, ' + why + ')');
            return true;
        } catch (e) {
            st.status = 'error';
            // (si Firebase todavía no tiene las reglas de saved_servers / saved_worlds, no se vuelve a intentar en esta sesión)
            if (/permission/i.test(String(e && (e.code || e.message)))) { st.denied = true; console.warn('💾 Servidores permanentes: Firebase no deja escribir en saved_servers / saved_worlds (faltan las reglas).'); }
            else console.warn('💾 saved server: upload failed', e);
            return false;
        } finally { st.busy = false; }
    }
    setInterval(function () {
        if (!canSave()) { if (!inMp()) st.started = 0; return; }
        const now = Date.now();
        if (!st.started) st.started = now;
        if (st.lastAt === 0) { if (now - st.started >= FIRST) saveNow('first'); return; }
        if (now - st.lastAt >= EVERY) saveNow('auto');
    }, 5000);
    // al salir del servidor (el anfitrión): se guarda antes de cerrar
    const origDisc = window.disconnectFromMultiplayer;
    if (typeof origDisc === 'function') {
        window.disconnectFromMultiplayer = function () {
            try { if (canSave()) saveNow('leave'); } catch (e) { /* nada */ }
            st.started = 0; st.lastAt = 0; st.last = null; asGuest.owner = null; asGuest.ownerName = "";
            window.mpSlot = null; window.mpSlotOwner = null;
            return origDisc.apply(this, arguments);
        };
    }

    // ------------------------------------------------------------------ la lista de servidores
    let saved = null, watching = false;
    const listeners = [];
    function watch(cb) {
        if (cb && listeners.indexOf(cb) < 0) listeners.push(cb);
        const D = db(); if (!D || watching) return;
        watching = true;
        D.ref(META).on('value', function (snap) {
            saved = snap.val() || {};
            migrateLegacy();
            listeners.forEach(f => { try { f(); } catch (e) { /* nada */ } });
        }, function () { saved = {}; watching = false; });   // (sin permiso para leer: no hay lista)
    }
    function friendsOf() { return (typeof misAmigosConfirmados !== 'undefined' && Array.isArray(misAmigosConfirmados)) ? misAmigosConfirmados : []; }
    function canSee(s) {
        const me = myUid();
        if (s.ownerUid === me || isAdmin()) return true;
        if (s.bans && me && s.bans[me]) return false;
        if (s.access === 'private') return false;
        if (s.access === 'friends_only') return friendsOf().indexOf(s.ownerUid) >= 0;
        return true;
    }
    const canRemove = (s) => !!s && (s.ownerUid === myUid() || isAdmin());
    function ago(ts) {
        const sec = Math.max(0, (Date.now() - Number(ts || 0)) / 1000);
        let lang = 'en'; try { lang = (localStorage.getItem('mbw_lang') || document.documentElement.lang || 'en').slice(0, 2); } catch (e) { /* nada */ }
        try {
            const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
            if (sec < 60) return rtf.format(0, 'second');
            if (sec < 3600) return rtf.format(-Math.round(sec / 60), 'minute');
            if (sec < 86400) return rtf.format(-Math.round(sec / 3600), 'hour');
            return rtf.format(-Math.round(sec / 86400), 'day');
        } catch (e) { return new Date(Number(ts)).toLocaleString(); }
    }
    function used() { return SLOTS.filter(k => saved && saved[k] && (saved[k].rev || (Date.now() - Number(saved[k].claimedAt || 0) < CLAIM_MS))); }
    function html(active) {
        watch();
        if (!saved) return '';
        const live = {}; Object.keys(active || {}).forEach(id => { const a = active[id]; if (a && okSlot(a.slot)) live[a.slot] = id; });
        let out = '', count = 0;
        SLOTS.filter(k => saved[k] && saved[k].rev).sort((a, b) => Number(saved[b].savedAt || 0) - Number(saved[a].savedAt || 0)).forEach(function (k) {
            const s = saved[k];
            if (live[k] || !canSee(s)) return;                      // (abierto ahora: sale arriba como siempre)
            const raw = String(s.mapThumb || '');
            const thumb = /^(assets\/[\w\- .\/]+\.(png|jpg|jpeg|gif|webp)|data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+)$/i.test(raw) ? raw : 'assets/Superflat World.png';
            const desc = s.desc ? `<span class="srv-desc">${esc(String(s.desc).slice(0, 120))}</span>` : '';
            count++;
            const tools = (isAdmin() ? `<button type="button" class="srv-icon ss-adm ss-dl" data-ss="${k}" title="${esc(tr('ss_dl_tip', 'Download the world of this server (.mbw)'))}">⬇</button><button type="button" class="srv-icon ss-adm ss-rep" data-ss="${k}" title="${esc(tr('ss_rep_tip', 'Replace the world of this server with a .mbw file (only Crystal)'))}">📤</button>` : '')
                + (canRemove(s) ? `<button type="button" class="srv-icon ss-del" data-ss="${k}" title="${esc(tr('ss_delete', 'Remove'))}">🗑</button>` : '');
            // 🃏 tarjeta cuadrada (como My Worlds): foto arriba (con los jugadores y los botones de admin), nombre, creador y ABRIR
            out += `
                <div class="srv-card srv-perm ss-row">
                    <div class="srv-thumb" style="background-image: url(&quot;${esc(thumb)}&quot;);">
                        <span class="srv-count">👥 ${Math.min(Number(s.max) | 0, Number(s.npcs) | 0)}/${Number(s.max) | 0}</span>
                        <span class="srv-badge srv-badge-perm">💾 ${esc(tr('ss_badge', 'PERMANENT'))}</span>
                        ${tools ? `<div class="srv-tools">${tools}</div>` : ''}
                    </div>
                    <div class="srv-info">
                        <strong class="srv-name" title="${esc(s.mapName || 'World')}">${esc(s.mapName || 'World')}</strong>
                        ${desc}
                    </div>
                    <div class="srv-actions">
                        <button type="button" class="srv-go srv-go-join ss-open" data-ss="${k}">${esc(tr('srv_join', 'JOIN'))}</button>
                    </div>
                </div>`;
        });
        return count ? out : '';                                    // (sin título: las tarjetas PERMANENTE ya lo dicen)
    }
    function bind(root) {
        if (!root) return;
        root.querySelectorAll('.ss-open').forEach(b => b.addEventListener('click', () => openSaved(b.getAttribute('data-ss'))));
        root.querySelectorAll('.ss-dl').forEach(b => b.addEventListener('click', () => downloadSaved(b.getAttribute('data-ss'))));
        root.querySelectorAll('.ss-rep').forEach(b => b.addEventListener('click', () => pickReplace(b.getAttribute('data-ss'))));
        root.querySelectorAll('.ss-del').forEach(b => b.addEventListener('click', () => {
            const k = b.getAttribute('data-ss'), s = saved && saved[k];
            if (!canRemove(s)) return;
            if (!confirm(tr('ss_delete_confirm', 'Remove this permanent server? The world saved online is deleted and the place is free for another server (your own copies are not touched).'))) return;
            removeSaved(k);
        }));
    }
    function removeSaved(k) {
        const D = db(); if (!D || !okSlot(k)) return Promise.resolve();
        if (saved && saved[k] && !canRemove(saved[k])) return Promise.resolve();
        if (window.mpSlot === k) { window.mpSlot = null; window.mpSlotOwner = null; stamp(null); try { if (window.myRoomRef) window.myRoomRef.update({ slot: null }); } catch (e) { /* nada */ } }
        return Promise.all([D.ref(DATA + '/' + k).remove(), D.ref(META + '/' + k).remove()]).catch(e => console.warn('💾 delete', e));
    }

    // ------------------------------------------------------------------ 🛠 solo Crystal: bajar o REEMPLAZAR el mundo de un servidor permanente
    //  (para arreglar uno que se reemplazó por error: subes tu .mbw bueno y queda como el mundo del servidor; dueño y ajustes no cambian)
    async function readSaved(k) {
        const D = db(); const meta = (await D.ref(META + '/' + k).once('value')).val();
        if (!meta || !meta.rev) throw new Error('no world');
        return { meta: meta, json: await readWorld(k, meta) };
    }
    async function downloadSaved(k) {
        if (!isAdmin() || !okSlot(k) || !db()) return;
        try {
            const r = await readSaved(k);
            const text = (typeof mbwAlgorithm !== 'undefined' && mbwAlgorithm.encode) ? mbwAlgorithm.encode(r.json) : r.json;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
            a.download = String(r.meta.mapName || 'World').replace(/[\\/:*?"<>|]/g, '_') + ' (' + k + ').mbw';
            document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        } catch (e) { console.warn('💾 download saved', e); alert(tr('ss_dl_fail', 'Could not download the world of this server.')); }
    }
    function pickReplace(k) {
        if (!isAdmin() || !okSlot(k)) return;
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.mbw,application/json,text/plain';
        inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; if (f) { const rd = new FileReader(); rd.onload = () => replaceSaved(k, String(rd.result || ''), f.name); rd.readAsText(f); } });
        inp.click();
    }
    async function replaceSaved(k, raw, fileName) {
        const D = db(); if (!D || !isAdmin() || !okSlot(k)) return false;
        let world;
        try {
            const json = /^\s*\{/.test(raw.slice(0, 20)) ? raw : mbwAlgorithm.decode(raw);
            world = JSON.parse(json);
            if (!world || typeof world !== 'object' || !Array.isArray(world.scene1)) throw new Error('not a world');
        } catch (e) { alert(tr('ss_rep_bad', 'That file is not a Mine Blocks world (.mbw).')); return false; }
        const act = window.__mbwLastServers || {};
        if (Object.keys(act).some(id => act[id] && act[id].slot === k) || (inMp() && mySlot() === k)) { alert(tr('ss_rep_live', 'This server is open right now. Close it (nobody playing) and try again, or the host would save over it.')); return false; }
        const s = (saved && saved[k]) || {};
        if (!confirm(tr('ss_rep_confirm', 'Replace the world of the permanent server "{name}" ({slot}) with the file "{file}"?\n\nThe world that is online now is deleted (download it first with ⬇ if you want to keep it). The owner and the settings stay the same.', { name: s.mapName || 'World', slot: k, file: fileName || '' }))) return false;
        const me = myUid(), lockRef = D.ref(META + '/' + k + '/lock');
        const tx = await lockRef.transaction(cur => { if (cur && cur.uid !== me && Date.now() - Number(cur.at || 0) < LOCK_MS) return; return { uid: me, at: Date.now() }; }).catch(() => null);
        if (!tx || !tx.committed) { alert(tr('ss_busy', 'Someone else is opening this server right now. Try again in a moment.')); return false; }
        try {
            world.mbweSlot = k; world.mbweServerMap = true;             // 🛡 la marca de su lugar (y sigue siendo mapa de servidor)
            const json = JSON.stringify(world), data = await pack(json);
            const n = Math.ceil(data.length / CHUNK) || 1;
            const rev = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
            for (let i = 0; i < n; i++) await D.ref(DATA + '/' + k + '/r/' + rev + '/' + i).set(data.slice(i * CHUNK, (i + 1) * CHUNK));
            const mref = D.ref(META + '/' + k), old = (await mref.once('value')).val() || {};
            const meta = Object.assign({}, old, { rev: rev, chunks: n, pieces: null, bytes: data.length, rawBytes: json.length, savedAt: firebase.database.ServerValue.TIMESTAMP, lastHostName: myName().slice(0, 40), replacedBy: myName().slice(0, 40), v: 3 });
            delete meta.lock;
            await mref.set(meta);
            if (old.rev && old.rev !== rev && !old.pieces) D.ref(DATA + '/' + k + '/r/' + old.rev).remove().catch(() => {});
            if (old.pieces && old.rev) D.ref(DATA + '/' + k + '/r/' + old.rev + '/0').once('value').then(function (sn) { D.ref(DATA + '/' + k + '/r/' + old.rev).remove().catch(() => {}); try { JSON.parse(sn.val()).forEach(function (q) { const id = String(q).split('~')[2]; if (id) D.ref(DATA + '/' + k + '/r/' + id).remove().catch(() => {}); }); } catch (e) { /* nada */ } }).catch(() => {});   // (los pedazos de antes)
            console.log('🛠 Servidor permanente ' + k + ' reemplazado con ' + fileName + ' (' + (data.length / 1048576).toFixed(2) + ' MB)');
            toast('🛠 ' + tr('ss_rep_done_title', 'Server world replaced'), tr('ss_rep_done', '"{name}" now has the world of {file}.', { name: s.mapName || 'World', file: fileName || '' }));
            return true;
        } catch (e) {
            console.warn('🛠 replace saved', e);
            alert(tr('ss_rep_fail', 'Could not replace the world of this server.'));
            return false;
        } finally { lockRef.remove().catch(() => {}); }
    }

    // (el servidor de antes, en "mbweCrystal", pasa al primer lugar libre)
    let migrating = false;
    async function migrateLegacy() {
        const D = db(); if (!D || migrating || !saved) return;
        migrating = true;
        try {
            const old = (await D.ref(META + '/' + LEGACY).once('value')).val();
            if (!old || !old.rev) return;
            const k = SLOTS.find(s => !saved[s]); if (!k) return;
            const tx = await D.ref(META + '/' + k).transaction(cur => cur ? undefined : { claimedAt: Date.now(), ownerUid: old.ownerUid || null });
            if (!tx.committed) return;
            const n = Math.max(1, Number(old.chunks) || 1);
            for (let i = 0; i < n; i++) {
                const p = (await D.ref(DATA + '/' + LEGACY + '/r/' + old.rev + '/' + i).once('value')).val();
                if (typeof p !== 'string') { await D.ref(META + '/' + k).remove(); return; }
                await D.ref(DATA + '/' + k + '/r/' + old.rev + '/' + i).set(p);
            }
            const meta = Object.assign({}, old); delete meta.lock; meta.v = 3;
            await D.ref(META + '/' + k).set(meta);
            await Promise.all([D.ref(DATA + '/' + LEGACY).remove(), D.ref(META + '/' + LEGACY).remove()]);
            console.log('💾 Servidor permanente pasado de ' + LEGACY + ' a ' + k);
        } catch (e) { /* (sin permiso o ya lo pasó otro) */ } finally { migrating = false; }
    }

    // ------------------------------------------------------------------ abrirlo (cualquiera que pueda entrar: pasa a ser el anfitrión)
    const op = { busy: false };
    async function openSaved(k) {
        const D = db(); if (!D || op.busy || !okSlot(k)) return false;
        const s = saved && saved[k];
        if (!s || !s.rev || !canSee(s)) return false;
        // ¿alguien lo abrió hace un momento? Entonces se entra a ese
        const act = window.__mbwLastServers || {};
        const liveId = Object.keys(act).find(id => act[id] && act[id].slot === k);
        if (liveId) { if (typeof joinMultiplayerSession === 'function') joinMultiplayerSession(liveId); return true; }
        if (inMp()) {
            if (!confirm(tr('ss_leave_confirm', 'You are in a server. Leave it to open this one?'))) return false;
            try { window.disconnectFromMultiplayer(true); } catch (e) { /* nada */ }
        }
        op.busy = true;
        const me = myUid(), lockRef = D.ref(META + '/' + k + '/lock');
        try {
            // 🔒 que no lo abran dos personas a la vez
            const tx = await lockRef.transaction(function (cur) {
                if (cur && cur.uid !== me && Date.now() - Number(cur.at || 0) < LOCK_MS) return;
                return { uid: me, at: Date.now() };
            });
            if (!tx.committed) { alert(tr('ss_busy', 'Someone else is opening this server right now. Try again in a moment.')); return false; }
            toast('💾 ' + tr('ss_opening', 'Downloading the world…'), String(s.mapName || ''));
            if (typeof updateLoadingBar === 'function') { const ov = document.getElementById('loading-overlay'); if (ov) ov.style.display = 'flex'; updateLoadingBar(5, tr('ss_opening', 'Downloading the world…')); }
            const meta = (await D.ref(META + '/' + k).once('value')).val() || s;
            const json = await readWorld(k, meta, function (got, n) { if (typeof updateLoadingBar === 'function') updateLoadingBar(5 + Math.round(got / n * 15), tr('ss_opening', 'Downloading the world…')); });
            const fname = String(meta.mapName || 'World').replace(/[\\/:*?"<>|]/g, '_') + '.mbw';
            if (typeof window.loadWorldFromJson !== 'function') throw new Error('no loader');
            await window.loadWorldFromJson(json, fname, { fromServer: true });
            await new Promise(r => setTimeout(r, 300));
            try { mbwom.world.mbweServerMap = true; mbwom.world.mbweSlot = k; } catch (e) { /* nada */ }   // (un mapa de servidor: solo Play y Test · 🛡 la marca de su lugar)
            asGuest.owner = null; asGuest.ownerName = '';
            if (!isOwner(meta) && meta.ownerUid) { try { swapInMine(mbwom.world, meta.ownerUid, meta.ownerName); } catch (e) { console.warn('💾 my player', e); } }   // 🧍 juego con MI jugador
            window.mpSelectedMapName = meta.mapName || 'World';
            window.mpSelectedMapThumb = meta.mapThumb || null;
            window.mpSelectedMapData = null;
            window.multiplayerAccess = meta.access || 'public';
            window.multiplayerPlayerLimit = Math.max(2, Math.min(12, Number(meta.max) || 5));
            st.last = hash(json); st.lastAt = 0; st.started = 0;      // (recién bajado: no se vuelve a subir si nada cambia)
            window.hostMultiplayerSession({ perms: meta.perms || {}, levels: meta.levels || {}, desc: meta.desc || '', slot: k, slotOwner: { uid: meta.ownerUid || null, name: meta.ownerName || 'Player' }, server: true });
            if (meta.permWorld) window.mpPermWorldKey = meta.permWorld;
            if (typeof window.mpMarkServerTab === 'function') { try { window.mpMarkServerTab(); } catch (e) { /* nada */ } }
            const t0 = Date.now();
            const iv = setInterval(() => { if ((window.currentRoomId && amHost()) || Date.now() - t0 > 20000) { clearInterval(iv); lockRef.remove().catch(() => {}); } }, 500);
            if (window.mbwServerMap && window.mbwServerMap.startPlaying) window.mbwServerMap.startPlaying();
            toast('💾 ' + tr('ss_opened', 'Server open'), isOwner(meta) ? tr('ss_opened_body', 'You are the host of {name}.', { name: meta.mapName || 'World' }) : tr('ss_opened_guest', 'You opened {name}. You play with your own player; {owner} is still its host.', { name: meta.mapName || 'World', owner: meta.ownerName || 'Player' }));
            return true;
        } catch (e) {
            console.warn('💾 open saved server', e);
            lockRef.remove().catch(() => {});
            const ov = document.getElementById('loading-overlay'); if (ov) ov.style.display = 'none';
            alert(tr('ss_open_fail', 'Could not open the saved server.'));
            return false;
        } finally { op.busy = false; }
    }

    // ------------------------------------------------------------------ "hacerlo permanente" (casilla)
    async function setPermanent(on) {
        const D = db(); if (!D || !amHost() || !inMp()) return false;
        if (!on) {
            const k = mySlot(); if (!k) return true;
            const s = saved && saved[k];
            if (s && !canRemove(s)) { alert(tr('ss_not_yours', 'Only the person who made it permanent can remove it.')); return false; }
            if (!confirm(tr('ss_delete_confirm', 'Remove this permanent server? The world saved online is deleted and the place is free for another server (your own copies are not touched).'))) return false;
            await removeSaved(k);
            try { if (window.myRoomRef) window.myRoomRef.update({ slot: null }); } catch (e) { /* nada */ }
            sendCfg();
            return true;
        }
        if (mySlot()) return true;
        watch();
        // el primer lugar libre (se aparta con una transacción para que dos no tomen el mismo)
        let k = null;
        for (const s of SLOTS) {
            const tx = await D.ref(META + '/' + s).transaction(cur => {
                if (cur && (cur.rev || Date.now() - Number(cur.claimedAt || 0) < CLAIM_MS)) return;   // (ocupado)
                return { claimedAt: Date.now(), ownerUid: myUid(), ownerName: myName().slice(0, 40) };
            }).catch(() => null);
            if (tx && tx.committed) { k = s; break; }
        }
        if (!k) { alert(tr('ss_full', 'The 9 places for permanent servers are taken. When someone removes theirs, a place becomes free.')); return false; }
        window.mpSlot = k; window.mpSlotOwner = { uid: myUid(), name: myName() };
        stamp(k);                                                            // 🛡 el mundo del servidor queda marcado con su lugar
        try { if (window.myRoomRef) window.myRoomRef.update({ slot: k }); } catch (e) { /* nada */ }
        sendCfg();
        st.last = null; st.lastAt = 0; st.started = Date.now();
        saveNow('force');
        return true;
    }
    function sendCfg() { try { if (typeof enviarMensajeEnRed === 'function' && typeof window.mpHostCfg === 'function') enviarMensajeEnRed({ tipo: 'room_cfg', cfg: window.mpHostCfg() }); } catch (e) { /* nada */ } }
    function checkboxRow(cls) {
        if (!amHost() || !inMp() || !window.mpServerKind) return null;   // (solo en servidores, no en salas para editar juntos)
        watch();
        const lab = document.createElement('label'); lab.className = cls || 'ss-official';
        const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!mySlot();
        c.addEventListener('change', function () { c.disabled = true; setPermanent(c.checked).then(ok => { c.disabled = false; c.checked = !!mySlot(); if (!ok) c.checked = !!mySlot(); }); });
        const sp = document.createElement('span');
        const free = 9 - used().length;
        sp.textContent = '💾 ' + (mySlot() ? tr('ss_official_on', 'Permanent server (saved online)') : tr('ss_official_free', 'Make it permanent ({n} of 9 places free)', { n: Math.max(0, free) }));
        lab.title = tr('ss_official_tip', 'Saved online every minute and when the host leaves. When nobody is playing, anyone who can join can open it again from the server list and be the host.');
        lab.appendChild(c); lab.appendChild(sp);
        return lab;
    }

    window.mbwSavedServers = { canOpen: canOpen, roster: rosterNow, replace: replaceSaved, download: downloadSaved, ready: function () { return saved !== null && saved !== undefined; }, get: function (k) { return saved ? saved[k] || null : null; }, slots: SLOTS, watch: watch, html: html, bind: bind, open: openSaved, save: saveNow, remove: removeSaved, setPermanent: setPermanent, checkboxRow: checkboxRow, isAdmin: isAdmin, isAdminUid: isAdminUid, state: st, pack: pack, unpack: unpack, list: () => saved, used: used, SLOTS: SLOTS };
})();
