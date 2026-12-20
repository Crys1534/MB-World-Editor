// =====================================================================
// ⏸ MENÚ DE PAUSA DEL MODO JUGAR (como el del juego) + lista de jugadores con Tab
// =====================================================================
// Se abre con Esc o con el engranaje ⚙ de arriba a la derecha (casi transparente; al pasar el mouse se ve completo).
//   · Back to Game · Options · Save and Quit (guarda todo lo que pasó jugando; ver play-mode.js saveAndQuit)
//   · El ANFITRIÓN de una sala además tiene "Server": nombre del mundo y descripción (salen en la lista de servidores), cuántos
//     pueden entrar (máximo 6), quién puede entrar y si los invitados pueden usar comandos.
//   · A la derecha: los jugadores (los conectados y los que alguna vez entraron a jugar este mundo, con su última conexión).
//   · Options: salto automático, resolución (cuántos bloques se ven), partículas, animaciones, efectos de pantalla, transiciones,
//     volumen de la lluvia y de la música.
// Un jugador solo: el juego se detiene mientras el menú está abierto. En una partida no (los demás siguen), pero tu Player no se mueve.
// Tab: muestra / esconde la lista de jugadores con barras de conexión (ping).
// Todo el texto que viene de otras personas (nombres) entra como TEXTO (textContent).
(function () {
    'use strict';
    const tr = function (k, fb) { try { return (typeof window.tmsg === 'function' && window.tmsg(k, fb)) || fb; } catch (e) { return fb; } };
    const MAX = 12;
    let root = null, page = 'main', tabEl = null, tabTimer = 0;
    const el = function (tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const M = function () { return window.mbwMpPlay || null; };
    const P = function () { return window.mbwPlay || null; };
    const inRoom = function () { try { return typeof isMultiplayer !== 'undefined' && !!isMultiplayer; } catch (e) { return false; } };
    const amHost = function () { try { return typeof isHost !== 'undefined' && !!isHost; } catch (e) { return false; } };
    const hostOfRoom = function () { return inRoom() && amHost() && (typeof window.mbwIsBoss !== 'function' || window.mbwIsBoss()); };   // (👑 en un servidor permanente: solo su creador)

    // ------------------------------------------------------------------ barras de conexión
    function bars(ping, online) {
        const b = el('span', 'pm-bars');
        const n = !online ? 0 : ping <= 100 ? 4 : ping <= 200 ? 3 : ping <= 400 ? 2 : 1;
        const col = n >= 3 ? '#4caf50' : n === 2 ? '#f0b429' : '#e74c3c';
        for (let i = 1; i <= 4; i++) { const s = el('i'); s.style.height = (3 + i * 3) + 'px'; s.style.background = i <= n ? col : 'rgba(255,255,255,.18)'; b.appendChild(s); }
        b.title = online ? (ping ? ping + ' ms' : tr('pm_ping_good', 'Good connection')) : tr('pm_offline', 'Offline');
        return b;
    }
    // (solo el tiempo: "12 minutos", "3 horas", "2 días")
    function ago(t) {
        if (!t) return '';
        const m = Math.max(0, Math.floor((Date.now() - t) / 60000)), h = Math.floor(m / 60), d = Math.floor(h / 24);
        const f = function (n, one, many, fb1, fbn) { return n === 1 ? tr(one, fb1) : tr(many, fbn).replace('{n}', n); };
        if (m < 1) return tr('pm_just_now', 'just now');
        if (m < 60) return f(m, 'pm_t_min1', 'pm_t_min', '1 minute', '{n} minutes');
        if (h < 24) return f(h, 'pm_t_h1', 'pm_t_h', '1 hour', '{n} hours');
        return f(d, 'pm_t_d1', 'pm_t_d', '1 day', '{n} days');
    }
    // 👥 la lista de jugadores: una tarjeta por jugador con su cabeza, qué está haciendo y su conexión;
    //    los desconectados van juntos en una fila que se abre (se queda abierta mientras el menú siga abierto)
    let offOpen = false;
    function headCv(p) {
        const c = el('canvas', 'pm-head'); c.width = 8; c.height = 8;
        if (P() && P().drawHead) P().drawHead(c, p.sk || '');
        return c;
    }
    function agoText(t) { if (!t) return ''; const a = ago(t); return Date.now() - t < 60000 ? a : tr('pm_ago_fmt', '{t} ago').replace('{t}', a); }
    function playerCard(p) {
        const r = el('div', 'pm-pl-row pm-card' + (p.online ? '' : ' off'));
        r.appendChild(headCv(p));
        const info = el('div', 'pm-pl-info');
        const top = el('div', 'pm-pl-top');
        top.appendChild(el('span', 'pm-pl-name', String(p.name || 'Player')));
        if (p.me) top.appendChild(el('span', 'pm-tag pm-me', tr('pm_you', 'you')));
        if (p.host) top.appendChild(el('span', 'pm-tag', '👑'));
        info.appendChild(top);
        const npcV = p.npc && P() && P().npc && P().npc.hostView();      // 🤖 (solo el anfitrión sabe que es un NPC)
        let st;
        if (!p.online) st = agoText(p.last);
        else if (p.editing) st = '✏️ ' + tr('pm_in_editor', 'In the editor');
        else if (p.host) st = tr('pm_role_host', 'Host') + (p.me ? '' : ' · ' + tr('pm_role_playing', 'Playing'));
        else st = tr('pm_role_playing', 'Playing') + (p.ping && !p.me ? ' · ' + p.ping + ' ms' : '');
        info.appendChild(el('div', 'pm-pl-sub', st));
        r.appendChild(info);
        // 🎒 el que lleva la partida puede ver y cambiar el inventario de los demás (scripts/mp-extras.js)
        if (!p.me && p.uid && window.mbwMpInv && (p.npc ? npcV && P().npc.canEdit() : window.mbwMpInv.canUse())) { const b = btn('🎒', 'pm-mini pm-inv', function () { window.mbwMpInv.open(p.uid, p.name); }); b.title = tr('pm_inv_title', 'Inventory'); r.appendChild(b); }
        // ⭐ y sus marcadores (aunque no esté conectado)
        const MK = window.mbwPlay && window.mbwPlay.marks;
        if (!p.me && p.uid && !p.npc && MK && MK.canSeeOthers && MK.canSeeOthers()) { const mb = btn('⭐', 'pm-mini pm-mk', function () { MK.showOf(p.uid, p.name); }); mb.title = tr('mk_of_btn', 'See their markers'); r.appendChild(mb); }
        if (p.online) r.appendChild(bars(p.ping || 0, true));
        return r;
    }
    function playerRows(box, withLast) {
        const keepScroll = box.scrollTop;
        const list = (M() && M().playerList) ? M().playerList() : [{ name: (localStorage.getItem('mbw_username') || 'Player'), online: true, me: true, host: true, ping: 0, sk: (P() && P().skin) ? P().skin() : '' }];
        const on = list.filter(function (p) { return p.online; }), off = list.filter(function (p) { return !p.online; }).sort(function (a, b) { return (b.last || 0) - (a.last || 0); });
        // ⚡ OPTIMIZAR: si es la misma gente (y el mismo estado del servidor), no se arma todo otra vez: solo se cambian las
        //    tarjetas que cambiaron (por ejemplo, el ping de alguien)
        const cardSig = function (p) { try { return JSON.stringify(p); } catch (e) { return String(Math.random()); } };
        const srvTxt = (window.mbwSrvStat && P() && P().state && P().state.playing) ? (function () { try { return window.mbwSrvStat.row().textContent; } catch (e) { return ''; } })() : '';
        const shape = JSON.stringify([on.map(function (p) { return p.uid || p.name; }), off.length, offOpen, withLast, srvTxt, inRoom(), off.length ? agoText(off[0].last || 0) : '']);
        if (box.__shape === shape && box.__cards && box.__cards.length === on.length) {
            on.forEach(function (p, i) {
                const c = box.__cards[i], sg = cardSig(p);
                if (c.sig === sg) return;
                const nn = playerCard(p); c.node.replaceWith(nn); c.node = nn; c.sig = sg;
            });
            return;
        }
        box.textContent = '';
        // (el límite es de conectados A LA VEZ; la lista muestra a TODOS los que alguna vez jugaron)
        const lim = inRoom() ? Math.max(on.length, Math.min(MAX, Number(window.multiplayerPlayerLimit) || MAX)) : Math.max(1, on.length);   // (🤖 con NPCs puede haber más)
        const head = el('div', 'pm-pl-head');
        head.appendChild(el('span', 'pm-pl-title', tr('pm_players', 'Players')));
        head.appendChild(el('span', 'pm-pl-count', on.length + ' / ' + lim + ' ' + tr('pm_online_now', 'online')));
        box.appendChild(head);
        if (window.mbwSrvStat && P() && P().state && P().state.playing) box.appendChild(window.mbwSrvStat.row());   // 🩺 estado del servidor
        box.__shape = shape; box.__cards = [];
        on.forEach(function (p) { const nn = playerCard(p); box.__cards.push({ node: nn, sig: cardSig(p) }); box.appendChild(nn); });
        if (withLast && off.length) {
            const fold = el('button', 'pm-pl-row pm-card pm-off-fold' + (offOpen ? ' open' : ''));
            fold.type = 'button';
            fold.setAttribute('aria-expanded', offOpen ? 'true' : 'false');
            const faces = el('span', 'pm-off-faces');
            off.slice(0, 3).forEach(function (p) { faces.appendChild(headCv(p)); });
            fold.appendChild(faces);
            const info = el('span', 'pm-pl-info');
            info.appendChild(el('span', 'pm-pl-name', tr('pm_offline_n', 'Offline ({n})').replace('{n}', off.length)));
            if (off[0].last) info.appendChild(el('span', 'pm-pl-sub', tr('pm_last_seen', 'Last: {t}').replace('{t}', agoText(off[0].last))));
            fold.appendChild(info);
            fold.appendChild(el('span', 'pm-off-arrow', '▸'));
            fold.addEventListener('click', function (e) { e.stopPropagation(); offOpen = !offOpen; playerRows(box, withLast); });
            box.appendChild(fold);
            if (offOpen) off.forEach(function (p) { box.appendChild(playerCard(p)); });
        }
        if (withLast && !off.length && !inRoom()) box.appendChild(el('div', 'pm-pl-note', tr('pm_solo_note', 'Playing on your own. In a multiplayer room, everyone who plays this world shows up here.')));
        box.scrollTop = keepScroll;
    }

    // ------------------------------------------------------------------ el menú
    function build() {
        root = el('div', 'pm-overlay');
        root.id = 'play-menu';
        root.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        // (Esc lo maneja play-mode.js; aquí solo si estás escribiendo en una caja del menú, donde el juego no escucha)
        root.addEventListener('keydown', function (e) { e.stopPropagation(); const t = e.target; if (e.key === 'Escape' && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) { e.preventDefault(); back(); } });
        root.addEventListener('keyup', function (e) { e.stopPropagation(); });
        document.body.appendChild(root);
    }
    function btn(label, cls, fn) { const b = el('button', 'pm-btn' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); return b; }
    // (al volver a dibujar la misma pantalla, por ejemplo al instalar un mod, la lista se queda donde estaba: no brinca hasta arriba)
    function show(p) {
        const keep = [];
        if (root && page === p) root.querySelectorAll('.pm-left, .pm-box, .pm-right, .pm-mods-list, .pm-form').forEach(function (e, i) { if (e.scrollTop) keep.push([e.className, i, e.scrollTop]); });
        showPage(p);
        if (keep.length && root) { const L = root.querySelectorAll('.pm-left, .pm-box, .pm-right, .pm-mods-list, .pm-form'); keep.forEach(function (k) { const e = L[k[1]]; if (e && e.className === k[0]) e.scrollTop = k[2]; }); }
    }
    function showPage(p) {
        page = p;
        if (!root) build();
        root.textContent = '';
        const box = el('div', 'pm-box');
        let left = el('div', 'pm-left'); const right = el('div', 'pm-right');
        box.appendChild(left);
        // 🧑 la skin, grande, en su propia columna (solo en la pantalla principal del menú)
        if (p === 'main') box.classList.add('pm-sideB');                // (🧭 la pantalla principal: barra a la izquierda, el mundo en medio)
        box.appendChild(right);
        root.appendChild(box);
        if (p === 'main') {
            // 🧭 PAUSA (diseño B): arriba tu skin grande con tu nombre, si eres anfitrión y el modo de juego; luego "Volver al
            //    juego", la lista de opciones con su ícono (y un dato a la derecha) y abajo, salir. El mundo se ve en medio.
            left.appendChild(sideMe());
            left.appendChild(btn('▶  ' + tr('pm_back', 'Back to Game'), 'pm-primary pm-side-back', close));
            const list = el('div', 'pm-side-list');
            const item = function (ic, label, badge, fn, cls) {
                const b = el('button', 'pm-side-item' + (cls ? ' ' + cls : '')); b.type = 'button';
                b.appendChild(typeof ic === 'string' ? el('span', 'pm-side-emo', ic) : ico(ic[0], ic[1]));
                b.appendChild(el('span', 'pm-side-lbl', label));
                if (badge) b.appendChild(el('small', null, badge));
                b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
                list.appendChild(b); return b;
            };
            item(['compass'], tr('pm_options', 'Options'), '', function () { show('options'); });
            if (window.mbwAch) item('🏆', tr('pm_ach', 'Achievements'), achMine(), function () { show('ach'); });
            if (hostOfRoom()) item(['chest'], tr('pm_server', 'Server settings'), '', function () { show('server'); });
            else if (typeof window.mbwCanInvite === 'function' && window.mbwCanInvite()) item(['paper'], tr('pm_invite_title2', 'Invite players'), '', function () { show('invite'); });
            else if (P() && P().mods) item(['IronAxe'], tr('pm_mods', 'Mods'), modsOnText(), function () { show('mods'); });
            const guest = M() && M().on && M().role === 'guest';
            const test = !!(P() && P().isTest && P().isTest());
            const srv = !test && typeof isMultiplayer !== 'undefined' && isMultiplayer && !!window.mpServerKind;   // 🚪 en un servidor: se sale por completo
            const perm = srv && !!(window.mbwIsPermServerWorld && typeof mbwom !== 'undefined' && window.mbwIsPermServerWorld(mbwom.world));
            // ✏ (solo Crystal, en un servidor permanente) editar el mundo en vivo sin salir del servidor
            if (!test && M() && M().canLive && M().canLive()) {
                const lv = item(['sign'], tr('pm_live', 'Edit live'), tr('pm_live_only', 'only you'), function () { close(); setTimeout(function () { M().liveStart(); }, 30); }, 'pm-live');
                lv.title = tr('pm_live_hint', 'Only you: go to the editor without leaving the server. The players see your changes right away.');
            }
            left.appendChild(list);
            const bottom = el('div', 'pm-side-bottom');
            const L0 = left; left = bottom;                                  // (lo de salir, abajo)
            left.appendChild(btn(test ? '🧪 ' + tr('pm_quit_test', 'Quit test (nothing is saved)') : srv ? tr('pm_quit_server', 'Save and leave the server') : guest ? tr('pm_quit_guest', 'Save and Quit (leave the game)') : tr('pm_quit', 'Save and Quit'), 'pm-quit', function () { closeNow(); if (P() && P().saveAndQuit) P().saveAndQuit(); }));
            if (srv) left.appendChild(el('p', 'pm-hint', perm ? tr('pm_quit_server_perm_hint', 'You leave the server completely and its tab closes. This permanent server is saved online only (never in My Worlds). The others keep playing.') : tr('pm_quit_server_hint', 'You leave the server completely and its tab closes. Your copy of the world is saved in My Worlds. The others keep playing.')));
            else
            left.appendChild(el('p', 'pm-hint', test ? tr('pm_quit_test_hint', 'This is a test: when you leave, the world goes back to how it was before playing.') : guest ? tr('pm_quit_guest_hint2', 'Everything that happened is saved in your copy of the world (and your Player in the host\'s). The others keep playing.') : inRoom() ? tr('pm_quit_host_hint', 'Everything that happened is saved in your world. The others keep playing (one of them takes over the game).') : tr('pm_quit_hint', 'Everything that happened while playing is saved. How the world was before playing stays in the version history (Play mode column).')));
            left = L0;
            const pos = el('small', 'pm-side-pos', posText()); bottom.appendChild(pos);
            left.appendChild(bottom);
            box.appendChild(el('div', 'pm-paused', tr('pm_paused', 'PAUSED')));
        } else if (p === 'invite') {
            left.appendChild(el('h2', 'pm-title', '✉ ' + tr('pm_invite_title2', 'Invite players')));
            const ib = inviteBox((window.roomPlayers || []).filter(function (q) { return q && q.uid; }));
            if (ib) left.appendChild(ib);
            left.appendChild(btn('← ' + tr('pm_done', 'Done'), 'pm-primary', function () { show('main'); }));
        } else if (p === 'options') {
            left.appendChild(el('h2', 'pm-title', tr('pm_options', 'Options')));
            left.appendChild(optionsForm());
            left.appendChild(btn('← ' + tr('pm_done', 'Done'), 'pm-primary', function () { show('main'); }));
        } else if (p === 'ach') {
            left.appendChild(el('h2', 'pm-title', '🏆 ' + tr('pm_ach', 'Achievements')));
            left.appendChild(achList());
            left.appendChild(btn('← ' + tr('pm_done', 'Done'), 'pm-primary', function () { show('main'); }));
        } else if (p === 'mods') {
            left.appendChild(el('h2', 'pm-title', '🧩 ' + tr('pm_mods', 'Mods')));
            const wrap = el('div', 'pm-opt mb-win pm-srv'); const body = el('div', 'pm-form pm-oform'); body.appendChild(modsBox()); wrap.appendChild(body); left.appendChild(wrap);
            left.appendChild(btn('← ' + tr('pm_done', 'Done'), 'pm-primary', function () { show('main'); }));
        } else if (p === 'server') {
            left.appendChild(el('h2', 'pm-title', tr('pm_server', 'Server settings')));
            left.appendChild(serverForm());
            left.appendChild(btn('← ' + tr('pm_done', 'Done'), 'pm-primary', function () { show('main'); }));
        }
        const pl = el('div', 'pm-players');
        right.appendChild(pl);
        playerRows(pl, true);
        clearInterval(tabTimer);
        tabTimer = setInterval(function () { if (root && root.style.display !== 'none') playerRows(pl, true); }, 2000);
        const first = left.querySelector('button'); if (first && !document.body.classList.contains('is-touch')) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) { /* nada */ } }, 0);
    }
    // 🏆 Logros (rediseño compacto): arriba, la fila de jugadores de más a menos (#, cabeza, nombre y cuántos tiene); abajo,
    //    los logros del que está elegido como casillas con su ícono (los que no tiene, apagados) y, al pasar o tocar una,
    //    su nombre y cuándo lo ganó en la línea de abajo.
    let achOpen = null, achPick = -1;
    function achList() {
        const A = window.mbwAch, box = el('div', 'pm-ach');
        const me = localStorage.getItem('mbw_uid') || 'local';
        const list = A.ranking();
        if (!list.length) { box.appendChild(el('div', 'pm-pl-note', tr('pm_ach_none', 'Nobody has achievements yet.'))); return box; }
        if (achOpen == null || !list.some(function (r) { return r.uid === achOpen; })) achOpen = list.some(function (r) { return r.uid === me; }) ? me : list[0].uid;
        const skins = {};
        try { ((M() && M().playerList) ? M().playerList() : []).forEach(function (p) { if (p && p.uid && p.sk) skins[p.uid] = p.sk; }); } catch (e) { /* nada */ }
        if (!skins[me] && P() && P().skin) skins[me] = P().skin();
        // 👥 la fila de jugadores
        const strip = el('div', 'pm-ach-people');
        list.forEach(function (r, n) {
            const c = el('button', 'pm-ach-chip' + (achOpen === r.uid ? ' on' : '') + (r.uid === me ? ' me' : ''));
            c.type = 'button';
            c.appendChild(el('span', 'pm-ach-pos', n < 3 ? ['🥇', '🥈', '🥉'][n] : '#' + (n + 1)));
            c.appendChild(headCv({ sk: skins[r.uid] || '' }));
            const t = el('span', 'pm-ach-who');
            t.appendChild(el('b', null, r.name + (r.uid === me ? ' (' + tr('pm_you', 'you') + ')' : '')));
            t.appendChild(el('small', null, r.count + ' / ' + A.count));
            c.appendChild(t);
            c.addEventListener('click', function () { achOpen = r.uid; achPick = -1; show('ach'); });
            strip.appendChild(c);
        });
        box.appendChild(strip);
        const r = list.find(function (q) { return q.uid === achOpen; }) || list[0];
        // 📊 cuánto lleva
        const sum = el('div', 'pm-ach-sum');
        const pct = Math.round(100 * r.count / A.count);
        const big = el('span', 'pm-ach-big', String(r.count)); big.appendChild(el('small', null, ' / ' + A.count)); sum.appendChild(big);
        const bar = el('span', 'pm-ach-bar'); const fill = el('i'); fill.style.width = pct + '%'; bar.appendChild(fill); sum.appendChild(bar);
        sum.appendChild(el('span', 'pm-ach-pct', pct + '%'));
        box.appendChild(sum);
        // 🔲 las casillas
        const g = el('div', 'pm-ach-tiles');
        const info = el('div', 'pm-ach-info');
        const say = function (i) {
            info.textContent = '';
            if (i < 0) { info.appendChild(el('span', 'pm-ach-hint', tr('pm_ach_tap', 'Point at or tap an achievement to see it.'))); return; }
            const has = !!(r.a && r.a[i]);
            info.appendChild(el('span', 'pm-ach-ic', A.icon(i)));
            info.appendChild(el('b', null, A.name(i)));
            info.appendChild(el('small', has ? 'got' : null, has ? '✔ ' + (typeof r.a[i] === 'number' && r.a[i] > 1e12 ? agoText(r.a[i]) : tr('pm_ach_got', 'Unlocked')) : '🔒 ' + tr('pm_ach_locked', 'Not unlocked yet')));
        };
        for (let i = 0; i < A.count; i++) {
            const has = !!(r.a && r.a[i]);
            const t = el('button', 'pm-ach-tile' + (has ? ' got' : '') + (achPick === i ? ' on' : ''));
            t.type = 'button'; t.title = A.name(i);
            t.appendChild(el('span', null, A.icon(i)));
            t.addEventListener('mouseenter', function () { say(i); });
            t.addEventListener('focus', function () { say(i); });
            t.addEventListener('click', function () { achPick = i; g.querySelectorAll('.pm-ach-tile.on').forEach(function (x) { x.classList.remove('on'); }); t.classList.add('on'); say(i); });
            g.appendChild(t);
        }
        g.addEventListener('mouseleave', function () { say(achPick); });
        box.appendChild(g);
        say(achPick);
        box.appendChild(info);
        return box;
    }
    // 🧑 Skin: se elige de la galería de skins (la ven todos; se recuerda en este navegador para todos los mundos)
    function skinRow() {
        const r = el('div', 'pm-skin pm-skin-big');
        r.appendChild(el('div', 'pm-skin-name', String(localStorage.getItem('mbw_username') || 'Player')));
        const cur = (P() && P().skin) ? P().skin() : '';
        const pv = el('canvas', 'pm-skin-pv'); pv.width = 16; pv.height = 22;
        const btns = el('div', 'pm-skin-btns');
        const sheetNow = function () { const id = (P() && P().skin) ? P().skin() : ''; const sk = id && window.mbwPlaySkinSheet ? window.mbwPlaySkinSheet(id) : null; return sk || (P() && P().frank); };
        const drawPv = function () {
            const cx = pv.getContext('2d'); cx.clearRect(0, 0, 16, 22); cx.imageSmoothingEnabled = false;
            const id = (P() && P().skin) ? P().skin() : '', im = sheetNow();
            if (im && (im.naturalWidth || im.width)) cx.drawImage(im, 0, 0, 16, 22, 0, 0, 16, 22);
            else if (id) setTimeout(drawPv, 400);
        };
        r.appendChild(pv);
        drawPv();                                                          // (tu skin quieta, de pie)
        r.appendChild(btns);
        btns.appendChild(btn('🧑 ' + tr('pm_skin', 'Skin'), 'pm-skin-btn', function () {
            if (typeof window.openSkinGallery !== 'function') return;
            window.openSkinGallery({ pick: function (id) {
                if (P() && P().setSkin) P().setSkin(id);
                try { if (typeof window.closeSkinGallery === 'function') window.closeSkinGallery(); } catch (e) { /* nada */ }
                if (root && root.style.display !== 'none') show(page);
            } });
            const m = document.getElementById('sg-modal'); if (m) m.style.zIndex = '100080';   // (encima del menú)
        }));
        if (cur) btns.appendChild(btn('↺ ' + tr('pm_skin_default', 'Default'), 'pm-skin-def', function () { if (P() && P().setSkin) P().setSkin(''); show(page); }));
        r.title = tr('pm_skin_tip', 'Choose a skin from the skin gallery. Everyone in the game sees it, in every world.');
        if (window.mbwMMX && window.mbwMMX.on && window.mbwMMX.on()) r.appendChild(window.mbwMMX.menuRow(btn, function () { show(page); }));   // 🎮 (mod MegaMan X) jugar como X o Zero
        return r;
    }
    // 🧭 (pausa) arriba de la barra: tu skin grande, tu nombre, tu papel y el modo de juego, y los botones de skin (chicos)
    function sideMe() {
        const r = el('div', 'pm-side-me');
        const stage = el('div', 'pm-side-stage');
        const pv = el('canvas', 'pm-skin-pv'); pv.width = 16; pv.height = 22; stage.appendChild(pv);
        r.appendChild(stage);
        const sheetNow = function () { const id = (P() && P().skin) ? P().skin() : ''; const sk = id && window.mbwPlaySkinSheet ? window.mbwPlaySkinSheet(id) : null; return sk || (P() && P().frank); };
        const drawPv = function () {
            const cx = pv.getContext('2d'); cx.clearRect(0, 0, 16, 22); cx.imageSmoothingEnabled = false;
            const id = (P() && P().skin) ? P().skin() : '', im = sheetNow();
            if (im && (im.naturalWidth || im.width)) cx.drawImage(im, 0, 0, 16, 22, 0, 0, 16, 22);
            else if (id) setTimeout(drawPv, 400);
        };
        drawPv();
        const info = el('div', 'pm-side-info');
        info.appendChild(el('b', 'pm-side-name', String(localStorage.getItem('mbw_username') || 'Player')));
        const guest = M() && M().on && M().role === 'guest';
        const gmK = ['gm_survival', 'gm_creative', 'gm_adventure', 'gm_spectator'], gmT = ['Survival', 'Creative', 'Adventure', 'Spectator'];
        let gm = 0; try { gm = Number(mbwom.world.gamemode) | 0; } catch (e) { gm = 0; }
        info.appendChild(el('small', 'pm-side-role', (guest ? tr('pm_role_playing', 'Playing') : '👑 ' + tr('pm_role_host', 'Host')) + ' · ' + tr(gmK[gm] || gmK[0], gmT[gm] || gmT[0])));
        const cur = (P() && P().skin) ? P().skin() : '';
        const bs = el('div', 'pm-side-skbtns');
        bs.appendChild(btn('🎨 ' + tr('pm_change_skin', 'Change skin'), 'pm-side-skin', function () {
            if (typeof window.openSkinGallery !== 'function') return;
            window.openSkinGallery({ pick: function (id) {
                if (P() && P().setSkin) P().setSkin(id);
                try { if (typeof window.closeSkinGallery === 'function') window.closeSkinGallery(); } catch (e) { /* nada */ }
                if (root && root.style.display !== 'none') show(page);
            } });
            const m = document.getElementById('sg-modal'); if (m) m.style.zIndex = '100080';   // (encima del menú)
        }));
        if (cur) { const d = btn('↺', 'pm-side-skin pm-side-def', function () { if (P() && P().setSkin) P().setSkin(''); show(page); }); d.title = tr('pm_skin_default', 'Default'); bs.appendChild(d); }
        info.appendChild(bs);
        r.title = tr('pm_skin_tip', 'Choose a skin from the skin gallery. Everyone in the game sees it, in every world.');
        r.appendChild(info);
        const wrap = el('div', 'pm-side-mewrap'); wrap.appendChild(r);
        if (window.mbwMMX && window.mbwMMX.on && window.mbwMMX.on()) wrap.appendChild(window.mbwMMX.menuRow(btn, function () { show(page); }));   // 🎮 (mod MegaMan X)
        return wrap;
    }
    function achMine() {
        try { const A = window.mbwAch, me = localStorage.getItem('mbw_uid') || 'local'; const r = A.ranking().find(function (q) { return q.uid === me; }); return (r ? r.count : 0) + ' / ' + A.count; } catch (e) { return ''; }
    }
    function modsOnText() {
        try { const n = P().mods.list().filter(function (m) { return m.on; }).length; return n ? tr('pm_mods_on', '{n} on').replace('{n}', n) : ''; } catch (e) { return ''; }
    }
    function posText() {
        try { const w = mbwom.world; return 'X ' + Math.floor(Number(w.worldX)) + '   Y ' + Math.floor(-Number(w.worldY)); } catch (e) { return ''; }
    }
    function galleryOpen() { try { return !!(window.mbwSkinGallery && window.mbwSkinGallery.state && window.mbwSkinGallery.state.open); } catch (e) { return false; } }
    function row(label, input, hint) {
        const r = el('label', 'pm-row');
        r.appendChild(el('span', 'pm-row-l', label));
        r.appendChild(input);
        if (hint) r.title = hint;
        return r;
    }
    function check(on, fn) { const c = el('input'); c.type = 'checkbox'; c.checked = !!on; c.addEventListener('change', function () { fn(c.checked); }); return c; }
    function select(opts, cur, fn) {
        const s = el('select', 'pm-sel');
        opts.forEach(function (o) { const op = el('option', null, o[1]); op.value = o[0]; if (String(o[0]) === String(cur)) op.selected = true; s.appendChild(op); });
        s.addEventListener('change', function () { fn(s.value); });
        return s;
    }
    function range(ch) {
        const r = el('input', 'pm-range'); r.type = 'range'; r.min = 0; r.max = 100;
        const a = window.audioSettings || {}; r.value = a[ch] == null ? (ch === 'music' ? 70 : 100) : a[ch];
        r.addEventListener('input', function () { if (typeof window.updateAudioChannel === 'function') window.updateAudioChannel(ch, r.value); });
        return r;
    }
    // ⚙ Opciones en PESTAÑAS: General (cómo se juega, sonido) y Rendimiento (todo lo que hace que vaya más rápido).
    //    Se ve como las ventanas de inventario del juego (gris claro con relieve) y cada opción lleva un dibujo del juego.
    let optTab = 'general';
    function ico(id, ex) {                                           // (el dibujo de un objeto / bloque del juego, en pixel art)
        const c = el('canvas', 'pm-ico'); c.width = 16; c.height = 16;
        try { const im = P() && P().iconFor ? P().iconFor(id, ex || {}) : null; if (im) { const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, 16, 16); } } catch (e) { /* nada */ }
        return c;
    }
    function orow(icon, label, input, hint) {
        const r = row(label, input, hint);
        r.classList.add('pm-orow');
        if (icon) r.insertBefore(icon, r.firstChild); else r.insertBefore(el('span', 'pm-ico pm-ico-none'), r.firstChild);
        return r;
    }
    function optionsForm() {
        const wrap = el('div', 'pm-opt mb-win');
        const tabs = el('div', 'pm-opt-tabs');
        const body = el('div', 'pm-form pm-oform');
        [['general', 'pm_tab_general', 'General', 'IronPickaxe'], ['perf', 'pm_tab_perf', 'Performance', 'clock']].forEach(function (t) {
            const b = btn('', 'pm-opt-tab' + (optTab === t[0] ? ' on' : ''), function () { optTab = t[0]; tabs.querySelectorAll('.pm-opt-tab').forEach(function (x) { x.classList.toggle('on', x === b); }); fill(); });
            b.appendChild(ico(t[3])); b.appendChild(el('span', null, tr(t[1], t[2])));
            b.dataset.tab = t[0];
            tabs.appendChild(b);
        });
        const fill = function () {
            body.textContent = '';
            const o = (P() && P().opts) ? P().opts() : {};
            const set = function (k) { return function (v) { if (P() && P().setOpt) P().setOpt(k, v); }; };
            const touch = document.body.classList.contains('is-touch');
            const A = function (icon, label, input, hint) { body.appendChild(orow(icon ? ico(icon[0], icon[1]) : null, label, input, hint)); };
            if (optTab === 'general') {
                A(['feather'], tr('pm_autojump', 'Auto-jump (1 block)'), check(o.autoJump, set('autoJump')), tr('pm_autojump_tip', 'Walking into a 1-block step jumps by itself, like in Minecraft'));
                A(['compass'], tr('pm_coords', 'Show coordinates'), check(o.coords, set('coords')));
                if (!touch) A(['IronPickaxe'], tr('pm_oldstyle', 'Old Style mining'), check(o.oldStyle === true, set('oldStyle')), tr('pm_oldstyle_tip', 'Like on phones: left click breaks OR builds, you choose with the ⛏ / 🧱 button next to the hotbar (or the R key). Right click still places / uses.'));
                if (touch) A(['gss'], tr('pm_loupe', 'Magnifier when you touch the map'), check(o.loupe !== false, set('loupe')), tr('pm_loupe_tip', 'Shows in big what is under your finger, so you can see which block you touch'));
                A(['wr'], tr('config_vol_weather', 'Rain and storm'), range('weather'));
                A(['jl'], tr('config_vol_music', 'Music'), range('music'));
            } else {
                const cl = o.clouds === false || o.clouds === 'off' ? 'off' : o.clouds === 'fast' ? 'fast' : 'fancy';
                A(['clock'], tr('pm_autolow', 'Lower graphics automatically when it lags'), check(o.autoLow !== false, set('autoLow')), tr('pm_autolow_tip', 'If the game draws too slowly for a few seconds, the heaviest options are turned down by themselves (armor glint, screen size, shadows...).'));
                if (o.autoLowPrev && P() && P().restoreQuality) A(null, tr('pm_autolow_was', 'Graphics were lowered because of lag'), btn(tr('pm_autolow_restore', 'Restore'), 'pm-autolow-btn', function () { P().restoreQuality(); fill(); }));
                A(['clock'], tr('pm_fps', 'Frames per second'), select([['25', '25 fps'], ['30', '30 fps'], ['50', '50 fps (' + tr('pm_fps_game', 'like the game') + ')'], ['60', '60 fps']], String(o.fps || 50), set('fps')), tr('pm_fps_tip', 'How many times per second the screen is drawn. The game itself always runs at 50 steps per second: fewer fps = less work for your device.'));
                A(['paper'], tr('pm_fps_show', 'Show FPS on screen'), check(o.fpsShow === true, set('fpsShow')));
                A(['compass'], tr('pm_res', 'Screen size (blocks you see)'), select([['16:9far', tr('pm_res_far', '16:9 Far (32 × 18)')], ['default', tr('pm_res_default', 'Game (18 × 14)')], ['4:3', '4:3 (20 × 15)'], ['16:9', '16:9 (27 × 15)'], ['21:9', tr('pm_res_ultra', '21:9 Ultrawide (35 × 15)')], ['terraria', tr('pm_res_terraria', 'Terraria Style (48 × 27)')]], o.res || '16:9far', set('res')));
                A(['ob'], tr('pm_shadows', 'Shadows (underground darkness)'), select([['soft', tr('pm_sh_soft', 'Soft')], ['simple', tr('pm_sh_simple', 'Simple (no light circles)')], ['off', tr('pm_off', 'Off')]], o.shadows || 'soft', set('shadows')), tr('pm_shadows_tip', 'Simple: the darkness stays, but torches do not light circles around them. Off: no darkness underground (night still gets darker).'));
                A(['light'], tr('pm_lighting', 'Lighting'), select([['smooth', tr('pm_light_smooth', 'Smooth gradients')], ['blocky', tr('pm_light_blocky', 'By whole blocks')]], o.lighting || 'smooth', set('lighting')));
                A(['glow'], tr('pm_lightq', 'Torch light quality'), select([['high', tr('pm_q_high', 'High')], ['medium', tr('pm_q_medium', 'Medium')], ['low', tr('pm_q_low', 'Low')]], o.lightQ || 'high', set('lightQ')), tr('pm_lightq_tip', 'High: every light. Medium: the 24 closest. Low: the 10 closest and no colored glow (lava, glowstone...).'));
                A(['dye_white'], tr('pm_particles', 'Particles'), select([['all', tr('pm_all', 'All')], ['some', tr('pm_some', 'Some')], ['none', tr('pm_none', 'None')]], o.particles || 'all', set('particles')));
                A(['magma'], tr('pm_anims', 'Block animations'), check(o.anims !== false, set('anims')));
                A(['la'], tr('pm_liq_anim', 'Water and lava animation'), check(o.liqAnim !== false, set('liqAnim')));
                A(['fire'], tr('pm_fire_anim', 'Fire animation'), check(o.fireAnim !== false, set('fireAnim')));
                A(['lv'], tr('pm_fast_leaves', 'Fast leaves (opaque)'), check(o.fastLeaves === true, set('fastLeaves')), tr('pm_fast_leaves_tip', 'Tree leaves are drawn solid instead of see-through, like "Fast" graphics in Minecraft.'));
                A(['web'], tr('pm_clouds', 'Clouds'), select([['fancy', tr('pm_clouds_fancy', 'Fancy (moving)')], ['fast', tr('pm_clouds_fast', 'Fast (still)')], ['off', tr('pm_off', 'Off')]], cl, function (v) { set('clouds')(v === 'fancy' ? true : v === 'off' ? false : 'fast'); }));
                A(['wr'], tr('pm_rain', 'Rain'), select([['many', tr('pm_rain_many', 'Many drops')], ['few', tr('pm_rain_few', 'Few drops')]], o.rain || 'many', set('rain')));
                A(['potion', { type: 'water' }], tr('pm_bubbles', 'Bubbles under water'), check(o.bubbles !== false, set('bubbles')));
                A(['ebook'], tr('pm_glint2', 'Enchantment glint (armor and items)'), check(o.glint !== false, set('glint')));
                A(['sl'], tr('pm_bgmove', 'Moving background trees'), check(o.bgMove !== false, set('bgMove')));
                A(['TNT'], tr('pm_effects', 'Screen effects (damage flash, lightning)'), check(o.effects !== false, set('effects')));
                A(['sign'], tr('pm_transitions', 'Menu transitions'), check(o.transitions !== false, set('transitions')));
            }
        };
        fill();
        wrap.appendChild(tabs);
        wrap.appendChild(body);
        return wrap;
    }
    // 🛠 Ajustes del servidor, con el mismo estilo de ventana del juego que Options y en PESTAÑAS:
    //    General (nombre, descripción, cuántos a la vez, quién entra, permanente) · Players (quién está, invitar) · Rules (modo de juego y comandos)
    let srvTab = 'general';
    function serverForm() {
        const wrap = el('div', 'pm-opt mb-win pm-srv');
        const tabs = el('div', 'pm-opt-tabs');
        const body = el('div', 'pm-form pm-oform');
        [['general', 'pm_tab_general', 'General', 'sign'], ['people', 'pm_tab_people', 'Players', 'feather'], ['rules', 'pm_tab_rules', 'Rules', 'ebook'], ['mods', 'pm_tab_mods', 'Mods', 'IronAxe']].forEach(function (t) {
            const b = btn('', 'pm-opt-tab' + (srvTab === t[0] ? ' on' : ''), function () { srvTab = t[0]; tabs.querySelectorAll('.pm-opt-tab').forEach(function (x) { x.classList.toggle('on', x === b); }); fill(); });
            b.appendChild(ico(t[3])); b.appendChild(el('span', null, tr(t[1], t[2])));
            b.dataset.tab = t[0];
            tabs.appendChild(b);
        });
        const fill = function () {
            body.textContent = '';
            const ref = window.myRoomRef || null;
            const A = function (icon, label, input, hint) { body.appendChild(orow(icon ? ico(icon[0], icon[1]) : null, label, input, hint)); };
            if (srvTab === 'general') {
                const nm = el('input', 'pm-in'); nm.type = 'text'; nm.maxLength = 40; nm.value = window.mpSelectedMapName || (document.getElementById('filename-display') || {}).value || '';
                nm.addEventListener('change', function () { const v = nm.value.trim().slice(0, 40); if (!v) return; window.mpSelectedMapName = v; if (ref) ref.update({ mapName: v }); });
                A(['sign'], tr('pm_world_name', 'World name (server list)'), nm);
                const ds = el('textarea', 'pm-in pm-desc'); ds.maxLength = 120; ds.rows = 2; ds.value = window.mpRoomDesc || '';
                ds.addEventListener('change', function () { const v = ds.value.trim().slice(0, 120); window.mpRoomDesc = v; if (ref) ref.update({ desc: v }); });
                A(['paper'], tr('pm_world_desc', 'Description (server list)'), ds);
                const cur = Math.max(2, Math.min(MAX, Number(window.multiplayerPlayerLimit) || 2));
                A(['compass'], tr('pm_max_players12', 'Players at the same time (max 12)'), select([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (n) { return [n, String(n)]; }), cur, function (v) {
                    const n = Math.max(2, Math.min(MAX, Number(v) || 2));
                    let done = false;
                    try { if (window.mbwServerWizard && window.mbwServerWizard.setPlayers) { window.mbwServerWizard.setPlayers(n); done = true; } } catch (e) { done = false; }
                    if (!done) { window.multiplayerPlayerLimit = n; if (ref) ref.update({ maxPlayers: n }); }
                }), tr('pm_max_players_tip', 'Only how many can be connected at once. Everyone who ever played still shows in the Players list.'));
                A(['ob'], tr('pm_access', 'Who can join'), select([['public', tr('pm_access_public', 'Everyone')], ['friends_only', tr('pm_access_friends', 'Friends only')], ['private', tr('pm_access_private', 'Only with an invitation')]], window.multiplayerAccess || 'public', function (v) {
                    let done = false;
                    try { if (window.mbwServerWizard && window.mbwServerWizard.setAccess) { window.mbwServerWizard.setAccess(v); done = true; } } catch (e) { done = false; }
                    if (!done) { window.multiplayerAccess = v; if (ref) ref.update({ access: v }); }
                }));
                // 💾 guardar el servidor en línea para que se pueda volver a abrir cuando ya no quede nadie (scripts/mp-saved.js)
                const sr = window.mbwSavedServers && window.mbwSavedServers.checkboxRow('ss-official pm-ss');
                if (sr) { const r = el('div', 'pm-row pm-orow pm-ssrow'); r.appendChild(ico('clock')); r.appendChild(sr); body.appendChild(r); }
            } else if (srvTab === 'people') {
                body.appendChild(peopleBox());
            } else if (srvTab === 'mods') {
                body.appendChild(modsBox());
            } else {
                // 🎮 con qué modo de juego entran los jugadores NUEVOS (nunca el del anfitrión)
                if (M() && M().setNewGm) A(['IronPickaxe'], tr('pm_new_gm', 'Game mode for new players'), select([['0', tr('gm_survival', 'Survival')], ['1', tr('gm_creative', 'Creative')], ['2', tr('gm_adventure', 'Adventure')], ['3', tr('gm_spectator', 'Spectator')]], String(M().newGm()), function (v) { M().setNewGm(v); }), tr('pm_new_gm_tip', 'The first time someone joins, they start with an empty inventory, full health and this game mode.'));
                A(['ebook'], tr('pm_guest_cmds', 'Guests can use commands'), check(M() && M().allowCmds ? M().allowCmds() : false, function (on) { if (M() && M().setAllowCmds) M().setAllowCmds(on); }), tr('pm_guest_cmds_tip', 'By default only the host can use commands (gamemode, tp, give...)'));
            }
        };
        fill();
        wrap.appendChild(tabs);
        wrap.appendChild(body);
        return wrap;
    }
    // 🧩 MODS: la lista de mods. El anfitrión (o tú, jugando solo) los instala / quita; los demás ven cuáles hay.
    // 🧩 instalar / desinstalar un mod: una barra de "descarga" (de mentiritas) y al llegar a 100% se instala de verdad
    const MODJOB = {};
    function modJobStart(id, on) {
        if (MODJOB[id]) return;
        const pts = [0], n = 5; let acc = 0;                           // (avanza a tirones: rápido, se atora un poquito, sigue...)
        for (let i = 0; i < n; i++) { acc += .4 + Math.random(); pts.push(acc); }
        MODJOB[id] = { on: on, t0: performance.now(), dur: on ? 1700 + Math.random() * 1300 : 800 + Math.random() * 400, pts: pts.map(function (v) { return v / acc; }) };
        requestAnimationFrame(modJobTick);
    }
    function modJobPct(j) {
        const k = Math.min(1, (performance.now() - j.t0) / j.dur), n = j.pts.length - 1, i = Math.min(n - 1, Math.floor(k * n)), f = k * n - i;
        const g = f < .65 ? f / .65 : 1;                                 // (cada tramo se queda quieto un ratito al final)
        return Math.min(100, Math.round((j.pts[i] + (j.pts[i + 1] - j.pts[i]) * g) * 100));
    }
    function modJobTick() {
        let any = false;
        Object.keys(MODJOB).forEach(function (id) {
            const j = MODJOB[id], pc = modJobPct(j), done = performance.now() - j.t0 >= j.dur;
            document.querySelectorAll('.pm-mod-prog[data-job="' + id + '"]').forEach(function (e) {
                e.querySelector('i').style.width = pc + '%';
                e.querySelector('span').textContent = (j.on ? tr('mods_installing', 'Installing...') : tr('mods_uninstalling', 'Uninstalling...')) + ' ' + pc + '%';
            });
            if (!done) { any = true; return; }
            delete MODJOB[id];
            const MD = P() && P().mods; if (MD) MD.set(id, j.on);
            if (document.querySelector('#play-menu .pm-mods')) show(page);
            if (edMenu && edMenu.classList.contains('show')) window.mbwEditorMods();   // (el menú de Mods del editor)
            if (typeof worldDirty !== 'undefined') worldDirty = true;
        });
        if (any) requestAnimationFrame(modJobTick);
    }
    // 🧩 (editor) el menú desplegable de Mods al lado de Addons: lo mismo que la pestaña Mods, pero mientras editas el mapa
    let edMenu = null;
    window.mbwEditorMods = function (menu) {
        edMenu = menu || edMenu; if (!edMenu) return;
        const sc0 = edMenu.scrollTop, ls0 = (edMenu.querySelector('.mods-ed-list') || {}).scrollTop || 0;   // (que no brinque hasta arriba)
        const MD = P() && P().mods; edMenu.textContent = '';
        if (!MD) return;
        const guest = (typeof isMultiplayer !== 'undefined' && isMultiplayer) && (typeof isHost !== 'undefined' && !isHost);
        const can = !guest && !(P().isPlaying && P().isPlaying());
        const head = el('div', 'mods-ed-head');
        head.appendChild(el('b', null, '🧩 ' + tr('pm_tab_mods', 'Mods')));
        head.appendChild(el('span', null, guest ? tr('mods_ed_guest', 'Only the host of this map can install mods.') : tr('mods_ed_note', 'Mods installed here are saved in this map and work when you (or anyone) play it.')));
        head.appendChild(viewBar(function () { window.mbwEditorMods(); }));
        edMenu.appendChild(head);
        const list = el('div', 'addons-list mods-ed-list pm-mods-list' + (modsView() === 'grid' ? ' grid' : ''));
        MD.list().forEach(function (m) {
            const r = el('div', 'addon-item mods-ed-item' + (m.on ? ' on' : '')); r.dataset.mod = m.id;
            const ic = el('div', 'addon-icon mods-ed-ic'); ic.appendChild(ico(m.icon[0], m.icon[1])); r.appendChild(ic);
            const tx = el('div', 'addon-info'); tx.appendChild(el('div', 'addon-title', m.name)); tx.appendChild(el('div', 'addon-desc mods-desc2', m.desc)); r.appendChild(tx);
            r.appendChild(infoBtn(m, can, function () { window.mbwEditorMods(); }));
            if (MODJOB[m.id]) {
                const j = MODJOB[m.id], pc = modJobPct(j), pg = el('div', 'pm-mod-prog' + (j.on ? '' : ' un')); pg.dataset.job = m.id;
                const fill = el('i'); fill.style.width = pc + '%'; pg.appendChild(fill);
                pg.appendChild(el('span', null, (j.on ? tr('mods_installing', 'Installing...') : tr('mods_uninstalling', 'Uninstalling...')) + ' ' + pc + '%'));
                r.appendChild(pg);
            } else if (can) {
                const b = el('button', 'addon-action-btn mods-ed-btn' + (m.on ? ' on' : ''), m.on ? '✓ ' + tr('mods_installed', 'Installed') : tr('mods_install', 'Install'));
                b.type = 'button'; if (m.on) b.title = tr('mods_uninstall_tip', 'Click to uninstall');
                b.addEventListener('click', function (e) { e.stopPropagation(); modJobStart(m.id, !m.on); window.mbwEditorMods(); });
                r.appendChild(b);
            } else r.appendChild(el('span', 'mods-ed-st' + (m.on ? ' on' : ''), m.on ? '✓ ' + tr('mods_installed', 'Installed') : tr('mods_off', 'Not installed')));
            list.appendChild(r);
        });
        edMenu.appendChild(list);
        edMenu.scrollTop = sc0; list.scrollTop = ls0;
    };
    // 🧩 la lista de mods en Lista o en Cuadrícula (se recuerda en este navegador)
    function modsView() { try { return localStorage.getItem('mbw_mods_view') === 'grid' ? 'grid' : 'list'; } catch (e) { return 'list'; } }
    function viewBar(redo) {
        const bar = el('div', 'pm-mods-view');
        [['list', '☰ ' + tr('mods_view_list', 'List')], ['grid', '▦ ' + tr('mods_view_grid', 'Grid')]].forEach(function (q) {
            const b = el('button', 'pm-mv-btn' + (modsView() === q[0] ? ' on' : ''), q[1]); b.type = 'button';
            b.addEventListener('click', function (e) { e.stopPropagation(); try { localStorage.setItem('mbw_mods_view', q[0]); } catch (er) { /* nada */ } redo(); });
            bar.appendChild(b);
        });
        return bar;
    }
    function infoBtn(m, can, redo) {
        const b = el('button', 'pm-mod-info', 'ℹ'); b.type = 'button'; b.title = tr('mods_info', 'See all the info');
        b.addEventListener('click', function (e) { e.stopPropagation(); openModInfo(m, can, redo); });
        return b;
    }
    // ℹ la ventana con TODO lo del mod: su dibujo, la descripción completa y fotos de ejemplo
    function openModInfo(m, can, redo) {
        const old = document.querySelector('.mod-info-ov'); if (old) old.remove();
        const ov = el('div', 'mod-info-ov'), bx = el('div', 'mod-info');
        const hd = el('div', 'mod-info-hd'); const ic = ico(m.icon[0], m.icon[1]); ic.className = 'mod-info-ic'; hd.appendChild(ic);
        const tt = el('div', 'mod-info-tt'); tt.appendChild(el('b', null, m.name)); tt.appendChild(el('span', 'mod-info-st' + (m.on ? ' on' : ''), m.on ? '✓ ' + tr('mods_installed', 'Installed') : tr('mods_off', 'Not installed'))); hd.appendChild(tt);
        const x = el('button', 'mod-info-x', '✕'); x.type = 'button'; hd.appendChild(x);
        bx.appendChild(hd);
        bx.appendChild(el('p', 'mod-info-desc', m.desc));
        if (m.shots && m.shots.length) {
            const sh = el('div', 'mod-info-shots');
            m.shots.forEach(function (src) {
                const im = document.createElement('img'); im.src = src; im.alt = m.name; im.loading = 'lazy';
                im.addEventListener('error', function () { im.remove(); if (!sh.querySelector('img')) sh.remove(); });
                im.addEventListener('click', function (e) { e.stopPropagation(); im.classList.toggle('big'); });
                sh.appendChild(im);
            });
            bx.appendChild(sh);
        }
        const ft = el('div', 'mod-info-ft');
        if (can && !MODJOB[m.id]) {
            const b = el('button', 'mod-info-btn' + (m.on ? ' on' : ''), m.on ? tr('mods_uninstall', 'Uninstall') : tr('mods_install', 'Install')); b.type = 'button';
            b.addEventListener('click', function (e) { e.stopPropagation(); close(); modJobStart(m.id, !m.on); redo(); });
            ft.appendChild(b);
        }
        bx.appendChild(ft);
        ov.appendChild(bx);
        function close() { ov.remove(); document.removeEventListener('keydown', key, true); }
        function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else e.stopPropagation(); }
        x.addEventListener('click', function (e) { e.stopPropagation(); close(); });
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
        ['mousedown', 'pointerdown', 'touchstart', 'wheel'].forEach(function (n) { ov.addEventListener(n, function (e) { e.stopPropagation(); }); });
        document.addEventListener('keydown', key, true);
        document.body.appendChild(ov);
    }
    function modsBox() {
        const box = el('div', 'pm-mods');
        const MD = P() && P().mods;
        if (!MD) return box;
        const can = MD.canEdit();
        box.appendChild(el('div', 'pm-mods-note', can ? tr('mods_note_host', 'Install mods in this world. Only you (the host) can install or uninstall them; every player gets their benefits.') : tr('mods_note_guest', 'Mods installed in this world by the host. Everyone gets their benefits.')));
        box.appendChild(viewBar(function () { show(page); }));
        const grid = modsView() === 'grid', L0 = el('div', 'pm-mods-list' + (grid ? ' grid' : ''));
        box.appendChild(L0);
        MD.list().forEach(function (m) {
            const r = el('div', 'pm-mod' + (m.on ? ' on' : ''));
            r.dataset.mod = m.id;
            r.appendChild(ico(m.icon[0], m.icon[1]));
            const tx = el('div', 'pm-mod-tx'); tx.appendChild(el('b', null, m.name)); tx.appendChild(el('span', 'mods-desc2', m.desc)); r.appendChild(tx);
            r.appendChild(infoBtn(m, can, function () { show(page); }));
            if (can && MODJOB[m.id]) {                                       // (instalándose: la barra)
                const j = MODJOB[m.id], pc = modJobPct(j), pg = el('div', 'pm-mod-prog' + (j.on ? '' : ' un')); pg.dataset.job = m.id;
                const fill = el('i'); fill.style.width = pc + '%'; pg.appendChild(fill);
                pg.appendChild(el('span', null, (j.on ? tr('mods_installing', 'Installing...') : tr('mods_uninstalling', 'Uninstalling...')) + ' ' + pc + '%'));
                r.appendChild(pg);
            } else if (can) {
                const b = btn(m.on ? '✓ ' + tr('mods_installed', 'Installed') : tr('mods_install', 'Install'), 'pm-mini pm-mod-btn' + (m.on ? ' on' : ''), function () { modJobStart(m.id, !m.on); show(page); });
                if (m.on) b.title = tr('mods_uninstall_tip', 'Click to uninstall');
                r.appendChild(b);
            } else r.appendChild(el('span', 'pm-mod-st' + (m.on ? ' on' : ''), m.on ? '✓ ' + tr('mods_installed', 'Installed') : tr('mods_off', 'Not installed')));
            L0.appendChild(r);
            // 🤖 (mod NPCs) cuántos y qué tan difíciles
            if (m.id === 'npcs' && m.on && can && !MODJOB[m.id] && P().npc) {
                const N = P().npc, c = N.cfg(), row = el('div', 'pm-mod-cfg');
                const mk = function (label, opts, cur, fn) {
                    const lb = el('label', 'pm-mod-cfg-l'); lb.appendChild(el('span', null, label));
                    const se = document.createElement('select'); se.className = 'pm-sel';
                    opts.forEach(function (o) { const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (String(o[0]) === String(cur)) op.selected = true; se.appendChild(op); });
                    se.addEventListener('change', function () { fn(se.value); });
                    se.addEventListener('keydown', function (e) { e.stopPropagation(); });
                    lb.appendChild(se); row.appendChild(lb);
                };
                mk(tr('npc_count', 'How many'), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (v) { return [v, String(v)]; }), c.n, function (v) { N.setCfg({ n: Number(v) }); });
                mk(tr('npc_diff', 'Difficulty'), [['easy', tr('diff_easy', 'Easy')], ['normal', tr('diff_normal', 'Normal')], ['hard', tr('diff_hard', 'Hard')]], c.diff, function (v) { N.setCfg({ diff: v }); });
                L0.appendChild(row);
            }
        });
        return box;
    }
    function peopleBox() {
        const box = el('div', 'pm-people');
        const me = localStorage.getItem('mbw_uid');
        const inRoom = (window.roomPlayers || []).filter(function (q) { return q && q.uid && q.uid !== me; });
        box.appendChild(el('div', 'pm-sub', tr('pm_in_world', 'In your world')));
        if (!inRoom.length) box.appendChild(el('div', 'pm-pl-note', tr('pm_nobody_in', 'Nobody else is in your world.')));
        inRoom.forEach(function (q) {
            const r = el('div', 'pm-prow'); r.appendChild(el('span', 'pm-pl-name', String(q.name || q.username || 'Player')));
            const nm = String(q.name || q.username || 'Player');
            const b = btn(tr('pm_kick', 'Kick'), 'pm-mini pm-kick', function () { if (typeof window.kickPlayer === 'function') window.kickPlayer(q.uid, nm); setTimeout(function () { show(page); }, 900); });
            const bb = btn(tr('pm_ban', 'Ban'), 'pm-mini pm-ban', function () { if (typeof window.banPlayer === 'function') window.banPlayer(q.uid, nm); setTimeout(function () { show(page); }, 900); });
            const muted = typeof window.mpIsMuted === 'function' && window.mpIsMuted(q.uid);
            const bm = btn(muted ? tr('pm_unmute', 'Unmute') : tr('pm_mute', 'Mute'), 'pm-mini pm-mute' + (muted ? ' on' : ''), function () { if (typeof window.mutePlayer === 'function') window.mutePlayer(q.uid, nm); show(page); });
            if (muted) r.appendChild(el('span', 'pm-pl-tag', '🔇'));
            r.appendChild(bm); r.appendChild(b); r.appendChild(bb); box.appendChild(r);
        });
        // 🚫 baneados de este mundo (se pueden desbanear)
        const banned = typeof window.mpBanList === 'function' ? window.mpBanList() : [];
        if (banned.length) {
            box.appendChild(el('div', 'pm-sub', tr('pm_banned', 'Banned')));
            banned.forEach(function (bq) {
                const r = el('div', 'pm-prow'); r.appendChild(el('span', 'pm-pl-name', bq.name));
                r.appendChild(btn(tr('pm_unban', 'Unban'), 'pm-mini pm-unban', function () { if (typeof window.mpUnban === 'function') window.mpUnban(bq.uid); show(page); }));
                box.appendChild(r);
            });
        }
        const ib = inviteBox(inRoom); if (ib) box.appendChild(ib);
        return box;
    }
    // ✉ invitar: buscar a cualquiera (conectado o no) e invitarlo. En un servidor permanente de Crystal solo ella puede.
    //    Los que no están conectados ven la invitación cuando entran (🔔); si es un servidor permanente, sirve aunque la sala cambie.
    let dirCache = null, dirAt = 0;
    function loadDir() {
        if (dirCache && Date.now() - dirAt < 120000) return Promise.resolve(dirCache);
        const out = {};
        try {   // (todos los que alguna vez entraron a un servidor permanente)
            const L = (window.mbwSavedServers && window.mbwSavedServers.list && window.mbwSavedServers.list()) || {};
            Object.keys(L).forEach(function (k) { const R = (L[k] && L[k].roster) || {}; Object.keys(R).forEach(function (u) { if (R[u] && R[u].name) out[u] = { uid: u, name: String(R[u].name), last: R[u].last || 0 }; }); });
        } catch (e) { /* nada */ }
        const db = typeof database !== 'undefined' ? database : null;
        if (!db) { dirCache = out; dirAt = Date.now(); return Promise.resolve(out); }
        return db.ref('users_status').once('value').then(function (snap) {
            const S0 = snap.val() || {};
            Object.keys(S0).forEach(function (u) { const q = S0[u]; if (q && q.username) out[u] = { uid: u, name: String(q.username), last: q.lastSeen || 0, pfp: q.pfp }; });
            dirCache = out; dirAt = Date.now(); return out;
        }).catch(function () { dirCache = out; dirAt = Date.now(); return out; });
    }
    function inviteBox(inRoomList) {
        if (typeof window.mbwCanInvite === 'function' ? !window.mbwCanInvite() : !hostOfRoom()) return null;
        const me = localStorage.getItem('mbw_uid');
        const box = el('div', 'pm-invite');
        box.appendChild(el('div', 'pm-sub', '✉ ' + tr('pm_invite_title2', 'Invite players')));
        const inp = document.createElement('input'); inp.type = 'search'; inp.className = 'pm-inv-search'; inp.placeholder = tr('pm_invite_search', 'Search a player (also offline)...'); inp.autocomplete = 'off';
        inp.addEventListener('keydown', function (e) { e.stopPropagation(); });
        box.appendChild(inp);
        const res = el('div', 'pm-inv-res'); box.appendChild(res);
        const inSet = new Set((inRoomList || []).map(function (q) { return q.uid; }));
        const friends = (typeof misAmigosConfirmados !== 'undefined' && Array.isArray(misAmigosConfirmados)) ? misAmigosConfirmados : [];
        function paint() {
            const q = String(inp.value || '').trim().toLowerCase();
            const online = window.lastKnownUsers || {}, all = {};
            Object.keys(dirCache || {}).forEach(function (u) { all[u] = Object.assign({}, dirCache[u], { online: false }); });
            Object.keys(online).forEach(function (k) { const u = online[k]; if (u && u.uid) all[u.uid] = Object.assign(all[u.uid] || {}, { uid: u.uid, name: String(u.username || (all[u.uid] && all[u.uid].name) || 'Player'), online: true }); });
            let L = Object.keys(all).map(function (u) { return all[u]; }).filter(function (u) { return u.uid && u.uid !== me && !inSet.has(u.uid) && !(window.isBlocked && window.isBlocked(u.uid)) && !/^zztest_/.test(u.uid); });
            if (q) L = L.filter(function (u) { return String(u.name || '').toLowerCase().indexOf(q) >= 0; });
            else L = L.filter(function (u) { return u.online; });
            L.sort(function (a, b) { return (b.online ? 1 : 0) - (a.online ? 1 : 0) || (friends.includes(b.uid) ? 1 : 0) - (friends.includes(a.uid) ? 1 : 0) || String(a.name).localeCompare(String(b.name)); });
            res.textContent = '';
            if (!L.length) { res.appendChild(el('div', 'pm-pl-note', q ? tr('pm_invite_none', 'Nobody with that name.') : tr('pm_invite_hint', 'Nobody else is online right now. Type a name to find people who are offline.'))); return; }
            const now = Date.now();
            L.slice(0, 30).forEach(function (u) {
                const r = el('div', 'pm-prow');
                r.appendChild(el('span', 'pm-inv-dot' + (u.online ? ' on' : ''), '●'));
                r.appendChild(el('span', 'pm-pl-name', String(u.name || 'Player') + (friends.includes(u.uid) ? ' ⭐' : '')));
                if (!u.online) r.appendChild(el('span', 'pm-pl-tag', tr('pm_offline', 'offline')));
                const sent = window.inviteCooldowns && window.inviteCooldowns[u.uid] && now < window.inviteCooldowns[u.uid];
                const b = btn(sent ? '✓ ' + tr('pm_invited', 'Invited') : tr('pm_invite', 'Invite'), 'pm-mini pm-inv', function () {
                    if (typeof window.sendServerInvite === 'function') window.sendServerInvite(u.uid, String(u.name || 'Player'));
                    b.textContent = '✓ ' + tr('pm_invited', 'Invited'); b.disabled = true;
                });
                if (sent) b.disabled = true;
                r.appendChild(b); res.appendChild(r);
            });
        }
        let t0 = 0;
        inp.addEventListener('input', function () { clearTimeout(t0); t0 = setTimeout(function () { loadDir().then(paint); }, 150); });
        paint(); loadDir().then(paint);
        return box;
    }
    function open() {
        if (!P() || !P().isPlaying()) return;
        if (P().setPaused) P().setPaused(true);
        show('main');
        root.style.display = 'flex';
        hideTab();
    }
    function closeNow() { if (galleryOpen()) { try { window.closeSkinGallery(); } catch (e) { /* nada */ } } if (root) root.style.display = 'none'; clearInterval(tabTimer); if (P() && P().setPaused) P().setPaused(false); }
    function close() { closeNow(); }
    function isOpen() { return !!(root && root.style.display !== 'none' && root.parentNode); }
    function back() {
        if (galleryOpen()) { try { window.closeSkinGallery(); } catch (e) { /* nada */ } return; }   // (Esc: primero se cierra la galería)
        if (page !== 'main') show('main'); else close();
    }

    // ------------------------------------------------------------------ Tab: lista de jugadores
    function showTab() {
        if (!tabEl) { tabEl = el('div', 'pm-tablist'); tabEl.id = 'play-tablist'; document.body.appendChild(tabEl); }
        playerRows(tabEl, false);
        tabEl.style.display = 'block';
        clearInterval(showTab.t); showTab.t = setInterval(function () { if (tabEl && tabEl.style.display !== 'none') playerRows(tabEl, false); }, 1000);
    }
    function hideTab() { if (tabEl) tabEl.style.display = 'none'; clearInterval(showTab.t); }
    window.addEventListener('keydown', function (e) {
        if (e.key !== 'Tab' || !P() || !P().isPlaying()) return;
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
        if (isOpen()) return;
        if (window.mbwBooks && window.mbwBooks.isOpen()) return;          // 📖 (con un libro abierto, Tab cambia de página)
        e.preventDefault(); e.stopPropagation();
        if (e.repeat) return;
        if (tabEl && tabEl.style.display === 'block') hideTab(); else showTab();
    }, true);
    // al salir del Modo Jugar, todo se esconde
    setInterval(function () { if (!(P() && P().isPlaying())) { if (isOpen()) closeNow(); hideTab(); } }, 500);

    window.mbwPlayMenu = { open: open, close: function (silent) { closeNow(); }, back: back, isOpen: isOpen, toggleTab: function () { if (tabEl && tabEl.style.display === 'block') hideTab(); else showTab(); }, showPage: show };
})();
