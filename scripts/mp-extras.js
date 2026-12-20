// 🌐 MULTIJUGADOR CHIQUITO, junto en un solo archivo (cada parte es independiente y sigue en el mismo orden):
//   🚪 pedir entrar a un mundo · 👑 el anfitrión se va / deshacer · 🛡 expulsar, banear, silenciar · 🔒 mapas de servidor ·
//   🩺 prueba de conexión · ＋ invitar · 🔗 links para entrar · 🌍 aviso de mundo abierto · 🎒 ver el inventario de otro jugador

// ====================================================================================================
// ▼▼▼ (antes: scripts/join-requests.js)
// ====================================================================================================
// ==========================================================
// 🚪 PEDIR ENTRAR AL MUNDO DE OTRO JUGADOR (lista "Online" del menú Multiplayer)
// · El que pide: botón "Ask to join" junto a la persona. Se guarda la solicitud en private_chats/jr_{suUID}/{miUID}
//   y se espera la respuesta (hasta 2 minutos).
//   ¿Por qué ahí y no en un nodo propio "join_requests"? Las reglas de Firebase del proyecto solo dejan escribir en los nodos
//   que ya existen (online_users, private_chats, typing_status...), así que un nodo nuevo se rechazaba y la otra persona
//   nunca recibía nada. "jr_..." nunca choca con un chat de verdad (esos se llaman usr_..._usr_...). Si ese lugar fallara,
//   se intenta en typing_status/jr_{suUID}/{miUID}; el que recibe escucha los dos.
// · El que está editando: le sale un aviso con Aceptar / Rechazar. Si acepta y todavía no tenía sala, se crea una sala
//   privada (no aparece en la lista pública) con el mundo que tiene abierto; la respuesta lleva el ID de la sala.
// · Al aceptar, el que pidió entra solo a la sala. Si rechaza (o no contesta), se le avisa.
// Todo usa Firebase (como las invitaciones y los amigos) y la conexión normal de PeerJS (scripts/multiplayer.js).
// ==========================================================
(function () {
    'use strict';
    const TTL = 120000;                      // una solicitud vale 2 minutos
    const COOLDOWN = 15000;                  // no se puede volver a pedir a la misma persona hasta pasados 15 s
    const SLOTS = ['private_chats/jr_', 'typing_status/jr_'];   // dónde se guardan (en orden de preferencia)
    const st = { sent: {}, watching: {}, pops: {}, hostReady: false, slotOf: {}, reqSlot: {}, offset: 0 };
    window.mbwJoinRequests = st;
    function me() { try { return localStorage.getItem('mbw_uid'); } catch (e) { return null; } }
    function myName() { return localStorage.getItem('mbw_username') || 'Player'; }
    function myPfp() { return localStorage.getItem('mbw_profile_pic') || 'assets/default pfp.png'; }
    function tr(k, fb, vars) { return typeof window.tmsg === 'function' ? window.tmsg(k, fb, vars) : fb.replace(/\{(\w+)\}/g, (m, v) => (vars && vars[v] !== undefined ? vars[v] : m)); }
    function toast(title, body, icon) { if (typeof window.mpToast === 'function') window.mpToast(title, body, icon); }
    function db() { return typeof database !== 'undefined' ? database : null; }
    function worldName() {
        const w = document.getElementById('filename-display');
        return (w && w.value) ? w.value : 'world';
    }
    function userInfo(uid) {
        const u = window.lastKnownUsers && window.lastKnownUsers[uid];
        return u ? { name: u.username || 'Player', pfp: u.pfp || 'assets/default pfp.png', world: u.worldName || '' } : { name: 'Player', pfp: 'assets/default pfp.png', world: '' };
    }
    function rerender() { if (typeof window.renderPresenceList === 'function') window.renderPresenceList(); }
    function path(slot, target, from) { return SLOTS[slot] + target + '/' + from; }
    function now() { return Date.now() + (st.offset || 0); }   // la hora del servidor (los relojes de las computadoras no siempre coinciden)
    // guarda en el primer lugar que Firebase acepte
    function writeFirst(target, from, value, i) {
        i = i || 0;
        const d = db();
        return d.ref(path(i, target, from)).set(value).then(() => i, (e) => {
            if (i + 1 < SLOTS.length) return writeFirst(target, from, value, i + 1);
            throw e;
        });
    }

    // ---------------------------------------------------------------- el que pide
    window.mbwJoinPending = function (uid) { const t = st.sent[uid]; return !!t && Date.now() - t < TTL; };
    window.mbwJoinCooling = function (uid) { const t = st.sent[uid]; return !!t && Date.now() - t < COOLDOWN; };
    window.requestJoinWorld = function (uid) {
        const d = db(), mine = me();
        if (!d || !mine || !uid || uid === mine) return false;
        if (typeof window.isBlocked === 'function' && window.isBlocked(uid)) return false;
        if (window.mbwJoinCooling(uid)) return false;
        const who = userInfo(uid);
        st.sent[uid] = Date.now();
        const req = { name: myName(), pfp: myPfp(), world: worldName(), status: 'pending', time: firebase.database.ServerValue.TIMESTAMP };
        writeFirst(uid, mine, req).then((slot) => {
            st.slotOf[uid] = slot;
            toast(tr('jr_sent_t', '🚪 Request sent'), tr('jr_sent', 'Waiting for {name} to let you in...', { name: who.name }), who.pfp);
            watchAnswer(uid, who);
        }, () => {
            delete st.sent[uid];
            toast(tr('jr_err_t', '⚠️ Request not sent'), tr('jr_err', 'Could not reach {name}. Check your connection and try again.', { name: who.name }), who.pfp);
            rerender();
        });
        rerender();
        setTimeout(rerender, COOLDOWN + 100);
        return true;
    };
    function watchAnswer(uid, who) {
        const d = db(), mine = me();
        const ref = d.ref(path(st.slotOf[uid] || 0, uid, mine));
        if (st.watching[uid]) ref.off('value', st.watching[uid]);
        let done = false;
        const finish = () => { done = true; ref.off('value', cb); delete st.watching[uid]; clearTimeout(timer); rerender(); };
        const cb = (snap) => {
            if (done) return;
            const v = snap.val();
            if (!v) return;
            if (v.status === 'accepted' && v.roomId) {
                finish();
                ref.remove();
                delete st.sent[uid];
                toast(tr('jr_ok_t', '✅ Request accepted'), tr('jr_ok', '{name} let you in. Joining their world...', { name: who.name }), who.pfp);
                joinRoom(String(v.roomId));
            } else if (v.status === 'declined' || v.status === 'busy') {
                finish();
                ref.remove();
                toast(tr('jr_no_t', '🚪 Request declined'), v.status === 'busy' ? tr('jr_busy', '{name} cannot receive players right now.', { name: who.name }) : tr('jr_no', '{name} did not let you in this time.', { name: who.name }), who.pfp);
            }
        };
        const timer = setTimeout(() => {
            if (done) return;
            finish();
            ref.once('value').then(s => { const v = s.val(); if (v && v.status === 'pending') ref.remove(); });
            toast(tr('jr_timeout_t', '🚪 No answer'), tr('jr_timeout', '{name} did not answer your request.', { name: who.name }), who.pfp);
        }, TTL);
        st.watching[uid] = cb;
        ref.on('value', cb);
    }
    function joinRoom(roomId) {
        try {
            if (typeof openFileMenu === 'function') openFileMenu('multiplayer');
            if (typeof setMpView === 'function') setMpView('join');
            const inp = document.getElementById('join-peer-id'); if (inp) inp.value = roomId;
        } catch (e) { /* sin interfaz */ }
        if (typeof window.joinMultiplayerSession === 'function') window.joinMultiplayerSession(roomId, true);
        st.lastJoin = roomId;
    }

    // ---------------------------------------------------------------- el que está editando
    function listen() {
        const d = db(), mine = me();
        if (!d || !mine || st.hostReady) return !!st.hostReady;
        st.hostReady = true;
        try { d.ref('.info/serverTimeOffset').on('value', (s) => { st.offset = Number(s && s.val()) || 0; }); } catch (e) { /* sin hora del servidor */ }
        SLOTS.forEach((slotPath, slot) => {
            const ref = d.ref(slotPath + mine);
            const fail = () => { /* sin permiso para leer aquí: se usa el otro lugar */ };
            ref.on('child_added', (snap) => onRequest(snap.key, snap.val(), slot), fail);
            ref.on('child_changed', (snap) => onRequest(snap.key, snap.val(), slot), fail);
            ref.on('child_removed', (snap) => { if (st.reqSlot[snap.key] === slot) closePop(snap.key); }, fail);
        });
        return true;
    }
    function myRef(fromUid) { return db().ref(path(st.reqSlot[fromUid] || 0, me(), fromUid)); }
    function onRequest(fromUid, req, slot) {
        if (!req || typeof req !== 'object' || req.status !== 'pending') { if (st.reqSlot[fromUid] === slot) closePop(fromUid); return; }
        st.reqSlot[fromUid] = slot;
        if (typeof window.isBlocked === 'function' && window.isBlocked(fromUid)) { myRef(fromUid).remove(); return; }
        const t = Number(req.time) || 0;
        if (t && now() - t > TTL + 30000) { myRef(fromUid).remove(); return; }   // vieja: ya nadie la espera
        if (typeof isMultiplayer !== 'undefined' && isMultiplayer && typeof isHost !== 'undefined' && !isHost) {   // estoy en la sala de otro
            myRef(fromUid).update({ status: 'busy' });
            return;
        }
        showPop(fromUid, req);
    }
    function showPop(fromUid, req) {
        closePop(fromUid);
        let stack = document.getElementById('jr-stack');
        if (!stack) { stack = document.createElement('div'); stack.id = 'jr-stack'; document.body.appendChild(stack); }
        const box = document.createElement('div');
        box.className = 'jr-pop'; box.dataset.uid = fromUid;
        const av = document.createElement('div'); av.className = 'jr-av';
        av.style.backgroundImage = 'url("' + String(window.isRealPfp && window.isRealPfp(req.pfp) ? req.pfp : 'assets/default pfp.png').replace(/"/g, '%22') + '")';
        const tx = document.createElement('div'); tx.className = 'jr-text';
        const b = document.createElement('b'); b.textContent = tr('jr_ask_t', '{name} wants to join your world', { name: String(req.name || 'Player').slice(0, 40) });
        const sm = document.createElement('span'); sm.textContent = tr('jr_ask', 'Let them in to edit "{world}" with you?', { world: worldName() });
        tx.appendChild(b); tx.appendChild(sm);
        const btns = document.createElement('div'); btns.className = 'jr-btns';
        const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'jr-ok'; ok.textContent = tr('jr_accept', 'Accept');
        const no = document.createElement('button'); no.type = 'button'; no.className = 'jr-no'; no.textContent = tr('jr_decline', 'Decline');
        ok.onclick = () => { ok.disabled = no.disabled = true; window.acceptJoinRequest(fromUid); };
        no.onclick = () => window.declineJoinRequest(fromUid);
        btns.appendChild(ok); btns.appendChild(no);
        box.appendChild(av); box.appendChild(tx); box.appendChild(btns);
        stack.appendChild(box);
        st.pops[fromUid] = { el: box, timer: setTimeout(() => closePop(fromUid), TTL) };
        if (window.mbSfx) window.mbSfx.notif('scavengerOtherFindItem'); else if (typeof audioManager !== 'undefined' && audioManager.playTone) { try { audioManager.playTone(660, 'sine', 0.12, 0.25); } catch (e) { /* sin sonido */ } }
    }
    function closePop(uid) {
        const p = st.pops[uid];
        if (!p) return;
        clearTimeout(p.timer); p.el.remove(); delete st.pops[uid];
    }
    // Una sala para recibir gente: la que ya tengo, o una nueva PRIVADA con el mundo abierto
    function ensureRoom() {
        return new Promise((resolve, reject) => {
            if (typeof isHost !== 'undefined' && isHost && window.currentRoomId) {
                // si ya está llena, se hace lugar para una persona más
                const full = typeof misClientes !== 'undefined' && misClientes.length >= window.multiplayerPlayerLimit - 1;
                if (full) { window.multiplayerPlayerLimit++; if (window.myRoomRef) window.myRoomRef.update({ maxPlayers: window.multiplayerPlayerLimit }); }
                resolve(window.currentRoomId); return;
            }
            if (typeof mbwom === 'undefined' || !mbwom.world) { reject(new Error('no world')); return; }
            window.mpSelectedMapName = worldName();
            window.mpSelectedMapThumb = null;
            window.multiplayerAccess = 'private';
            if (!(window.multiplayerPlayerLimit >= 2)) window.multiplayerPlayerLimit = 2;
            window.hostMultiplayerSession();
            const t0 = Date.now();
            const iv = setInterval(() => {
                if (window.currentRoomId && typeof isHost !== 'undefined' && isHost) { clearInterval(iv); resolve(window.currentRoomId); }
                else if (Date.now() - t0 > 15000) { clearInterval(iv); reject(new Error('timeout')); }
            }, 100);
        });
    }
    window.mbwEnsureEditRoom = ensureRoom;   // (lo usa el botón ＋ de invitar: scripts/invite-tip.js)
    window.acceptJoinRequest = function (fromUid) {
        const ref = myRef(fromUid);
        return ensureRoom().then((roomId) => {
            closePop(fromUid);
            return ref.update({ status: 'accepted', roomId: roomId, hostName: myName() }).then(() => {
                toast(tr('jr_letin_t', '🚪 Letting them in'), tr('jr_letin', 'They are joining your world now.'));
                setTimeout(() => { ref.once('value').then(s => { if (s.val()) ref.remove(); }); }, 30000);
                return roomId;
            });
        }, (e) => {
            closePop(fromUid);
            ref.update({ status: 'busy' });
            toast(tr('jr_fail_t', '⚠️ Could not open your world'), e && e.message === 'no world' ? tr('jr_fail_world', 'Open a world first to receive players.') : tr('jr_fail', 'The room could not be created. Try again.'));
            return null;
        });
    };
    window.declineJoinRequest = function (fromUid) {
        closePop(fromUid);
        return myRef(fromUid).update({ status: 'declined' });
    };

    // se empieza a escuchar en cuanto haya Firebase y un usuario (sin rendirse: al principio cada medio segundo, luego cada 3 s)
    let tries = 0;
    (function boot() { if (listen()) return; tries++; setTimeout(boot, tries < 120 ? 500 : 3000); })();
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/mp-host.js)
// ====================================================================================================
// ==========================================================
// 👑 MIGRACIÓN DE ANFITRIÓN + ↩️ DESHACER POR JUGADOR (va después de scripts/multiplayer.js)
//
//  · Si el anfitrión se va (sale, cierra la pestaña del mundo, cierra el navegador o se le cae el internet),
//    el servidor NO se cierra: otro jugador pasa a ser el anfitrión y los demás se reconectan solos con él.
//    Todos ya tienen el mundo, así que no se vuelve a descargar.
//    Quién sigue: primero los que pueden editar, en el orden en que entraron; después los demás.
//    Cada uno sabe el orden porque el anfitrión manda la lista de jugadores y los ajustes de la sala ("room_cfg").
//  · Deshacer por jugador: Ctrl+Z solo deshace lo que hiciste TÚ. Lo que hacen los demás (rellenar, pegar, borrar)
//    ya no entra en tu historial, y si alguien cambió un bloque después de ti, tu Ctrl+Z no se lo borra.
// ==========================================================
(function () {
    'use strict';
    function tr(k, fb, vars) { return typeof window.tmsg === 'function' ? window.tmsg(k, fb, vars) : String(fb).replace(/\{(\w+)\}/g, (m, v) => (vars && vars[v] !== undefined ? vars[v] : m)); }
    function inMp() { return typeof isMultiplayer !== 'undefined' && !!isMultiplayer; }
    function amHost() { return typeof isHost !== 'undefined' && !!isHost; }
    function myUid() { return localStorage.getItem('mbw_uid'); }
    function myName() { return localStorage.getItem('mbw_username') || 'Player'; }
    function players() { return Array.isArray(window.roomPlayers) ? window.roomPlayers : []; }
    function toast(title, body) {
        if (typeof window.mpToast === 'function') window.mpToast(title, body || '');
        else if (typeof showDesktopNotification === 'function') showDesktopNotification(title, body || '', 'assets/default pfp.png');
    }
    function chatNote(text) { try { if (typeof window.agregarMensajeChatPublico === 'function') window.agregarMensajeChatPublico('Server', text); } catch (e) { /* nada */ } }

    // =====================================================================
    // ajustes de la sala (los manda el anfitrión; los jugadores los guardan por si les toca ser anfitrión)
    // =====================================================================
    function baseId(id) { return String(id || '').split('-m')[0]; }
    function hostCfg() {
        return {
            base: baseId(window.currentRoomId), gen: window.mpGen || 0, hostUid: myUid(), hostName: myName(),
            access: window.multiplayerAccess || 'public', max: window.multiplayerPlayerLimit || 5,
            mapName: window.mpSelectedMapName || null, mapThumb: window.mpSelectedMapThumb || null,
            perms: Object.assign({}, window.mpEditPerms || {}),
            levels: Object.assign({}, window.mpPermLevels || {}),
            permWorld: window.mpPermWorldKey || null,
            slot: window.mpSlot || null, slotOwner: window.mpSlotOwner || null, server: !!window.mpServerKind, desc: window.mpRoomDesc || ''
        };
    }
    window.mpHostCfg = hostCfg;
    let lastCfgSig = '', lastCfgAt = 0;
    function broadcastCfg(force) {
        if (!inMp() || !amHost() || typeof enviarMensajeEnRed !== 'function') return;
        const cfg = hostCfg(), sig = JSON.stringify(cfg);
        if (!force && sig === lastCfgSig && Date.now() - lastCfgAt < 10000) return;
        lastCfgSig = sig; lastCfgAt = Date.now();
        enviarMensajeEnRed({ tipo: 'room_cfg', cfg: cfg });
    }
    setInterval(function () { broadcastCfg(false); }, 1500);

    // Orden de sucesión: primero los que pueden editar (en el orden en que entraron), luego los demás
    function successors(cfg) {
        const list = players().filter(p => p && p.uid && p.uid !== cfg.hostUid && p.peerId);
        return list.filter(p => p.canEdit).concat(list.filter(p => !p.canEdit));
    }
    window.mpSuccessors = function () { return successors(window.mpRoomCfg || hostCfg()).map(p => p.name); };

    // =====================================================================
    // el anfitrión se va: avisa a todos que el servidor sigue con otro
    // =====================================================================
    // 👑 YA NO se hereda: el anfitrión es SOLO quien abrió la sala (en un servidor permanente, su creador). Si se va, la sala
    //    se cierra para todos (y el servidor permanente queda guardado). Esto devuelve false = "no sigue con otro".
    window.mpHostLeaving = function () {
        return false;
    };
    window.mpHostLeavingOld = function () {
        if (!amHost() || !inMp() || typeof misClientes === 'undefined' || !misClientes.length) return false;
        const cfg = hostCfg();
        cfg.players = players();
        misClientes.forEach(c => { try { c.send({ tipo: 'host_migra', cfg: cfg }); } catch (e) { /* nada */ } });
        return true;
    };
    window.addEventListener('beforeunload', function () { try { window.mpHostLeaving(); } catch (e) { /* nada */ } });

    // =====================================================================
    // un jugador perdió al anfitrión: buscar (o ser) el nuevo
    // =====================================================================
    const TRY_MS = 10000;     // cuánto se espera a cada candidato antes de pasar al siguiente
    window.mpMigrating = null;
    // 👑 sin herencia: si se pierde al anfitrión (se le fue el internet un momento) se intenta volver a entrar con ÉL mismo;
    //    si de verdad se fue, la sala se cierra (nadie más toma su lugar)
    window.mpMigrateOnHostLost = function (conn) {
        if (!inMp() || amHost() || !conn || conn.__kicked || conn.__hostClosed || conn.__byMe) return false;
        return typeof window.mpTryReconnect === 'function' ? !!window.mpTryReconnect(conn) : false;
    };
    window.mpMigrateOnHostLostOld = function (conn) {
        if (window.mpMigrating) return true;   // (un intento de conexión que falló mientras buscamos al nuevo)
        if (!inMp() || amHost() || conn.__kicked || conn.__hostClosed || conn.__byMe) return false;
        const cfg = (conn.__migrate) || window.mpRoomCfg;
        if (!cfg || !cfg.base) return false;
        if (conn.__migrate && Array.isArray(conn.__migrate.players)) window.roomPlayers = conn.__migrate.players;
        const cands = successors(cfg);
        if (!cands.length) return false;
        const M = window.mpMigrating = { cfg: cfg, cands: cands, idx: -1, gen: (cfg.gen || 0) + 1, timer: null, conn: null, t0: Date.now() };
        // limpieza de lo del anfitrión viejo
        if (typeof miConexionAlHost !== 'undefined') miConexionAlHost = null;
        if (window.networkCursors) Object.keys(window.networkCursors).forEach(k => { if (!players().some(p => p.peerId === k) || (players().find(p => p.peerId === k) || {}).uid === cfg.hostUid) delete window.networkCursors[k]; });
        window.spectatingTargetId = null;
        window.roomPlayers = players().filter(p => p.uid !== cfg.hostUid);
        if (typeof window.renderLivePlayers === 'function') window.renderLivePlayers();
        toast('👑 ' + tr('mig_title', 'The host left'), tr('mig_body', 'Changing host… the server keeps going.'));
        setStatus('🟡 ' + tr('mig_status', 'Changing host…'), '#f1c40f');
        next(M);
        return true;
    };
    function idFor(M, i) { return M.cfg.base + '-m' + M.gen + '-' + i; }
    function setStatus(text, color) { const s = document.getElementById('multiplayer-status'); if (s) { s.style.display = 'block'; s.innerText = 'Status: ' + text; s.style.color = color; } }
    function next(M) {
        if (window.mpMigrating !== M) return;
        clearTimeout(M.timer);
        M.idx++;
        if (M.idx >= M.cands.length) { giveUp(M); return; }
        const c = M.cands[M.idx];
        if (c.uid === myUid()) becomeHost(M, idFor(M, M.idx));
        else connectTo(M, idFor(M, M.idx), c);
    }
    function giveUp(M) {
        window.mpMigrating = null;
        try { if (typeof window.disconnectFromMultiplayer === 'function') window.disconnectFromMultiplayer(true); } catch (e) { /* nada */ }
        alert(tr('msg_disconnected', 'Disconnected from Server.'));
    }
    function done(M, newHostName, newHostUid) {
        clearTimeout(M.timer);
        window.mpMigrating = null;
        window.mpLastHostMsg = Date.now();
        window.mpGen = M.gen;
        window.mpRoomCfg = Object.assign({}, M.cfg, { gen: M.gen, hostUid: newHostUid, hostName: newHostName });
        chatNote('👑 ' + tr('mig_new_host', '{name} is the new host.', { name: newHostName }));
        toast('👑 ' + tr('mig_done_title', 'New host'), tr('mig_new_host', '{name} is the new host.', { name: newHostName }));
    }

    // ----- me toca: soy el anfitrión nuevo
    function becomeHost(M, id) {
        const cfg = M.cfg;
        try { if (peer) { const old = peer; setTimeout(() => { try { old.destroy(); } catch (e) { /* nada */ } }, 0); } } catch (e) { /* nada */ }
        isHost = true;
        misClientes = [];
        window.mpEditPerms = Object.assign({}, cfg.perms || {});
        window.mpPermLevels = Object.assign({}, cfg.levels || {});
        window.mpPermWorldKey = cfg.permWorld || cfg.mapName || window.mpPermWorldKey;
        if (cfg.desc != null) window.mpRoomDesc = cfg.desc;
        window.mpSlot = cfg.slot || null; window.mpSlotOwner = cfg.slotOwner || null;   // 💾 el servidor permanente sigue guardándose con el anfitrión nuevo
        window.mpServerKind = !!cfg.server;
        window.multiplayerAccess = cfg.access || 'public';
        window.multiplayerPlayerLimit = cfg.max || 5;
        if (cfg.mapName) window.mpSelectedMapName = cfg.mapName;
        if (cfg.mapThumb) window.mpSelectedMapThumb = cfg.mapThumb;
        window.mpPrevOrder = players().map(p => p.uid);   // el orden en que habían entrado
        const np = window.mbwNewPeer ? window.mbwNewPeer(id) : new Peer(id);
        peer = np;
        M.timer = setTimeout(() => { if (window.mpMigrating === M) { isHost = false; next(M); } }, TRY_MS);
        np.on('open', function (pid) {
            if (window.mpMigrating !== M) return;
            window.currentRoomId = pid;
            window.roomPlayers = [{ uid: myUid(), name: myName(), pfp: localStorage.getItem('mbw_profile_pic') || 'assets/default pfp.png', peerId: pid, canEdit: true }];
            isMultiplayer = true;
            const pin = document.getElementById('my-peer-id'); if (pin) pin.value = pid;
            setStatus('1/' + window.multiplayerPlayerLimit + ' Players 🟢', '#4CAF50');
            try {
                if (typeof database !== 'undefined') {
                    window.myRoomRef = database.ref('servers/' + pid);
                    window.myRoomRef.set({ hostName: myName(), hostUid: myUid(), mapName: window.mpSelectedMapName || null, mapThumb: window.mpSelectedMapThumb || null,
                        access: window.multiplayerAccess, currentPlayers: 1, maxPlayers: window.multiplayerPlayerLimit, desc: window.mpRoomDesc || '', slot: window.mpSlot || null, server: window.mpServerKind ? true : null,
                        timestamp: (typeof firebase !== 'undefined' && firebase.database && firebase.database.ServerValue) ? firebase.database.ServerValue.TIMESTAMP : Date.now() });
                    window.myRoomRef.onDisconnect().remove();
                }
            } catch (e) { /* nada */ }
            if (typeof window.renderLivePlayers === 'function') window.renderLivePlayers();
            if (typeof window.renderPresenceList === 'function') window.renderPresenceList();
            done(M, myName(), myUid());
            broadcastCfg(true);
        });
        np.on('connection', function (conn) {
            if (misClientes.length >= window.multiplayerPlayerLimit - 1) {
                conn.on('open', () => { conn.send({ tipo: 'error_conexion', mensaje: 'Server is full.' }); setTimeout(() => conn.close(), 500); });
                return;
            }
            setupHostConnection(conn);
        });
        np.on('error', function (err) {
            if (window.mpMigrating === M && err && err.type === 'unavailable-id') { isHost = false; next(M); }
        });
    }

    // ----- le toca a otro: conectarme con él (con reintentos)
    function connectTo(M, id, cand) {
        const deadline = Date.now() + TRY_MS;
        setStatus('🟡 ' + tr('mig_connecting', 'Connecting to the new host ({name})…', { name: cand.name }), '#f1c40f');
        function attempt() {
            if (window.mpMigrating !== M) return;
            if (Date.now() > deadline) { next(M); return; }
            if (!peer || peer.destroyed || peer.disconnected) { M.timer = setTimeout(attempt, 800); return; }
            let conn;
            try { conn = peer.connect(id, { reliable: true }); } catch (e) { M.timer = setTimeout(attempt, 1200); return; }
            M.conn = conn;
            conn.__migrated = true;
            let opened = false;
            conn.on('open', function () {
                if (window.mpMigrating !== M) { try { conn.close(); } catch (e) { /* nada */ } return; }
                opened = true;
                clearTimeout(M.timer);
                miConexionAlHost = conn;
                isMultiplayer = true;
                window.currentRoomId = id;
                done(M, cand.name, cand.uid);
                setStatus('CONNECTED! 🟢', '#4CAF50');
            });
            setupClientConnection(conn);   // (manda quién soy en cuanto se abre; con "migrated" no se baja el mapa otra vez)
            conn.on('close', function () { if (!opened && window.mpMigrating === M) { clearTimeout(M.timer); M.timer = setTimeout(attempt, 600); } });
            M.timer = setTimeout(function () { if (!opened && window.mpMigrating === M) { try { conn.close(); } catch (e) { /* nada */ } attempt(); } }, 1800);
        }
        attempt();
    }

    // =====================================================================
    // 💓 "sigo aquí": si el anfitrión se cae de golpe (se cerró el navegador, se fue el internet), la conexión
    // puede tardar mucho en darse cuenta. Cada uno avisa cada 2.5 s; 9 s sin saber del anfitrión = se fue.
    // =====================================================================
    const HB_MS = 2500, HOST_LOST_MS = 9000, GUEST_LOST_MS = 20000;
    setInterval(function () {
        if (!inMp()) return;
        const now = Date.now();
        if (amHost()) {
            (typeof misClientes !== 'undefined' ? misClientes.slice() : []).forEach(function (c) {
                if (!c.open) return;
                try { c.send({ tipo: 'hb' }); } catch (e) { /* nada */ }
                if (c.__hb && now - (c.__lastSeen || now) > GUEST_LOST_MS) { try { c.close(); } catch (e) { /* nada */ } }   // ese jugador ya no responde
            });
        } else if (!window.mpMigrating && !window.mpReconnecting && typeof miConexionAlHost !== 'undefined' && miConexionAlHost && miConexionAlHost.open) {
            try { miConexionAlHost.send({ tipo: 'hb' }); } catch (e) { /* nada */ }
            const last = window.mpLastHostMsg || now;
            if (now - last > HOST_LOST_MS && window.mpRoomCfg) {
                const c = miConexionAlHost;
                c.__lost = true;
                // 📡 ¿el que se quedó sin internet soy YO? entonces no se busca anfitrión nuevo: se vuelve a entrar solo (scripts/mp-mod.js)
                if (typeof window.mpMeOffline === 'function' && window.mpMeOffline() && typeof window.mpTryReconnect === 'function' && window.mpTryReconnect(c)) { try { c.__byMe = true; c.close(); } catch (e) { /* nada */ } }
                else if (window.mpMigrateOnHostLost(c)) { try { c.__byMe = true; c.close(); } catch (e) { /* nada */ } }
            }
        }
    }, HB_MS);

    // =====================================================================
    // mensajes nuevos
    // =====================================================================
    let recvHooked = false;      // (una sola vez: si otro archivo se engancha después, aquí no se vuelve a envolver; antes los mensajes pasaban 2 o 3 veces)
    function hookReceive() {
        const orig = window.recibirMensajeDeRed;
        if (recvHooked || typeof orig !== 'function' || orig.__mpHost) return;
        recvHooked = true;
        const w = function (d) {
            if (d && d.tipo === 'room_cfg') { if (!amHost() && d.cfg) { window.mpRoomCfg = d.cfg; window.mpGen = d.cfg.gen || 0; } return; }
            if (d && d.tipo === 'host_migra') return;
            if (d && d.tipo === 'player_info' && amHost()) setTimeout(function () { broadcastCfg(true); }, 300);   // el que entra sabe enseguida los ajustes
            // lo que hacen los demás no entra en MI historial de deshacer
            const hm = (typeof historyManager !== 'undefined') ? historyManager : null;
            if (hm) hm.muted = (hm.muted || 0) + 1;
            try { return orig.apply(this, arguments); }
            finally {
                if (hm) hm.muted--;
                // anfitrión nuevo: los que se reconectan quedan en el MISMO orden de antes (para la próxima sucesión)
                if (d && d.tipo === 'player_info' && amHost() && Array.isArray(window.mpPrevOrder) && Array.isArray(window.roomPlayers)) {
                    const ord = window.mpPrevOrder, me = myUid();
                    const rank = p => p.uid === me ? -1 : (ord.indexOf(p.uid) < 0 ? 1e6 : ord.indexOf(p.uid));
                    const before = window.roomPlayers.map(p => p.uid).join();
                    window.roomPlayers.sort((a, b) => rank(a) - rank(b));
                    if (window.roomPlayers.map(p => p.uid).join() !== before && typeof enviarMensajeEnRed === 'function') enviarMensajeEnRed({ tipo: 'sync_players', players: window.roomPlayers });
                }
            }
        };
        w.__mpHost = true;
        window.recibirMensajeDeRed = w;
    }

    // =====================================================================
    // ↩️ deshacer por jugador
    // =====================================================================
    const KEYS = ['type', 'states1', 'states2', 'states3', 'firstTimes', 'chests', 'toSmelt', 'toGrow', 'water', 'wheat', 'toBrew', 'signs', 'hasSignal'];
    function norm(st) {
        if (!st || st.type == null || st.type === '' || st.type === 'air') return 'null';
        const o = {};
        KEYS.forEach(k => { const v = st[k]; if (v !== undefined && v !== null && v !== '') o[k] = v; });
        return JSON.stringify(o);
    }
    window.mpBlockKey = norm;
    function hookHistory() {
        const hm = (typeof historyManager !== 'undefined') ? historyManager : null;
        if (!hm || hm.__mpHost) return !!hm;
        hm.__mpHost = true;
        ['startAction', 'recordChange', 'recordMobChange', 'recordVehicleChange', 'commitAction'].forEach(function (name) {
            const f = hm[name];
            hm[name] = function () { if (this.muted > 0) return; return f.apply(this, arguments); };
        });
        // en un servidor: deshacer / rehacer solo toca lo que sigue como TÚ lo dejaste
        const ab = hm.applyBlockState;
        let expect = null;   // lo que debería haber ahora en la casilla para poder cambiarla
        hm.applyBlockState = function (x, y, state) {
            if (expect !== null && inMp() && typeof mbwom !== 'undefined') {
                if (norm(mbwom.getBlockState(x, y)) !== expect) { hm.skipped = (hm.skipped || 0) + 1; return; }
            }
            return ab.apply(this, arguments);
        };
        function run(which) {
            const stackFrom = which === 'undo' ? hm.undoStack : hm.redoStack;
            const batch = stackFrom[stackFrom.length - 1];
            if (!batch) return hm['__' + which]();
            // por cada cambio de bloque, lo que esperamos encontrar: al deshacer, lo que TÚ pusiste; al rehacer, lo que había antes
            const exp = new Map();
            batch.forEach(c => { if (c.type !== 'mob' && c.type !== 'vehicle') exp.set(c.x + ',' + c.y, norm(which === 'undo' ? c.new : c.old)); });
            const aB = hm.applyBlockState;
            hm.skipped = 0;
            hm.applyBlockState = function (x, y, state) { expect = exp.has(x + ',' + y) ? exp.get(x + ',' + y) : null; try { return aB.call(hm, x, y, state); } finally { expect = null; } };
            try { return hm['__' + which](); }
            finally {
                hm.applyBlockState = aB;
                if (hm.skipped && inMp()) toast('↩️ ' + tr('undo_skip_title', 'Undo'), tr('undo_skip_body', '{n} block(s) were changed by another player after you, so they were not undone.', { n: hm.skipped }));
            }
        }
        hm.__undo = hm.undo; hm.__redo = hm.redo;
        hm.undo = function () { return run('undo'); };
        hm.redo = function () { return run('redo'); };
        return true;
    }

    function init() { hookReceive(); hookHistory(); }
    init();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    window.addEventListener('load', init);
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/mp-mod.js)
// ====================================================================================================
// ==========================================================
// 🛡 EXPULSAR, BANEAR Y SILENCIAR + 🔄 RECONECTAR SOLO (va después de scripts/mp-host.js)
//
//  · El anfitrión puede expulsar (kick: puede volver a entrar), banear (ban: ya no puede entrar a este mundo)
//    y silenciar (mute: sigue jugando pero sus mensajes del chat no le llegan a nadie).
//    Desde el menú de pausa del Modo Jugar, desde la lista de jugadores del editor o con comandos:
//    /kick nombre · /ban nombre · /unban nombre · /banlist · /mute nombre · /unmute nombre
//    Los baneados y silenciados se guardan EN EL MUNDO (mbweBans / mbweMutes), así siguen así la próxima vez,
//    y se les pasan a todos los jugadores (por si a alguno le toca ser el anfitrión nuevo).
//  · Si a un jugador se le cae el internet, ya no lo saca del servidor: se queda esperando y vuelve a entrar solo
//    en cuanto regresa la conexión (hasta 2 minutos). Si estaba jugando, sigue en la partida.
// ==========================================================
(function () {
    'use strict';
    function tr(k, fb, vars) { return typeof window.tmsg === 'function' ? window.tmsg(k, fb, vars) : String(fb).replace(/\{(\w+)\}/g, (m, v) => (vars && vars[v] !== undefined ? vars[v] : m)); }
    function inMp() { return typeof isMultiplayer !== 'undefined' && !!isMultiplayer; }
    function amHost() { return typeof isHost !== 'undefined' && !!isHost; }
    function boss() { return amHost() && (typeof window.mbwIsBoss !== 'function' || window.mbwIsBoss()); }   // (👑 en un servidor permanente: solo su creador)
    function myUid() { return localStorage.getItem('mbw_uid'); }
    function players() { return Array.isArray(window.roomPlayers) ? window.roomPlayers : []; }
    function clients() { return (typeof misClientes !== 'undefined' && Array.isArray(misClientes)) ? misClientes : []; }
    function W() { return (typeof mbwom !== 'undefined' && mbwom.world) ? mbwom.world : null; }
    function list(key) { const w = W(); if (!w) return {}; if (!w[key] || typeof w[key] !== 'object' || Array.isArray(w[key])) w[key] = {}; return w[key]; }
    const bans = () => list('mbweBans'), mutes = () => list('mbweMutes');
    function unsaved() { if (typeof window.markWorldUnsaved === 'function') { try { window.markWorldUnsaved(); } catch (e) { /* nada */ } } }
    function toast(title, body) {
        if (typeof window.mpToast === 'function') window.mpToast(title, body || '');
        else if (typeof showDesktopNotification === 'function') showDesktopNotification(title, body || '', 'assets/default pfp.png');
    }
    function chatNote(text) {
        try { if (typeof window.agregarMensajeChatPublico === 'function') window.agregarMensajeChatPublico('Server', text); } catch (e) { /* nada */ }
        try { if (window.mbwMpPlay && window.mbwMpPlay.on && window.mbwMpPlay.sysSay) window.mbwMpPlay.sysSay(text); } catch (e) { /* nada */ }
    }
    function connOf(uid) { const p = players().find(q => q.uid === uid); return p ? clients().find(c => c.peer === p.peerId) : null; }
    function syncAll() { if (amHost() && inMp() && typeof enviarMensajeEnRed === 'function') enviarMensajeEnRed({ tipo: 'sync_players', players: window.roomPlayers }); }
    function refreshLists() {
        if (typeof window.renderLivePlayers === 'function') { try { window.renderLivePlayers(); } catch (e) { /* nada */ } }
        if (typeof window.renderPresenceList === 'function') { try { window.renderPresenceList(); } catch (e) { /* nada */ } }
    }

    window.mpIsBanned = uid => !!(uid && bans()[uid]);
    window.mpIsMuted = uid => !!(uid && mutes()[uid]);
    window.mpBanList = () => Object.keys(bans()).map(uid => ({ uid: uid, name: String(bans()[uid] || 'Player') }));
    window.mpAmMuted = () => !amHost() && inMp() && !!window.mpMeMuted;

    // ---------------------------------------------------------------- 🥾 expulsar (sin preguntar: la pregunta la hace quien llama)
    function kick(uid, ban) {
        const c = connOf(uid);
        if (!c) return false;
        try { c.send({ tipo: 'kicked', ban: ban ? 1 : 0, mensaje: ban ? tr('mp_banned_msg', 'You were banned from this server.') : tr('mp_kicked_msg', 'You were kicked from the server by the host.') }); } catch (e) { /* nada */ }
        c.__kickedByHost = true;
        setTimeout(() => { try { c.close(); } catch (e) { /* nada */ } }, 500);
        return true;
    }
    window.mpKick = function (uid, name) {
        if (!boss() || !uid || uid === myUid()) return false;
        if (!kick(uid, false)) return false;
        chatNote('🥾 ' + tr('mp_kicked_note', '{name} was kicked.', { name: name || 'Player' }));
        return true;
    };
    // ---------------------------------------------------------------- 🚫 banear / desbanear
    window.mpBan = function (uid, name) {
        if (!boss() || !uid || uid === myUid()) return false;
        const p = players().find(q => q.uid === uid);
        bans()[uid] = String(name || (p && p.name) || 'Player').slice(0, 40);
        unsaved();
        kick(uid, true);
        chatNote('🚫 ' + tr('mp_banned_note', '{name} was banned.', { name: bans()[uid] }));
        syncAll(); refreshLists();
        return true;
    };
    window.mpUnban = function (uid) {
        if (!boss() || !bans()[uid]) return false;
        const n = bans()[uid];
        delete bans()[uid];
        unsaved(); syncAll(); refreshLists();
        chatNote('✅ ' + tr('mp_unbanned_note', '{name} can join again.', { name: n }));
        return true;
    };
    // ---------------------------------------------------------------- 🔇 silenciar
    window.mpMute = function (uid, name, on) {
        if (!boss() || !uid || uid === myUid()) return false;
        const p = players().find(q => q.uid === uid);
        const nm = String(name || (p && p.name) || 'Player').slice(0, 40);
        if (on === undefined) on = !mutes()[uid];
        if (on) mutes()[uid] = nm; else delete mutes()[uid];
        unsaved();
        const c = connOf(uid);
        if (c) { try { c.send({ tipo: 'silenciado', on: on ? 1 : 0 }); } catch (e) { /* nada */ } }
        chatNote((on ? '🔇 ' : '🔊 ') + (on ? tr('mp_muted_note', '{name} was muted.', { name: nm }) : tr('mp_unmuted_note', '{name} can chat again.', { name: nm })));
        syncAll(); refreshLists();
        return true;
    };

    // ---------------------------------------------------------------- comandos del chat: /kick /ban /unban /banlist /mute /unmute
    window.MP_MOD_CMDS = ['kick', 'ban', 'unban', 'banlist', 'mute', 'unmute'];
    window.mpModCommand = function (cmd, arg) {
        if (!inMp()) return tr('mp_mod_solo', 'This only works in a multiplayer world.');
        if (!boss()) return tr('mp_mod_host', 'Only the host can do that.');
        const who = String(arg || '').trim().replace(/^@/, '');
        if (cmd === 'banlist') {
            const l = window.mpBanList();
            return l.length ? tr('mp_banlist', 'Banned: {list}', { list: l.map(b => b.name).join(', ') }) : tr('mp_banlist_none', 'Nobody is banned.');
        }
        if (!who) return '/' + cmd + ' ' + tr('mp_mod_usage', 'player_name');
        const low = who.toLowerCase();
        if (cmd === 'unban') {
            const b = window.mpBanList().find(x => x.name.toLowerCase() === low || x.uid === who);
            if (!b) return tr('mp_mod_not_banned', '"{name}" is not banned.', { name: who });
            window.mpUnban(b.uid); return tr('mp_unbanned_note', '{name} can join again.', { name: b.name });
        }
        const p = players().find(q => q.uid !== myUid() && (String(q.name || '').toLowerCase() === low || q.uid === who))
            || players().find(q => q.uid !== myUid() && String(q.name || '').toLowerCase().indexOf(low) === 0);
        if (!p) return tr('mpplay_tp_noone', 'There is no player called "{name}" in this game.', { name: who });
        if (cmd === 'kick') { window.mpKick(p.uid, p.name); return tr('mp_kicked_note', '{name} was kicked.', { name: p.name }); }
        if (cmd === 'ban') { window.mpBan(p.uid, p.name); return tr('mp_banned_note', '{name} was banned.', { name: p.name }); }
        if (cmd === 'mute') { window.mpMute(p.uid, p.name, true); return tr('mp_muted_note', '{name} was muted.', { name: p.name }); }
        if (cmd === 'unmute') { window.mpMute(p.uid, p.name, false); return tr('mp_unmuted_note', '{name} can chat again.', { name: p.name }); }
        return '';
    };

    // ---------------------------------------------------------------- (anfitrión) alguien dice quién es: ¿está baneado? ¿ya estaba (se reconectó)?
    window.mpModOnJoin = function (conn, data) {
        if (!data || !data.uid) return false;
        if (bans()[data.uid]) {
            conn.__banned = true;
            try { conn.send({ tipo: 'kicked', ban: 1, mensaje: tr('mp_banned_msg', 'You were banned from this server.') }); } catch (e) { /* nada */ }
            setTimeout(() => { try { conn.close(); } catch (e) { /* nada */ } }, 500);
            return true;
        }
        // 🔄 volvió alguien que se había caído: su conexión vieja (que todavía no se daba por perdida) se cierra sin avisos
        const old = players().find(p => p.uid === data.uid);
        if (old && old.peerId && old.peerId !== data.peerId) {
            const oc = clients().find(c => c.peer === old.peerId && c !== conn);
            if (oc) { oc.__replaced = true; setTimeout(() => { try { oc.close(); } catch (e) { /* nada */ } }, 50); }
        }
        return false;
    };
    // (anfitrión) un mensaje de chat de alguien silenciado no se pasa a nadie
    window.mpModDropChat = function (conn, data) {
        if (!data) return false;
        const isChat = data.tipo === 'chat' || (data.tipo === 'juego_sys' && data.k === 'say');
        if (!isChat) return false;
        const p = players().find(q => q.peerId === conn.peer);
        if (!p || !mutes()[p.uid]) return false;
        try { conn.send({ tipo: 'silenciado', on: 1 }); } catch (e) { /* nada */ }
        return true;
    };

    // ---------------------------------------------------------------- lo que se manda: la lista de jugadores lleva quién está baneado/silenciado
    let sendHooked = false, recvHooked = false;      // (una sola vez cada uno)
    function hookSend() {
        const o = window.enviarMensajeEnRed;
        if (sendHooked || typeof o !== 'function' || o.__mpMod) return;
        sendHooked = true;
        const w = function (d) {
            if (d && d.tipo === 'sync_players' && amHost()) {
                const m = mutes();
                (d.players || []).forEach(p => { if (p) p.muted = !!m[p.uid]; });
                d.mod = { bans: Object.assign({}, bans()), mutes: Object.assign({}, m) };
            }
            if (d && d.tipo === 'chat' && window.mpAmMuted()) { mutedNotice(); return; }   // (estoy silenciado: no se manda)
            return o.apply(this, arguments);
        };
        w.__mpMod = true;
        window.enviarMensajeEnRed = w;
    }
    function hookRecv() {
        const o = window.recibirMensajeDeRed;
        if (recvHooked || typeof o !== 'function' || o.__mpMod) return;
        recvHooked = true;
        const w = function (d) {
            if (d && d.tipo === 'ender_cofre') { if (typeof window.playerInvEnderSync === 'function') window.playerInvEnderSync(d.l); return; }   // 🟪 el cofre de ender (uno para todos)
            if (d && d.tipo === 'silenciado') { if (!amHost()) { window.mpMeMuted = !!d.on; toast(d.on ? '🔇 ' + tr('mp_you_muted', 'The host muted you: your messages are not sent.') : '🔊 ' + tr('mp_you_unmuted', 'The host unmuted you: you can chat again.')); } return; }
            if (d && d.tipo === 'sync_players' && !amHost()) {
                const me = (d.players || []).find(p => p && p.uid === myUid());
                if (me) window.mpMeMuted = !!me.muted;
                if (d.mod && W()) { W().mbweBans = Object.assign({}, d.mod.bans || {}); W().mbweMutes = Object.assign({}, d.mod.mutes || {}); }
            }
            return o.apply(this, arguments);
        };
        w.__mpMod = true;
        // (que los demás enganches —mp-play, mp-host— sigan viendo su marca)
        Object.keys(o).forEach(k => { try { w[k] = o[k]; } catch (e) { /* nada */ } });
        window.recibirMensajeDeRed = w;
    }
    let lastMutedNote = 0;
    function mutedNotice() {
        if (Date.now() - lastMutedNote < 1500) return;
        lastMutedNote = Date.now();
        toast('🔇 ' + tr('mp_you_muted', 'The host muted you: your messages are not sent.'));
    }
    window.mpMutedNotice = mutedNotice;

    // =====================================================================
    // 🔄 RECONECTAR SOLO
    // =====================================================================
    const RC_MAX_MS = 120000, RC_EVERY = 3000;
    window.mpReconnecting = null;
    function meOffline() {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
        try { if (typeof peer !== 'undefined' && peer && (peer.disconnected || peer.destroyed)) return true; } catch (e) { /* nada */ }
        return false;
    }
    window.mpMeOffline = meOffline;
    function setStatus(text, color) { const s = document.getElementById('multiplayer-status'); if (s) { s.style.display = 'block'; s.innerText = 'Status: ' + text; s.style.color = color; } }
    function playingInGame() { return !!(window.mbwMpPlay && window.mbwMpPlay.on && window.mbwPlay && window.mbwPlay.isPlaying && window.mbwPlay.isPlaying()); }
    function banner(show, text) {
        let b = document.getElementById('mp-reconnect-banner');
        if (!show) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('div'); b.id = 'mp-reconnect-banner'; b.className = 'mp-reconnect-banner'; document.body.appendChild(b); }
        b.textContent = text;
    }
    // ¿a qué id(s) le intento? el anfitrión de siempre y, por si el anfitrión cambió mientras no estaba, los ids que usaría el nuevo
    function targets(R) {
        const out = [R.hostId];
        const cfg = window.mpRoomCfg;
        if (cfg && cfg.base) { const g = (cfg.gen || 0) + 1; for (let i = 0; i < 6; i++) out.push(cfg.base + '-m' + g + '-' + i); }
        return out.filter((x, i, a) => x && a.indexOf(x) === i);
    }
    // conn = la conexión que se perdió. true = me encargo yo (no hay que dar el aviso de "Desconectado")
    window.mpTryReconnect = function (conn) {
        if (window.mpReconnecting) return true;
        if (!conn || conn.__kicked || conn.__hostClosed || conn.__byMe || amHost()) return false;
        const hostId = conn.peer;
        if (!hostId) return false;
        const R = window.mpReconnecting = { hostId: hostId, t0: Date.now(), tries: 0, timer: null, play: playingInGame(), np: null };
        if (typeof miConexionAlHost !== 'undefined') miConexionAlHost = null;
        window.networkCursors = {};
        setStatus('🟡 ' + tr('mp_reconnecting', 'Connection lost: reconnecting…'), '#f1c40f');
        banner(true, '📡 ' + tr('mp_reconnecting', 'Connection lost: reconnecting…'));
        if (window.mbwMpPlay && window.mbwMpPlay.sysSay) window.mbwMpPlay.sysSay('📡 ' + tr('mp_reconnecting', 'Connection lost: reconnecting…'));
        schedule(R, 1200);
        return true;
    };
    function schedule(R, ms) { clearTimeout(R.timer); R.timer = setTimeout(function () { attempt(R); }, ms); }
    function giveUp(R) {
        if (window.mpReconnecting !== R) return;
        clearTimeout(R.timer);
        window.mpReconnecting = null;
        banner(false);
        try { if (R.np) R.np.destroy(); } catch (e) { /* nada */ }
        try { if (typeof window.disconnectFromMultiplayer === 'function') window.disconnectFromMultiplayer(true); } catch (e) { /* nada */ }
        alert(tr('mp_reconnect_fail', 'Could not reconnect to the server. Check your internet and join again.'));
    }
    window.mpCancelReconnect = function () { const R = window.mpReconnecting; if (!R) return; clearTimeout(R.timer); window.mpReconnecting = null; banner(false); try { if (R.np && R.np !== peer) R.np.destroy(); } catch (e) { /* nada */ } };
    function attempt(R) {
        if (window.mpReconnecting !== R) return;
        if (Date.now() - R.t0 > RC_MAX_MS) { giveUp(R); return; }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) { schedule(R, RC_EVERY); return; }   // (sin internet: se espera)
        R.tries++;
        banner(true, '📡 ' + tr('mp_reconnecting_n', 'Connection lost: reconnecting… (try {n})', { n: R.tries }));
        // un "Peer" nuevo cada vez (con otra id: así el anfitrión no confunde la conexión nueva con la vieja)
        try { if (R.np) { const o = R.np; R.np = null; setTimeout(() => { try { o.destroy(); } catch (e) { /* nada */ } }, 0); } } catch (e) { /* nada */ }
        try { if (typeof peer !== 'undefined' && peer && peer !== R.np) { const o = peer; setTimeout(() => { try { o.destroy(); } catch (e) { /* nada */ } }, 0); } } catch (e) { /* nada */ }
        let np;
        try { np = window.mbwNewPeer ? window.mbwNewPeer() : new Peer(); } catch (e) { schedule(R, RC_EVERY); return; }
        R.np = np;
        peer = np;
        const ids = targets(R);
        let done = false, pending = ids.length;
        const fail = () => { if (done || window.mpReconnecting !== R) return; if (--pending <= 0) schedule(R, RC_EVERY); };
        np.on('error', function () { if (!done && window.mpReconnecting === R && np.disconnected) schedule(R, RC_EVERY); });
        np.on('open', function () {
            if (window.mpReconnecting !== R) return;
            ids.forEach(function (id) {
                let conn;
                try { conn = np.connect(id, { reliable: true }); } catch (e) { fail(); return; }
                conn.__migrated = R.play;            // jugando: ya tengo el mundo (no se vuelve a bajar); editando: se baja otra vez, por si cambió
                let opened = false;
                conn.on('open', function () {
                    if (done || window.mpReconnecting !== R) { try { conn.__byMe = true; conn.close(); } catch (e) { /* nada */ } return; }
                    opened = true; done = true;
                    clearTimeout(R.timer);
                    window.mpReconnecting = null;
                    miConexionAlHost = conn;
                    isMultiplayer = true;
                    window.mpLastHostMsg = Date.now();
                    banner(false);
                    setStatus('CONNECTED! 🟢', '#4CAF50');
                    toast('📡 ' + tr('mp_reconnected', 'Reconnected!'));
                    if (window.mbwMpPlay && window.mbwMpPlay.sysSay) window.mbwMpPlay.sysSay('📡 ' + tr('mp_reconnected', 'Reconnected!'));
                    // jugando: pedir lo que cambió mientras no estaba
                    setTimeout(function () { try { if (window.mbwMpPlay && window.mbwMpPlay.afterReconnect) window.mbwMpPlay.afterReconnect(); } catch (e) { /* nada */ } }, 400);
                });
                setupClientConnection(conn);
                conn.on('error', function () { if (!opened) fail(); });
                conn.on('close', function () { if (!opened) fail(); });
                setTimeout(function () { if (!opened && !done) { try { conn.__byMe = true; conn.close(); } catch (e) { /* nada */ } fail(); } }, 6000);
            });
        });
        // si ni siquiera llega al servidor de conexiones en 8 s, otra vez
        setTimeout(function () { if (!done && window.mpReconnecting === R && !np.open) schedule(R, 500); }, 8000);
    }
    window.addEventListener('online', function () { const R = window.mpReconnecting; if (R) schedule(R, 300); });

    hookSend(); hookRecv();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { hookSend(); hookRecv(); });
    setTimeout(function () { hookSend(); hookRecv(); }, 1600);
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/server-map.js)
// ====================================================================================================
// ==========================================================
// 🔒 MAPAS DE SERVIDOR: SOLO PLAY Y TEST (va después de scripts/mp-live.js)
//
//  · Un mundo con el que se crea un SERVIDOR ("Create Server" o un servidor permanente) queda marcado para siempre
//    (mbweServerMap en el mundo): ya no se edita; solo funcionan Play y Test. Antes de crearlo se avisa.
//  · Las salas para editar juntos (invitar con "+", "Pedir entrar") NO son servidores: ahí se sigue editando.
//  · Al crear o abrir un servidor, el anfitrión entra solo al Modo Jugar; los demás, al entrar, también (scripts/mp-play.js).
// ==========================================================
(function () {
    'use strict';
    function tr(k, fb, vars) { return typeof window.tmsg === 'function' ? window.tmsg(k, fb, vars) : String(fb).replace(/\{(\w+)\}/g, (m, v) => (vars && vars[v] !== undefined ? vars[v] : m)); }
    function W() { return (typeof mbwom !== 'undefined' && mbwom.world) ? mbwom.world : null; }
    function isMap() { const w = W(); return !!(w && w.mbweServerMap); }
    function locked() { return isMap() && !window.mbwPlaying && !(window.mbwMpPlay && window.mbwMpPlay.live); }   // (✏ Crystal editando en vivo: sí se edita)
    const VIEW_TOOLS = ['select', 'lasso', 'magic', 'aspect', 'eyedropper'];
    function tool() { return typeof currentTool !== 'undefined' ? currentTool : ''; }

    let lastNotice = 0;
    function notice() {
        const now = Date.now(); if (now - lastNotice < 1500) return; lastNotice = now;
        const msg = '🔒 ' + tr('sm_locked_msg', 'This is a server map: it cannot be edited. Use Play or Test.');
        if (typeof window.flashToast === 'function') window.flashToast(msg);
        else if (typeof window.mpToast === 'function') window.mpToast('🔒', msg);
    }

    // ---------------------------------------------------------- avisar y marcar (al crear un servidor)
    function confirmLock() {
        if (isMap()) return true;
        return confirm(tr('sm_warn', 'This world will become a SERVER MAP:\n\n• From now on it can no longer be edited, only played (Play and Test).\n• This stays like that even after you close the server.\n\nTip: if you want to keep editing it, make a copy first (File > Save As).\n\nCreate the server?'));
    }
    function lockWorld() {
        const w = W(); if (!w || w.mbweServerMap) return;
        w.mbweServerMap = true;
        try { if (typeof worldDirty !== 'undefined') worldDirty = true; } catch (e) { /* nada */ }
        try { const F = window.fileManager || (typeof fileManager !== 'undefined' ? fileManager : null); if (F && F.saveLocal) F.saveLocal(false); } catch (e) { /* nada */ }
        sync();
    }
    // el anfitrión entra solo al Modo Jugar en cuanto el servidor está listo
    function startPlaying() {
        const t0 = Date.now();
        const iv = setInterval(function () {
            const ready = typeof isHost !== 'undefined' && isHost && window.currentRoomId && typeof mbwom !== 'undefined' && mbwom.world;
            if (ready || Date.now() - t0 > 20000) {
                clearInterval(iv);
                if (!ready || window.mbwPlaying) return;
                try { if (typeof window.closeFileMenu === 'function') window.closeFileMenu(); } catch (e) { /* nada */ }
                try { if (typeof window.mbwStartPlay === 'function') window.mbwStartPlay(); } catch (e) { console.warn('server play', e); }
            }
        }, 300);
    }

    // ---------------------------------------------------------- bloquear la edición
    function onCanvas(e) { return !!e.target && e.target.id === 'canvas'; }
    window.addEventListener('mousedown', function (e) {
        if (!onCanvas(e) || !locked()) return;
        if (e.button === 1) return;                                          // (rueda: mover la cámara)
        if (e.button === 0 && VIEW_TOOLS.indexOf(tool()) >= 0) return;      // (seleccionar y mirar sí)
        e.stopImmediatePropagation(); e.preventDefault();
        notice();
    }, true);
    window.addEventListener('dblclick', function (e) {
        if (!onCanvas(e) || !locked()) return;
        e.stopImmediatePropagation(); e.preventDefault();
    }, true);
    window.addEventListener('keydown', function (e) {
        if (!locked()) return;
        const t = e.target, tag = t && t.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
        const ctrl = e.ctrlKey || e.metaKey;
        if (e.code === 'Delete' || e.code === 'Backspace' || (ctrl && ['KeyZ', 'KeyY', 'KeyX', 'KeyV'].indexOf(e.code) >= 0)) {
            e.stopImmediatePropagation(); e.preventDefault(); notice();
        }
    }, true);
    function guard(name) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__smGuard) return;
        const g = function () { if (locked()) { notice(); return; } return orig.apply(this, arguments); };
        g.__smGuard = true;
        window[name] = g;
    }
    function guardAll() {
        ['deleteSelection', 'cutSelection', 'performPaste', 'bucketFill', 'fillSelectionWithBucket', 'buildPixelArtInWorld', 'openChestEditor', 'openFurnaceEditor',
            'openSignEditor', 'openMobFromWorld', 'pasteMobFromClipboard', 'activatePasteMode', 'toggleInventory', 'openStructuresModal', 'openMobsModal', 'openPixelArtModal'].forEach(guard);
        if (typeof historyManager !== 'undefined' && historyManager && !historyManager.__smGuard) {
            historyManager.__smGuard = true;
            ['undo', 'redo'].forEach(k => {
                const o = historyManager[k]; if (typeof o !== 'function') return;
                historyManager[k] = function () { if (locked()) { notice(); return; } return o.apply(this, arguments); };
            });
        }
    }
    window.addEventListener('load', function () { setTimeout(guardAll, 0); });

    // ---------------------------------------------------------- se ve bloqueado (cinta, herramientas, hotbar)
    let banner = null;
    function sync() {
        const on = locked();
        document.body.classList.toggle('mbw-server-map', on);
        if (on && !banner) {
            banner = document.createElement('div');
            banner.id = 'sm-banner';
            const ws = document.getElementById('workspace');
            (ws || document.body).appendChild(banner);
        }
        if (banner) {
            banner.style.display = on ? '' : 'none';
            banner.textContent = '🔒 ' + tr('sm_banner', 'Server map: only Play and Test');
            banner.title = tr('sm_banner_tip', 'This world was used to create a server, so it can no longer be edited.');
        }
        if (on && VIEW_TOOLS.indexOf(tool()) < 0 && typeof window.selectTool === 'function') { try { window.selectTool('select'); } catch (e) { /* nada */ } }
    }
    setInterval(sync, 500);

    window.mbwServerMap = { isMap: isMap, locked: locked, confirmLock: confirmLock, lock: lockWorld, startPlaying: startPlaying, sync: sync };
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/net-test.js)
// ====================================================================================================
// ==========================================================
// 🩺 PRUEBA DE CONEXIÓN (Multijugador > "Probar mi conexión")
//
//  Revisa, paso por paso, si este aparato puede jugar en línea con otros y por qué no:
//   1. ¿El navegador deja usar conexiones directas (WebRTC)? (una prueba dentro del mismo aparato)
//   2. ¿Llega al servidor que presenta a los jugadores (PeerJS)?
//   3. ¿Puede salir a internet para conectarse directo? (STUN de Google y de Cloudflare)
//   4. ¿Su red cambia el puerto en cada conexión (NAT estricta)? Así las conexiones directas suelen fallar.
//   5. ¿Responde el "puente" (TURN) para cuando no se puede directo?
//  Al final dice en palabras simples si va a poder conectarse, y se puede copiar el resultado o mandar una captura.
// ==========================================================
(function () {
    'use strict';
    function tr(k, fb, vars) { return typeof window.tmsg === 'function' ? window.tmsg(k, fb, vars) : String(fb).replace(/\{(\w+)\}/g, (m, v) => (vars && vars[v] !== undefined ? vars[v] : m)); }
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const STUN_G = [{ urls: 'stun:stun.l.google.com:19302' }], STUN_C = [{ urls: 'stun:stun.cloudflare.com:3478' }];
    function turnServers() { return (typeof window.mbwIceServers === 'function' ? window.mbwIceServers() : []).filter(s => [].concat(s.urls).some(u => /^turns?:/.test(u))); }

    function parseCand(c) {
        const p = String(c || '').split(' ');
        const i = p.indexOf('typ');
        return { proto: (p[2] || '').toLowerCase(), ip: p[4] || '', port: Number(p[5]) || 0, type: i > 0 ? p[i + 1] : '' };
    }
    // junta las "direcciones" que este aparato puede usar con esos servidores
    function gather(iceServers, policy, ms) {
        return new Promise(function (resolve) {
            let pc, cands = [], finished = false;
            const done = function (err) { if (finished) return; finished = true; try { pc && pc.close(); } catch (e) { /* nada */ } resolve({ cands: cands, err: err || null }); };
            try { pc = new RTCPeerConnection({ iceServers: iceServers, iceTransportPolicy: policy || 'all' }); } catch (e) { done(String(e && e.message || e)); return; }
            const t = setTimeout(done, ms || 7000);
            pc.onicecandidate = function (e) { if (!e.candidate) { clearTimeout(t); done(); return; } if (e.candidate.candidate) cands.push(parseCand(e.candidate.candidate)); };
            try { pc.createDataChannel('t'); pc.createOffer().then(o => pc.setLocalDescription(o)).catch(err => { clearTimeout(t); done(String(err && err.message || err)); }); } catch (e) { clearTimeout(t); done(String(e && e.message || e)); }
        });
    }
    // dos conexiones dentro del mismo aparato: ¿se pueden mandar algo?
    function loopback(ms) {
        return new Promise(function (resolve) {
            let a, b, finished = false;
            const done = function (ok, why) { if (finished) return; finished = true; try { a.close(); b.close(); } catch (e) { /* nada */ } resolve({ ok: ok, why: why || '' }); };
            try { a = new RTCPeerConnection(); b = new RTCPeerConnection(); } catch (e) { done(false, String(e && e.message || e)); return; }
            const t = setTimeout(() => done(false, 'timeout'), ms || 6000);
            a.onicecandidate = e => { if (e.candidate) b.addIceCandidate(e.candidate).catch(() => {}); };
            b.onicecandidate = e => { if (e.candidate) a.addIceCandidate(e.candidate).catch(() => {}); };
            b.ondatachannel = e => { e.channel.onmessage = m => { if (m.data === 'hola') { clearTimeout(t); done(true); } }; };
            const ch = a.createDataChannel('x');
            ch.onopen = () => { try { ch.send('hola'); } catch (e) { /* nada */ } };
            a.createOffer().then(o => a.setLocalDescription(o)).then(() => b.setRemoteDescription(a.localDescription))
                .then(() => b.createAnswer()).then(o => b.setLocalDescription(o)).then(() => a.setRemoteDescription(b.localDescription))
                .catch(err => { clearTimeout(t); done(false, String(err && err.message || err)); });
        });
    }
    function signaling(ms) {
        return new Promise(function (resolve) {
            if (typeof Peer === 'undefined') { resolve({ ok: false, why: 'PeerJS no cargó' }); return; }
            let p, finished = false;
            const t0 = Date.now();
            const done = function (ok, why) { if (finished) return; finished = true; try { p && p.destroy(); } catch (e) { /* nada */ } resolve({ ok: ok, why: why || '', ms: Date.now() - t0 }); };
            try { p = typeof window.mbwNewPeer === 'function' ? window.mbwNewPeer() : new Peer(); } catch (e) { done(false, String(e && e.message || e)); return; }
            const t = setTimeout(() => done(false, 'timeout'), ms || 12000);
            p.on('open', () => { clearTimeout(t); done(true); });
            p.on('error', err => { clearTimeout(t); done(false, String(err && (err.type || err.message) || err)); });
        });
    }

    async function run(onStep) {
        const R = { at: new Date().toLocaleString(), user: localStorage.getItem('mbw_username') || 'Player', ver: '', ua: navigator.userAgent, net: '' };
        try { const a = document.querySelector('#about-modal'); const m = a && /v\d+ - Snapshot \d+/.exec(a.textContent); R.ver = m ? m[0] : ''; } catch (e) { /* nada */ }
        try { const c = navigator.connection; if (c) R.net = [c.type, c.effectiveType].filter(Boolean).join(' / '); } catch (e) { /* nada */ }
        R.app = /wv\)|; wv|MBWE/i.test(navigator.userAgent) || document.body.classList.contains('is-app');
        const step = (k, st, txt) => { R[k] = { st: st, txt: txt }; if (onStep) onStep(R); };
        // 1. WebRTC
        if (typeof RTCPeerConnection === 'undefined') { step('rtc', 'bad', tr('nt_rtc_none', 'This browser does not have WebRTC (needed to play together).')); }
        else {
            step('rtc', 'run', tr('nt_running', 'Testing…'));
            const lb = await loopback(6000);
            step('rtc', lb.ok ? 'ok' : 'bad', lb.ok ? tr('nt_rtc_ok', 'The browser allows direct connections.') : tr('nt_rtc_bad', 'The browser blocks direct connections (an extension, privacy mode or the browser itself).') + (lb.why ? ' (' + lb.why + ')' : ''));
        }
        // 2. PeerJS
        step('sig', 'run', tr('nt_running', 'Testing…'));
        const sg = await signaling(12000);
        step('sig', sg.ok ? 'ok' : 'bad', sg.ok ? tr('nt_sig_ok', 'Reaches the server that introduces the players ({ms} ms).', { ms: sg.ms }) : tr('nt_sig_bad', 'Cannot reach the server that introduces the players (blocked by the network, a firewall or an ad blocker).') + (sg.why ? ' (' + sg.why + ')' : ''));
        // 3 y 4. STUN (Google y Cloudflare) → dirección pública y tipo de NAT
        step('stun', 'run', tr('nt_running', 'Testing…'));
        const [g, c] = await Promise.all([gather(STUN_G, 'all', 7000), gather(STUN_C, 'all', 7000)]);
        const sg1 = g.cands.filter(x => x.type === 'srflx' && x.proto === 'udp'), sc1 = c.cands.filter(x => x.type === 'srflx' && x.proto === 'udp');
        const host = g.cands.concat(c.cands).filter(x => x.type === 'host');
        R.hostCount = host.length;
        if (!sg1.length && !sc1.length) step('stun', 'bad', tr('nt_stun_bad', 'Cannot go out to the internet for direct connections (UDP is blocked on this network).'));
        else step('stun', 'ok', tr('nt_stun_ok', 'Can go out to the internet for direct connections.'));
        const pub = (sg1[0] || sc1[0] || {}).ip || '';
        R.pubMasked = pub ? pub.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)/, '$1.$2.x.x') : '';
        if (sg1.length && sc1.length) {
            const sym = sg1[0].port !== sc1[0].port || sg1[0].ip !== sc1[0].ip;
            R.symmetric = sym;
            step('nat', sym ? 'warn' : 'ok', sym ? tr('nt_nat_sym', 'Strict network (symmetric NAT): it changes the port for every connection, so direct connections with other players usually fail. Common with mobile data and shared networks.') : tr('nt_nat_ok', 'Normal network: other players can connect directly.'));
        } else if (sg1.length || sc1.length) step('nat', 'warn', tr('nt_nat_unknown', 'Could only check with one server: unknown.'));
        else step('nat', 'bad', tr('nt_nat_none', 'No public address: direct connections will not work.'));
        // 5. TURN (puente): el propio de Cloudflare (si ya está) y el de PeerJS
        if (window.mbwTurnLoading) { try { await Promise.race([window.mbwTurnLoading, sleep(4000)]); } catch (e) { /* nada */ } }
        R.ownTurn = Array.isArray(window.MBW_TURN) && window.MBW_TURN.length > 0;
        const ts = turnServers();
        if (!ts.length) step('turn', 'warn', tr('nt_turn_none', 'There is no bridge (TURN) set up.'));
        else {
            step('turn', 'run', tr('nt_running', 'Testing…'));
            const tg = await gather(ts, 'relay', 9000);
            const relay = tg.cands.filter(x => x.type === 'relay');
            R.relay = relay.length > 0;
            step('turn', relay.length ? 'ok' : 'bad', (relay.length ? tr('nt_turn_ok', 'The bridge (TURN) answers: if a direct connection is not possible, it can go through the bridge.') : tr('nt_turn_bad', 'The bridge (TURN) does not answer from this network.')) + ' ' + (R.ownTurn ? tr('nt_turn_own', '(own bridge: Cloudflare)') : tr('nt_turn_peerjs', '(PeerJS bridge only)')));
        }
        // veredicto
        let v;
        if ((R.rtc && R.rtc.st === 'bad')) v = ['bad', tr('nt_v_rtc', 'This browser blocks multiplayer. Turn off privacy extensions / VPN, or try Chrome or the app.')];
        else if (R.sig && R.sig.st === 'bad') v = ['bad', tr('nt_v_sig', 'This network (or an ad blocker / firewall) blocks the server that connects the players. Try another network or turn off the blocker.')];
        else if (R.stun && R.stun.st === 'bad') v = R.relay ? ['warn', tr('nt_v_relay_only', 'Direct connections are blocked here; it can only work through the bridge (TURN), which is slower and not always available. Better to try another network (Wi-Fi / mobile data).')] : ['bad', tr('nt_v_blocked', 'This network blocks playing online with others. Try another network (Wi-Fi / mobile data).')];
        else if (R.symmetric) v = R.relay ? ['warn', tr('nt_v_sym_relay', 'Strict network: with some players it will only connect through the bridge (TURN), and it may fail. If you cannot connect with someone, try another network (Wi-Fi / mobile data).')] : ['bad', tr('nt_v_sym', 'Strict network and the bridge does not answer: connecting with other players will probably fail. Try another network (Wi-Fi / mobile data).')];
        else v = ['ok', tr('nt_v_ok', 'This connection is fine for playing online.')];
        R.verdict = { st: v[0], txt: v[1] };
        if (onStep) onStep(R);
        return R;
    }

    // ------------------------------------------------------------------ la ventana
    const ROWS = [['rtc', 'nt_r_rtc', 'Browser (WebRTC)'], ['sig', 'nt_r_sig', 'Player server (PeerJS)'], ['stun', 'nt_r_stun', 'Direct connection (STUN)'], ['nat', 'nt_r_nat', 'Network type (NAT)'], ['turn', 'nt_r_turn', 'Bridge (TURN)']];
    const ICON = { ok: '✅', warn: '⚠️', bad: '❌', run: '⏳' };
    function textOf(R) {
        const L = ['🩺 ' + tr('nt_title', 'Connection test') + ' — ' + R.user + ' — ' + R.at, (R.ver || '') + (R.app ? ' · app' : ' · web') + (R.net ? ' · ' + R.net : '')];
        ROWS.forEach(r => { const x = R[r[0]]; if (x) L.push((ICON[x.st] || '') + ' ' + tr(r[1], r[2]) + ': ' + x.txt); });
        if (R.verdict) L.push('', (ICON[R.verdict.st] || '') + ' ' + R.verdict.txt);
        L.push('UA: ' + R.ua);
        return L.join('\n');
    }
    function open() {
        let el = document.getElementById('nt-modal');
        if (el) el.remove();
        el = document.createElement('div'); el.id = 'nt-modal';
        el.innerHTML = '<div class="nt-win"><div class="nt-head">🩺 <span>' + esc(tr('nt_title', 'Connection test')) + '</span><button type="button" class="nt-x">✕</button></div>' +
            '<p class="nt-sub">' + esc(tr('nt_sub', 'Checks whether this device can play online with other players. It takes about 20 seconds. Send a screenshot of the result to whoever is helping you.')) + '</p>' +
            '<div class="nt-meta"></div><div class="nt-rows"></div><div class="nt-verdict"></div>' +
            '<div class="nt-btns"><button type="button" class="nt-again">↻ ' + esc(tr('nt_again', 'Test again')) + '</button><button type="button" class="nt-copy">📋 ' + esc(tr('nt_copy', 'Copy result')) + '</button></div></div>';
        ['pointerdown', 'keydown', 'wheel'].forEach(n => el.addEventListener(n, e => e.stopPropagation()));
        document.body.appendChild(el);
        el.querySelector('.nt-x').onclick = () => el.remove();
        el.addEventListener('click', e => { if (e.target === el) el.remove(); });
        let last = null;
        const paint = function (R) {
            last = R;
            el.querySelector('.nt-meta').textContent = R.user + ' · ' + R.at + (R.ver ? ' · ' + R.ver : '') + (R.app ? ' · app' : ' · web') + (R.net ? ' · ' + R.net : '');
            el.querySelector('.nt-rows').innerHTML = ROWS.map(r => { const x = R[r[0]] || { st: 'run', txt: tr('nt_wait', 'Waiting…') }; return '<div class="nt-row nt-' + x.st + '"><span class="nt-ic">' + ICON[x.st] + '</span><div><b>' + esc(tr(r[1], r[2])) + '</b><span>' + esc(x.txt) + '</span></div></div>'; }).join('');
            const v = el.querySelector('.nt-verdict');
            if (R.verdict) { v.className = 'nt-verdict nt-v-' + R.verdict.st; v.textContent = ICON[R.verdict.st] + ' ' + R.verdict.txt; v.style.display = ''; } else v.style.display = 'none';
            el.querySelector('.nt-again').disabled = !R.verdict;
        };
        const go = function () { paint({ user: localStorage.getItem('mbw_username') || 'Player', at: new Date().toLocaleString() }); run(paint).then(paint).catch(e => console.warn('net test', e)); };
        el.querySelector('.nt-again').onclick = go;
        el.querySelector('.nt-copy').onclick = function () {
            if (!last) return;
            const t = textOf(last);
            try { navigator.clipboard.writeText(t).then(() => { this.textContent = '✓ ' + tr('nt_copied', 'Copied'); }); } catch (e) { /* nada */ }
        };
        go();
    }
    window.mbwNetTest = { open: open, run: run, gather: gather, loopback: loopback, text: textOf };
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/invite-tip.js)
// ====================================================================================================
// ==========================================================
// ＋ INVITAR A EDITAR + 💡 RECOMENDACIÓN (una sola vez)
//
//  · Junto a las caras de los que están en tu mapa (arriba a la derecha; clic en una = espectear) hay un botón ＋.
//    Abre la lista de TODOS los jugadores que alguna vez abrieron el editor (los conectados primero) para invitarlos
//    a editar tu mapa. Si todavía no tienes sala, se crea una privada para editar juntos (no es un servidor:
//    el mapa se sigue editando). A quien no está conectado le llega la invitación cuando vuelva a abrir el editor.
//  · La primera vez que se abre un mundo en el editor, se oscurece todo y solo se ilumina esa zona, con el consejo
//    "¡Invita a otras personas para ayudar a editar tu mapa!". Sale una sola vez (mbw_invite_tip_seen).
// ==========================================================
(function () {
    'use strict';
    function tr(k, fb, vars) { return typeof window.tmsg === 'function' ? window.tmsg(k, fb, vars) : String(fb).replace(/\{(\w+)\}/g, (m, v) => (vars && vars[v] !== undefined ? vars[v] : m)); }
    const $ = (id) => document.getElementById(id);
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
    function db() { return typeof database !== 'undefined' && database ? database : null; }
    function myUid() { return localStorage.getItem('mbw_uid'); }
    function inMp() { return typeof isMultiplayer !== 'undefined' && !!isMultiplayer; }
    function amHost() { return typeof isHost !== 'undefined' && !!isHost; }
    const TIP_KEY = 'mbw_invite_tip_seen';

    // ---------------------------------------------------------- el botón ＋
    function ensureButton() {
        if ($('mp-invite-plus')) return $('mp-invite-plus');
        const live = $('mp-live-players'); if (!live || !live.parentNode) return null;
        const wrap = document.createElement('div'); wrap.id = 'mp-live-zone'; wrap.className = 'mp-live-zone';
        live.parentNode.insertBefore(wrap, live);
        wrap.appendChild(live);
        const b = document.createElement('button');
        b.type = 'button'; b.id = 'mp-invite-plus'; b.className = 'mp-invite-plus'; b.textContent = '+';
        b.title = tr('it_plus_tip', 'Invite someone to help edit your map');
        b.addEventListener('click', function (e) { e.stopPropagation(); togglePicker(); });
        wrap.appendChild(b);
        return b;
    }

    // ---------------------------------------------------------- la lista de jugadores (todos los que alguna vez abrieron el editor)
    let people = null, loading = null;
    function loadPeople() {
        if (people) return Promise.resolve(people);
        if (loading) return loading;
        const D = db(); if (!D) return Promise.resolve([]);
        loading = D.ref('visitas_editor').once('value').then(function (snap) {
            const v = snap.val() || {}, by = {};
            Object.keys(v).forEach(function (k) {
                const r = v[k]; if (!r || typeof r !== 'object' || !r.uid) return;
                const uid = String(r.uid); if (!/^[\w-]{4,40}$/.test(uid) || /^zztest/.test(uid)) return;
                const name = String(r.nombre || '').trim(); const t = Number(r.fecha) || 0;
                const cur = by[uid] || (by[uid] = { uid: uid, name: '', t: 0 });
                if (t >= cur.t) { cur.t = t; if (name) cur.name = name; } else if (!cur.name && name) cur.name = name;
            });
            people = Object.keys(by).map(k => by[k]).filter(p => p.name && p.uid !== myUid());
            return people;
        }).catch(function () { people = []; return people; }).finally(function () { loading = null; });
        return loading;
    }
    function onlineMap() { return window.lastKnownUsers || {}; }
    let picker = null;
    function closePicker() { if (picker) { picker.remove(); picker = null; } }
    function togglePicker() {
        if (picker) { closePicker(); return; }
        if (window.mbwServerMap && window.mbwServerMap.isMap && window.mbwServerMap.isMap()) { alert(tr('it_server_map', 'This is a server map: it cannot be edited, so you cannot invite people to edit it.')); return; }
        if (inMp() && !amHost()) { alert(tr('it_not_host', 'You are in someone else\'s room: only the host can invite.')); return; }
        if (inMp() && typeof window.mbwCanInvite === 'function' && !window.mbwCanInvite()) { alert(tr('inv_only_owner', 'Only the owner of this server can invite people.')); return; }
        const b = ensureButton(); if (!b) return;
        picker = document.createElement('div'); picker.id = 'it-picker'; picker.className = 'it-picker';
        picker.innerHTML = '<div class="it-head">' + esc(tr('it_title', 'Invite to edit your map')) + '</div>' +
            '<input type="text" class="it-search" placeholder="' + esc(tr('it_search', 'Search a player…')) + '">' +
            '<div class="it-list"><p class="it-empty">' + esc(tr('it_loading', 'Loading players…')) + '</p></div>' +
            '<p class="it-note">' + esc(tr('it_note', 'If they are not online, they will get the invitation when they open the editor.')) + '</p>';
        ['pointerdown', 'mousedown', 'keydown', 'wheel'].forEach(n => picker.addEventListener(n, e => e.stopPropagation()));
        document.body.appendChild(picker);
        const r = b.getBoundingClientRect();
        picker.style.top = Math.round(r.bottom + 8) + 'px';
        picker.style.left = Math.round(Math.max(8, Math.min(window.innerWidth - picker.offsetWidth - 8, r.right - picker.offsetWidth))) + 'px';
        const input = picker.querySelector('.it-search');
        input.addEventListener('input', paint);
        loadPeople().then(paint);
        setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    }
    function outside(e) { if (picker && !picker.contains(e.target) && e.target.id !== 'mp-invite-plus') { closePicker(); document.removeEventListener('pointerdown', outside, true); } }
    function paint() {
        if (!picker) return;
        const list = picker.querySelector('.it-list'), q = String(picker.querySelector('.it-search').value || '').toLowerCase().trim();
        const on = onlineMap(), inRoom = new Set((window.roomPlayers || []).map(p => p.uid));
        const all = (people || []).slice();
        Object.keys(on).forEach(k => { const u = on[k]; if (u && u.uid && u.uid !== myUid() && !all.some(p => p.uid === u.uid)) all.push({ uid: u.uid, name: u.username || 'Player', t: Date.now() }); });
        all.forEach(p => { const u = Object.keys(on).map(k => on[k]).find(x => x && x.uid === p.uid); p.online = !!u; if (u && u.username) p.name = u.username; p.pfp = u && u.pfp; });
        const rows = all.filter(p => !(window.isBlocked && window.isBlocked(p.uid)) && (!q || p.name.toLowerCase().includes(q)))
            .sort((a, b) => (b.online - a.online) || (b.t - a.t)).slice(0, 200);
        if (!rows.length) { list.innerHTML = '<p class="it-empty">' + esc(people ? tr('it_none', 'No players found.') : tr('it_loading', 'Loading players…')) + '</p>'; return; }
        const now = Date.now();
        list.innerHTML = rows.map(p => {
            const pfp = (window.isRealPfp && window.isRealPfp(p.pfp)) ? p.pfp : 'assets/default pfp.png';
            let btn;
            if (inRoom.has(p.uid)) btn = '<span class="it-state">' + esc(tr('sw_in_world', 'In your world')) + '</span>';
            else if (window.inviteCooldowns && window.inviteCooldowns[p.uid] && now < window.inviteCooldowns[p.uid]) btn = '<span class="it-state it-sent">✓ ' + esc(tr('sw_invited', 'Invited')) + '</span>';
            else btn = '<button type="button" class="it-inv" data-uid="' + esc(p.uid) + '">' + esc(tr('sw_invite', 'Invite')) + '</button>';
            return '<div class="it-row"><span class="it-av" style="background-image:url(&quot;' + esc(pfp) + '&quot;)"></span><span class="it-name">' + esc(p.name) +
                (p.online ? ' <i class="it-dot" title="' + esc(tr('it_online', 'Online')) + '"></i>' : '') + '</span>' + btn + '</div>';
        }).join('');
        list.querySelectorAll('.it-inv').forEach(b => b.addEventListener('click', () => invite(b.dataset.uid, (rows.find(p => p.uid === b.dataset.uid) || {}).name || 'Player')));
    }
    function invite(uid, name) {
        const go = function () { if (typeof window.sendServerInvite === 'function') window.sendServerInvite(uid, name); paint(); setTimeout(paint, 15100); };
        if (amHost() && window.currentRoomId) { go(); return; }
        if (typeof window.mbwEnsureEditRoom !== 'function') return;
        window.mbwEnsureEditRoom().then(go).catch(() => alert(tr('it_room_fail', 'Could not open your room to invite people. Try again.')));
    }

    // ---------------------------------------------------------- 💡 la recomendación (una sola vez)
    function seen() { try { return localStorage.getItem(TIP_KEY) === '1'; } catch (e) { return true; } }
    function markSeen() { try { localStorage.setItem(TIP_KEY, '1'); } catch (e) { /* nada */ } }
    function visible(el) { return !!el && el.offsetParent !== null && getComputedStyle(el).display !== 'none'; }
    function editorIdle() {
        if (typeof mbwom === 'undefined' || !mbwom.world || window.mbwPlaying) return false;
        if (inMp() && !amHost()) return false;                              // (en la sala de otra persona no)
        const lo = $('loading-overlay'), bs = $('boot-splash'), fmn = $('backstage-menu');
        if (lo && getComputedStyle(lo).display !== 'none') return false;
        if (bs && getComputedStyle(bs).display !== 'none') return false;
        if (fmn && getComputedStyle(fmn).display !== 'none') return false;
        if (document.querySelector('.modal[style*="display: block"], .modal[style*="display: flex"]')) return false;
        if (window.mbwServerMap && window.mbwServerMap.isMap && window.mbwServerMap.isMap()) return false;
        return true;
    }
    function showTip() {
        const b = ensureButton(); if (!b || !visible(b)) return false;
        markSeen();
        const zone = $('mp-live-zone') || b;
        const r = zone.getBoundingClientRect(), pad = 10;
        const side = Math.max(r.width, r.height) + pad * 2;                // (un cuadrado alrededor de la zona)
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const ov = document.createElement('div'); ov.id = 'it-spot'; ov.className = 'it-spot';
        const hole = document.createElement('div'); hole.className = 'it-hole';
        hole.style.left = Math.round(cx - side / 2) + 'px'; hole.style.top = Math.round(cy - side / 2) + 'px';
        hole.style.width = Math.round(side) + 'px'; hole.style.height = Math.round(side) + 'px';
        const tip = document.createElement('div'); tip.className = 'it-bubble';
        tip.innerHTML = '<b>💡 ' + esc(tr('it_tip_title', 'Invite other people to help edit your map!')) + '</b>' +
            '<p>' + esc(tr('it_tip_body', 'The people who join your map show up here (click one to see what they are doing). Press + to invite a player.')) + '</p>' +
            '<div class="it-bub-btns"><button type="button" class="it-bub-inv">＋ ' + esc(tr('it_tip_invite', 'Invite someone')) + '</button><button type="button" class="it-bub-ok">' + esc(tr('it_tip_ok', 'Got it')) + '</button></div>';
        ov.appendChild(hole); ov.appendChild(tip);
        document.body.appendChild(ov);
        const tw = Math.min(320, window.innerWidth - 24);
        tip.style.width = tw + 'px';
        tip.style.top = Math.round(cy + side / 2 + 12) + 'px';
        tip.style.left = Math.round(Math.max(12, Math.min(window.innerWidth - tw - 12, cx - tw / 2))) + 'px';
        const close = () => ov.remove();
        tip.querySelector('.it-bub-ok').addEventListener('click', close);
        tip.querySelector('.it-bub-inv').addEventListener('click', () => { close(); togglePicker(); });
        hole.addEventListener('click', () => { close(); togglePicker(); });
        ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
        return true;
    }
    let idleSince = 0;
    function tick() {
        ensureButton();
        if (seen() || $('it-spot')) return;
        if (!editorIdle()) { idleSince = 0; return; }
        if (!idleSince) idleSince = Date.now();
        if (Date.now() - idleSince > 1500) showTip();
    }
    setInterval(tick, 700);

    window.mbwInviteTip = { tick: tick, idle: editorIdle, show: showTip, picker: togglePicker, close: closePicker, people: loadPeople, reset: function () { try { localStorage.removeItem(TIP_KEY); } catch (e) { /* nada */ } } };
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/url-join.js)
// ====================================================================================================
// ==========================================================
// 🔗 LINKS PARA ENTRAR A UN SERVIDOR (va después de scripts/mp-saved.js)
//
//  · Servidor permanente:  …/MB-World-Editor/?server=slot3   → el link NUNCA cambia. Al abrirlo:
//      si alguien lo tiene abierto, entras a esa partida; si no, se abre y tú quedas de anfitrión (igual que el botón Open).
//  · Sala de ahora:        …/MB-World-Editor/?join=<id>       → sirve mientras esa sala siga abierta.
//  · Botón 🔗 en cada servidor de la lista (Multijugador) y al lado del ＋ cuando estás en una sala: copia el link.
//  · El link se quita de la barra de direcciones al usarlo (si recargas la página no vuelve a entrar solo).
// ==========================================================
(function () {
    'use strict';
    const tr = (k, fb, v) => { try { const s = typeof window.tmsg === 'function' ? window.tmsg(k, fb, v) : null; return (s && s !== k ? s : String(fb)).replace(/\{(\w+)\}/g, (m, q) => (v && v[q] !== undefined ? v[q] : m)); } catch (e) { return fb; } };
    const $ = (id) => document.getElementById(id);
    const SLOT_RE = /^slot[1-9]$/, ROOM_RE = /^[\w-]{3,80}$/;
    const base = () => location.origin + location.pathname;
    function linkFor(kind, id) { return base() + '?' + kind + '=' + encodeURIComponent(id); }
    window.mbwServerLink = function (slotOrRoom) {
        const v = String(slotOrRoom || '');
        return SLOT_RE.test(v) ? linkFor('server', v) : linkFor('join', v);
    };
    function toast(t, sub) { if (typeof window.mpToast === 'function') window.mpToast('🔗', t, sub); else if (typeof window.flashToast === 'function') window.flashToast(t); }
    function copy(text) {
        const done = () => toast(tr('uj_copied', 'Link copied! Send it to whoever you want to join.'), text);
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => { prompt(tr('uj_copy_manual', 'Copy this link:'), text); });
        else prompt(tr('uj_copy_manual', 'Copy this link:'), text);
    }
    window.mbwCopyServerLink = function (slotOrRoom) { copy(window.mbwServerLink(slotOrRoom)); };

    // ---------------------------------------------------------- 🔗 en la lista de servidores
    function linkBtn(target) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'uj-link srv-icon'; b.textContent = '🔗';
        b.title = tr('uj_copy_tip', 'Copy a link to join this server');
        b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); window.mbwCopyServerLink(target); });
        return b;
    }
    function decorate(list) {
        if (!list) return;
        list.querySelectorAll('.ss-open[data-ss], .ss-closed[data-ss]').forEach((o) => {
            if (o.parentNode.querySelector('.uj-link')) return;
            o.parentNode.insertBefore(linkBtn(o.getAttribute('data-ss')), o);
        });
        const act = window.__mbwLastServers || {};
        list.querySelectorAll('.mp-join-btn[data-room]').forEach((o) => {
            const row = o.parentNode; if (!row || row.querySelector('.uj-link')) return;
            const room = o.getAttribute('data-room');
            if (!room || !act[room]) return;
            const s = act[room];
            row.insertBefore(linkBtn(s && SLOT_RE.test(String(s.slot || '')) ? s.slot : room), o);
        });
    }
    function watchList() {
        const list = $('public-servers-list');
        if (!list || list.__ujObs) return;
        list.__ujObs = new MutationObserver(() => decorate(list));
        list.__ujObs.observe(list, { childList: true });
        decorate(list);
    }

    // ---------------------------------------------------------- 🔗 al lado del ＋ (estando en una sala)
    function syncRoomButton() {
        const zone = $('mp-live-zone');
        const inRoom = typeof isMultiplayer !== 'undefined' && isMultiplayer && !!window.currentRoomId;
        let b = $('uj-room-link');
        if (!zone || !inRoom) { if (b) b.style.display = 'none'; return; }
        if (!b) {
            b = document.createElement('button'); b.type = 'button'; b.id = 'uj-room-link'; b.className = 'mp-invite-plus uj-room-link'; b.textContent = '🔗';
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                const room = window.currentRoomId;
                if (window.mpSlot && SLOT_RE.test(window.mpSlot)) { window.mbwCopyServerLink(window.mpSlot); return; }
                // (invitado en un servidor permanente: se pregunta cuál es, para dar el link que no cambia)
                const p = (typeof database !== 'undefined' && database) ? database.ref('servers/' + room + '/slot').once('value') : Promise.reject();
                p.then((sn) => { const k = sn.val(); window.mbwCopyServerLink(SLOT_RE.test(String(k || '')) ? k : room); }).catch(() => window.mbwCopyServerLink(room));
            });
            zone.appendChild(b);
        }
        b.title = window.mpSlot ? tr('uj_room_tip_perm', 'Copy the link of this permanent server (it never changes)') : tr('uj_room_tip', 'Copy a link to join this room');
        b.style.display = '';
    }
    setInterval(() => { try { watchList(); syncRoomButton(); } catch (e) { /* nada */ } }, 1000);

    // ---------------------------------------------------------- al abrir la página con ?server= o ?join=
    const q = new URLSearchParams(location.search);
    const wantServer = q.get('server'), wantRoom = q.get('join');
    const want = SLOT_RE.test(wantServer || '') ? { kind: 'server', id: wantServer } : (ROOM_RE.test(wantRoom || '') ? { kind: 'join', id: wantRoom } : null);
    window.mbwUrlJoin = want;                                        // (pruebas)
    if (!want) return;
    try { q.delete('server'); q.delete('join'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash); } catch (e) { /* nada */ }

    function appReady() {
        const ov = $('loading-overlay');
        return typeof mbwom !== 'undefined' && mbwom.world && (!ov || getComputedStyle(ov).display === 'none') && typeof database !== 'undefined' && database && typeof window.joinMultiplayerSession === 'function';
    }
    let tries = 0;
    function go() {
        if (++tries > 240) { alert(tr('uj_fail', 'Could not open the server from the link. Try again from Multiplayer.')); return; }
        if (!appReady()) { setTimeout(go, 500); return; }
        toast(tr('uj_entering', 'Entering the server from the link…'));
        if (want.kind === 'join') {
            database.ref('servers/' + want.id).once('value').then((s) => {
                if (!s.val()) { alert(tr('uj_room_gone', 'That room is not open any more. Ask for a new link (or the link of the permanent server).')); return; }
                try { if (typeof closeFileMenu === 'function') closeFileMenu(); } catch (e) { /* nada */ }
                window.joinMultiplayerSession(want.id);
            }).catch(() => window.joinMultiplayerSession(want.id));
            return;
        }
        const SS = window.mbwSavedServers;
        if (!SS) { setTimeout(go, 500); return; }
        SS.watch();
        database.ref('servers').once('value').then((snap) => {
            window.__mbwLastServers = snap.val() || {};
            const wait = (n) => {
                if (!SS.ready()) { if (n < 40) setTimeout(() => wait(n + 1), 250); else alert(tr('uj_fail', 'Could not open the server from the link. Try again from Multiplayer.')); return; }
                const s = SS.get(want.id);
                if (!s || !s.rev) { alert(tr('uj_server_gone', 'That permanent server does not exist any more.')); return; }
                try { if (typeof closeFileMenu === 'function') closeFileMenu(); } catch (e) { /* nada */ }
                SS.open(want.id).then((ok) => { if (ok === false && (!SS.canOpen || SS.canOpen(s))) alert(tr('uj_fail', 'Could not open the server from the link. Try again from Multiplayer.')); });   // (si no es suyo, ya avisó que está cerrado)
            };
            wait(0);
        }).catch(() => setTimeout(go, 1000));
    }
    setTimeout(go, 300);
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/world-presence.js)
// ====================================================================================================
// =====================================================================
// 🌍 "¿Tengo un mundo abierto?" para la lista En línea
// =====================================================================
// Cada persona avisa en su presencia (online_users/<id>/hasWorld) si tiene un mundo abierto. En la lista En línea,
// el botón "Join" (pedir entrar a su mundo) solo sale si la otra persona tiene un mundo abierto: sin mundo no hay nada a lo que entrar.
// (Solo se guarda un sí/no. Las personas con una versión vieja del editor no mandan este dato: para ellas el botón sigue saliendo.)
(function () {
    'use strict';
    let last = null, lastRef = null;
    function tabs() { try { return (typeof WorldTabsManager !== 'undefined') ? WorldTabsManager : null; } catch (e) { return null; } }
    window.mbwHasWorldOpen = function () {
        const T = tabs();
        if (T && Array.isArray(T.openWorlds)) return T.openWorlds.length > 0;
        return typeof mbwom !== 'undefined' && !!(mbwom.scene && mbwom.scene.length);
    };
    function publish() {
        const ref = window.myPresenceRef;
        if (!ref) { last = null; lastRef = null; return; }
        const now = window.mbwHasWorldOpen();
        if (now === last && ref === lastRef) return;   // (si la presencia se volvió a crear, se manda otra vez)
        last = now; lastRef = ref;
        try { ref.update({ hasWorld: now }); } catch (e) { last = null; }
    }
    setInterval(publish, 1500);
    setTimeout(publish, 500);
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/mp-inv.js)
// ====================================================================================================
// ==========================================================
// 🎒 (anfitrión del server) VER Y CAMBIAR EL INVENTARIO DE OTRO JUGADOR, en el Modo Jugar
//
//  · Menú de pausa > Jugadores: al lado de cada jugador, el botón 🎒 (solo lo ve quien lleva la partida).
//  · Si está conectado: se le pide su inventario y los cambios le llegan al momento.
//    Si no está: se cambia lo que el mundo guardó de él (lo tendrá al volver a entrar).
//  · Se toca una casilla y luego: 🗑 quitar · 📥 tomarlo (pasa a mi inventario) · 📤 poner lo que tengo en la mano.
//  · Al lado sale MI inventario: se toca una casilla de un lado y luego una del otro, y las cosas se pasan (o se cambian).
//    Una mía elegida + 📤 = se la doy (va a su primer lugar libre).
//  · Crystal (los admins de scripts/mp-saved.js) también lo puede usar, con los que están conectados.
//  Mensajes: juego_inv_pedir { a } · juego_inv { para, inv, armors } · juego_inv_poner { a, k: 'i'|'a', i, it }
// ==========================================================
(function () {
    'use strict';
    const tr = (k, fb, v) => { try { let s = window.tmsg ? window.tmsg(k, fb) : fb; s = s || fb; if (v) Object.keys(v).forEach(function (q) { s = s.split('{' + q + '}').join(v[q]); }); return s; } catch (e) { return fb; } };
    const M = () => window.mbwMpPlay;
    const send = (d) => { if (typeof window.enviarMensajeEnRed === 'function') window.enviarMensajeEnRed(d); };
    const me = () => (M() && M().myId) ? M().myId() : null;
    const empty = () => ['air', 0, 0, {}];
    const isEmpty = (it) => !Array.isArray(it) || !it[0] || it[0] === 'air' || !(Number(it[1]) > 0);
    const V = { open: false, uid: null, peer: null, name: '', inv: null, armors: null, sel: null, el: null, waiting: false };

    // (el anfitrión de la sala, aunque otro jugador haya empezado la partida, o el que lleva la partida)
    function isLeader() { const m = M(); return !!(m && m.on && (m.role === 'host' || (typeof isHost !== 'undefined' && isHost))); }
    const myUid = () => { try { return localStorage.getItem('mbw_uid') || ''; } catch (e) { return ''; } };
    function admin() { try { return !!(window.mbwSavedServers && window.mbwSavedServers.isAdmin && window.mbwSavedServers.isAdmin()); } catch (e) { return false; } }
    function adminUid(u) { try { return !!(window.mbwSavedServers && window.mbwSavedServers.isAdminUid && window.mbwSavedServers.isAdminUid(u)); } catch (e) { return false; } }
    function canUse() { const m = M(); return (isLeader() && (typeof window.mbwIsBoss !== 'function' || window.mbwIsBoss())) || !!(m && m.on && admin()); }   // (👑 servidor permanente: solo su creador)
    // (¿me puede pedir/cambiar el inventario? el que lleva la partida o Crystal)
    function trusted(d) { const m = M(); return !!(d.peerId && ((m.role === 'guest' && d.peerId === m.leaderPeer) || (m.roomHostPeer && d.peerId === m.roomHostPeer()) || adminUid(d.uid))); }
    function myInv() { try { return mbwom.world.inventoryList; } catch (e) { return null; } }
    function mineChanged() {
        if (window.mbwPlay && window.mbwPlay.hudDirty) window.mbwPlay.hudDirty();
        try { if (typeof window.playerInvRefresh === 'function') window.playerInvRefresh(); } catch (e) { /* nada */ }
    }
    function peerOf(uid) { const m = M(); if (!m || !m.remotes) return null; return Object.keys(m.remotes).find(function (k) { return m.remotes[k] && m.remotes[k].uid === uid; }) || null; }
    // 🤖 (mod NPCs) "npc:<id>": su inventario está en mundo.mbweNPCs (lo ve y lo cambia el anfitrión, como el de un jugador)
    const NPC = () => (window.mbwPlay && window.mbwPlay.npc) || null;
    const isNpcUid = (uid) => typeof uid === 'string' && uid.indexOf('npc:') === 0;
    function rec(uid) { if (isNpcUid(uid)) { const N = NPC(); return N ? N.rec(uid.slice(4)) : null; } const P = (typeof mbwom !== 'undefined' && mbwom.world && mbwom.world.mbwePlayers) || {}; return P[uid] || null; }

    // ------------------------------------------------------------------ la ventana
    function build() {
        const el = V.el = document.createElement('div');
        el.id = 'mp-inv-view';
        el.innerHTML = '<div class="miv-win"><div class="miv-head"><span class="miv-title"></span><button type="button" class="miv-x">✕</button></div>' +
            '<div class="miv-note"></div><div class="miv-sides"><div class="miv-side"><div class="miv-body"><div class="miv-armor"></div><div class="miv-grid"></div></div></div>' +
            '<div class="miv-side miv-mine"><div class="miv-sub"></div><div class="miv-grid miv-mygrid"></div></div></div>' +
            '<div class="miv-sel"></div><div class="miv-btns"><button type="button" class="miv-del"></button><button type="button" class="miv-take"></button><button type="button" class="miv-give"></button></div></div>';
        ['pointerdown', 'keydown', 'keyup', 'wheel'].forEach(function (n) { el.addEventListener(n, function (e) { e.stopPropagation(); }); });
        el.querySelector('.miv-x').addEventListener('click', close);
        el.addEventListener('click', function (e) { if (e.target === el) close(); });
        el.querySelector('.miv-del').addEventListener('click', function () { act('del'); });
        el.querySelector('.miv-take').addEventListener('click', function () { act('take'); });
        el.querySelector('.miv-give').addEventListener('click', function () { act('give'); });
        document.body.appendChild(el);
    }
    function slot(it, key) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'miv-slot' + (V.sel === key ? ' on' : '');
        const cv = document.createElement('canvas'); cv.width = cv.height = 32; b.appendChild(cv);
        if (!isEmpty(it)) {
            try { const im = window.mbwPlay && window.mbwPlay.iconFor ? window.mbwPlay.iconFor(it[0], it[3] || {}) : null; if (im) { const c = cv.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(im, 0, 0, 32, 32); } } catch (e) { /* nada */ }
            if (Number(it[1]) > 1) { const n = document.createElement('span'); n.className = 'miv-n'; n.textContent = String(it[1]); b.appendChild(n); }
            b.title = String(it[0]);
        }
        b.addEventListener('click', function () { pick(key); });
        // 🖱 también se puede ARRASTRAR un objeto a cualquier casilla (de los dos inventarios)
        if (!isEmpty(it)) { b.draggable = true; b.addEventListener('dragstart', function (e) { V.drag = key; try { e.dataTransfer.setData('text/plain', key); e.dataTransfer.effectAllowed = 'move'; } catch (er) { /* nada */ } }); }
        b.addEventListener('dragover', function (e) { if (V.drag) { e.preventDefault(); b.classList.add('drop'); } });
        b.addEventListener('dragleave', function () { b.classList.remove('drop'); });
        b.addEventListener('drop', function (e) { e.preventDefault(); const a = V.drag; V.drag = null; if (a && a !== key) { V.sel = null; moveBetween(a, key); render(); } });
        b.addEventListener('dragend', function () { V.drag = null; });
        return b;
    }
    const side = (key) => (key && key[0] === 'm') ? 'me' : 'them';
    // tocar una casilla: si ya había otra elegida (de cualquier lado), lo de esa se pasa a esta (se juntan o se cambian)
    function pick(key) {
        if (V.sel && V.sel !== key) { const a = V.sel; V.sel = null; moveBetween(a, key); render(); return; }
        V.sel = V.sel === key ? null : key; render();
    }
    function itemAt(key) {
        if (!key) return null; const k = key[0], i = Number(key.slice(1));
        if (k === 'm') { const l = myInv(); return l ? l[i] || null : null; }
        if (k === 'a') { const a = (V.armors || [])[i]; return a && a[0] && a[0] !== 'air' ? [a[0], 1, a[1] || 0, a[2] || {}] : null; }
        return (V.inv || [])[i] || null;
    }
    const ARMOR = /(Cap|Shirt|Pants|Shoes)$/;
    const ARMOR_SLOT = ['Cap', 'Shirt', 'Pants', 'Shoes'];
    function fitsArmor(i, it) { return isEmpty(it) || new RegExp(ARMOR_SLOT[i] + '$').test(String(it[0])); }
    function setMine(i, it) { const l = myInv(); if (!l) return; l[i] = isEmpty(it) ? empty() : JSON.parse(JSON.stringify(it)); mineChanged(); }
    const sameKind = (a, b) => !isEmpty(a) && !isEmpty(b) && a[0] === b[0] && !(Number(a[2]) || 0) && !(Number(b[2]) || 0) && JSON.stringify(a[3] || {}) === JSON.stringify(b[3] || {});
    // pasar de una casilla a otra (de su inventario al mío o al revés): se juntan si son iguales; si no, se cambian
    function thankNpc(it) {                                              // 💝 (mod NPCs) se lo di a un NPC: lo recuerda
        try { if (isNpcUid(V.uid) && !isEmpty(it) && window.mbwPlay && window.mbwPlay.npc && window.mbwPlay.npc.thank) window.mbwPlay.npc.thank(V.uid.slice(4), myUid(), it[0], Number(it[1]) || 1); } catch (e) { /* nada */ }
    }
    function moveBetween(from, to) {
        if (!V.inv) return;
        const A = itemAt(from), B = itemAt(to);
        if (isEmpty(A) && isEmpty(B)) return;
        if (from[0] === 'm' && to[0] !== 'm' && Number(mbwom.world.gamemode) !== 1) thankNpc(A);
        const put = function (key, it) { if (key[0] === 'm') setMine(Number(key.slice(1)), it); else setSlot(key, it); };
        const armorOk = function (key, it) { return key[0] !== 'a' || fitsArmor(Number(key.slice(1)), it); };
        if (sameKind(A, B) && to[0] !== 'a') {
            const n = Math.min(64, Number(B[1]) + Number(A[1])), moved = n - Number(B[1]);
            put(to, [B[0], n, B[2] || 0, B[3] || {}]);
            put(from, Number(A[1]) - moved > 0 ? [A[0], Number(A[1]) - moved, A[2] || 0, A[3] || {}] : null);
            return;
        }
        if (!armorOk(to, A) || !armorOk(from, B)) { flash(tr('miv_not_armor', 'Only that kind of armor goes in that slot.')); return; }
        put(to, A); put(from, B);
    }
    function flash(t) { try { if (window.mbwPlay && window.mbwPlay.net && window.mbwPlay.net.flash) window.mbwPlay.net.flash(t); } catch (e) { /* nada */ } }
    function firstFree() { for (let i = 0; i < 45; i++) if (isEmpty(V.inv[i])) return i; return -1; }
    function render() {
        if (!V.el) build();
        const el = V.el;
        el.style.display = 'flex';
        el.querySelector('.miv-title').textContent = '🎒 ' + tr('miv_title', 'Inventory of {name}', { name: V.name });
        el.querySelector('.miv-note').textContent = V.waiting ? tr('miv_loading', 'Asking for the inventory…') : (V.peer ? tr('miv_online', 'Online: changes reach them right away.') : tr('miv_offline', 'Not connected: they will get these changes when they come back.'));
        const ar = el.querySelector('.miv-armor'), gr = el.querySelector('.miv-grid');
        ar.innerHTML = ''; gr.innerHTML = '';
        if (V.inv) {
            for (let i = 0; i < 4; i++) { const a = (V.armors || [])[i]; ar.appendChild(slot(a && a[0] && a[0] !== 'air' ? [a[0], 1, a[1] || 0, a[2] || {}] : null, 'a' + i)); }
            // las 4 filas del inventario y abajo la hotbar (como en el juego)
            for (let i = 9; i < 45; i++) gr.appendChild(slot(V.inv[i], 'i' + i));
            for (let i = 0; i < 9; i++) { const s = slot(V.inv[i], 'i' + i); s.classList.add('miv-hot'); gr.appendChild(s); }
        }
        // 👜 mi inventario, al lado
        const mg = el.querySelector('.miv-mygrid'), L = myInv() || [];
        mg.innerHTML = '';
        el.querySelector('.miv-sub').textContent = '👜 ' + tr('miv_mine', 'My inventory');
        for (let i = 9; i < 45; i++) mg.appendChild(slot(L[i], 'm' + i));
        for (let i = 0; i < 9; i++) { const s = slot(L[i], 'm' + i); s.classList.add('miv-hot'); mg.appendChild(s); }
        const it = itemAt(V.sel);
        const mineSel = side(V.sel) === 'me';
        el.querySelector('.miv-sel').textContent = V.sel ? ((mineSel ? '👜 ' : '') + (isEmpty(it) ? tr('miv_empty_slot', 'Empty slot') : String(it[0]) + (Number(it[1]) > 1 ? ' ×' + it[1] : '')) + '  ·  ' + tr('miv_then2', 'now tap the slot where it goes'))
            : tr('miv_pick3', 'Tap a slot and then any other slot to move it there (or drag it), in either inventory.');
        const mine = mineSel ? it : myHand();
        el.querySelector('.miv-del').textContent = '🗑 ' + tr('miv_del', 'Remove');
        el.querySelector('.miv-take').textContent = '📥 ' + tr('miv_take', 'Take it');
        el.querySelector('.miv-give').textContent = '📤 ' + (mineSel ? tr('miv_give_it', 'Give it') : tr('miv_give', 'Put what I hold'));
        el.querySelector('.miv-del').disabled = !V.sel || mineSel || isEmpty(it);
        el.querySelector('.miv-take').disabled = !V.sel || mineSel || isEmpty(it);
        el.querySelector('.miv-give').disabled = !V.sel || !V.inv || isEmpty(mine) || (mineSel ? firstFree() < 0 : (V.sel[0] === 'a' && !fitsArmor(Number(V.sel.slice(1)), mine)));
    }
    function myHand() { try { const w = mbwom.world; return w.inventoryList[w.selectedInventoryItem | 0]; } catch (e) { return null; } }
    function close() { V.open = false; V.sel = null; if (V.el) V.el.style.display = 'none'; }

    // ------------------------------------------------------------------ cambiar una casilla
    function setSlot(key, it) {
        const k = key[0], i = Number(key.slice(1));
        if (k === 'a') { V.armors = V.armors || []; V.armors[i] = isEmpty(it) ? ['air', 0, {}] : [it[0], it[2] || 0, it[3] || {}]; }
        else { V.inv[i] = isEmpty(it) ? empty() : JSON.parse(JSON.stringify(it)); }
        if (V.peer) send({ tipo: 'juego_inv_poner', a: V.peer, peerId: me(), uid: myUid(), k: k, i: i, it: isEmpty(it) ? null : it });
        else { const r = rec(V.uid); if (r) { r.inv = V.inv; r.armors = V.armors; if (isNpcUid(V.uid) && NPC()) NPC().changed(V.uid.slice(4)); if (typeof worldDirty !== 'undefined') { try { worldDirty = true; } catch (e) { /* nada */ } } } }
    }
    function act(what) {
        if (!V.sel || !V.inv) return;
        const it = itemAt(V.sel);
        if (what === 'del') setSlot(V.sel, null);
        else if (what === 'take') {
            const left = window.mbwPlay && window.mbwPlay.give ? window.mbwPlay.give(it[0], Number(it[1]) || 1, Number(it[2]) || 0, it[3] || {}) : Number(it[1]);
            if (left >= Number(it[1])) return;
            const rest = left > 0 ? [it[0], left, it[2], it[3]] : null;
            setSlot(V.sel, rest);
        } else if (what === 'give' && side(V.sel) === 'me') {           // 📤 una casilla mía: se la doy (a su primer lugar libre)
            const f = firstFree(); if (f < 0 || isEmpty(it)) return;
            const i = Number(V.sel.slice(1));
            setSlot('i' + f, it);
            if (Number(mbwom.world.gamemode) !== 1) { setMine(i, null); thankNpc(it); }
            V.sel = null;
        } else if (what === 'give') {
            const h = myHand(); if (isEmpty(h)) return;
            setSlot(V.sel, JSON.parse(JSON.stringify(h)));
            const w = mbwom.world; if (Number(w.gamemode) !== 1) { thankNpc(h); w.inventoryList[w.selectedInventoryItem | 0] = empty(); }
            if (window.mbwPlay && window.mbwPlay.hudDirty) window.mbwPlay.hudDirty();
        }
        render();
    }

    // ------------------------------------------------------------------ abrir (desde el menú de pausa)
    function openFor(uid, name) {
        if (isNpcUid(uid) ? !(NPC() && NPC().canEdit()) : !canUse()) return false;
        const peer = isNpcUid(uid) ? null : peerOf(uid);
        if (!isNpcUid(uid) && !isLeader() && !peer) { flash(tr('miv_need_online', 'That player is not connected right now.')); return false; }
        V.open = true; V.uid = uid; V.name = String(name || 'Player'); V.sel = null;
        V.peer = peer;
        const r = rec(uid);
        V.inv = r && Array.isArray(r.inv) ? r.inv.slice(0, 45).map(function (q) { return Array.isArray(q) ? q : empty(); }) : null;
        while (V.inv && V.inv.length < 45) V.inv.push(empty());
        V.armors = r && Array.isArray(r.armors) ? r.armors.slice(0, 4) : [['air', 0, {}], ['air', 0, {}], ['air', 0, {}], ['air', 0, {}]];
        if (V.peer) { V.waiting = true; send({ tipo: 'juego_inv_pedir', a: V.peer, peerId: me(), uid: myUid() }); }
        else { V.waiting = false; if (!V.inv) { V.inv = []; for (let i = 0; i < 45; i++) V.inv.push(empty()); } }
        render();
        return true;
    }

    // ------------------------------------------------------------------ red
    function onNet(d) {
        const m = M(); if (!m || !m.on) return;
        const t = d.tipo;
        // (invitado) el que lleva la partida me pide mi inventario / me cambia una casilla
        if (t === 'juego_inv_pedir' && d.a === me() && trusted(d)) { reply(d.peerId); return; }
        if (t === 'juego_inv_poner' && d.a === me() && trusted(d)) {
            const w = mbwom.world, i = Number(d.i) | 0, it = Array.isArray(d.it) && typeof d.it[0] === 'string' ? [d.it[0].slice(0, 60), Math.max(0, Math.min(64, Number(d.it[1]) || 0)), Number(d.it[2]) || 0, (d.it[3] && typeof d.it[3] === 'object') ? d.it[3] : {}] : null;
            if (d.k === 'a' && i >= 0 && i < 4) w.armors[i] = it ? [it[0], it[2], it[3]] : ['air', 0, {}];
            else if (d.k === 'i' && i >= 0 && i < 45) w.inventoryList[i] = it || empty();
            if (window.mbwPlay && window.mbwPlay.hudDirty) window.mbwPlay.hudDirty();
            try { if (typeof window.playerInvRefresh === 'function') window.playerInvRefresh(); } catch (e) { /* nada */ }
            reply(d.peerId);
            return;
        }
        // (anfitrión) llegó su inventario
        if (t === 'juego_inv' && d.para === me() && V.open && d.peerId === V.peer) {
            V.waiting = false;
            V.inv = Array.isArray(d.inv) ? d.inv.slice(0, 45) : V.inv; while (V.inv && V.inv.length < 45) V.inv.push(empty());
            V.armors = Array.isArray(d.armors) ? d.armors.slice(0, 4) : V.armors;
            const r = rec(V.uid); if (r) { r.inv = V.inv; r.armors = V.armors; }
            render();
        }
    }
    function reply(to) { const w = mbwom.world; send({ tipo: 'juego_inv', para: to, peerId: me(), inv: JSON.parse(JSON.stringify(w.inventoryList || [])), armors: JSON.parse(JSON.stringify(w.armors || [])) }); }

    window.mbwMpInv = { open: openFor, close: close, onNet: onNet, canUse: canUse, state: V, move: moveBetween, pick: pick };
})();
