// =====================================================================
// 💬 CHAT: consola del mundo, mensajes directos (DMs), grupos y la mini ventana de chat
// (antes eran 4 archivos: world-chat.js, chat-dm.js, chat-groups.js, mini-chat.js — se juntaron en uno; cada parte sigue igual, separada por su título)
// =====================================================================

// ######################################################################## world-chat.js
// ==========================================================
// 💬 CHAT / CONSOLA DEL MUNDO: botones de comandos, ⌨ teclado del celular y el botón 💬 del editor
//
//  · Al abrir el chat (editor o Modo Jugar) salen botones grandes, uno debajo de otro (como en Minecraft):
//      Teleport ›  →  Quién ›  (los jugadores con la cabeza de su skin)  /  Dónde ›  (los ⭐ marcadores del mundo)
//      Game mode ›  →  Survival / Creative / Adventure / Spectator
//      Weather ›    →  Clear / Rain / Thunder
//      Time ›       →  Day / Night
//  · En el celular el teclado NO se abre solo: sale al tocar la caja de texto. Cuando sale, la caja se sube justo arriba del teclado.
//  · Editor: un botón con el dibujo del chat (assets/chat.png) al lado de la hotbar abre el chat (en la PC también con T o Enter).
// ==========================================================
(function () {
    'use strict';
    const tr = (k, fb) => { try { const s = window.tmsg ? window.tmsg(k, fb) : fb; return s || fb; } catch (e) { return fb; } };
    const touch = () => document.body.classList.contains('is-touch') || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const CHAT_ICON = 'assets/chat.png';
    window.MBW_CHAT_ICON = CHAT_ICON;

    // ------------------------------------------------------------------ ⌨ alto del teclado del celular → --kb
    function kb() {
        const vv = window.visualViewport;
        let h = 0;
        if (vv) h = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        if (h < 60) h = 0;                                            // (barras del navegador que aparecen y desaparecen: no es el teclado)
        document.documentElement.style.setProperty('--kb', h + 'px');
        document.body.classList.toggle('kb-open', h > 0);
        const c = document.getElementById('chat-container');
        if (c) c.style.bottom = (h ? h + 6 : 48) + 'px';
    }
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', kb); window.visualViewport.addEventListener('scroll', kb); }
    window.addEventListener('resize', kb);
    window.mbwKbUpdate = kb;

    // ------------------------------------------------------------------ 🙂 la cabeza de la skin de un jugador (8×8 de la imagen)
    function head(sk) {
        const cv = document.createElement('canvas');
        cv.width = 8; cv.height = 8; cv.className = 'qc-head';
        const sheet = (sk && window.mbwPlaySkinSheet ? window.mbwPlaySkinSheet(sk) : null) || (window.mbwPlay && window.mbwPlay.frank);
        const draw = function () { try { const c = cv.getContext('2d'); c.imageSmoothingEnabled = false; c.clearRect(0, 0, 8, 8); c.drawImage(sheet, 4, 2, 8, 8, 0, 0, 8, 8); } catch (e) { /* nada */ } };
        if (sheet) { if (sheet.complete !== false && (sheet.naturalWidth || sheet.width)) draw(); else sheet.addEventListener('load', draw, { once: true }); }
        return cv;
    }
    window.mbwSkinHead = head;

    // ------------------------------------------------------------------ los botones (sirve para el editor y para el Modo Jugar)
    // ctx = { run(cmd), players() → [{ name, sk }], tpPlayer(p), marks() → [{ name, x, y, dim }], tpMark(b) }
    window.mbwQuickCmd = function (box, ctx) {
        let path = [];
        function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
        function btn(label, sub, onClick, opt) {
            const b = el('button', 'qc-btn' + (opt && opt.cls ? ' ' + opt.cls : ''));
            b.type = 'button';
            if (opt && opt.icon) b.appendChild(opt.icon);
            b.appendChild(el('span', 'qc-l', label));
            if (sub) b.appendChild(el('span', 'qc-sub', sub));
            if (opt && opt.more) b.appendChild(el('span', 'qc-arrow', '›'));
            b.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); });   // (no le quita el foco a la caja)
            b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); onClick(); });
            return b;
        }
        const go = function (k) { return function () { path.push(k); render(); }; };
        const run = function (c) { return function () { path = []; ctx.run(c); }; };
        function render() {
            box.innerHTML = '';
            const col = el('div', 'qc');
            const p = path.join('/');
            if (path.length) col.appendChild(btn('‹ ' + tr('qc_back', 'Back'), '', function () { path.pop(); render(); }, { cls: 'qc-back' }));
            if (!p) {
                if (ctx.back && ctx.back()) col.appendChild(btn('💀 ' + tr('qc_back_death', 'Back to where I died'), '/back', run('/back'), { cls: 'qc-death' }));
                col.appendChild(btn(tr('qc_tp', 'Teleport'), '/tp', go('tp'), { more: true }));
                col.appendChild(btn(tr('qc_gamemode', 'Game mode'), '/gamemode', go('gamemode'), { more: true }));
                col.appendChild(btn(tr('qc_weather', 'Weather'), '/weather', go('weather'), { more: true }));
                col.appendChild(btn(tr('qc_time', 'Time'), '/time', go('time'), { more: true }));
            } else if (p === 'tp') {
                col.appendChild(btn(tr('qc_who', 'Who'), tr('qc_who_sub', 'go to a player'), go('who'), { more: true }));
                col.appendChild(btn(tr('qc_where', 'Where'), tr('qc_where_sub', 'go to a bookmark'), go('where'), { more: true }));
            } else if (p === 'tp/who') {
                const L = (ctx.players && ctx.players()) || [];
                if (!L.length) col.appendChild(el('div', 'qc-empty', tr('qc_no_players', 'There are no other players here right now.')));
                L.forEach(function (pl) { col.appendChild(btn(pl.name, '', function () { path = []; ctx.tpPlayer(pl); }, { icon: head(pl.sk), cls: 'qc-pl' })); });
            } else if (p === 'tp/where') {
                const L = (ctx.marks && ctx.marks()) || [];
                if (!L.length) col.appendChild(el('div', 'qc-empty', tr('qc_no_marks', 'This world has no bookmarks yet (View > Bookmarks in the editor).')));
                const DN = { 1: '', 2: ' · ' + tr('dim_nether', 'Nether'), 3: ' · ' + tr('dim_end', 'End') };
                L.forEach(function (b) { col.appendChild(btn('⭐ ' + b.name, 'X ' + b.x + '  Y ' + b.y + (DN[b.dim] || ''), function () { path = []; ctx.tpMark(b); })); });
            } else if (p === 'gamemode') {
                [['survival', 'Survival'], ['creative', 'Creative'], ['adventure', 'Adventure'], ['spectator', 'Spectator']].forEach(function (g) { col.appendChild(btn(tr('qc_gm_' + g[0], g[1]), '', run('/gamemode ' + g[0]))); });
            } else if (p === 'weather') {
                [['clear', 'Clear'], ['rain', 'Rain'], ['thunder', 'Thunder']].forEach(function (g) { col.appendChild(btn(tr('qc_w_' + g[0], g[1]), '', run('/weather ' + g[0]))); });
            } else if (p === 'time') {
                [['day', 'Day'], ['night', 'Night']].forEach(function (g) { col.appendChild(btn(tr('qc_t_' + g[0], g[1]), '', run('/time set ' + g[0]))); });
            }
            box.appendChild(col);
            box.style.display = 'block';
        }
        return { reset: function () { path = []; render(); }, render: render, path: function () { return path.slice(); } };
    };

    // ------------------------------------------------------------------ ⭐ marcadores del mundo (los del editor, View > Bookmarks)
    function marks() { try { return (window.mbwBookmarks && window.mbwBookmarks.list()) || []; } catch (e) { return []; } }
    window.mbwChatMarks = marks;

    // ------------------------------------------------------------------ editor: el chat de abajo (#chat-container)
    const ed = { panel: null, open: false };
    const playing = () => !!(window.mbwPlay && window.mbwPlay.isPlaying && window.mbwPlay.isPlaying());
    function edTp(x, y, dim) {
        if (typeof mbwom === 'undefined' || !mbwom.world) return;
        if (dim && (mbwom.currentScene || 1) !== dim) {
            if (!mbwom.world['scene' + dim]) { say('Error', tr('ex_bm_dim_missing', 'That dimension is not generated in this world.')); return; }
            if (typeof changeDimension === 'function') changeDimension(dim);
        }
        mbwom.world.worldX = Number(x) + .5; mbwom.world.worldY = -Number(y);
        if (window.mbwBookmarks && window.mbwBookmarks.center) window.mbwBookmarks.center(Math.floor(x), Math.floor(y));
        if (typeof worldDirty !== 'undefined') { try { worldDirty = true; } catch (e) { /* nada */ } }
    }
    window.mbwEditorTp = edTp;
    function say(a, t) { if (typeof window.agregarMensajeChatPublico === 'function') window.agregarMensajeChatPublico(a, t); }
    const me = () => { try { return localStorage.getItem('mbw_username') || 'Player'; } catch (e) { return 'Player'; } };
    const edCtx = {
        run: function (c) { edDone(); say(me(), c); if (typeof window.processLocalCommand === 'function') window.processLocalCommand(c); },
        players: function () {
            const N = window.networkCursors || {}, now = Date.now();
            return Object.keys(N).map(function (k) { return N[k]; }).filter(function (p) { return p && p.name && now - (p.lastUpdate || 0) < 20000; })
                .map(function (p) { return { name: String(p.name), sk: p.sk || '', x: p.x, y: p.y, dim: p.scene || 1 }; });
        },
        tpPlayer: function (p) { edDone(); say(me(), '/tp @' + p.name); edTp(Math.floor(p.x), Math.floor(p.y), p.dim); say('System', tr('qc_tp_done', 'Teleported to {name}.').replace('{name}', p.name)); },
        marks: marks,
        tpMark: function (b) { edDone(); say(me(), '/tp ' + b.x + ' ' + b.y); edTp(b.x, b.y, b.dim); say('System', tr('qc_tp_done', 'Teleported to {name}.').replace('{name}', b.name)); }
    };
    function edParts() {
        const c = document.getElementById('chat-container'), inp = document.getElementById('chat-input');
        if (!c || !inp) return null;
        let q = document.getElementById('chat-quick');
        if (!q) {
            q = document.createElement('div'); q.id = 'chat-quick'; q.className = 'qc-box';
            c.insertBefore(q, inp);
            ed.panel = window.mbwQuickCmd(q, edCtx);
            // ✕ para cerrar (en el celular no hay Esc)
            const x = document.createElement('button'); x.type = 'button'; x.id = 'chat-close'; x.textContent = '✕';
            x.addEventListener('pointerdown', function (e) { e.preventDefault(); });
            x.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); edClose(); });
            c.appendChild(x);
            inp.addEventListener('input', function () { q.style.display = inp.value.trim() ? 'none' : 'block'; if (!inp.value.trim()) ed.panel.render(); });
            inp.addEventListener('focus', function () { setTimeout(kb, 300); });
        }
        return { c: c, inp: inp, q: q };
    }
    function edOpen(prefix) {
        const P = edParts(); if (!P) return;
        ed.open = true;
        document.body.classList.add('ed-chat-open');
        P.c.style.display = 'block'; P.inp.style.display = 'block';
        P.inp.value = prefix || '';
        P.q.style.display = P.inp.value.trim() ? 'none' : 'block';
        ed.panel.reset();
        const md = document.getElementById('chat-messages'); if (md) md.style.display = md.children.length ? '' : 'none';   // (sin mensajes: sin la caja negra vacía)
        try { clearTimeout(chatFadeTimeout); } catch (e) { /* nada */ }
        kb();
        // 📱 en el celular el teclado no sale solo (sale al tocar la caja)
        if (touch() && !prefix) { try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) { /* nada */ } return; }
        setTimeout(function () { P.inp.focus(); }, 10);
    }
    function edClose() {
        const P = edParts(); if (!P) return;
        ed.open = false;
        document.body.classList.remove('ed-chat-open');
        P.inp.value = ''; P.inp.blur(); P.inp.style.display = 'none'; P.q.style.display = 'none';
        P.c.style.display = 'none';
    }
    // ya se mandó algo: se cierra la parte de escribir y los mensajes se quedan unos segundos (como al presionar Enter)
    function edDone() {
        const P = edParts(); if (!P) return;
        ed.open = false;
        document.body.classList.remove('ed-chat-open');
        P.inp.value = ''; P.inp.blur(); P.inp.style.display = 'none'; P.q.style.display = 'none';
        fade();
    }
    function fade() {
        try { clearTimeout(chatFadeTimeout); chatFadeTimeout = setTimeout(function () { if (!ed.open) { const c = document.getElementById('chat-container'); if (c) c.style.display = 'none'; } }, 6000); } catch (e) { /* nada */ }
    }
    // mientras el chat está abierto (aunque no se esté escribiendo, en el celular) un mensaje nuevo no lo cierra
    const wrapSay = function () {
        const f = window.agregarMensajeChatPublico;
        if (typeof f !== 'function' || f.__qc) return;
        const g = function () {
            const r = f.apply(this, arguments);
            const md = document.getElementById('chat-messages'); if (md) md.style.display = '';
            if (ed.open) { const P = edParts(); if (P) { P.c.style.display = 'block'; P.inp.style.display = 'block'; } try { clearTimeout(chatFadeTimeout); } catch (e) { /* nada */ } }
            return r;
        };
        g.__qc = true; window.agregarMensajeChatPublico = g;
    };
    window.mbwEditorChat = { open: edOpen, close: edClose, isOpen: function () { return ed.open; } };
    // T / Enter / Esc del editor (antes de los de multiplayer.js, que abrían el chat con el teclado del celular)
    document.addEventListener('keydown', function (e) {
        if (playing()) return;
        const inp = document.getElementById('chat-input'); if (!inp) return;
        if (e.target === inp) {
            if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); edClose(); }
            else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); const t = inp.value.trim(); if (t && typeof window.enviarChatPublico === 'function') { ed.open = false; window.enviarChatPublico(); edDone(); } else edClose(); }
            return;
        }
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable)) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 't' || e.key === 'T' || e.key === 'Enter' || e.key === '/') {
            if (document.querySelector('.modal[style*="display: block"], .modal[style*="display:block"]')) return;
            e.preventDefault(); e.stopImmediatePropagation();
            edOpen(e.key === '/' ? '/' : '');
        }
    }, true);

    // el botón del editor (al lado de la hotbar)
    function edButton() {
        const hb = document.getElementById('float-hotbar'); if (!hb || document.getElementById('float-chat-btn')) return;
        const b = document.createElement('button');
        b.type = 'button'; b.id = 'float-chat-btn';
        b.title = tr('qc_open_chat', 'Chat / commands (T)');
        b.innerHTML = '<img src="' + CHAT_ICON + '" alt="">';
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); if (ed.open) edClose(); else edOpen(''); });
        hb.insertBefore(b, hb.firstChild);
    }
    function init() { edButton(); wrapSay(); kb(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    setTimeout(function () { edButton(); wrapSay(); }, 1500);
})();

// ######################################################################## chat-dm.js
// ==========================================
// CHAT PRIVADO (MENSAJES DIRECTOS) — ESTILO DISCORD
// ==========================================
// Todo lo que dibuja y controla la conversación privada vive aquí:
//   - la lista de chats (barra de la izquierda)
//   - la conversación (mensajes agrupados, separadores de día, "NUEVOS")
//   - "Visto" / "Enviado", responder, editar, borrar, reaccionar
//   - menú de clic derecho, panel de emojis, silenciar chat
//
// El aspecto (colores, tamaños) está en chat-dm.css.
// El envío de un mensaje (sendPrivateMessage) y las amistades siguen en
// multiplayer.js. Este archivo se carga DESPUÉS de multiplayer.js y
// multiplayer-ui.js, y usa sus variables (database, currentChatId, etc.).
//
// CARGA DE MENSAJES: al abrir un chat solo se bajan los últimos
// DM_INITIAL_MESSAGES (6). Si tienes más sin leer, se bajan esos
// (hasta DM_MAX_INITIAL). Al subir con la rueda del mouse (o con el botón
// "Cargar mensajes anteriores") se bajan DM_OLDER_PAGE más cada vez.

const DM_INITIAL_MESSAGES = 6;    // mensajes que se cargan al abrir un chat
const DM_OLDER_PAGE = 20;         // mensajes que se cargan cada vez que subes
const DM_MAX_INITIAL = 50;        // tope si tienes muchos mensajes sin leer
const DM_GROUP_MS = 7 * 60 * 1000;// mensajes seguidos de la misma persona (7 min) se agrupan
const DM_FAR_FROM_BOTTOM = 400;   // a partir de aquí aparece "Ir a los mensajes recientes"
const DM_QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '🎉', '👀'];

// Iconos (SVG simples, para que se vean igual en todos los sistemas)
const DM_ICONS = {
    reply: '<svg viewBox="0 0 24 24"><path d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.42l-2.34-2.34a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z"/></svg>',
    more: '<svg viewBox="0 0 24 24"><path d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>',
    kebab: '<svg viewBox="0 0 24 24"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>',
    emoji: '<svg viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-11c.83 0 1.5-.67 1.5-1.5S16.33 6 15.5 6 14 6.67 14 7.5 14.67 9 15.5 9zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 6 8.5 6 7 6.67 7 7.5 7.67 9 8.5 9zm3.5 9.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>',
    bellOff: '<svg viewBox="0 0 24 24"><path d="M20 18.69L7.84 6.14 5.27 3.49 4 4.76l2.8 2.8v.01c-.52.99-.8 2.16-.8 3.42v5l-2 2v1h13.73l2 2L21 19.72l-1-1.03zM12 22c1.11 0 2-.89 2-2h-4c0 1.1.89 2 2 2zm6-7.32V11c0-3.08-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68c-.15.03-.29.08-.42.12L18 14.68z"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>',
    archive: '<svg viewBox="0 0 24 24"><path d="M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM12 17.5L6.5 12H10v-2h4v2h3.5L12 17.5zM5.12 5l.81-1h12l.94 1H5.12z"/></svg>',
    unarchive: '<svg viewBox="0 0 24 24"><path d="M20.55 5.22l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.15.55L3.46 5.22C3.17 5.57 3 6.01 3 6.5V19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.49-.17-.93-.45-1.28zM12 9.5l5.5 5.5H14v2h-4v-2H6.5L12 9.5zM5.12 5l.82-1h12l.93 1H5.12z"/></svg>'
};

// Estado de la conversación que está abierta ahora mismo
const dmState = {
    token: 0,              // sube cada vez que se abre/cierra un chat: así ignoramos respuestas tardías de Firebase
    chatId: null,
    msgs: [],              // [{ key, msg }] en orden (el más viejo primero)
    byKey: new Map(),      // key -> msg (siempre la versión más reciente)
    rows: new Map(),       // key -> elemento HTML de esa fila
    hasMore: false,        // ¿hay mensajes más viejos en Firebase?
    loadingOlder: false,
    firstUnreadKey: null,  // dónde dibujar la línea roja "NUEVOS"
    newWhileAway: 0,       // mensajes que llegaron mientras mirabas más arriba
    liveQuery: null, onAdded: null, onChanged: null,
    typingRef: null, typingCb: null,
    statusRef: null, statusCb: null
};
const dmDrafts = {};       // texto a medias por chat (se guarda al cambiar de chat)
const dmTyping = { chatId: null, lastSent: 0, timer: null, armedFor: null };
let dmChatCache = [];      // última lista de chats (para filtrarla al buscar sin volver a pedirla)

window.editingMsgKey = null;
window.editingMsgChatId = null;

// ------------------------------------------
// Ayudas pequeñas
// ------------------------------------------
function $dm(id) { return document.getElementById(id); }
function dmMyUid() { return localStorage.getItem('mbw_uid'); }
function dmEl(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
}
function dmT(key, fallback) {
    if (typeof window.t !== 'function') return fallback || key;
    const v = window.t(key);
    return (v && v !== key) ? v : (fallback || key);
}
function dmLocale() {
    const l = (typeof currentLang !== 'undefined' && currentLang) || 'es';
    return l === 'es' ? 'es-MX' : (l === 'pt' ? 'pt-BR' : 'en-US');
}
function dmSafePfp(p) {
    return (typeof p === 'string' && p.trim() !== '' && p !== 'undefined' && p !== 'null') ? p : MP_DEFAULT_PFP;
}
function dmAvatar(src, sizeCls) {
    const img = dmEl('img', 'dc-avatar ' + (sizeCls || ''));
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    img.src = dmSafePfp(src);
    img.onerror = () => { img.onerror = null; img.src = MP_DEFAULT_PFP; };
    return img;
}
function dmIcon(btn, svg) { btn.innerHTML = svg; return btn; }  // svg = constante de DM_ICONS (texto fijo, no viene de usuarios)
function dmTs(msg) { const n = Number(msg && msg.timestamp); return n > 0 ? n : Date.now(); }
function dmTime(ts) { return new Date(ts).toLocaleTimeString(dmLocale(), { hour: 'numeric', minute: '2-digit' }); }
function dmDayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
function dmDayLabel(ts) {
    const d = new Date(ts), today = new Date(), y = new Date();
    y.setDate(y.getDate() - 1);
    if (dmDayKey(ts) === dmDayKey(today.getTime())) return dmT('dm_today', 'Hoy');
    if (dmDayKey(ts) === dmDayKey(y.getTime())) return dmT('dm_yesterday', 'Ayer');
    return d.toLocaleDateString(dmLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
}
function dmStamp(ts) {  // "Hoy a las 10:32 p. m."
    const time = dmTime(ts), today = new Date(), y = new Date();
    y.setDate(y.getDate() - 1);
    if (dmDayKey(ts) === dmDayKey(today.getTime())) return dmT('dm_today_at', 'Hoy a las {time}').replace('{time}', time);
    if (dmDayKey(ts) === dmDayKey(y.getTime())) return dmT('dm_yesterday_at', 'Ayer a las {time}').replace('{time}', time);
    return new Date(ts).toLocaleDateString(dmLocale()) + ' ' + time;
}
function dmNameColor(uid) {  // cada persona tiene su color, como los roles de Discord
    let h = 0;
    const s = String(uid || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return 'hsl(' + (h % 360) + ', 65%, var(--dc-name-l))';
}
function dmCur(key) { return dmState.byKey.get(key); }

// ------------------------------------------
// Silenciar chats (solo se guarda en este navegador)
// ------------------------------------------
window.getMutedChats = function() {
    try {
        const m = JSON.parse(localStorage.getItem('mbw_muted_chats') || '{}');
        return (m && typeof m === 'object') ? m : {};
    } catch (e) { return {}; }
};
window.isChatMuted = function(uid) {
    return !!uid && !!window.getMutedChats()[uid];
};
window.toggleChatMute = function(uid) {
    if (!uid) return;
    const m = window.getMutedChats();
    if (m[uid]) delete m[uid]; else m[uid] = true;
    try { localStorage.setItem('mbw_muted_chats', JSON.stringify(m)); } catch (e) {}
    dmUpdateMuteButton();
    const list = $dm('full-chat-list-container');
    if (list) window.renderChatList(list);
    if (typeof window.refreshSocialBadges === 'function') window.refreshSocialBadges();
    const name = (currentChatPartner && currentChatPartner.uid === uid) ? currentChatPartner.name : '';
    if (typeof window.mpToast === 'function') {
        window.mpToast(m[uid] ? dmT('dm_muted_toast', '🔕 Chat silenciado') : dmT('dm_unmuted_toast', '🔔 Notificaciones activadas'), name);
    }
};
function dmUpdateMuteButton() {
    const btn = $dm('dm-mute-btn');
    if (!btn) return;
    const uid = currentChatPartner && currentChatPartner.uid;
    const muted = window.isChatMuted(uid);
    dmIcon(btn, muted ? DM_ICONS.bellOff : DM_ICONS.bell);
    btn.classList.toggle('is-on', muted);
    btn.title = muted ? dmT('dm_unmute', 'Activar notificaciones') : dmT('dm_mute', 'Silenciar chat');
}

// ------------------------------------------
// Archivar chats (solo se guarda en este navegador, igual que silenciar)
// ------------------------------------------
// Archivar solo ESCONDE el chat de la lista principal y lo manda a la sección "Archivados". No borra nada, ni mensajes ni el chat,
// y nada en el editor borra chats por su cuenta (no hay borrado automático): un chat archivado se queda así hasta que lo desarchives.
window.getArchivedChats = function() {
    try {
        const m = JSON.parse(localStorage.getItem('mbw_archived_chats') || '{}');
        return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
    } catch (e) { return {}; }
};
window.isChatArchived = function(uid) {
    return !!uid && !!window.getArchivedChats()[uid];
};
window.toggleChatArchive = function(uid) {
    if (!uid) return;
    const m = window.getArchivedChats();
    if (m[uid]) delete m[uid]; else m[uid] = true;
    try { localStorage.setItem('mbw_archived_chats', JSON.stringify(m)); } catch (e) {}
    if (m[uid]) dmArchivedOpen = true;   // para que se vea a dónde se fue el chat
    const list = $dm('full-chat-list-container');
    if (list) window.renderChatList(list);
    const name = (currentChatPartner && currentChatPartner.uid === uid) ? currentChatPartner.name : '';
    if (typeof window.mpToast === 'function') {
        window.mpToast(m[uid] ? dmT('dm_archived_toast', '📦 Chat archivado') : dmT('dm_unarchived_toast', '📤 Chat desarchivado'), name);
    }
};
let dmArchivedOpen = false;   // ¿está abierta la sección "Archivados" de la lista?

// ------------------------------------------
// Texto de un mensaje: enlaces, coordenadas y emotes (sin riesgo de HTML)
// ------------------------------------------
function dmAppendPlain(el, seg) {
    const esc = window.escapeHTML || function(s) { return s; };
    const mm = seg.match(/^(\s*)([\s\S]*?)(\s*)$/);
    let html = esc(mm[1]);
    if (mm[2]) html += (typeof window.parseEmotes === 'function') ? window.parseEmotes(esc(mm[2])) : esc(mm[2]);
    html += esc(mm[3]);
    const span = document.createElement('span');
    span.innerHTML = html;   // todo el texto del usuario ya viene escapado; solo los emotes propios son <img>
    el.appendChild(span);
}
function dmLink(url) {
    const a = dmEl('a', 'dc-link', url);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.addEventListener('click', (e) => e.stopPropagation());
    return a;
}
function dmCoord(x, y) {
    const s = dmEl('span', 'dc-coord', '[' + x + ', ' + y + ']');
    s.title = dmT('dm_teleport', 'Teletransportar');
    s.addEventListener('click', (e) => {
        e.stopPropagation();
        // (la cámara del editor es una "const" de main.js, por eso se usa typeof y no window.camera)
        if (typeof camera !== 'undefined') {
            camera.x = x;
            camera.y = y;
            if (typeof worldDirty !== 'undefined') worldDirty = true;
            if (typeof closeFileMenu === 'function') closeFileMenu();
        }
    });
    return s;
}
function dmFillText(el, rawText) {
    const text = String(rawText === undefined || rawText === null ? '' : rawText);
    // 1) enlaces  2) coordenadas (x:10 y:20  /  10,20). Los enlaces se cortan primero para no dañarlos.
    const re = /(https?:\/\/[^\s<]+)|(?:x:\s*)?(-?\d+)\s*(?:,|y:)\s*(-?\d+)/gi;
    let last = 0, m;
    while ((m = re.exec(text)) !== null) {
        if (m.index > last) dmAppendPlain(el, text.slice(last, m.index));
        if (m[1]) {
            let url = m[1], tail = '';
            const t = url.match(/[.,;:!?)\]]+$/);   // la puntuación final no es parte del enlace
            if (t) { tail = t[0]; url = url.slice(0, url.length - tail.length); }
            if (/^https?:\/\/.+/i.test(url)) { el.appendChild(dmLink(url)); if (tail) dmAppendPlain(el, tail); }
            else dmAppendPlain(el, m[0]);
        } else {
            el.appendChild(dmCoord(parseInt(m[2], 10), parseInt(m[3], 10)));
        }
        last = m.index + m[0].length;
    }
    if (last < text.length) dmAppendPlain(el, text.slice(last));
}

// ------------------------------------------
// Construcción de una fila (un mensaje)
// ------------------------------------------
function dmCanGroup(prev, cur) {
    if (!prev) return false;
    if (cur.msg.replyTo) return false;                       // una respuesta siempre abre grupo nuevo
    if (prev.msg.sender !== cur.msg.sender) return false;
    const a = dmTs(prev.msg), b = dmTs(cur.msg);
    if (dmDayKey(a) !== dmDayKey(b)) return false;
    return Math.abs(b - a) < DM_GROUP_MS;
}

function dmBuildReplyRef(rt) {
    const ref = dmEl('div', 'dc-reply-ref');
    ref.appendChild(dmEl('span', 'dc-reply-name', '@' + (rt.senderName || '?')));
    const txt = dmEl('span', 'dc-reply-text');
    dmAppendPlain(txt, String(rt.text || '').replace(/\s+/g, ' ').slice(0, 140));
    ref.appendChild(txt);
    ref.addEventListener('click', (e) => { e.stopPropagation(); dmJumpTo(rt.msgId); });
    return ref;
}

// ------------------------------------------
// Reacciones: cada persona puede dejar VARIAS por mensaje.
// Se guardan así:   reactions/{uid}/{emoji} = hora en que se puso
// (el formato viejo, reactions/{uid} = "👍" con una sola, se sigue leyendo bien)
// ------------------------------------------
const DM_REACTION_MAX_LEN = 16;
// Firebase no deja usar . $ # [ ] / ni caracteres de control en una clave.
// Un emote propio se guarda como su código (":minifrank:"), que puede ser un poco más largo que un emoji.
const DM_EMOTE_RE = /^:([a-zA-Z0-9_]{1,32}):$/;
function dmReactionValid(e) {
    if (typeof e !== 'string' || !e) return false;
    if (DM_EMOTE_RE.test(e)) return true;
    return e.length <= DM_REACTION_MAX_LEN && !/[.$#\[\]\/\u0000-\u001f\u007f]/.test(e);
}
// Lo que se ve de una reacción: la imagen del emote propio (si existe) o el emoji como TEXTO (nunca como HTML)
function dmReactionGlyph(e, cls) {
    const m = DM_EMOTE_RE.exec(String(e || ''));
    const src = m && window.customEmotes && Object.prototype.hasOwnProperty.call(window.customEmotes, m[1]) ? window.customEmotes[m[1]] : null;
    const span = dmEl('span', cls || 'dc-reaction-emoji');
    if (src) {
        const img = document.createElement('img');
        img.src = src; img.alt = e; img.draggable = false; img.className = 'dc-emote';
        img.onerror = () => { img.replaceWith(document.createTextNode(e)); };
        span.appendChild(img);
        span.title = e;
    } else span.textContent = String(e).slice(0, m ? 34 : DM_REACTION_MAX_LEN);
    return span;
}
// Los códigos de los emotes propios (":minifrank:", ...)
function dmEmoteCodes() { return Object.keys(window.customEmotes || {}).filter(n => /^[a-zA-Z0-9_]{1,32}$/.test(n)).map(n => ':' + n + ':'); }
// { emoji: hora } de UNA persona (acepta el formato nuevo y el viejo)
function dmUserReactions(raw) {
    const out = {};
    if (typeof raw === 'string') { if (raw) out[raw] = 1; }
    else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const e in raw) { const v = raw[e]; if (e && v) out[e] = (typeof v === 'number') ? v : 1; }
    }
    return out;
}
// Lista de reacciones de un mensaje, en el orden en que fueron apareciendo: [{ emoji, uids, ts }]
function dmReactionList(msg) {
    const all = (msg && msg.reactions && typeof msg.reactions === 'object') ? msg.reactions : null;
    if (!all) return [];
    const map = new Map();
    Object.keys(all).forEach(uid => {
        const mine = dmUserReactions(all[uid]);
        Object.keys(mine).forEach(e => {
            let r = map.get(e);
            if (!r) { r = { emoji: e, uids: [], ts: mine[e] }; map.set(e, r); }
            r.uids.push(uid);
            if (mine[e] < r.ts) r.ts = mine[e];
        });
    });
    return [...map.values()].sort((a, b) => (a.ts - b.ts) || (a.emoji < b.emoji ? -1 : 1));
}
function dmReactorName(uid) {
    if (uid === dmMyUid()) return localStorage.getItem('mbw_username') || 'Player';
    if (currentChatPartner && uid === currentChatPartner.uid) return currentChatPartner.name;
    return '?';
}

function dmBuildReactions(key, msg) {
    if (msg.isDeleted) return null;
    const list = dmReactionList(msg);
    if (!list.length) return null;
    const myUID = dmMyUid();
    const wrap = dmEl('div', 'dc-reactions');
    list.forEach(r => {
        const mine = r.uids.indexOf(myUID) >= 0;
        const b = dmEl('button', 'dc-reaction' + (mine ? ' mine' : ''));
        b.type = 'button';
        b.title = r.uids.map(dmReactorName).join(', ');
        b.setAttribute('aria-pressed', mine ? 'true' : 'false');
        b.appendChild(dmReactionGlyph(r.emoji));
        b.appendChild(dmEl('span', 'dc-reaction-count', String(r.uids.length)));
        b.addEventListener('click', (ev) => { ev.stopPropagation(); window.toggleReaction(key, r.emoji); });
        wrap.appendChild(b);
    });
    return wrap;
}

function dmBuildToolbar(key, isMe) {
    const bar = dmEl('div', 'dc-msg-toolbar');
    const add = (svg, title, fn) => {
        const b = dmEl('button', 'dc-tool-btn');
        b.type = 'button';
        b.title = title;
        dmIcon(b, svg);
        b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(b); });
        bar.appendChild(b);
    };
    const live = dmCur(key);
    if (live && !live.isDeleted) {
        add(DM_ICONS.emoji, dmT('dm_react', 'Reaccionar'), (b) => {
            window.dmOpenReactPicker(b, dmFullReactCtx(key));   // este cuadro se queda abierto: así se ponen varias
        });
        add(DM_ICONS.reply, dmT('dm_reply', 'Responder'), () => { const m = dmCur(key); if (m && !m.isDeleted) window.setReply(key, m.senderName, m.text); });
        if (isMe) add(DM_ICONS.edit, dmT('dm_edit', 'Editar'), () => { const m = dmCur(key); if (m && !m.isDeleted) window.startEditMessage(key, m); });
        if (currentChatId && window.mbwPinToggle) add(DM_ICONS.pin, live.pinned ? dmT('dm_unpin', 'Unpin message') : dmT('dm_pin', 'Pin message'), () => { const m = dmCur(key); if (m && !m.isDeleted) window.mbwPinToggle(currentChatId, key, !m.pinned); });
    }
    add(DM_ICONS.more, dmT('dm_more', 'Más'), (b) => {
        const r = b.getBoundingClientRect();
        window.showChatContextMenu(r.right - 190, r.bottom + 4, key, dmCur(key), isMe);
    });
    return bar;
}

function dmIsGroupChat() { return !!(currentChatPartner && window.mbwIsGroup && window.mbwIsGroup(currentChatPartner.uid)); }
// 🤖 mensaje del sistema (grupos): una línea gris centrada
function dmBuildSystemRow(entry) {
    const row = dmEl('div', 'dc-msg-system');
    row.dataset.key = entry.key;
    row.appendChild(dmEl('span', 'dc-sys-text', window.mbwSystemText ? window.mbwSystemText(entry.msg) : String(entry.msg.text || '')));
    row.appendChild(dmEl('span', 'dc-sys-time', dmTime(dmTs(entry.msg))));
    if (entry.msg.pinned) row.appendChild(dmEl('span', 'dc-pin-mark', '📌'));
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); window.showChatContextMenu(e.clientX, e.clientY, entry.key, dmCur(entry.key), false); });
    dmState.rows.set(entry.key, row);
    return row;
}
function dmBuildRow(entry, prev) {
    const key = entry.key, msg = entry.msg;
    if (msg && msg.system) return dmBuildSystemRow(entry);
    const myUID = dmMyUid();
    const isMe = msg.sender === myUID;
    const group = dmIsGroupChat();
    const start = !dmCanGroup(prev, entry);
    const ts = dmTs(msg);

    const row = dmEl('div', 'dc-msg' + (isMe ? ' is-me' : '') + (start ? ' is-start' : ' is-cont') + (msg.isDeleted ? ' is-deleted' : '') + (msg.replyTo && !msg.isDeleted ? ' has-reply' : ''));
    row.dataset.key = key;

    const authorUid = isMe ? myUID : (group ? msg.sender : (currentChatPartner ? currentChatPartner.uid : msg.sender));
    if (start) {
        const pfp = isMe ? (localStorage.getItem('mbw_profile_pic') || MP_DEFAULT_PFP) : group ? window.resolveChatInfo(msg.sender, { name: msg.senderName, pfp: msg.senderPfp }).pfp : (currentChatPartner ? currentChatPartner.pfp : MP_DEFAULT_PFP);
        row.appendChild(dmAvatar(pfp, 'dc-avatar-md dc-msg-avatar'));
    } else {
        row.appendChild(dmEl('span', 'dc-msg-hovertime', dmTime(ts)));
    }

    const body = dmEl('div', 'dc-msg-body');
    if (msg.replyTo && !msg.isDeleted) body.appendChild(dmBuildReplyRef(msg.replyTo));

    if (start) {
        const head = dmEl('div', 'dc-msg-head');
        const author = dmEl('span', 'dc-msg-author', isMe ? (localStorage.getItem('mbw_username') || msg.senderName || 'Player') : group ? (msg.senderName || '?') : (currentChatPartner ? currentChatPartner.name : (msg.senderName || '?')));
        author.style.color = dmNameColor(authorUid);
        head.appendChild(author);
        const time = dmEl('span', 'dc-msg-time', dmTime(ts));   // solo la hora: el día ya lo dice el separador ("Hoy", "Ayer"...)
        time.title = new Date(ts).toLocaleString(dmLocale());
        head.appendChild(time);
        body.appendChild(head);
    }

    const text = dmEl('div', 'dc-msg-text');
    text.id = 'msg-text-' + key;
    if (msg.isDeleted) {
        text.textContent = '🚫 ' + dmT('dm_deleted', 'Este mensaje fue eliminado');
    } else {
        dmFillText(text, msg.text);
        if (msg.isEdited) text.appendChild(dmEl('span', 'dc-edited', '(' + dmT('dm_edited', 'editado') + ')'));
    }
    body.appendChild(text);

    const reactions = dmBuildReactions(key, msg);
    if (reactions) body.appendChild(reactions);
    // 📌 fijado · 🧵 hilo
    if (msg.pinned && !msg.isDeleted) { const pm = dmEl('span', 'dc-pin-mark', '📌'); pm.title = dmT('dm_pinned_by', 'Pinned') + (msg.pinnedBy ? ' · ' + msg.pinnedBy : ''); (body.querySelector('.dc-msg-head') || body).appendChild(pm); }
    if (msg.thread && typeof msg.thread === 'object') {
        const n = Number(msg.thread.count) || 0;
        const chip = dmEl('button', 'dc-thread-chip', '🧵 ' + String(msg.thread.name || 'Thread') + ' · ' + n + ' ' + (n === 1 ? dmT('dm_thread_msg1', 'message') : dmT('dm_thread_msgs', 'messages')));
        chip.type = 'button';
        chip.addEventListener('click', (ev) => { ev.stopPropagation(); if (window.mbwThreadOpen) window.mbwThreadOpen(currentChatId, key); });
        body.appendChild(chip);
    }

    row.appendChild(body);
    row.appendChild(dmBuildToolbar(key, isMe));

    row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        window.showChatContextMenu(e.clientX, e.clientY, key, dmCur(key), isMe);
    });

    dmState.rows.set(key, row);
    return row;
}

function dmBuildDayDivider(ts) {
    const d = dmEl('div', 'dc-day-divider');
    d.appendChild(dmEl('span', null, dmDayLabel(ts)));
    return d;
}
function dmBuildNewDivider() {
    const d = dmEl('div', 'dc-new-divider');
    d.appendChild(dmEl('span', 'dc-new-pill', dmT('dm_new', 'Nuevos')));
    return d;
}

// Parte de arriba de la conversación: "cargar anteriores" o la bienvenida
function dmBuildTop() {
    const p = currentChatPartner || { name: '?', pfp: MP_DEFAULT_PFP };
    if (dmState.hasMore) {
        const btn = dmEl('button', 'dc-load-older', dmT('dm_load_older', 'Cargar mensajes anteriores'));
        btn.type = 'button';
        btn.id = 'dm-load-older';
        btn.addEventListener('click', dmLoadOlder);
        return btn;
    }
    const w = dmEl('div', 'dc-welcome');
    w.appendChild(dmAvatar(p.pfp, 'dc-avatar-lg'));
    w.appendChild(dmEl('h3', 'dc-welcome-title', p.name));
    if (dmIsGroupChat()) { w.appendChild(dmEl('p', 'dc-welcome-sub', dmT('dm_group_welcome', 'This is the start of the group of this world. Everyone who joins the world is added here.'))); return w; }
    const sub = dmEl('p', 'dc-welcome-sub', dmT('dm_welcome', 'Este es el comienzo de tu historial de mensajes directos con '));
    sub.appendChild(dmEl('strong', null, p.name));
    sub.appendChild(document.createTextNode('.'));
    w.appendChild(sub);
    return w;
}

// ------------------------------------------
// Pintar la conversación
// ------------------------------------------
let dmLastScrollTop = 0;
function dmRenderAll() {
    const box = $dm('full-dm-messages');
    if (!box) return;
    dmLastScrollTop = 0;
    box.textContent = '';
    dmState.rows.clear();
    box.appendChild(dmBuildTop());

    let prev = null, lastDay = '';
    dmState.msgs.forEach(entry => {
        const ts = dmTs(entry.msg);
        const day = dmDayKey(ts);
        if (day !== lastDay) { box.appendChild(dmBuildDayDivider(ts)); lastDay = day; prev = null; }
        if (entry.key === dmState.firstUnreadKey) { box.appendChild(dmBuildNewDivider()); prev = null; }
        box.appendChild(dmBuildRow(entry, prev));
        prev = entry;
    });
    dmUpdateSeen();
}

// Agrega un mensaje nuevo al final (sin volver a pintar todo)
function dmAppendEntry(entry) {
    const box = $dm('full-dm-messages');
    if (!box) return;
    const idx = dmState.msgs.length - 1;               // el nuevo ya está en msgs
    const prev = idx > 0 ? dmState.msgs[idx - 1] : null;
    const ts = dmTs(entry.msg);
    let usePrev = prev;
    if (!prev || dmDayKey(dmTs(prev.msg)) !== dmDayKey(ts)) {
        box.appendChild(dmBuildDayDivider(ts));
        usePrev = null;
    }
    box.appendChild(dmBuildRow(entry, usePrev));
    dmUpdateSeen();
}

// Cambió un mensaje (editado, borrado, reacción, visto): se vuelve a pintar solo esa fila
function dmApplyChange(key, msg) {
    dmState.byKey.set(key, msg);
    dmPinsNote(key, msg);
    const idx = dmState.msgs.findIndex(e => e.key === key);
    if (idx < 0) return;
    dmState.msgs[idx].msg = msg;
    const old = dmState.rows.get(key);
    if (!old || !old.isConnected) return;
    const box = $dm('full-dm-messages');
    const wasNear = dmNearBottom(60);
    const prev = idx > 0 ? dmState.msgs[idx - 1] : null;
    const sameDay = prev && dmDayKey(dmTs(prev.msg)) === dmDayKey(dmTs(msg));
    // (igual que en dmRenderAll: después de un separador de día o de la línea "NUEVOS" se abre un grupo nuevo)
    const fresh = dmBuildRow(dmState.msgs[idx], (sameDay && key !== dmState.firstUnreadKey) ? prev : null);
    old.replaceWith(fresh);
    dmUpdateSeen();
    if (box && wasNear) dmScrollBottom();
}

function dmJumpTo(key) {
    const row = dmState.rows.get(key);
    if (!row || !row.isConnected) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.remove('dc-flash');
    void row.offsetWidth;
    row.classList.add('dc-flash');
    setTimeout(() => row.classList.remove('dc-flash'), 1900);
}

// "Visto" / "Enviado": solo bajo MI último mensaje (como en Instagram o Messenger)
function dmUpdateSeen() {
    const box = $dm('full-dm-messages');
    if (!box) return;
    const old = box.querySelector('.dc-seen');
    if (old) old.remove();
    const myUID = dmMyUid();
    let last = null;
    for (let i = dmState.msgs.length - 1; i >= 0; i--) {
        const e = dmState.msgs[i];
        if (e.msg.sender === myUID && !e.msg.isDeleted) { last = e; break; }
    }
    if (dmIsGroupChat()) {                               // 👥 en un grupo: las fotitos de quién vio hasta dónde
        if (window.mbwGroupSeenPaint) window.mbwGroupSeenPaint(box, dmState.msgs.map(e => e.key), k => dmState.rows.get(k), dmState.reads, () => 'after');
        return;
    }
    if (!last) return;
    const row = dmState.rows.get(last.key);
    if (!row || !row.isConnected) return;
    const read = last.msg.status === 'read';
    const el = dmEl('div', 'dc-seen' + (read ? ' is-read' : ''));
    const ticks = dmEl('span', 'dc-seen-ticks');
    ticks.innerHTML = window.mbwTicksSVG(read);
    el.setAttribute('data-no-icons', '');
    el.appendChild(ticks);
    let label = read ? dmT('dm_seen', 'Visto') : dmT('dm_sent', 'Enviado');
    if (read && Number(last.msg.readAt) > 0) label += ' · ' + dmTime(Number(last.msg.readAt));
    el.appendChild(dmEl('span', null, label));
    const body = row.querySelector('.dc-msg-body');
    if (body) body.appendChild(el);
}

// ------------------------------------------
// Scroll y botón "mensajes nuevos"
// ------------------------------------------
function dmNearBottom(px) {
    const box = $dm('full-dm-messages');
    if (!box) return true;
    return box.scrollHeight - box.scrollTop - box.clientHeight < (px || 60);
}
function dmScrollBottom() {
    const box = $dm('full-dm-messages');
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    // las imágenes (emotes, fotos) pueden terminar de cargar después: lo repetimos al siguiente cuadro
    requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
}
function dmUpdatePill() {
    const pill = $dm('chat-scroll-bottom-btn');
    const box = $dm('full-dm-messages');
    if (!pill || !box) return;
    const far = box.scrollHeight - box.scrollTop - box.clientHeight;
    if (far < 80) { dmState.newWhileAway = 0; pill.style.display = 'none'; return; }
    if (dmState.newWhileAway > 0) {
        const n = dmState.newWhileAway;
        pill.textContent = '↓ ' + (n === 1 ? dmT('dm_new_one', '1 mensaje nuevo') : dmT('dm_new_many', '{n} mensajes nuevos').replace('{n}', n));
        pill.style.display = 'block';
    } else if (far > DM_FAR_FROM_BOTTOM) {
        pill.textContent = '↓ ' + dmT('dm_jump', 'Ir a los mensajes recientes');
        pill.style.display = 'block';
    } else {
        pill.style.display = 'none';
    }
}

// ------------------------------------------
// Leer mensajes: "Visto" y contador de la lista
// ------------------------------------------
function dmViewActive() {
    const a = $dm('full-chat-active');
    return !!(a && a.offsetWidth > 0 && document.visibilityState === 'visible');
}
window.dmMarkRead = function(forceUnreadReset) {
    if (!dmState.chatId || !currentChatPartner || !dmViewActive()) return;
    const myUID = dmMyUid();
    if (!myUID) return;
    const updates = {};
    let n = 0;
    dmState.msgs.forEach(e => {
        if (e.msg.sender !== myUID && e.msg.status !== 'read' && !dmIsGroupChat()) {
            updates[e.key + '/status'] = 'read';
            updates[e.key + '/readAt'] = firebase.database.ServerValue.TIMESTAMP;
            n++;
        }
    });
    if (n > 0) database.ref('private_chats/' + dmState.chatId).update(updates).catch(() => {});
    if (dmIsGroupChat() && dmState.msgs.length && window.mbwGroupReadMark) window.mbwGroupReadMark(dmState.chatId, dmState.msgs[dmState.msgs.length - 1].key);   // 👀
    if (n > 0 || forceUnreadReset) {
        // El contador de la lista solo se toca si el registro ya existe (así no se crean registros vacíos)
        const ref = database.ref('user_chats/' + myUID + '/' + currentChatPartner.uid);
        ref.once('value').then(s => { if (s.exists() && s.val().unreadCount) ref.update({ unreadCount: 0 }); });
    }
};

// ------------------------------------------
// Carga de mensajes (solo los últimos, y más al subir)
// ------------------------------------------
function dmSnapToArray(snap) {
    const arr = [];
    snap.forEach(c => { if (!(dmState.clearedKey && c.key <= dmState.clearedKey)) arr.push({ key: c.key, msg: c.val() || {} }); });   // (🗑 lo de antes de borrar el chat no se ve)   // (sin "return": si no, forEach se detiene)
    return arr;
}

function dmLoadInitial(token, unread) {
    const chatId = dmState.chatId;
    const n = Math.min(DM_MAX_INITIAL, Math.max(DM_INITIAL_MESSAGES, Number(unread) || 0));
    database.ref('private_chats/' + chatId).orderByKey().limitToLast(n + 1).once('value').then(snap => {
        if (token !== dmState.token) return;
        const arr = dmSnapToArray(snap);
        let hasMore = false;
        if (arr.length > n) { arr.shift(); hasMore = true; }   // el de más: solo sirve para saber que hay más atrás
        const myUID = dmMyUid();
        dmState.msgs = arr;
        dmState.byKey = new Map(arr.map(e => [e.key, e.msg]));
        dmState.hasMore = hasMore;
        const firstUnread = arr.find(e => e.msg.sender !== myUID && e.msg.status !== 'read');
        dmState.firstUnreadKey = firstUnread ? firstUnread.key : null;
        dmRenderAll();
        dmScrollBottom();
        dmAttachLive(token);
        window.dmMarkRead(true);
    }, err => {
        if (token !== dmState.token) return;
        console.error('No se pudieron cargar los mensajes:', err);
        const box = $dm('full-dm-messages');
        if (box) { box.textContent = ''; box.appendChild(dmEl('div', 'dc-load-error', dmT('dm_load_error', 'No se pudieron cargar los mensajes.'))); }
    });
}

function dmLoadOlder() {
    if (!dmState.chatId || dmState.loadingOlder || !dmState.hasMore || !dmState.msgs.length) return;
    const token = dmState.token;
    dmState.loadingOlder = true;
    const btn = $dm('dm-load-older');
    if (btn) { btn.disabled = true; btn.textContent = dmT('dm_loading', 'Cargando…'); }
    const oldestKey = dmState.msgs[0].key;
    // endAt(oldestKey) incluye al más viejo que ya tenemos (último de la lista) -> lo quitamos
    database.ref('private_chats/' + dmState.chatId).orderByKey().endAt(oldestKey).limitToLast(DM_OLDER_PAGE + 2).once('value').then(snap => {
        if (token !== dmState.token) return;
        const arr = dmSnapToArray(snap);
        if (arr.length && arr[arr.length - 1].key === oldestKey) arr.pop();
        let hasMore = false;
        if (arr.length > DM_OLDER_PAGE) { arr.shift(); hasMore = true; }
        arr.forEach(e => dmState.byKey.set(e.key, e.msg));
        dmState.msgs = arr.concat(dmState.msgs);
        dmState.hasMore = hasMore;
        dmState.loadingOlder = false;
        const box = $dm('full-dm-messages');
        const prevH = box ? box.scrollHeight : 0, prevTop = box ? box.scrollTop : 0;
        dmRenderAll();
        if (box) box.scrollTop = box.scrollHeight - prevH + prevTop;   // la pantalla no "salta"
    }, err => {
        dmState.loadingOlder = false;
        console.error('No se pudieron cargar los mensajes anteriores:', err);
        const b = $dm('dm-load-older');
        if (b) { b.disabled = false; b.textContent = dmT('dm_load_older', 'Cargar mensajes anteriores'); }
    });
}

// Escucha en vivo: desde el mensaje más viejo que mostramos hacia adelante
function dmAttachLive(token) {
    const first = dmState.msgs.length ? dmState.msgs[0].key : null;
    let q = database.ref('private_chats/' + dmState.chatId).orderByKey();
    if (first) q = q.startAt(first);
    else if (dmState.clearedKey) q = q.startAt(dmState.clearedKey);
    dmState.liveQuery = q;
    dmState.onAdded = q.on('child_added', snap => dmOnAdded(token, snap));
    dmState.onChanged = q.on('child_changed', snap => dmOnChanged(token, snap));
}

function dmOnAdded(token, snap) {
    if (token !== dmState.token) return;
    const key = snap.key, msg = snap.val();
    if (!msg) return;
    if (dmState.clearedKey && key <= dmState.clearedKey) return;
    dmPinsNote(key, msg);
    if (dmState.byKey.has(key)) {   // ya lo teníamos (carga inicial): solo revisamos si cambió
        if (JSON.stringify(dmState.byKey.get(key)) !== JSON.stringify(msg)) dmApplyChange(key, msg);
        return;
    }
    const myUID = dmMyUid();
    const isMe = msg.sender === myUID;
    const wasNear = dmNearBottom(80);
    const entry = { key, msg };
    dmState.byKey.set(key, msg);
    const last = dmState.msgs[dmState.msgs.length - 1];
    if (!last || key > last.key) {
        dmState.msgs.push(entry);
        dmAppendEntry(entry);
    } else {   // llegó fuera de orden (raro): volvemos a pintar todo
        dmState.msgs.push(entry);
        dmState.msgs.sort((a, b) => (a.key < b.key ? -1 : 1));
        dmRenderAll();
    }

    if (isMe || wasNear) {
        dmScrollBottom();
        dmState.newWhileAway = 0;
    } else {
        dmState.newWhileAway++;
    }
    dmUpdatePill();

    if (!isMe) {
        if (!msg.system && dmViewActive() && !window.isChatMuted(currentChatPartner && currentChatPartner.uid) && typeof audioManager !== 'undefined') {   // (🤖 los avisos del sistema no suenan)
            if (window.mbSfx) window.mbSfx.notif('scavengerChat'); else audioManager.playTone(600, 'sine', 0.05, 0.1);
        }
        window.dmMarkRead();
    }
}
function dmOnChanged(token, snap) {
    if (token !== dmState.token) return;
    const msg = snap.val();
    if (msg) dmApplyChange(snap.key, msg);
}

// ------------------------------------------
// Apagar todo lo del chat abierto (cambiar de chat, cerrar el panel...)
// ------------------------------------------
window.closeDmListeners = function() {
    dmState.token++;
    if (dmState.liveQuery) {
        if (dmState.onAdded) dmState.liveQuery.off('child_added', dmState.onAdded);
        if (dmState.onChanged) dmState.liveQuery.off('child_changed', dmState.onChanged);
    }
    dmState.liveQuery = dmState.onAdded = dmState.onChanged = null;
    if (dmState.typingRef && dmState.typingCb) dmState.typingRef.off('value', dmState.typingCb);
    dmState.typingRef = dmState.typingCb = null;
    if (dmState.statusRef && dmState.statusCb) dmState.statusRef.off('value', dmState.statusCb);
    dmState.statusRef = dmState.statusCb = null;
    if (dmState.readsOff) { dmState.readsOff(); dmState.readsOff = null; }
    dmState.reads = null;
    dmStopTyping();
    dmState.loadingOlder = false;
    dmState.newWhileAway = 0;
    dmState.chatId = null;
    const pill = $dm('chat-scroll-bottom-btn');
    if (pill) pill.style.display = 'none';
    const ti = $dm('dm-typing-indicator');
    if (ti) ti.classList.remove('is-on');
};

// ------------------------------------------
// "Estoy escribiendo..." (lo que yo aviso)
// ------------------------------------------
function dmTypingPing() {
    if (!currentChatId) return;
    const myUID = dmMyUid();
    if (!myUID) return;
    if (dmTyping.chatId !== currentChatId) {   // cambié de chat escribiendo: aviso que dejé el anterior
        dmStopTyping();
        dmTyping.chatId = currentChatId;
        dmTyping.lastSent = 0;
    }
    if (dmIsGroupChat()) return;                          // (en un grupo no se avisa "escribiendo")
    const now = Date.now();
    if (now - dmTyping.lastSent > 2500) {     // como mucho una escritura cada 2.5 s (antes era una por tecla)
        const ref = database.ref('typing_status/' + dmTyping.chatId + '/' + myUID);
        ref.set(true);
        if (dmTyping.armedFor !== dmTyping.chatId) { ref.onDisconnect().set(false); dmTyping.armedFor = dmTyping.chatId; }
        dmTyping.lastSent = now;
    }
    clearTimeout(dmTyping.timer);
    dmTyping.timer = setTimeout(dmStopTyping, 3000);
}
function dmStopTyping() {
    clearTimeout(dmTyping.timer);
    const myUID = dmMyUid();
    if (dmTyping.chatId && dmTyping.lastSent && myUID) {
        database.ref('typing_status/' + dmTyping.chatId + '/' + myUID).set(false);
    }
    dmTyping.lastSent = 0;
}
// sendPrivateMessage (multiplayer.js) llama a esto después de enviar
window.dmOnMessageSent = function() {
    clearTimeout(dmTyping.timer);
    dmTyping.lastSent = 0;
    const input = $dm('full-dm-input');
    if (input) dmAutoResize(input);
    dmUpdateSendBtn();
    dmScrollBottom();
};

// ------------------------------------------
// Responder y editar (barras sobre la caja de escribir)
// ------------------------------------------
function dmSyncComposerBars() {
    const composer = $dm('dc-composer');
    const reply = $dm('full-chat-reply-preview');
    const edit = $dm('dm-edit-bar');
    const has = (reply && !reply.hidden) || (edit && !edit.hidden);
    if (composer) composer.classList.toggle('has-bar', !!has);
}
window.setReply = function(msgId, senderName, text) {
    if (window.editingMsgKey) window.cancelEdit();
    replyingTo = { msgId: msgId, senderName: senderName, text: String(text || '').slice(0, 200) };
    const bar = $dm('full-chat-reply-preview');
    if (bar) {
        bar.textContent = '';
        const t = dmEl('div', 'dc-bar-text');
        t.appendChild(document.createTextNode(dmT('dm_replying_to', 'Respondiendo a') + ' '));
        t.appendChild(dmEl('strong', null, senderName || '?'));
        bar.appendChild(t);
        const x = dmEl('button', 'dc-bar-close');
        x.type = 'button';
        x.title = dmT('dm_cancel', 'Cancelar');
        dmIcon(x, DM_ICONS.close);
        x.addEventListener('click', () => window.cancelReply());
        bar.appendChild(x);
        bar.hidden = false;
    }
    dmSyncComposerBars();
    const input = $dm('full-dm-input');
    if (input) input.focus();
};
window.cancelReply = function() {
    replyingTo = null;
    const bar = $dm('full-chat-reply-preview');
    if (bar) { bar.hidden = true; bar.textContent = ''; }
    dmSyncComposerBars();
};
window.startEditMessage = function(key, msg) {
    if (!msg || msg.isDeleted) return;
    if (replyingTo) window.cancelReply();
    const input = $dm('full-dm-input');
    if (!input) return;
    window.editingMsgKey = key;
    window.editingMsgChatId = currentChatId;   // para no arrastrar la edición a otro chat
    input.value = msg.text || '';
    dmAutoResize(input);
    dmUpdateSendBtn();
    const bar = $dm('dm-edit-bar');
    if (bar) {
        bar.textContent = '';
        const t = dmEl('div', 'dc-bar-text');
        t.appendChild(dmEl('strong', null, dmT('dm_editing', 'Editando mensaje')));
        t.appendChild(dmEl('span', 'dc-bar-quote', dmT('dm_esc_cancel', 'Esc para cancelar')));
        bar.appendChild(t);
        const x = dmEl('button', 'dc-bar-close');
        x.type = 'button';
        x.title = dmT('dm_cancel', 'Cancelar');
        dmIcon(x, DM_ICONS.close);
        x.addEventListener('click', () => window.cancelEdit());
        bar.appendChild(x);
        bar.hidden = false;
    }
    dmSyncComposerBars();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
};
// Termina el modo edición sin tocar el texto (lo llama sendPrivateMessage al guardar)
window.dmEditFinished = function() {
    const bar = $dm('dm-edit-bar');
    if (bar) { bar.hidden = true; bar.textContent = ''; }
    dmSyncComposerBars();
};
// Cancela la edición y limpia la caja
window.cancelEdit = function() {
    window.editingMsgKey = null;
    window.editingMsgChatId = null;
    const input = $dm('full-dm-input');
    if (input) { input.value = ''; dmAutoResize(input); dmUpdateSendBtn(); }
    window.dmEditFinished();
};
// Al cambiar de chat no arrastramos una edición ni una respuesta a medias
function resetChatComposer() {
    if (window.editingMsgKey) window.cancelEdit();
    if (replyingTo) window.cancelReply();
}

// Si lo que cambió fue el ÚLTIMO mensaje, la lista de chats también debe mostrar el texto nuevo
window.dmSyncLastMsg = function(key, text) {
    const last = dmState.msgs[dmState.msgs.length - 1];
    if (!last || last.key !== key || !currentChatPartner) return;
    const me = dmMyUid(), other = currentChatPartner.uid;
    [['user_chats/' + me + '/' + other], ['user_chats/' + other + '/' + me]].forEach(p => {
        const ref = database.ref(p[0]);
        ref.once('value').then(s => { if (s.exists()) ref.update({ lastMsg: text }); }).catch(() => {});
    });
};

// Pone o quita UNA reacción mía (las demás mías no se tocan). Devuelve una promesa: 'added', 'removed' o null (no se pudo).
window.toggleReaction = function(msgKey, emoji, chatId) {
    const myUID = dmMyUid();
    const cid = chatId || currentChatId;
    if (!cid || !myUID || !msgKey || !dmReactionValid(emoji)) return Promise.resolve(null);
    const ref = database.ref('private_chats/' + cid + '/' + msgKey + '/reactions/' + myUID);
    return ref.once('value').then(snap => {
        const raw = snap.val();
        const mine = dmUserReactions(raw);
        const adding = !mine[emoji];
        const stamp = (firebase.database.ServerValue && firebase.database.ServerValue.TIMESTAMP) || Date.now();
        let done;
        if (typeof raw === 'string') {   // formato viejo (una sola): se pasa al nuevo de una vez, sin perder la que ya tenía
            if (adding) mine[emoji] = stamp; else delete mine[emoji];
            done = Object.keys(mine).length ? ref.set(mine) : ref.remove();
        } else {
            done = adding ? ref.child(emoji).set(stamp) : ref.child(emoji).remove();
        }
        return Promise.resolve(done).then(() => (adding ? 'added' : 'removed'));
    }).catch(err => { console.error('No se pudo cambiar la reacción:', err); return null; });
};

// ------------------------------------------
// Menús flotantes (clic derecho, "⋯", cabecera)
// ------------------------------------------
function dmGetMenu() {
    let menu = $dm('chat-context-menu');
    if (!menu) {
        menu = document.createElement('div');
        menu.id = 'chat-context-menu';
        menu.className = 'dc-menu';
        document.body.appendChild(menu);
        document.addEventListener('mousedown', (e) => { if (!menu.contains(e.target)) menu.style.display = 'none'; }, true);   // (captura: el mini chat frena los clics, así que se escucha antes)
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.style.display = 'none'; });
        window.addEventListener('resize', () => { menu.style.display = 'none'; });
    }
    return menu;
}
function dmOpenMenu(x, y, build, cls, aboveY) {
    const menu = dmGetMenu();
    menu.textContent = '';
    menu.className = 'dc-menu' + (cls ? ' ' + cls : '');
    build(menu);
    menu.style.display = 'flex';
    menu.style.left = '0px';
    menu.style.top = '0px';
    const r = menu.getBoundingClientRect();
    // si abajo no cabe y se dio dónde empieza el botón (aboveY), se abre ARRIBA del botón
    if (typeof aboveY === 'number' && y + r.height > window.innerHeight - 8 && aboveY - r.height - 4 >= 8) y = aboveY - r.height - 4;
    menu.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
}
// (dmOpenMenu y dmMenuItem son funciones globales: el mini chat las usa como window.dmOpenMenu / window.dmMenuItem)
function dmMenuItem(menu, label, svg, fn, danger) {
    const it = dmEl('div', 'dc-menu-item' + (danger ? ' danger' : ''));
    it.appendChild(dmEl('span', null, label));
    if (svg) { const i = document.createElement('span'); i.innerHTML = svg; it.appendChild(i.firstChild); }
    it.addEventListener('click', () => { menu.style.display = 'none'; fn(); });
    menu.appendChild(it);
    return it;
}
// Qué reacciones tengo puestas en un mensaje y cómo cambiar una. Para el chat grande sale de dmState; el mini chat da las suyas.
function dmFullReactCtx(key) {
    return {
        mine: () => dmUserReactions(((dmCur(key) || {}).reactions || {})[dmMyUid()]),
        toggle: (emoji) => window.toggleReaction(key, emoji)
    };
}
// Un botón de reacción (emoji o emote) que se marca (.on) si ya la puse. Con keepOpen el cuadro no se cierra al elegir,
// para poder poner varias seguidas; si no, se cierra y se cambia esa reacción.
function dmReactButton(menu, emoji, mineNow, keepOpen, ctx, cls) {
    const b = dmEl('button', (cls || 'dc-menu-react-btn') + (mineNow[emoji] ? ' on' : ''));
    b.type = 'button';
    b.dataset.emoji = emoji;
    const g = dmReactionGlyph(emoji, 'dc-react-glyph');
    if (g.firstChild && g.firstChild.tagName === 'IMG') { b.appendChild(g.firstChild); b.title = emoji; }
    else b.textContent = emoji;
    b.setAttribute('aria-pressed', mineNow[emoji] ? 'true' : 'false');
    b.addEventListener('click', () => {
        if (!keepOpen) { menu.style.display = 'none'; ctx.toggle(emoji); return; }
        b.disabled = true;   // (evita dos clics seguidos sobre el mismo emoji antes de que termine de guardarse)
        Promise.resolve(ctx.toggle(emoji)).then(res => {
            b.disabled = false;
            if (res) {
                mineNow[emoji] = res === 'added' ? 1 : 0;
                menu.querySelectorAll('[data-emoji]').forEach(x => { if (x.dataset.emoji === emoji) { x.classList.toggle('on', res === 'added'); x.setAttribute('aria-pressed', res === 'added' ? 'true' : 'false'); } });
            }
        });
    });
    return b;
}
// Fila de emojis rápidos + emotes propios. Las que YA puse están marcadas (.on). Con keepOpen el cuadro no se cierra
// al elegir, para poder poner varias seguidas. Sin keepOpen (menú de clic derecho) lleva al final un "+" que abre el selector completo.
function dmAddReactStrip(menu, key, keepOpen, ctx) {
    ctx = ctx || dmFullReactCtx(key);
    const strip = dmEl('div', 'dc-menu-react' + (keepOpen ? ' solo' : ''));
    const mineNow = ctx.mine();
    DM_QUICK_REACTIONS.concat(dmEmoteCodes()).forEach(emoji => strip.appendChild(dmReactButton(menu, emoji, mineNow, keepOpen, ctx)));
    if (!keepOpen) {
        const more = dmEl('button', 'dc-menu-react-more', '+');
        more.type = 'button';
        more.title = dmT('dm_more_reactions', 'Más reacciones');
        more.addEventListener('click', () => { const r = more.getBoundingClientRect(); window.dmOpenReactPicker({ left: r.left, bottom: r.bottom, top: r.top }, ctx); });
        strip.appendChild(more);
    }
    menu.appendChild(strip);
}
// Cuadro de emojis completo: emotes propios y todas las categorías. onPick(emoji) se llama al tocar uno;
// isOn(emoji) marca los que ya están puestos. El cuadro se queda abierto (se cierra con Esc o clic afuera).
function dmBuildEmojiGrid(menu, opts) {
    const tabs = dmEl('div', 'dc-emoji-tabs');
    const content = dmEl('div', 'dc-emoji-content dc-picker-content');
    const cats = [{ id: 'custom', icon: '⭐', name: dmT('dm_emotes', 'Emotes'), items: dmEmoteCodes() }].concat(window.emojiCategories || []);
    const show = (cat, tabEl) => {
        tabs.querySelectorAll('.dc-emoji-tab').forEach(t => t.classList.remove('active'));
        if (tabEl) tabEl.classList.add('active');
        content.textContent = '';
        content.appendChild(dmEl('div', 'dc-emoji-title', cat.name));
        const grid = dmEl('div', 'dc-emoji-grid');
        (cat.items || []).forEach(emj => grid.appendChild(opts.button(emj)));
        content.appendChild(grid);
        content.scrollTop = 0;
    };
    let first = null;
    cats.forEach(cat => {
        if (!cat.items || !cat.items.length) return;
        const t = dmEl('button', 'dc-emoji-tab', cat.icon);
        t.type = 'button';
        t.title = cat.name;
        t.addEventListener('click', () => show(cat, t));
        tabs.appendChild(t);
        if (!first) first = [cat, t];   // se abre en la pestaña de emotes (⭐), que es la primera
    });
    menu.appendChild(tabs);
    menu.appendChild(content);
    if (first) show(first[0], first[1]);
}
// Selector de reacciones: rápidas + emotes arriba, y debajo todas las categorías. Se queda abierto: así se ponen VARIAS.
// anchor = el botón (o un rectángulo { left, top, bottom }); ctx = { mine(), toggle(emoji) }.
window.dmOpenReactPicker = function(anchor, ctx) {
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : (anchor || { left: 100, top: 100, bottom: 100 });
    dmOpenMenu(r.left, r.bottom + 4, (menu) => {
        dmAddReactStrip(menu, null, true, ctx);
        const mineNow = ctx.mine();
        dmBuildEmojiGrid(menu, { button: (emj) => dmReactButton(menu, emj, mineNow, true, ctx, 'dc-emoji-item') });
    }, 'dc-picker', r.top);
};
// Selector para ESCRIBIR emojis (la caja de texto del mini chat): toca y se agrega donde está el cursor.
window.dmOpenEmojiInsert = function(anchor, onPick) {
    const r = anchor.getBoundingClientRect();
    dmOpenMenu(r.left, r.bottom + 4, (menu) => {
        dmBuildEmojiGrid(menu, { button: (emj) => {
            const b = dmEl('button', 'dc-emoji-item');
            b.type = 'button';
            b.dataset.emoji = emj;
            const g = dmReactionGlyph(emj, 'dc-react-glyph');
            if (g.firstChild && g.firstChild.tagName === 'IMG') { b.appendChild(g.firstChild); b.title = emj; } else b.textContent = emj;
            b.addEventListener('click', () => onPick(DM_EMOTE_RE.test(emj) ? emj + ' ' : emj));
            return b;
        } });
    }, 'dc-picker', r.top);
};
function dmReactionsAllowed(msg) { return !!msg && !msg.isDeleted; }

// Clic derecho (o "⋯") sobre un mensaje. Siempre usa la versión MÁS NUEVA del mensaje.
window.showChatContextMenu = function(x, y, msgKey, msgFromCaller, isMe) {
    const msg = dmCur(msgKey) || msgFromCaller;
    if (!msg) return;
    dmOpenMenu(x, y, (menu) => {
        if (dmReactionsAllowed(msg)) {
            dmAddReactStrip(menu, msgKey);
            menu.appendChild(dmEl('div', 'dc-menu-sep'));
        }
        if (!msg.isDeleted) {
            dmMenuItem(menu, dmT('dm_reply', 'Responder'), DM_ICONS.reply, () => window.setReply(msgKey, msg.senderName, msg.text));
            if (isMe) dmMenuItem(menu, dmT('dm_edit_msg', 'Editar mensaje'), DM_ICONS.edit, () => window.startEditMessage(msgKey, dmCur(msgKey) || msg));
            dmMenuItem(menu, dmT('dm_copy', 'Copiar texto'), DM_ICONS.copy, () => {
                const text = (dmCur(msgKey) || msg).text || '';
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
            });
        }
        // 📌 fijar / quitar · 🧵 crear hilo / abrir hilo (cualquier mensaje, también en grupos)
        if (!msg.isDeleted && currentChatId && window.mbwPinToggle) {
            const pinned = !!(dmCur(msgKey) || msg).pinned;
            dmMenuItem(menu, '📌 ' + (pinned ? dmT('dm_unpin', 'Unpin message') : dmT('dm_pin', 'Pin message')), null, () => window.mbwPinToggle(currentChatId, msgKey, !pinned));
            if (!msg.system) {
                const th = (dmCur(msgKey) || msg).thread;
                dmMenuItem(menu, '🧵 ' + (th ? dmT('dm_open_thread', 'Open thread') : dmT('dm_create_thread', 'Create thread')), null, () => th ? window.mbwThreadOpen(currentChatId, msgKey) : window.mbwThreadCreate(currentChatId, msgKey, dmCur(msgKey) || msg));
            }
        }
        if (isMe && !msg.isDeleted) {
            menu.appendChild(dmEl('div', 'dc-menu-sep'));
            dmMenuItem(menu, dmT('dm_delete', 'Eliminar mensaje'), DM_ICONS.trash, () => {
                if (!currentChatId) return;
                const deletedText = '🚫 Este mensaje fue eliminado';
                database.ref('private_chats/' + currentChatId + '/' + msgKey).update({ isDeleted: true, text: deletedText })
                    .then(() => window.dmSyncLastMsg(msgKey, deletedText))
                    .catch(err => console.error('Error al borrar:', err));
            }, true);
        }
    });
};

// Menú "⋮" de la cabecera: silenciar, añadir/eliminar amigo, bloquear
window.showChatHeaderMenu = function(anchor) {
    const partner = currentChatPartner;
    if (!partner) return;
    const r = anchor.getBoundingClientRect();
    dmOpenMenu(r.right - 200, r.bottom + 6, (menu) => {
        if (window.mbwShowPinned) dmMenuItem(menu, '📌 ' + dmT('dm_pinned', 'Pinned messages'), null, () => window.mbwShowPinned(currentChatId, anchor, (k) => dmJumpTo(k)));
        if (window.mbwIsGroup && window.mbwIsGroup(partner.uid)) dmMenuItem(menu, '👥 ' + dmT('grp_info', 'Group info'), null, () => window.dmOpenGroupDetail(partner.uid));
        if (window.mbwIsGroup && window.mbwIsGroup(partner.uid) && window.mbwGroupPickPfp) dmMenuItem(menu, '🖼 ' + dmT('grp_change_pfp', 'Change group picture'), null, () => window.mbwGroupPickPfp(partner.uid));
        const muted = window.isChatMuted(partner.uid);
        dmMenuItem(menu, muted ? dmT('dm_unmute', 'Activar notificaciones') : dmT('dm_mute', 'Silenciar chat'), muted ? DM_ICONS.bell : DM_ICONS.bellOff, () => window.toggleChatMute(partner.uid));
        const archived = window.isChatArchived(partner.uid);
        dmMenuItem(menu, archived ? dmT('dm_unarchive', 'Desarchivar chat') : dmT('dm_archive', 'Archivar chat'), archived ? DM_ICONS.unarchive : DM_ICONS.archive, () => window.toggleChatArchive(partner.uid));
        dmMenuItem(menu, dmT('dm_delete_chat', 'Delete chat'), DM_ICONS.trash, () => window.dmDeleteChat(partner.uid, partner.name), true);
        if (window.mbwIsGroup && window.mbwIsGroup(partner.uid)) {                 // (un grupo: sin amigos / bloquear)
            dmMenuItem(menu, '🚪 ' + dmT('grp_leave', 'Leave group'), null, () => window.dmLeaveGroup(partner.uid, partner.name), true);
            return;
        }
        menu.appendChild(dmEl('div', 'dc-menu-sep'));
        if (misAmigosConfirmados.includes(partner.uid)) {
            dmMenuItem(menu, '❌ ' + dmT('dm_remove_friend', 'Eliminar amigo'), null, () => window.removeFriend(partner.uid, partner.name), true);
        } else {
            dmMenuItem(menu, '➕ ' + dmT('dm_add_friend', 'Añadir amigo'), null, () => window.sendFriendRequest(partner.uid, partner.name));
        }
        dmMenuItem(menu, '🚫 ' + dmT('dm_block', 'Bloquear'), null, () => window.blockUser(partner.uid, partner.name), true);
    });
};

// ------------------------------------------
// Caja de escribir: eventos, emojis
// ------------------------------------------
function dmAutoResize(input) {
    input.style.height = 'auto';
    const h = Math.min(input.scrollHeight, 200);
    input.style.height = h + 'px';
    input.style.overflowY = input.scrollHeight > 200 ? 'auto' : 'hidden';
}
function dmUpdateSendBtn() {
    const btn = $dm('btn-dm-send');
    const input = $dm('full-dm-input');
    if (btn && input) btn.classList.toggle('is-ready', input.value.trim() !== '');
}
function dmInsertAtCursor(input, text) {
    const s = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
    const e = typeof input.selectionEnd === 'number' ? input.selectionEnd : s;
    input.value = input.value.slice(0, s) + text + input.value.slice(e);
    const pos = s + text.length;
    input.focus();
    input.setSelectionRange(pos, pos);
    input.dispatchEvent(new Event('input'));   // así se ajusta la altura y se avisa "escribiendo"
}

function dmBuildEmojiPanel(wrap, input) {
    const panel = dmEl('div', 'dc-emoji-panel');
    panel.id = 'dm-emoji-panel';
    const tabs = dmEl('div', 'dc-emoji-tabs');
    const content = dmEl('div', 'dc-emoji-content');

    const showCategory = (catId, tabEl) => {
        tabs.querySelectorAll('.dc-emoji-tab').forEach(t => t.classList.remove('active'));
        if (tabEl) tabEl.classList.add('active');
        content.textContent = '';
        const grid = dmEl('div', 'dc-emoji-grid');
        if (catId === 'custom') {
            content.appendChild(dmEl('div', 'dc-emoji-title', 'Custom Emotes'));
            Object.keys(window.customEmotes || {}).forEach(name => {
                const b = dmEl('button', 'dc-emoji-item');
                b.type = 'button';
                b.title = ':' + name + ':';
                const img = document.createElement('img');
                img.src = window.customEmotes[name];
                img.alt = name;
                b.appendChild(img);
                b.addEventListener('click', () => { dmInsertAtCursor(input, ':' + name + ': '); panel.classList.remove('is-open'); });
                grid.appendChild(b);
            });
        } else {
            const cat = (window.emojiCategories || []).find(c => c.id === catId);
            if (!cat) return;
            content.appendChild(dmEl('div', 'dc-emoji-title', cat.name));
            cat.items.forEach(emj => {
                const b = dmEl('button', 'dc-emoji-item', emj);
                b.type = 'button';
                b.addEventListener('click', () => dmInsertAtCursor(input, emj));
                grid.appendChild(b);
            });
        }
        content.appendChild(grid);
        content.scrollTop = 0;
    };

    const addTab = (icon, title, catId) => {
        const t = dmEl('button', 'dc-emoji-tab', icon);
        t.type = 'button';
        t.title = title;
        t.addEventListener('click', () => showCategory(catId, t));
        tabs.appendChild(t);
        return t;
    };
    addTab('⭐', 'Custom Emotes', 'custom');
    let firstTab = null;
    (window.emojiCategories || []).forEach((cat, i) => { const t = addTab(cat.icon, cat.name, cat.id); if (i === 0) firstTab = t; });

    panel.appendChild(tabs);
    panel.appendChild(content);
    wrap.appendChild(panel);
    showCategory('custom', tabs.firstChild);   // abre en la pestaña de emotes
    return panel;
}
function dmToggleEmojiPanel() {
    const input = $dm('full-dm-input');
    if (!input) return;
    const wrap = input.closest('.dc-input-wrap');
    if (!wrap) return;
    let panel = $dm('dm-emoji-panel');
    if (!panel) panel = dmBuildEmojiPanel(wrap, input);
    panel.classList.toggle('is-open');
}


// ------------------------------------------
// Sugerencias de emotes al escribir ":" (chat grande y mini chat)
// ------------------------------------------
// Al escribir ":" y unas letras aparece una lista con los emotes que coinciden. Flechas ↑↓ para elegir, Enter/Tab para poner, Esc cierra.
window.dmAttachEmoteSuggest = function(input) {
    if (!input || input.dataset.dcSuggest === '1') return;
    input.dataset.dcSuggest = '1';
    const box = dmEl('div', 'dc-emote-suggest');
    box.style.display = 'none';
    box.setAttribute('role', 'listbox');
    document.body.appendChild(box);
    let items = [], sel = 0, range = null;
    const close = () => { box.style.display = 'none'; items = []; range = null; };
    const pick = (i) => {
        if (!range || !items[i]) return;
        const code = ':' + items[i] + ': ';
        const v = input.value;
        input.value = v.slice(0, range[0]) + code + v.slice(range[1]);
        const pos = range[0] + code.length;
        close();
        input.focus();
        try { input.setSelectionRange(pos, pos); } catch (e) { /* nada */ }
        input.dispatchEvent(new Event('input'));
    };
    const paint = () => {
        box.textContent = '';
        items.forEach((n, i) => {
            const row = dmEl('div', 'dc-emote-suggest-item' + (i === sel ? ' on' : ''));
            row.setAttribute('role', 'option');
            const img = document.createElement('img');
            img.src = (window.customEmotes || {})[n];
            img.alt = '';
            row.appendChild(img);
            row.appendChild(dmEl('span', null, ':' + n + ':'));
            row.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); pick(i); });
            box.appendChild(row);
        });
        box.style.display = items.length ? 'flex' : 'none';
        if (!items.length) return;
        const r = input.getBoundingClientRect();
        box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - box.offsetWidth - 8)) + 'px';
        box.style.top = Math.max(8, r.top - box.offsetHeight - 6) + 'px';
    };
    const update = () => {
        const pos = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
        const m = /(^|\s):([a-zA-Z0-9_]{0,32})$/.exec(input.value.slice(0, pos));
        if (!m) { close(); return; }
        const q = m[2].toLowerCase();
        const names = Object.keys(window.customEmotes || {}).filter(n => /^[a-zA-Z0-9_]{1,32}$/.test(n) && n.toLowerCase().indexOf(q) >= 0)
            .sort((a, b) => (a.toLowerCase().indexOf(q) === 0 ? 0 : 1) - (b.toLowerCase().indexOf(q) === 0 ? 0 : 1) || a.localeCompare(b)).slice(0, 6);
        if (!names.length) { close(); return; }
        range = [pos - m[2].length - 1, pos];
        items = names;
        if (sel >= items.length) sel = 0;
        paint();
    };
    input.addEventListener('input', update);
    input.addEventListener('click', update);
    input.addEventListener('blur', () => setTimeout(close, 120));
    // en captura y ANTES que los demás: si la lista está abierta, Enter/Tab/flechas/Esc son para ella
    input.addEventListener('keydown', (e) => {
        if (box.style.display === 'none' || !items.length) return;
        if (e.key === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); sel = (sel + 1) % items.length; paint(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); sel = (sel - 1 + items.length) % items.length; paint(); }
        else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); pick(sel); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    }, true);
};

function initDmComposer() {
    const input = $dm('full-dm-input');
    if (!input || input.dataset.dcBound === '1') return;
    input.dataset.dcBound = '1';
    window.dmAttachEmoteSuggest(input);

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            sendPrivateMessage();
            return;
        }
        if (e.key === 'Escape') {
            const panel = $dm('dm-emoji-panel');
            if (panel && panel.classList.contains('is-open')) { panel.classList.remove('is-open'); return; }
            if (window.editingMsgKey) { e.preventDefault(); window.cancelEdit(); return; }
            if (replyingTo) { e.preventDefault(); window.cancelReply(); return; }
        }
        // Flecha arriba con la caja vacía = editar mi último mensaje (como en Discord)
        if (e.key === 'ArrowUp' && input.value === '' && !window.editingMsgKey) {
            const myUID = dmMyUid();
            for (let i = dmState.msgs.length - 1; i >= 0; i--) {
                const m = dmState.msgs[i];
                if (m.msg.sender === myUID && !m.msg.isDeleted) { e.preventDefault(); window.startEditMessage(m.key, m.msg); break; }
            }
        }
    });
    input.addEventListener('input', () => {
        dmAutoResize(input);
        dmUpdateSendBtn();
        if (input.value.trim() === '') dmStopTyping(); else dmTypingPing();
    });

    const emojiBtn = $dm('btn-dm-emoji');
    if (emojiBtn) { dmIcon(emojiBtn, DM_ICONS.emoji); emojiBtn.addEventListener('click', (e) => { e.stopPropagation(); dmToggleEmojiPanel(); }); }

    // El panel de emojis se cierra al hacer clic en cualquier otro lado
    document.addEventListener('mousedown', (e) => {
        const panel = $dm('dm-emoji-panel');
        if (!panel || !panel.classList.contains('is-open')) return;
        if (panel.contains(e.target) || (emojiBtn && emojiBtn.contains(e.target))) return;
        panel.classList.remove('is-open');
    });

    const box = $dm('full-dm-messages');
    if (box) {
        box.addEventListener('scroll', () => {
            dmUpdatePill();
            // Solo cuando la persona SUBE y llega arriba. Los saltos automáticos hacia abajo
            // (abrir el chat, mensaje nuevo, anclar tras cargar anteriores) no cuentan.
            const goingUp = box.scrollTop < dmLastScrollTop;
            dmLastScrollTop = box.scrollTop;
            if (goingUp && box.scrollTop < 120) dmLoadOlder();
        });
        // Con pocos mensajes (por ejemplo solo 6) la pantalla no tiene scroll: la rueda hacia arriba también pide más
        box.addEventListener('wheel', (e) => { if (e.deltaY < 0 && box.scrollTop <= 0) dmLoadOlder(); }, { passive: true });
    }
    const pill = $dm('chat-scroll-bottom-btn');
    if (pill) pill.addEventListener('click', () => { dmState.newWhileAway = 0; dmScrollBottom(); pill.style.display = 'none'; });

    const muteBtn = $dm('dm-mute-btn');
    if (muteBtn) muteBtn.addEventListener('click', () => { if (currentChatPartner) window.toggleChatMute(currentChatPartner.uid); });
    const menuBtn = $dm('chat-header-menu-btn');
    if (menuBtn) { dmIcon(menuBtn, DM_ICONS.kebab); menuBtn.addEventListener('click', (e) => { e.stopPropagation(); window.showChatHeaderMenu(menuBtn); }); }
    const sendBtn = $dm('btn-dm-send');
    if (sendBtn) { dmIcon(sendBtn, DM_ICONS.send); sendBtn.addEventListener('click', () => sendPrivateMessage()); }
    dmUpdateMuteButton();

    const search = $dm('dc-chat-search');
    if (search) search.addEventListener('input', () => dmPaintChatList($dm('full-chat-list-container')));

    // Al volver a la pestaña o a la ventana, marcamos como leído lo que llegó mientras no mirabas
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') window.dmMarkRead(); });
    window.addEventListener('focus', () => window.dmMarkRead());
}

// ------------------------------------------
// Lista de chats (barra izquierda)
// ------------------------------------------
function dmUpdateUserPanel() {
    const pfp = $dm('dc-me-pfp'), nm = $dm('dc-me-name');
    if (pfp) { pfp.onerror = () => { pfp.onerror = null; pfp.src = MP_DEFAULT_PFP; }; pfp.src = dmSafePfp(localStorage.getItem('mbw_profile_pic')); }
    if (nm) nm.textContent = localStorage.getItem('mbw_username') || 'Player';
}

// Una fila de la lista de chats (la usan la lista principal y la sección "Archivados")
function dmBuildChatRow(chat, activeUid, viewingNow) {
    const isActive = activeUid === chat.uid;
    const muted = window.isChatMuted(chat.uid);
    const unread = (chat.unreadCount > 0) && !(isActive && viewingNow);
    const row = dmEl('div', 'dc-chat-item' + (isActive ? ' active' : '') + (unread ? ' unread' : '') + (muted ? ' muted' : ''));
    row.dataset.uid = chat.uid;
    row.addEventListener('click', () => window.openPrivateChat(chat.uid, chat.name, chat.pfp));
    // Clic derecho sobre un chat: archivar / silenciar sin tener que abrirlo
    row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        dmOpenMenu(e.clientX, e.clientY, (menu) => {
            const archived = window.isChatArchived(chat.uid);
            dmMenuItem(menu, archived ? dmT('dm_unarchive', 'Desarchivar chat') : dmT('dm_archive', 'Archivar chat'), archived ? DM_ICONS.unarchive : DM_ICONS.archive, () => window.toggleChatArchive(chat.uid));
            dmMenuItem(menu, muted ? dmT('dm_unmute', 'Activar notificaciones') : dmT('dm_mute', 'Silenciar chat'), muted ? DM_ICONS.bell : DM_ICONS.bellOff, () => window.toggleChatMute(chat.uid));
            menu.appendChild(dmEl('div', 'dc-menu-sep'));
            dmMenuItem(menu, dmT('dm_delete_chat', 'Delete chat'), DM_ICONS.trash, () => window.dmDeleteChat(chat.uid, chat.name), true);
        });
    });

    const av = dmEl('div', 'dc-chat-avatar');
    av.appendChild(dmAvatar(chat.pfp, 'dc-avatar-sm'));
    if (!chat.isGroup) av.appendChild(dmEl('span', 'dc-status-dot' + (chat.isOnline ? ' is-online' : '')));
    row.appendChild(av);

    const meta = dmEl('div', 'dc-chat-meta');
    meta.appendChild(dmEl('div', 'dc-chat-name', chat.name));
    meta.appendChild(dmEl('div', 'dc-chat-sub' + (chat.lastMsg ? '' : ' is-empty'), chat.lastMsg || dmT('dm_no_messages', 'Sin mensajes')));
    row.appendChild(meta);

    if (muted) { const mi = document.createElement('span'); mi.className = 'dc-mute-icon'; mi.innerHTML = DM_ICONS.bellOff; mi.firstChild.setAttribute('fill', 'currentColor'); row.appendChild(mi); }
    if (unread) row.appendChild(dmEl('div', 'dc-badge', chat.unreadCount > 99 ? '99+' : String(chat.unreadCount)));
    return row;
}

function dmPaintChatList(container) {
    if (!container) return;
    const search = $dm('dc-chat-search');
    const q = search ? search.value.trim().toLowerCase() : '';
    const shown = q ? dmChatCache.filter(c => String(c.name).toLowerCase().includes(q)) : dmChatCache;

    const keepScroll = container.scrollTop;   // al repintar la lista (p. ej. al abrir un chat) NO debe saltar hasta arriba
    container.textContent = '';
    // Los chats archivados no salen en la lista principal: van en una fila "Archivados" arriba de todo (como en WhatsApp)
    const archivedMap = window.getArchivedChats();
    const mainChats = shown.filter(c => !archivedMap[c.uid]);
    const archivedChats = shown.filter(c => archivedMap[c.uid]);

    if (shown.length === 0) {
        container.appendChild(dmEl('div', 'dc-chat-empty', q ? dmT('dm_no_results', 'Sin resultados.') : dmT('dm_no_chats', 'No hay chats ni amigos disponibles.')));
        return;
    }
    const activeUid = currentChatPartner ? currentChatPartner.uid : null;
    const viewingNow = dmViewActive();
    const frag = document.createDocumentFragment();

    // Fila "Archivados" ARRIBA de la lista (como en WhatsApp). Se abre y se cierra con un clic. Si estás buscando, o el chat que
    // tienes abierto está archivado, se abre sola. A la derecha: globito rojo si hay archivados con mensajes nuevos, y cuántos hay.
    if (archivedChats.length > 0) {
        const open = dmArchivedOpen || !!q || archivedChats.some(c => c.uid === activeUid);
        const unreadArchived = archivedChats.reduce((n, c) => n + ((c.unreadCount > 0 && !window.isChatMuted(c.uid)) ? 1 : 0), 0);
        const head = dmEl('div', 'dc-archived-head' + (open ? ' is-open' : ''));
        head.id = 'dc-archived-head';
        head.setAttribute('role', 'button');
        head.title = dmT('dm_archived_hint', 'Los chats archivados nunca se borran solos');
        const ico = document.createElement('span'); ico.className = 'dc-archived-icon'; ico.innerHTML = DM_ICONS.archive; head.appendChild(ico);
        head.appendChild(dmEl('span', 'dc-archived-label', dmT('dm_archived_section', 'Archivados')));
        if (unreadArchived > 0) head.appendChild(dmEl('span', 'dc-badge', String(unreadArchived)));
        head.appendChild(dmEl('span', 'dc-archived-count', String(archivedChats.length)));
        head.appendChild(dmEl('span', 'dc-archived-arrow', open ? '▾' : '▸'));
        head.addEventListener('click', () => { dmArchivedOpen = !open; dmPaintChatList(container); });
        frag.appendChild(head);
        if (open) {
            const box = dmEl('div', 'dc-archived-list');
            archivedChats.forEach(chat => box.appendChild(dmBuildChatRow(chat, activeUid, viewingNow)));
            frag.appendChild(box);
        }
    }

    mainChats.forEach(chat => frag.appendChild(dmBuildChatRow(chat, activeUid, viewingNow)));
    if (mainChats.length === 0 && archivedChats.length > 0) {
        frag.appendChild(dmEl('div', 'dc-chat-empty', q ? dmT('dm_no_results', 'Sin resultados.') : dmT('dm_all_archived', 'Todos tus chats están archivados.')));
    }
    container.appendChild(frag);
    container.scrollTop = keepScroll;
}

window.renderChatList = function(container) {
    if (!container) return;
    const myUID = dmMyUid();
    if (!myUID) return;
    dmUpdateUserPanel();

    database.ref('friends/' + myUID).once('value', (friendsSnap) => {
        const friends = friendsSnap.val() || {};
        database.ref('user_chats/' + myUID).once('value', (snapshot) => {
            const myChats = snapshot.val() || {};
            const chatEntries = {};

            // Unificamos chats existentes y amigos
            for (const uid in myChats) { chatEntries[uid] = myChats[uid]; }
            for (const uid in friends) {
                if (!chatEntries[uid]) chatEntries[uid] = { lastMsg: '', timestamp: 0, unreadCount: 0 };
            }

            // "Unknown User": el nombre y la foto se buscan en varios lados
            // (usuarios en línea, el registro del chat, el registro del amigo).
            dmChatCache = Object.keys(chatEntries)
                .filter(uid => !window.isBlocked(uid))
                .map(uid => {
                    const rec = chatEntries[uid] || {};
                    if (window.mbwIsGroup && window.mbwIsGroup(uid)) return { uid, ...rec, name: String(rec.name || dmT('grp_world', 'World group')), pfp: (window.mbwGroupPfpOk && window.mbwGroupPfpOk(rec.pfp)) ? rec.pfp : window.mbwGroupPfp, isOnline: false, isFriend: false, isGroup: true };
                    const info = window.resolveChatInfo(uid, rec, friends[uid]);
                    return { uid, ...rec, name: info.name, pfp: info.pfp, isOnline: info.online, isFriend: (uid in friends) };
                })
                // 🗑 un chat borrado no sale hasta que llegue un mensaje nuevo
                .filter(c => !(c.cleared && !(Number(c.timestamp) > Number(c.clearedAt || 0))))
                // Un registro vacío (sin mensajes, sin ser amigo, sin nombre conocido) no aporta nada
                .filter(c => c.isGroup || c.lastMsg || c.isFriend || window.isRealName(c.name))
                .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));

            dmPaintChatList(container);
        });
    });
};

// ------------------------------------------
// Abrir una conversación
// ------------------------------------------
let dmLastStatus = null;
function dmUpdateHeaderStatus(status) {
    dmLastStatus = status || null;
    const textEl = $dm('chat-header-status-text');
    const dotEl = $dm('chat-status-dot');
    if (!textEl || !dotEl) return;
    if (status && status.isOnline) {
        textEl.textContent = dmT('dm_active_now', 'Activo ahora');
        textEl.classList.add('is-online');
        dotEl.classList.add('is-online');
    } else {
        textEl.textContent = status ? (typeof window.formatTimeAgo === 'function' ? window.formatTimeAgo(status.lastSeen) : dmT('dm_offline', 'Desconectado')) : dmT('dm_offline', 'Desconectado');
        textEl.classList.remove('is-online');
        dotEl.classList.remove('is-online');
    }
}

// Si cambian el idioma con el chat abierto, se vuelven a pintar los textos que ya estaban en pantalla
window.dmOnLanguageChanged = function() {
    try {
        if (dmState.chatId) {
            dmRenderAll();
            dmUpdateHeaderStatus(dmLastStatus);
            dmUpdateMuteButton();
            dmScrollBottom();
        }
        dmUpdateMuteButton();
        const list = $dm('full-chat-list-container');
        if (list && typeof window.renderChatList === 'function') window.renderChatList(list);
    } catch (e) { console.warn('[chat] idioma:', e); }
};

window.openPrivateChat = function(otherUid, otherName, otherPfp) {
    const isGroup = !!(window.mbwIsGroup && window.mbwIsGroup(otherUid));
    if (window.mbwThreadClose) window.mbwThreadClose();
    // 🚫 No se abre el chat de alguien bloqueado
    if (!isGroup && window.isBlocked(otherUid)) {
        window.mpToast('🚫 Bloqueado', 'Desbloquea a ' + (otherName || 'este usuario') + ' para escribirle.');
        return;
    }
    const myUID = dmMyUid();
    if (!myUID || !otherUid) return;

    // El nombre/foto que nos llegan pueden venir vacíos o con valores de relleno
    // ("Unknown User", "undefined"). Los resolvemos aquí para no guardarlos nunca como reales.
    const resolved = isGroup ? { name: otherName || 'Group', pfp: otherPfp || window.mbwGroupPfp } : window.resolveChatInfo(otherUid, { name: otherName, pfp: otherPfp });
    otherName = resolved.name;
    otherPfp = resolved.pfp;

    initDmComposer();

    const placeholder = $dm('full-chat-placeholder');
    const activeChat = $dm('full-chat-active');
    if (placeholder) placeholder.style.display = 'none';
    if (activeChat) { activeChat.style.display = 'flex'; activeChat.classList.toggle('is-group', isGroup); }

    // Borrador: el texto a medias se queda con SU chat
    const input = $dm('full-dm-input');
    const newChatId = isGroup ? otherUid : (myUID < otherUid ? myUID + '_' + otherUid : otherUid + '_' + myUID);
    const changed = newChatId !== currentChatId;
    if (changed && currentChatId && input && !window.editingMsgKey) dmDrafts[currentChatId] = input.value;

    window.closeDmListeners();            // apaga lo del chat anterior
    if (changed) resetChatComposer();

    currentChatId = newChatId;
    currentChatPartner = { uid: otherUid, name: otherName, pfp: otherPfp, isGroup: isGroup };
    const token = dmState.token;
    dmState.chatId = newChatId;
    dmState.msgs = [];
    dmState.byKey = new Map();
    dmState.rows.clear();
    dmState.hasMore = false;
    dmState.firstUnreadKey = null;
    dmState.clearedKey = null;
    dmPinsReset(newChatId, token);
    dmGroupDetailClose();

    if (changed && input) { input.value = dmDrafts[newChatId] || ''; dmAutoResize(input); dmUpdateSendBtn(); }

    // Cabecera
    const headerName = $dm('full-chat-header-name');
    const headerPfp = $dm('full-chat-header-pfp');
    if (headerName) { headerName.textContent = otherName; headerName.title = isGroup ? dmT('grp_info', 'Group info') : ''; }
    if (headerPfp) { headerPfp.onerror = () => { headerPfp.onerror = null; headerPfp.src = MP_DEFAULT_PFP; }; headerPfp.src = dmSafePfp(otherPfp); }
    const st = $dm('chat-header-status-text');
    if (st) { st.textContent = dmT('dm_loading', 'Cargando…'); st.classList.remove('is-online'); }
    const dot = $dm('chat-status-dot');
    if (dot) dot.classList.remove('is-online');
    dmUpdateMuteButton();

    const box = $dm('full-dm-messages');
    if (box) { box.textContent = ''; box.appendChild(dmEl('div', 'dc-loading', dmT('dm_loading', 'Cargando…'))); }

    // Estado de la otra persona (activo ahora / hace X) · en un grupo: cuántos miembros tiene
    { const dot = $dm('chat-status-dot'); if (dot) { dot.style.display = isGroup ? 'none' : ''; dot.classList.remove('is-online'); } }
    if (isGroup) {
        // 👀 quién vio qué (las fotitos debajo de los mensajes) y 🖼 la foto del grupo
        if (window.mbwGroupReadsWatch) dmState.readsOff = window.mbwGroupReadsWatch(otherUid, r => { if (token !== dmState.token) return; dmState.reads = r; dmUpdateSeen(); });
        if (window.mbwGroupPfpOf) window.mbwGroupPfpOf(otherUid).then(p => { if (token !== dmState.token || !currentChatPartner) return; currentChatPartner.pfp = p; if (headerPfp) headerPfp.src = p; });
        dmState.statusRef = database.ref(window.mbwGroupRef(otherUid) + '/members');
        dmState.statusCb = dmState.statusRef.on('value', snap => {
            const n = Object.keys(snap.val() || {}).length, t = $dm('chat-header-status-text');
            if (t) { t.textContent = '👥 ' + n + ' ' + (n === 1 ? dmT('dm_member', 'member') : dmT('dm_members', 'members')); t.classList.remove('is-online'); }
        });
    } else {
    dmState.statusRef = database.ref('users_status/' + otherUid);
    dmState.statusCb = dmState.statusRef.on('value', snap => dmUpdateHeaderStatus(snap.val()));
    }

    // "Está escribiendo..." de la otra persona
    const ti = $dm('dm-typing-indicator');
    dmState.typingRef = database.ref('typing_status/' + newChatId + '/' + otherUid);
    dmState.typingCb = dmState.typingRef.on('value', snap => {
        if (!ti) return;
        if (snap.val() === true) {
            ti.querySelector('.dc-typing-name').textContent = otherName;
            ti.classList.add('is-on');
            if (dmNearBottom(80)) dmScrollBottom();
        } else {
            ti.classList.remove('is-on');
        }
    });

    // Cuántos mensajes sin leer hay (para mostrar todos los nuevos aunque sean más de 6)
    const myChatRef = database.ref('user_chats/' + myUID + '/' + otherUid);
    myChatRef.once('value').then(
        snap => { if (token !== dmState.token) return; const v = snap.exists() ? (snap.val() || {}) : {}; dmState.clearedKey = v.clearedKey ? String(v.clearedKey) : null; dmLoadInitial(token, Number(v.unreadCount) || 0); },
        () => { if (token === dmState.token) dmLoadInitial(token, 0); }
    );

    // Lista de la izquierda (para marcar este chat como abierto)
    const list = $dm('full-chat-list-container');
    if (list) window.renderChatList(list);

    if (input && !document.body.classList.contains('is-touch')) input.focus();   // (📱 en celular no se abre el teclado solo)
};

// Preparar la caja de escribir en cuanto exista en la página
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(initDmComposer, 0));
} else {
    setTimeout(initDmComposer, 0);
}

// ==========================================
// 📦 EXPORTAR / IMPORTAR CHATS (botón ⋮ abajo, junto a tu nombre)
// Sirve para juntar los chats de dos lugares donde abres el editor (por ejemplo la copia de tu PC y la página de GitHub):
// cada lugar tiene su propio "usuario" guardado en el navegador, así que sus chats están separados.
// · Exportar: baja un archivo .json con todos tus chats (cada amigo con todos sus mensajes).
// · Importar: lee ese archivo y FUSIONA cada chat con el chat que tienes aquí con el MISMO amigo:
//   los mensajes que eran "tuyos" pasan a ser tuyos aquí, los que ya están no se repiten y todo queda en orden de fecha.
// ==========================================
const DM_PUSH_CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
// Una clave como las de Firebase (push) pero para una hora dada: así los mensajes importados quedan en su lugar por fecha
function dmPushKeyAt(ts) {
    let n = Math.max(0, Math.floor(Number(ts) || Date.now()));
    let key = '';
    for (let i = 0; i < 8; i++) { key = DM_PUSH_CHARS.charAt(n % 64) + key; n = Math.floor(n / 64); }
    for (let i = 0; i < 12; i++) key += DM_PUSH_CHARS.charAt(Math.floor(Math.random() * 64));
    return key;
}
function dmChatIdOf(a, b) { return a < b ? a + '_' + b : b + '_' + a; }
function dmToastMsg(title, body) { if (typeof window.mpToast === 'function') window.mpToast(title, body); }

window.dmExportChats = async function () {
    const me = dmMyUid();
    if (!me || typeof database === 'undefined') return null;
    const chatsSnap = await database.ref('user_chats/' + me).once('value');
    const chats = chatsSnap.val() || {};
    const out = { app: 'MB World Editor chats', version: 1, exportedAt: Date.now(), me: { uid: me, name: localStorage.getItem('mbw_username') || 'Player' }, chats: [] };
    let total = 0;
    for (const uid of Object.keys(chats)) {
        const snap = await database.ref('private_chats/' + dmChatIdOf(me, uid)).once('value');
        const msgs = [];
        snap.forEach(c => { const v = c.val(); if (v && typeof v === 'object') msgs.push(Object.assign({ key: c.key }, v)); });
        if (!msgs.length) continue;
        const rec = chats[uid] || {};
        out.chats.push({ uid: uid, name: rec.name || '', pfp: rec.pfp || '', messages: msgs });
        total += msgs.length;
    }
    const d = new Date();
    const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }));
    a.download = 'mbw_chats_' + stamp + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    dmToastMsg(dmT('dm_export_done_t', '📦 Chats exportados'), dmT('dm_export_done', '{c} chats, {m} mensajes').replace('{c}', out.chats.length).replace('{m}', total));
    window.__dmLastExport = out;
    return out;
};

// Fusiona los chats de un archivo exportado con los de aquí. Devuelve { chats, added, dup }.
window.dmMergeChats = async function (data) {
    const me = dmMyUid();
    if (!me || typeof database === 'undefined') throw new Error('no user');
    if (!data || typeof data !== 'object' || !Array.isArray(data.chats)) throw new Error('bad file');
    const old = data.me && data.me.uid ? String(data.me.uid) : null;
    const mapUid = (u) => (old && String(u) === old ? me : String(u));
    const myName = localStorage.getItem('mbw_username') || 'Player';
    const sigOf = (v) => String(v.sender) + '|' + String(v.timestamp) + '|' + String(v.isDeleted ? '' : (v.text || ''));
    const res = { chats: 0, added: 0, dup: 0 };
    for (const c of data.chats) {
        if (!c || !Array.isArray(c.messages)) continue;
        const pid = mapUid(c.uid);
        if (!pid || pid === me || !/^[A-Za-z0-9_-]{1,80}$/.test(pid)) continue;
        if (typeof window.isBlocked === 'function' && window.isBlocked(pid)) continue;
        const cid = dmChatIdOf(me, pid);
        const snap = await database.ref('private_chats/' + cid).once('value');
        const keys = {}, sigs = new Map();                 // firma del mensaje -> su clave aquí
        let newest = null;
        snap.forEach(ch => { const v = ch.val() || {}; keys[ch.key] = 1; sigs.set(sigOf(v), ch.key); if (!newest || (Number(v.timestamp) || 0) > (Number(newest.timestamp) || 0)) newest = v; });
        const keyMap = {}, updates = {}, reacts = {};
        let last = null, n = 0;
        const list = c.messages.slice().sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
        for (const m of list) {
            if (!m || typeof m !== 'object') continue;
            const v = JSON.parse(JSON.stringify(m));
            const oldKey = v.key; delete v.key;
            v.sender = mapUid(v.sender);
            if (v.sender === me) v.senderName = myName;
            if (typeof v.timestamp !== 'number') v.timestamp = Number(v.timestamp) || 0;
            if (v.reactions && typeof v.reactions === 'object') {
                const r = {};
                Object.keys(v.reactions).forEach(u => { r[mapUid(u)] = v.reactions[u]; });
                v.reactions = r;
            }
            const sg = sigOf(v);
            if (sigs.has(sg)) {
                // ya estaba: no se repite, pero se le agregan las reacciones que traía
                const have = sigs.get(sg);
                res.dup++;
                if (oldKey) keyMap[oldKey] = have;
                if (v.reactions && !updates[have]) Object.keys(v.reactions).forEach(u => { const r = v.reactions[u]; if (r && typeof r === 'object') Object.keys(r).forEach(e => { reacts[have + '/reactions/' + u + '/' + e] = r[e]; }); });
                continue;
            }
            // la clave nueva se arma con la HORA del mensaje: así queda en su lugar entre los mensajes de aquí
            let key = dmPushKeyAt(v.timestamp);
            while (keys[key]) key = dmPushKeyAt(v.timestamp);
            if (oldKey) keyMap[oldKey] = key;
            keys[key] = 1; sigs.set(sg, key);
            updates[key] = v; n++;
            if (!last || v.timestamp >= last.timestamp) last = v;
        }
        // las respuestas apuntan al mensaje que responden: si su clave cambió, se corrige
        Object.keys(updates).forEach(k => { const rt = updates[k].replyTo; if (rt && typeof rt === 'object' && rt.msgId && keyMap[rt.msgId]) rt.msgId = keyMap[rt.msgId]; });
        if (Object.keys(reacts).length) { await database.ref('private_chats/' + cid).update(reacts); res.reacts = (res.reacts || 0) + Object.keys(reacts).length; }
        if (!n) continue;
        const ks = Object.keys(updates);
        for (let i = 0; i < ks.length; i += 300) {
            const part = {}; ks.slice(i, i + 300).forEach(k => { part[k] = updates[k]; });
            await database.ref('private_chats/' + cid).update(part);
        }
        res.added += n; res.chats++;
        // la lista de chats: la mía (con el nombre / foto del amigo si aquí no los tenía) y la del amigo (sin "no leídos")
        const lastOverall = (newest && (Number(newest.timestamp) || 0) > last.timestamp) ? newest : last;
        const lastText = lastOverall.isDeleted ? dmT('dm_deleted', 'Mensaje eliminado') : String(lastOverall.text || '');
        const mineSnap = await database.ref('user_chats/' + me + '/' + pid).once('value');
        const mine = mineSnap.val() || {};
        const myRec = {};
        const realName = (x) => (typeof window.isRealName === 'function' ? window.isRealName(x) : !!x);
        if (c.name && realName(c.name) && !realName(mine.name)) myRec.name = c.name;
        if (c.pfp && !mine.pfp) myRec.pfp = c.pfp;
        if (!mine.timestamp || (Number(mine.timestamp) || 0) < lastOverall.timestamp) { myRec.lastMsg = lastText; myRec.timestamp = lastOverall.timestamp; }
        if (mine.unreadCount === undefined) myRec.unreadCount = 0;
        if (Object.keys(myRec).length) await database.ref('user_chats/' + me + '/' + pid).update(myRec);
        const theirsSnap = await database.ref('user_chats/' + pid + '/' + me).once('value');
        const theirs = theirsSnap.val();
        if (!theirs) await database.ref('user_chats/' + pid + '/' + me).update({ name: myName, lastMsg: lastText, timestamp: lastOverall.timestamp, unreadCount: 0 });
        else if ((Number(theirs.timestamp) || 0) < lastOverall.timestamp) await database.ref('user_chats/' + pid + '/' + me).update({ lastMsg: lastText, timestamp: lastOverall.timestamp });
    }
    const list = $dm('full-chat-list-container');
    if (list && typeof window.renderChatList === 'function') window.renderChatList(list);
    return res;
};

window.dmImportChats = function () {
    let inp = $dm('dm-import-input');
    if (!inp) {
        inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json,application/json'; inp.id = 'dm-import-input'; inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.addEventListener('change', () => {
            const f = inp.files && inp.files[0];
            inp.value = '';
            if (!f) return;
            const rd = new FileReader();
            rd.onload = async () => {
                let data;
                try { data = JSON.parse(String(rd.result)); } catch (e) { dmToastMsg(dmT('dm_import_bad_t', '⚠️ No se pudo importar'), dmT('dm_import_bad', 'Ese archivo no es una exportación de chats.')); return; }
                try {
                    const r = await window.dmMergeChats(data);
                    dmToastMsg(dmT('dm_import_done_t', '📥 Chats importados'), dmT('dm_import_done', '{m} mensajes nuevos en {c} chats ({d} ya estaban)').replace('{m}', r.added).replace('{c}', r.chats).replace('{d}', r.dup));
                } catch (e) {
                    console.error('import chats:', e);
                    dmToastMsg(dmT('dm_import_bad_t', '⚠️ No se pudo importar'), dmT('dm_import_bad', 'Ese archivo no es una exportación de chats.'));
                }
            };
            rd.readAsText(f);
        });
    }
    inp.click();
};

// El botón ⋮ del panel de abajo (tu nombre): Exportar / Importar
(function () {
    function addBtn() {
        const panel = document.querySelector('#mp-full-chat-view .dc-userpanel');
        if (!panel || panel.querySelector('.dc-userpanel-more')) return !!panel;
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'dc-icon-btn dc-userpanel-more'; b.id = 'dc-chats-menu-btn';
        b.title = dmT('dm_chats_menu', 'Exportar / importar chats');
        b.innerHTML = DM_ICONS.kebab;
        b.addEventListener('click', (e) => {
            e.stopPropagation();
            const r = b.getBoundingClientRect();
            dmOpenMenu(r.left, r.bottom + 4, (menu) => {
                dmMenuItem(menu, dmT('dm_export_chats', 'Exportar chats'), DM_ICONS.archive, () => { window.dmExportChats(); });
                dmMenuItem(menu, dmT('dm_import_chats', 'Importar y fusionar chats'), DM_ICONS.unarchive, () => { window.dmImportChats(); });
            }, null, r.top);
        });
        panel.appendChild(b);
        return true;
    }
    if (!addBtn()) {
        const obs = new MutationObserver(() => { if (addBtn()) obs.disconnect(); });
        obs.observe(document.documentElement, { childList: true, subtree: true });
        setTimeout(() => obs.disconnect(), 60000);
    }
})();

// Palomitas de "Enviado" (una) y "Visto" (dos, juntas y una encima de la otra un poco corrida, como en WhatsApp)
window.mbwTicksSVG = function (double) {
    return '<svg class="mbw-ticks" viewBox="0 0 18 12" width="16" height="11" aria-hidden="true">' +
        '<path d="M1.5 6.5 4.6 9.6 11 2.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
        (double ? '<path d="M8.2 8 9.8 9.6 16.2 2.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' : '') +
        '</svg>';
};

// 🖼 cambió la foto de un grupo: se ve al momento en la cabecera y en la lista
window.addEventListener('mbw-group-pfp', (e) => {
    const d = e.detail || {};
    if (currentChatPartner && currentChatPartner.uid === d.gid) {
        currentChatPartner.pfp = d.pfp;
        const h = $dm('full-chat-header-pfp'); if (h) h.src = d.pfp;
    }
    if (Array.isArray(dmChatCache)) dmChatCache.forEach(c => { if (c.uid === d.gid) c.pfp = d.pfp; });
});
// tocar la foto de la cabecera de un grupo = cambiarla
document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || t.id !== 'full-chat-header-pfp' || !currentChatPartner || !(window.mbwIsGroup && window.mbwIsGroup(currentChatPartner.uid))) return;
    e.stopPropagation();
    if (window.mbwGroupPickPfp) window.mbwGroupPickPfp(currentChatPartner.uid);
}, true);

// ==========================================
// 📌 BARRA DE MENSAJES FIJADOS (arriba de la conversación, como en WhatsApp)
// Clic en la barra: te lleva al mensaje fijado (y la próxima vez al siguiente). "☰": la lista de todos.
// ==========================================
const dmPins = { chatId: null, map: new Map(), idx: 0 };
function dmPinsReset(chatId, token) {
    dmPins.chatId = chatId; dmPins.map = new Map(); dmPins.idx = 0;
    dmPinsPaint();
    if (!chatId || !window.mbwPinnedList) return;
    window.mbwPinnedList(chatId).then(items => {
        if (token !== dmState.token || dmPins.chatId !== chatId) return;
        items.forEach(it => { if (!(dmState.clearedKey && it.key <= dmState.clearedKey)) dmPins.map.set(it.key, it.msg); });
        dmPinsPaint();
    }).catch(() => { /* nada */ });
}
function dmPinsNote(key, msg) {
    if (!dmPins.chatId || dmPins.chatId !== dmState.chatId) return;
    const had = dmPins.map.has(key), on = !!(msg && msg.pinned && !msg.isDeleted);
    if (on) dmPins.map.set(key, msg); else if (had) dmPins.map.delete(key); else return;
    if (on && !had) dmPins.idx = 0;
    dmPinsPaint();
}
function dmPinsList() {
    return Array.from(dmPins.map, ([key, msg]) => ({ key, msg })).sort((a, b) => (Number(b.msg.pinnedAt) || 0) - (Number(a.msg.pinnedAt) || 0));
}
function dmPinsPaint() {
    const chat = $dm('full-chat-active');
    if (!chat) return;
    let bar = $dm('dc-pinned-bar');
    const list = dmPinsList();
    if (!list.length) { if (bar) bar.hidden = true; return; }
    if (!bar) {
        bar = dmEl('div', 'dc-pinned-bar'); bar.id = 'dc-pinned-bar';
        const ico = document.createElement('span'); ico.className = 'dc-pinned-ico'; ico.innerHTML = DM_ICONS.pin; bar.appendChild(ico);
        const body = dmEl('div', 'dc-pinned-body');
        body.appendChild(dmEl('div', 'dc-pinned-title'));
        body.appendChild(dmEl('div', 'dc-pinned-text'));
        bar.appendChild(body);
        const all = dmEl('button', 'dc-pinned-all', '☰'); all.type = 'button';
        all.addEventListener('click', (e) => { e.stopPropagation(); if (window.mbwShowPinned && currentChatId) window.mbwShowPinned(currentChatId, all, (k) => dmJumpToLoad(k)); });
        bar.appendChild(all);
        bar.addEventListener('click', () => {
            const l = dmPinsList(); if (!l.length) return;
            const it = l[dmPins.idx % l.length];
            dmJumpToLoad(it.key);
            dmPins.idx = (dmPins.idx + 1) % l.length;
            dmPinsPaint();
        });
        const head = chat.querySelector('.dc-chat-header');
        if (head && head.nextSibling) chat.insertBefore(bar, head.nextSibling); else chat.appendChild(bar);
    }
    bar.hidden = false;
    const it = list[dmPins.idx % list.length];
    bar.querySelector('.dc-pinned-all').title = dmT('dm_pinned', 'Pinned messages');
    bar.querySelector('.dc-pinned-title').textContent = dmT('dm_pinned', 'Pinned messages') + (list.length > 1 ? ' · ' + ((dmPins.idx % list.length) + 1) + '/' + list.length : '');
    const m = it.msg || {};
    const txt = m.system && window.mbwSystemText ? window.mbwSystemText(m) : String(m.text || '');
    bar.querySelector('.dc-pinned-text').textContent = (m.senderName && !m.system ? m.senderName + ': ' : '') + txt.replace(/\s+/g, ' ').slice(0, 160);
}
// Ir a un mensaje aunque todavía no esté cargado (carga los anteriores hasta encontrarlo)
function dmJumpToLoad(key) {
    const token = dmState.token;
    let tries = 0;
    const step = () => {
        if (token !== dmState.token) return;
        const row = dmState.rows.get(key);
        if (row && row.isConnected) { dmJumpTo(key); return; }
        if (++tries > 60 || (!dmState.hasMore && !dmState.loadingOlder)) return;
        if (!dmState.loadingOlder) dmLoadOlder();
        setTimeout(step, 250);
    };
    step();
}

// ==========================================
// 🗑 BORRAR UN CHAT (solo para ti): sale de tu lista y sus mensajes de antes ya no se te muestran.
// La otra persona (o el grupo) sigue viendo todo. Si llega un mensaje nuevo, el chat vuelve a aparecer, ya vacío.
// ==========================================
function dmCloseOpenChat() {
    window.closeDmListeners();
    if (typeof resetChatComposer === 'function') resetChatComposer();
    currentChatPartner = null;
    currentChatId = null;
    dmState.chatId = null;
    dmPinsReset(null);
    dmGroupDetailClose();
    const placeholder = $dm('full-chat-placeholder'), activeChat = $dm('full-chat-active');
    if (activeChat) activeChat.style.display = 'none';
    if (placeholder) placeholder.style.display = '';
}
window.dmDeleteChat = async function(uid, name) {
    const myUID = dmMyUid();
    if (!myUID || !uid) return false;
    if (!confirm(dmT('dm_delete_chat_confirm', 'Delete the chat with "{name}"? Its messages are removed only for you.').replace('{name}', name || '?'))) return false;
    const isGroup = !!(window.mbwIsGroup && window.mbwIsGroup(uid));
    const chatId = isGroup ? uid : dmChatIdOf(myUID, uid);
    try {
        const last = await database.ref('private_chats/' + chatId).orderByKey().limitToLast(1).once('value');
        let lastKey = '';
        last.forEach(c => { lastKey = c.key; });
        const recSnap = await database.ref('user_chats/' + myUID + '/' + uid).once('value');
        const rec = recSnap.val() || {};
        await database.ref('user_chats/' + myUID + '/' + uid).update({ cleared: true, clearedAt: Number(rec.timestamp) || 0, clearedKey: lastKey || null, lastMsg: '', unreadCount: 0 });
    } catch (e) {
        console.warn('delete chat', e);
        if (typeof window.mpToast === 'function') window.mpToast('🗑', dmT('dm_delete_chat_fail', 'The chat could not be deleted.'));
        return false;
    }
    if (currentChatPartner && currentChatPartner.uid === uid) dmCloseOpenChat();
    const list = $dm('full-chat-list-container');
    if (list) window.renderChatList(list);
    if (typeof window.mpToast === 'function') window.mpToast('🗑 ' + dmT('dm_chat_deleted', 'Chat deleted'), name || '');
    return true;
};
window.dmLeaveGroup = async function(gid, name) {
    if (!window.mbwGroupLeave) return false;
    if (!confirm(dmT('grp_leave_confirm', 'Leave the group "{name}"? You will stop receiving its messages.').replace('{name}', name || '?'))) return false;
    const ok = await window.mbwGroupLeave(gid);
    if (!ok) return false;
    if (currentChatPartner && currentChatPartner.uid === gid) dmCloseOpenChat();
    const list = $dm('full-chat-list-container');
    if (list) window.renderChatList(list);
    if (typeof window.mpToast === 'function') window.mpToast('🚪 ' + dmT('grp_left_toast', 'You left the group'), name || '');
    return true;
};

// ==========================================
// 👥 DETALLES DEL GRUPO (clic en el nombre del grupo): foto, nombre, miembros, salir del grupo
// ==========================================
function dmGroupDetailClose() { const g = $dm('dc-group-detail'); if (g) g.remove(); }
window.dmOpenGroupDetail = function(gid) {
    const chat = $dm('full-chat-active');
    if (!chat || !window.mbwIsGroup || !window.mbwIsGroup(gid)) return;
    dmGroupDetailClose();
    const myUID = dmMyUid();
    const panel = dmEl('div', 'dc-gd'); panel.id = 'dc-group-detail';
    const top = dmEl('div', 'dc-gd-top');
    const back = dmEl('button', 'dc-gd-back', '←'); back.type = 'button'; back.title = dmT('dm_back', 'Back');
    back.addEventListener('click', dmGroupDetailClose);
    top.appendChild(back);
    top.appendChild(dmEl('div', 'dc-gd-top-title', dmT('grp_info', 'Group info')));
    panel.appendChild(top);

    const scroll = dmEl('div', 'dc-gd-scroll');
    const hero = dmEl('div', 'dc-gd-hero');
    const pic = dmEl('button', 'dc-gd-pic'); pic.type = 'button'; pic.title = dmT('grp_change_pfp', 'Change group picture');
    const img = document.createElement('img'); img.alt = ''; img.src = dmSafePfp((currentChatPartner && currentChatPartner.pfp) || window.mbwGroupPfp);
    img.onerror = () => { img.onerror = null; img.src = window.mbwGroupPfp || MP_DEFAULT_PFP; };
    pic.appendChild(img);
    pic.appendChild(dmEl('span', 'dc-gd-pic-edit', '🖼'));
    pic.addEventListener('click', () => { if (window.mbwGroupPickPfp) window.mbwGroupPickPfp(gid); });
    hero.appendChild(pic);
    const nm = dmEl('h2', 'dc-gd-name', (currentChatPartner && currentChatPartner.name) || dmT('grp_world', 'World group'));
    hero.appendChild(nm);
    const sub = dmEl('div', 'dc-gd-sub', dmT('dm_loading', 'Cargando…'));
    hero.appendChild(sub);
    scroll.appendChild(hero);

    const pins = dmEl('button', 'dc-gd-row dc-gd-pins'); pins.type = 'button';
    const pi = document.createElement('span'); pi.className = 'dc-gd-row-ico'; pi.innerHTML = DM_ICONS.pin; pins.appendChild(pi);
    pins.appendChild(dmEl('span', 'dc-gd-row-label', dmT('dm_pinned', 'Pinned messages')));
    pins.appendChild(dmEl('span', 'dc-gd-row-count', String(dmPins.map.size)));
    pins.addEventListener('click', () => { if (window.mbwShowPinned) window.mbwShowPinned(gid, pins, (k) => { dmGroupDetailClose(); dmJumpToLoad(k); }); });
    scroll.appendChild(pins);

    const memHead = dmEl('div', 'dc-gd-sec', '');
    scroll.appendChild(memHead);
    const memList = dmEl('div', 'dc-gd-members');
    scroll.appendChild(memList);

    const actions = dmEl('div', 'dc-gd-actions');
    const leave = dmEl('button', 'dc-gd-danger'); leave.type = 'button';
    leave.appendChild(dmEl('span', null, '🚪')); leave.appendChild(dmEl('span', null, dmT('grp_leave', 'Leave group')));
    leave.addEventListener('click', () => window.dmLeaveGroup(gid, nm.textContent));
    const del = dmEl('button', 'dc-gd-danger'); del.type = 'button';
    const di = document.createElement('span'); di.className = 'dc-gd-row-ico'; di.innerHTML = DM_ICONS.trash; del.appendChild(di);
    del.appendChild(dmEl('span', null, dmT('dm_delete_chat', 'Delete chat')));
    del.addEventListener('click', () => window.dmDeleteChat(gid, nm.textContent));
    actions.appendChild(leave); actions.appendChild(del);
    scroll.appendChild(actions);
    panel.appendChild(scroll);
    chat.appendChild(panel);

    // Fotos de los miembros: la de quien está en línea / es tu amigo, o la última con la que escribió en el grupo
    const pfpBy = {};
    dmState.msgs.forEach(e => { if (e.msg && e.msg.sender && e.msg.senderPfp) pfpBy[e.msg.sender] = e.msg.senderPfp; });
    const info = window.mbwGroupInfo ? window.mbwGroupInfo(gid) : Promise.resolve(null);
    info.then(g => {
        if (!panel.isConnected) return;
        g = g || {};
        if (g.name) nm.textContent = g.name;
        if (window.mbwGroupPfpOk && window.mbwGroupPfpOk(g.pfp)) img.src = g.pfp;
        const mem = g.members || {};
        const uids = Object.keys(mem).sort((a, b) => (a === myUID ? -1 : b === myUID ? 1 : (a === g.owner ? -1 : b === g.owner ? 1 : String(mem[a]).localeCompare(String(mem[b])))));
        const n = uids.length;
        sub.textContent = dmT('grp_group', 'Group') + ' · ' + n + ' ' + (n === 1 ? dmT('dm_member', 'member') : dmT('dm_members', 'members'));
        memHead.textContent = n + ' ' + (n === 1 ? dmT('dm_member', 'member') : dmT('dm_members', 'members'));
        memList.textContent = '';
        uids.forEach(u => {
            const isMe = u === myUID;
            const r = window.resolveChatInfo ? window.resolveChatInfo(u, { name: mem[u], pfp: pfpBy[u] }) : { name: mem[u], pfp: pfpBy[u], online: false };
            const row = dmEl(isMe ? 'div' : 'button', 'dc-gd-member' + (isMe ? '' : ' is-link'));
            if (!isMe) { row.type = 'button'; row.title = dmT('grp_msg_member', 'Send a private message'); }
            const av = dmEl('div', 'dc-chat-avatar');
            av.appendChild(dmAvatar(isMe ? localStorage.getItem('mbw_profile_pic') : r.pfp, 'dc-avatar-sm'));
            av.appendChild(dmEl('span', 'dc-status-dot' + (r.online || isMe ? ' is-online' : '')));
            row.appendChild(av);
            row.appendChild(dmEl('span', 'dc-gd-member-name', isMe ? dmT('grp_you', 'You') : (window.isRealName && window.isRealName(r.name) ? r.name : String(mem[u] || '?'))));
            if (u === g.owner) row.appendChild(dmEl('span', 'dc-gd-badge', dmT('grp_creator', 'Creator')));
            if (!isMe) row.addEventListener('click', () => { dmGroupDetailClose(); window.openPrivateChat(u, String(mem[u] || ''), r.pfp); });
            memList.appendChild(row);
        });
        if (!mem[myUID]) leave.hidden = true;
    }).catch(() => { sub.textContent = ''; });
};
// Clic en el nombre (o la foto) de la cabecera de un grupo → los detalles
document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest || !t.closest('#full-chat-active .dc-chat-header') || !t.closest('#full-chat-header-name, .dc-header-avatar')) return;
    if (dmIsGroupChat()) window.dmOpenGroupDetail(currentChatPartner.uid);
});

// ######################################################################## chat-groups.js
// =====================================================================
// 👥 GRUPOS DE CHAT (el grupo de cada mundo) + 📌 MENSAJES FIJADOS + 🧵 HILOS (como Discord)
// =====================================================================
// · El grupo de un mundo: cuando alguien entra a la sala (server) de un mundo, el anfitrión crea (una sola vez) el grupo de ese
//   mundo y mete a cada jugador que entra. El id del grupo se guarda en el mundo (mbweGroupId), así la próxima vez que se abra
//   la sala de ese mismo mundo se usa el mismo grupo. Mientras estás en la sala, el grupo tiene su burbuja fija (no se quita).
//   El primer mensaje del grupo dice la fecha en que se creó. Cuando alguien se desconecta, un mensaje del sistema lo dice;
//   y el último en irse queda marcado: "fue el último en desconectarse: tiene la versión más nueva del mundo".
// · Datos (Firebase):
//     groups/{gid}           = { name, owner, created, members: { uid: nombre }, lastLeft: { uid, name, at } }
//     private_chats/{gid}    = los mensajes (igual que un chat privado; los del sistema llevan system: true)
//     user_chats/{uid}/{gid} = la fila del chat en la lista de cada miembro (isGroup: true, nombre del grupo, sin leer...)
// · Fijar: cualquier mensaje de cualquier chat (privado o grupo) se puede fijar (varios). En el menú ⋮ de la cabecera:
//   "Mensajes fijados" muestra la lista; tocar uno lo busca en la conversación.
// · Hilos: desde un mensaje, "Crear hilo" (con nombre). Los mensajes del hilo van en private_chats/{chat}__t__{mensaje};
//   el mensaje de origen muestra "🧵 nombre · N mensajes" y al tocarlo se abre el hilo en un panel al lado.
// · 🖼 Foto del grupo: cualquier miembro la cambia (menú ⋮ de la cabecera, o tocando la foto). Va en info.pfp (JPEG chiquito,
//   como la foto de perfil) y en la fila de la lista de cada miembro.
// · 👀 Visto en grupos: cada miembro guarda hasta qué mensaje leyó (info.reads/{uid} = { k, t, n, p }). Debajo de ese mensaje
//   sale su fotito (como en Messenger): así se ve quién vio cada mensaje.
// Todo lo que escribe la gente se muestra como TEXTO (textContent).
// =====================================================================
(function () {
    'use strict';
    const GROUP_PFP = 'assets/Overworld icon.png';
    const T = function (k, fb, vars) { let s = (typeof window.tmsg === 'function' && window.tmsg(k, fb)) || fb; if (vars) Object.keys(vars).forEach(function (n) { s = s.split('{' + n + '}').join(String(vars[n])); }); return s; };
    const db = function () { try { return (typeof database !== 'undefined' && database) ? database : null; } catch (e) { return null; } };
    const me = function () { try { return localStorage.getItem('mbw_uid'); } catch (e) { return null; } };
    const myName = function () { try { return localStorage.getItem('mbw_username') || 'Player'; } catch (e) { return 'Player'; } };
    const myPfp = function () { try { return localStorage.getItem('mbw_profile_pic') || 'assets/default pfp.png'; } catch (e) { return 'assets/default pfp.png'; } };
    const TS = function () { try { return firebase.database.ServerValue.TIMESTAMP; } catch (e) { return Date.now(); } };
    const INC = function (n) { try { return firebase.database.ServerValue.increment(n); } catch (e) { return n; } };
    const el = function (tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

    const okPfp = function (p) { return typeof p === 'string' && /^(assets\/|data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(p) && p.length < 120000; };
    window.mbwGroupPfpOk = okPfp;
    window.mbwIsGroup = function (id) { return /^g_[A-Za-z0-9_-]{4,80}$/.test(String(id || '')); };
    window.mbwGroupPfp = GROUP_PFP;

    // --- miembros (con caché) ---
    const memberCache = {};
    function members(gid) {
        const d = db(); if (!d) return Promise.resolve({});
        if (memberCache[gid]) return Promise.resolve(memberCache[gid]);
        return d.ref(window.mbwGroupRef(gid) + '/members').once('value').then(function (s) { const m = s.val() || {}; memberCache[gid] = m; setTimeout(function () { delete memberCache[gid]; }, 20000); return m; });
    }
    window.mbwGroupMembers = members;
    // dónde se guardan los datos del grupo (nombre, dueño, miembros). Va dentro de private_chats (que las reglas de
    // Firebase ya dejan escribir), en una llave aparte: un nodo nuevo "groups/" no se pudo crear con las reglas actuales.
    window.mbwGroupRef = function (gid) { return 'private_chats/' + gid + '__info'; };
    function groupInfo(gid) { const d = db(); return d ? d.ref(window.mbwGroupRef(gid)).once('value').then(function (s) { return s.val() || null; }) : Promise.resolve(null); }
    window.mbwGroupInfo = groupInfo;

    // la fila del grupo en la lista de chats de cada miembro (sube los "sin leer" de los demás)
    //    (quiet: un aviso del sistema —alguien entró, se fue…—: se ve en el chat, pero no suma "no leídos" ni avisa a nadie)
    function touchLists(gid, name, last, skipMe, pfp, quiet) {
        const d = db(), uid = me(); if (!d) return Promise.resolve();
        return members(gid).then(function (m) {
            Object.keys(m).forEach(function (u) {
                const rec = { isGroup: true, name: String(name || 'Group'), pfp: okPfp(pfp) ? pfp : GROUP_PFP, lastMsg: String(last || '').slice(0, 120), timestamp: TS() };
                if (!quiet) rec.unreadCount = (u === uid && skipMe !== false) ? 0 : INC(1);
                d.ref('user_chats/' + u + '/' + gid).update(rec).catch(function () { /* nada */ });
            });
        });
    }

    // ✉️ mandar un mensaje al grupo (lo usan el chat grande y el mini chat, por window.dmSendTo)
    window.mbwGroupSend = function (gid, text, extra) {
        const d = db(), uid = me(); if (!d || !uid || !window.mbwIsGroup(gid)) return false;
        const msg = { sender: uid, senderName: myName(), senderPfp: myPfp(), text: String(text), timestamp: TS(), status: 'sent' };
        if (extra && extra.replyTo) msg.replyTo = extra.replyTo;
        d.ref('private_chats/' + gid).push(msg);
        groupInfo(gid).then(function (g) { touchLists(gid, g && g.name, myName() + ': ' + text, undefined, g && g.pfp); });
        return true;
    };
    // 🤖 un mensaje del sistema en el grupo (kind: 'created' | 'joined' | 'left' | 'last')
    function systemMsg(gid, kind, data, text) {
        const d = db(); if (!d) return;
        const msg = { sender: 'system', senderName: 'System', system: true, kind: kind, text: String(text || ''), timestamp: TS(), status: 'sent' };
        if (data) msg.data = data;
        d.ref('private_chats/' + gid).push(msg);
        groupInfo(gid).then(function (g) { touchLists(gid, g && g.name, text, false, g && g.pfp, true); });
    }
    window.mbwGroupSystem = systemMsg;
    // el texto de un mensaje del sistema, en el idioma de quien lo lee
    window.mbwSystemText = function (msg) {
        const dd = msg && msg.data || {};
        const when = function (t) { try { return new Date(Number(t) || Date.now()).toLocaleString(typeof dmLocale === 'function' ? dmLocale() : undefined, { dateStyle: 'long', timeStyle: 'short' }); } catch (e) { return new Date(Number(t) || Date.now()).toLocaleString(); } };
        switch (msg && msg.kind) {
            case 'created': return '📅 ' + T('grp_created', 'Group of the world "{world}" created on {date}', { world: dd.world || '?', date: when(msg.timestamp) });
            case 'joined': return '→ ' + T('grp_joined', '{name} joined the world', { name: dd.name || '?' });
            case 'left': return '← ' + T('grp_left', '{name} disconnected from the world', { name: dd.name || '?' });
            case 'leftgrp': return '🚪 ' + T('grp_left_group', '{name} left the group', { name: dd.name || '?' });
            case 'pfp': return '🖼 ' + T('grp_pfp_changed', '{name} changed the group picture', { name: dd.name || '?' });
            case 'last': return '🔚 ' + T('grp_last', '{name} was the last one to disconnect: they have the most recent version of the world', { name: dd.name || '?' });
            default: return String(msg && msg.text || '');
        }
    };

    // ------------------------------------------------------------------ el grupo del mundo (lo maneja el anfitrión de la sala)
    function worldName() { try { return String((document.getElementById('filename-display') || {}).value || window.mpSelectedMapName || (mbwom.world && mbwom.world.fileInfo && mbwom.world.fileInfo.name) || 'World').replace(/\.mbw$/i, '').trim().slice(0, 60) || 'World'; } catch (e) { return 'World'; } }
    let creating = null;                                   // (un solo grupo aunque entren dos a la vez)
    function ensureWorldGroup() {
        const d = db(), uid = me(); if (!d || !uid || typeof mbwom === 'undefined' || !mbwom.world) return Promise.resolve(null);
        const w = mbwom.world;
        let gid = w.mbweGroupId;
        if (window.mbwIsGroup(gid)) {
            // el id está guardado en el mundo: si el grupo no existe en la base de datos (no se pudo crear), se crea ahora
            return d.ref(window.mbwGroupRef(gid) + '/created').once('value').then(function (s) { return s.exists() ? gid : makeGroup(gid); }).catch(function () { return gid; });
        }
        if (creating) return creating;
        gid = 'g_' + uid.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) + '_' + Date.now().toString(36);
        creating = makeGroup(gid).then(function (g) {
            creating = null;
            if (g) { w.mbweGroupId = g; if (typeof window.markWorldUnsaved === 'function') { try { window.markWorldUnsaved(); } catch (e) { /* nada */ } } }
            return g;
        }, function (e) { creating = null; throw e; });
        return creating;
    }
    function makeGroup(gid) {
        const d = db(), uid = me();
        const name = '🌍 ' + worldName(), mem = {}; mem[uid] = myName();
        return d.ref(window.mbwGroupRef(gid)).set({ name: name, owner: uid, created: TS(), members: mem }).then(function () {
            memberCache[gid] = mem;
            systemMsg(gid, 'created', { world: worldName() }, 'Group created');
            return gid;
        });
    }
    // (anfitrión) entró alguien: al grupo del mundo (y se avisa a la sala cuál es, para su burbuja)
    window.mbwWorldGroupJoin = function (uid, name) {
        if (!uid || uid === me()) return;
        ensureWorldGroup().then(function (gid) {
            if (!gid) return;
            const d = db();
            return d.ref(window.mbwGroupRef(gid) + '/left/' + uid).once('value').then(function (l) {
                if (l.exists()) return 'left';                     // 🚪 salió del grupo: no se le vuelve a meter
                return d.ref(window.mbwGroupRef(gid) + '/members/' + uid).once('value');
            }).then(function (s) {
                if (s === 'left') return 'left';
                const isNew = !s.exists();
                return d.ref(window.mbwGroupRef(gid) + '/members/' + uid).set(String(name || 'Player')).then(function () {
                    delete memberCache[gid];
                    if (isNew) systemMsg(gid, 'joined', { name: String(name || 'Player') }, String(name || 'Player') + ' joined');
                    else return groupInfo(gid).then(function (g) { d.ref('user_chats/' + uid + '/' + gid).update({ isGroup: true, name: (g && g.name) || 'Group', pfp: GROUP_PFP }); });
                });
            }).then(function (r) {
                if (r === 'left') return;
                pinBubble(gid);
                if (typeof enviarMensajeEnRed === 'function') { try { enviarMensajeEnRed({ tipo: 'grupo_mundo', gid: gid }); } catch (e) { /* nada */ } }
            });
        }).catch(function (e) { console.warn('world group', e); });
    };
    // (anfitrión) un invitado pregunta cuál es el grupo (no le llegó el aviso): se le vuelve a mandar (y se le agrega si faltaba)
    window.mbwWorldGroupAsk = function (uid, name) {
        if (uid) return window.mbwWorldGroupJoin(uid, name);
        ensureWorldGroup().then(function (gid) { if (gid && typeof enviarMensajeEnRed === 'function') enviarMensajeEnRed({ tipo: 'grupo_mundo', gid: gid }); });
    };
    // (invitado) si a los pocos segundos de entrar no me llegó el grupo, lo pido (hasta 3 veces)
    let askN = 0, inSince = 0;
    setInterval(function () {
        try {
            const mp = typeof isMultiplayer !== 'undefined' && isMultiplayer, host = typeof isHost !== 'undefined' && isHost;
            if (!mp || host) { inSince = 0; askN = 0; return; }
            if (!inSince) { inSince = Date.now(); return; }
            if (pinnedGid || askN >= 3 || Date.now() - inSince < 8000 * (askN + 1)) return;
            askN++;
            if (typeof enviarMensajeEnRed === 'function') enviarMensajeEnRed({ tipo: 'grupo_pedir', uid: me(), name: myName() });
        } catch (e) { /* nada */ }
    }, 2000);
    // (anfitrión) alguien se fue; si ya no queda nadie más, ese fue el último
    window.mbwWorldGroupLeft = function (uid, name, nobodyLeft) {
        const gid = (typeof mbwom !== 'undefined' && mbwom.world) ? mbwom.world.mbweGroupId : null;
        if (!window.mbwIsGroup(gid)) return;
        // (ya no se escribe en el chat del grupo quién se fue ni quién fue el último: solo se anota en silencio)
        const d = db(); if (d) d.ref(window.mbwGroupRef(gid) + '/lastLeft').set({ uid: uid || '', name: String(name || 'Player'), at: TS() });
    };
    // (anfitrión) cierra la sala: él es el último en irse
    window.mbwWorldGroupClosing = function () {
        const gid = (typeof mbwom !== 'undefined' && mbwom.world) ? mbwom.world.mbweGroupId : null;
        if (!window.mbwIsGroup(gid)) return;
        const n = myName();
        const d = db(); if (d) d.ref(window.mbwGroupRef(gid) + '/lastLeft').set({ uid: me() || '', name: n, at: TS() });
        unpinBubble();
    };
    // 🫧 la burbuja fija del grupo del mundo (mientras estás en la sala)
    let pinnedGid = null;
    function leftGroups() { try { const m = JSON.parse(localStorage.getItem('mbw_left_groups') || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } }
    window.mbwGroupLeftLocally = function (gid) { return !!leftGroups()[gid]; };
    function pinBubble(gid) {
        if (!window.mbwChatHead || !gid || leftGroups()[gid]) return;
        pinnedGid = gid;
        groupInfo(gid).then(function (g) { window.mbwChatHead.pin(gid, (g && g.name) || T('grp_world', 'World group'), okPfp(g && g.pfp) ? g.pfp : GROUP_PFP, true); });
    }
    function unpinBubble() { if (pinnedGid && window.mbwChatHead) window.mbwChatHead.unpin(pinnedGid, true); pinnedGid = null; }
    window.mbwWorldGroupBubble = pinBubble;
    window.mbwWorldGroupUnbubble = unpinBubble;
    window.mbwWorldGroupId = function () { return pinnedGid; };
    // al salir de la sala, la burbuja fija se quita
    setInterval(function () { try { if (pinnedGid && !(typeof isMultiplayer !== 'undefined' && isMultiplayer)) unpinBubble(); } catch (e) { /* nada */ } }, 2000);

    // 🚪 salir de un grupo: ya no eres miembro, no te llegan sus mensajes y el chat sale de tu lista.
    //    (al volver a entrar al mundo no te vuelven a meter: queda anotado en el grupo, en "left")
    window.mbwGroupLeave = function (gid) {
        const d = db(), uid = me(); if (!d || !uid || !window.mbwIsGroup(gid)) return Promise.resolve(false);
        const base = window.mbwGroupRef(gid);
        return d.ref(base + '/members/' + uid).remove().then(function () {
            delete memberCache[gid];
            return d.ref(base + '/left/' + uid).set(TS()).catch(function () { /* nada */ });
        }).then(function () {
            systemMsg(gid, 'leftgrp', { name: myName() }, myName() + ' left');
            try { const m = leftGroups(); m[gid] = Date.now(); localStorage.setItem('mbw_left_groups', JSON.stringify(m)); } catch (e) { /* nada */ }
            if (pinnedGid === gid) unpinBubble();
            return d.ref('user_chats/' + uid + '/' + gid).remove().catch(function () { /* nada */ });
        }).then(function () { return true; });
    };

    // ------------------------------------------------------------------ 📌 fijar mensajes
    window.mbwPinToggle = function (chatId, key, on) {
        const d = db(); if (!d || !chatId || !key) return Promise.resolve();
        return d.ref('private_chats/' + chatId + '/' + key).update(on ? { pinned: true, pinnedBy: myName(), pinnedAt: TS() } : { pinned: null, pinnedBy: null, pinnedAt: null });
    };
    window.mbwPinnedList = function (chatId) {
        const d = db(); if (!d || !chatId) return Promise.resolve([]);
        return d.ref('private_chats/' + chatId).once('value').then(function (s) {
            const out = []; s.forEach(function (c) { const v = c.val(); if (v && v.pinned && !v.isDeleted) out.push({ key: c.key, msg: v }); });
            return out.sort(function (a, b) { return (Number(b.msg.pinnedAt) || 0) - (Number(a.msg.pinnedAt) || 0); });
        });
    };
    window.mbwShowPinned = function (chatId, anchor, onPick) {
        let box = document.getElementById('dc-pins');
        if (box) { box.remove(); return; }
        box = el('div', 'dc-pins'); box.id = 'dc-pins';
        box.appendChild(el('div', 'dc-pins-head', '📌 ' + T('dm_pinned', 'Pinned messages')));
        const list = el('div', 'dc-pins-list'); list.appendChild(el('div', 'dc-pins-empty', T('dm_loading', 'Loading…'))); box.appendChild(list);
        const x = el('button', 'dc-pins-x', '✕'); x.type = 'button'; x.addEventListener('click', function () { box.remove(); }); box.appendChild(x);
        document.body.appendChild(box);
        try { const r = anchor.getBoundingClientRect(); box.style.top = (r.bottom + 6) + 'px'; box.style.left = Math.max(8, Math.min(window.innerWidth - 340, r.right - 330)) + 'px'; } catch (e) { /* nada */ }
        window.mbwPinnedList(chatId).then(function (items) {
            list.textContent = '';
            if (!items.length) { list.appendChild(el('div', 'dc-pins-empty', T('dm_no_pins', 'No pinned messages yet. Right-click a message → Pin.'))); return; }
            items.forEach(function (it) {
                const row = el('div', 'dc-pin-row');
                row.appendChild(el('div', 'dc-pin-who', (it.msg.system ? 'System' : (it.msg.senderName || '?')) + ' · ' + new Date(Number(it.msg.timestamp) || Date.now()).toLocaleDateString()));
                row.appendChild(el('div', 'dc-pin-text', it.msg.system ? window.mbwSystemText(it.msg) : String(it.msg.text || '')));
                const un = el('button', 'dc-pin-un', T('dm_unpin', 'Unpin')); un.type = 'button';
                un.addEventListener('click', function (e) { e.stopPropagation(); window.mbwPinToggle(chatId, it.key, false).then(function () { row.remove(); }); });
                row.appendChild(un);
                row.addEventListener('click', function () { box.remove(); if (typeof onPick === 'function') onPick(it.key); });
                list.appendChild(row);
            });
        });
    };

    // ------------------------------------------------------------------ 🖼 foto del grupo
    // (la imagen se recorta cuadrada y se hace chiquita: 156×156 JPEG, igual que la foto de perfil)
    function shrink(file) {
        return new Promise(function (ok, bad) {
            const rd = new FileReader();
            rd.onerror = bad;
            rd.onload = function (e) {
                const img = new Image();
                img.onerror = bad;
                img.onload = function () {
                    const S = 156, c = document.createElement('canvas'); c.width = S; c.height = S;
                    const side = Math.min(img.width, img.height), ox = (img.width - side) / 2, oy = (img.height - side) / 2;
                    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, ox, oy, side, side, 0, 0, S, S);
                    ok(c.toDataURL('image/jpeg', 0.75));
                };
                img.src = e.target.result;
            };
            rd.readAsDataURL(file);
        });
    }
    window.mbwGroupSetPfp = function (gid, dataUrl) {
        const d = db(); if (!d || !window.mbwIsGroup(gid) || !okPfp(dataUrl)) return Promise.resolve(false);
        return d.ref(window.mbwGroupRef(gid) + '/pfp').set(dataUrl).then(function () {
            return members(gid).then(function (m) {
                Object.keys(m).forEach(function (u) { d.ref('user_chats/' + u + '/' + gid + '/pfp').set(dataUrl).catch(function () { /* nada */ }); });
                systemMsg(gid, 'pfp', { name: myName() }, myName() + ' changed the group picture');
                if (pinnedGid === gid && window.mbwChatHead) groupInfo(gid).then(function (g) { window.mbwChatHead.pin(gid, (g && g.name) || T('grp_world', 'World group'), dataUrl, true); });
                try { window.dispatchEvent(new CustomEvent('mbw-group-pfp', { detail: { gid: gid, pfp: dataUrl } })); } catch (e) { /* nada */ }
                return true;
            });
        });
    };
    // abre el selector de imagen y la pone como foto del grupo
    window.mbwGroupPickPfp = function (gid) {
        if (!window.mbwIsGroup(gid)) return;
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.addEventListener('change', function () {
            const f = inp.files && inp.files[0]; inp.remove();
            if (!f) return;
            shrink(f).then(function (url) { return window.mbwGroupSetPfp(gid, url); }).then(function (ok) {
                if (typeof window.mpToast === 'function') window.mpToast('🖼', ok ? T('grp_pfp_done', 'Group picture changed') : T('grp_pfp_fail', 'The picture could not be changed'));
            }).catch(function () { if (typeof window.mpToast === 'function') window.mpToast('🖼', T('grp_pfp_fail', 'The picture could not be changed')); });
        });
        inp.click();
    };
    window.mbwGroupPfpOf = function (gid) { return groupInfo(gid).then(function (g) { return okPfp(g && g.pfp) ? g.pfp : GROUP_PFP; }); };

    // ------------------------------------------------------------------ 👀 visto en grupos
    const marked = {}, pfpSent = {};
    // hasta qué mensaje leí este grupo (solo se escribe si es más nuevo que lo que ya guardé)
    window.mbwGroupReadMark = function (gid, key) {
        const d = db(), uid = me(); if (!d || !uid || !window.mbwIsGroup(gid) || !key) return;
        if (marked[gid] && marked[gid] >= key) return;
        marked[gid] = key;
        const rec = { k: String(key), t: TS(), n: myName() };
        if (!pfpSent[gid]) { rec.p = okPfp(myPfp()) ? myPfp() : 'assets/default pfp.png'; pfpSent[gid] = true; }
        d.ref(window.mbwGroupRef(gid) + '/reads/' + uid).update(rec).catch(function () { delete marked[gid]; });
    };
    // escuchar quién leyó qué (cb recibe { uid: { k, t, n, p } }); devuelve la función para dejar de escuchar
    window.mbwGroupReadsWatch = function (gid, cb) {
        const d = db(); if (!d || !window.mbwIsGroup(gid)) return function () { /* nada */ };
        const ref = d.ref(window.mbwGroupRef(gid) + '/reads');
        const fn = function (s) { try { cb(s.val() || {}); } catch (e) { console.warn('reads', e); } };
        ref.on('value', fn);
        return function () { try { ref.off('value', fn); } catch (e) { /* nada */ } };
    };
    // pintar las fotitos: debajo del último mensaje que vio cada uno (de los que están cargados)
    //   keys = llaves de los mensajes en orden · rowOf(k) = su fila · where(row) = dónde va la tira dentro de la fila
    window.mbwGroupSeenPaint = function (box, keys, rowOf, reads, where) {
        if (!box) return;
        box.querySelectorAll('.dc-seen-by').forEach(function (n) { n.remove(); });
        if (!reads || !keys || !keys.length) return;
        const uid = me(), at = {};
        Object.keys(reads).forEach(function (u) {
            const r = reads[u]; if (u === uid || !r || typeof r.k !== 'string') return;
            let tgt = null;
            for (let i = keys.length - 1; i >= 0; i--) if (keys[i] <= r.k) { tgt = keys[i]; break; }
            if (!tgt) return;                                              // (lo último que vio es más viejo que lo que se ve)
            (at[tgt] = at[tgt] || []).push({ uid: u, n: String(r.n || '?'), p: okPfp(r.p) ? r.p : 'assets/default pfp.png', t: Number(r.t) || 0 });
        });
        Object.keys(at).forEach(function (k) {
            const row = rowOf(k); if (!row || !row.isConnected) return;
            const list = at[k].sort(function (a, b) { return a.t - b.t; });
            const strip = el('div', 'dc-seen-by');
            const MAX = 8;
            list.slice(0, MAX).forEach(function (r) {
                const im = el('img', 'dc-seen-av'); im.alt = ''; im.draggable = false; im.decoding = 'async';
                im.src = r.p; im.onerror = function () { im.onerror = null; im.src = 'assets/default pfp.png'; };
                let when = ''; try { when = r.t ? ' · ' + new Date(r.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''; } catch (e) { /* nada */ }
                im.title = T('grp_seen_by', 'Seen by {name}', { name: r.n }) + when;
                strip.appendChild(im);
            });
            if (list.length > MAX) strip.appendChild(el('span', 'dc-seen-more', '+' + (list.length - MAX)));
            strip.title = T('grp_seen_by', 'Seen by {name}', { name: list.map(function (r) { return r.n; }).join(', ') });
            const host = where ? where(row) : row;
            if (host === 'after') row.after(strip); else host.appendChild(strip);   // ('after' = en su propia línea, debajo de la fila)
        });
    };

    // ------------------------------------------------------------------ 🧵 hilos
    const threadPath = function (chatId, key) { return chatId + '__t__' + key; };
    window.mbwThreadCreate = function (chatId, key, msg) {
        const d = db(); if (!d || !chatId || !key) return;
        const def = String((msg && msg.text) || '').replace(/\s+/g, ' ').slice(0, 40) || T('dm_thread', 'Thread');
        askName(T('dm_thread_name', 'Thread name:'), def, function (name) {
            const nm = String(name).trim().slice(0, 60) || def;
            d.ref('private_chats/' + chatId + '/' + key + '/thread').set({ name: nm, count: 0, by: myName(), created: TS() }).then(function () { window.mbwThreadOpen(chatId, key); });
        });
    };
    // una ventanita para escribir el nombre del hilo (window.prompt no funciona en la app de PC)
    function askName(label, def, done) {
        const old = document.getElementById('dc-ask'); if (old) old.remove();
        const bg = el('div', 'dc-ask-bg'); bg.id = 'dc-ask';
        const box = el('form', 'dc-ask');
        box.appendChild(el('div', 'dc-ask-title', '🧵 ' + label));
        const inp = el('input', 'dc-ask-in'); inp.type = 'text'; inp.maxLength = 60; inp.value = def; box.appendChild(inp);
        const row = el('div', 'dc-ask-row');
        const no = el('button', 'dc-ask-no', T('cancel', 'Cancel')); no.type = 'button';
        const ok = el('button', 'dc-ask-ok', T('dm_create_thread', 'Create thread')); ok.type = 'submit';
        row.appendChild(no); row.appendChild(ok); box.appendChild(row); bg.appendChild(box);
        document.body.appendChild(bg);
        ['keydown', 'keyup', 'keypress'].forEach(function (n) { inp.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'keydown' && e.key === 'Escape') bg.remove(); }); });
        no.addEventListener('click', function () { bg.remove(); });
        bg.addEventListener('mousedown', function (e) { if (e.target === bg) bg.remove(); });
        box.addEventListener('submit', function (e) { e.preventDefault(); bg.remove(); done(inp.value); });
        setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) { /* nada */ } }, 20);
    }
    let thr = null;
    window.mbwThreadOpen = function (chatId, key) {
        const d = db(); if (!d || !chatId || !key) return;
        window.mbwThreadClose();
        const host = document.getElementById('full-chat-active') || document.body;
        const p = el('div', 'dc-thread'); p.id = 'dc-thread';
        const head = el('div', 'dc-thread-head'); const ttl = el('span', 'dc-thread-title', '🧵 …'); head.appendChild(ttl);
        const x = el('button', 'dc-thread-x', '✕'); x.type = 'button'; x.addEventListener('click', window.mbwThreadClose); head.appendChild(x);
        const origin = el('div', 'dc-thread-origin');
        const list = el('div', 'dc-thread-list');
        const form = el('form', 'dc-thread-form'); const inp = el('input', 'dc-thread-in'); inp.type = 'text'; inp.maxLength = 1000; inp.placeholder = T('dm_thread_ph', 'Reply in the thread…');
        const send = el('button', 'dc-thread-send', '➤'); send.type = 'submit'; form.appendChild(inp); form.appendChild(send);
        [head, origin, list, form].forEach(function (n) { p.appendChild(n); });
        host.appendChild(p);
        ['keydown', 'keyup', 'keypress'].forEach(function (n) { inp.addEventListener(n, function (e) { e.stopPropagation(); }); });
        const parentRef = d.ref('private_chats/' + chatId + '/' + key);
        parentRef.once('value').then(function (s) {
            const m = s.val() || {};
            ttl.textContent = '🧵 ' + String((m.thread && m.thread.name) || T('dm_thread', 'Thread'));
            origin.textContent = (m.senderName || '?') + ': ' + String(m.text || '');
        });
        const ref = d.ref('private_chats/' + threadPath(chatId, key));
        const onAdd = function (snap) {
            const m = snap.val() || {};
            const row = el('div', 'dc-thread-msg');
            const h = el('div', 'dc-thread-who'); h.appendChild(el('b', null, String(m.senderName || '?'))); h.appendChild(el('span', null, ' ' + new Date(Number(m.timestamp) || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
            row.appendChild(h);
            const t = el('div', 'dc-thread-text'); if (typeof dmFillText === 'function') dmFillText(t, String(m.text || '')); else t.textContent = String(m.text || '');
            row.appendChild(t);
            list.appendChild(row); list.scrollTop = list.scrollHeight;
        };
        ref.on('child_added', onAdd);
        thr = { ref: ref, cb: onAdd, el: p, chatId: chatId, key: key };
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            const text = inp.value.trim(); if (!text) return;
            inp.value = '';
            ref.push({ sender: me(), senderName: myName(), text: text, timestamp: TS() });
            parentRef.child('thread').update({ count: INC(1), last: TS(), lastBy: myName() });
        });
        if (!document.body.classList.contains('is-touch')) setTimeout(function () { try { inp.focus(); } catch (e) { /* nada */ } }, 30);   // (📱 sin teclado al abrir el hilo)
    };
    window.mbwThreadClose = function () { if (thr) { try { thr.ref.off('child_added', thr.cb); } catch (e) { /* nada */ } if (thr.el) thr.el.remove(); thr = null; } };
    window.mbwThreadState = function () { return thr ? { chatId: thr.chatId, key: thr.key } : null; };
})();

// ######################################################################## mini-chat.js
// =====================================================================
// 💬 MINI CHAT (como las burbujas de Messenger)
// =====================================================================
// Al tocar la burbuja redonda de una persona (scripts/ui-modes.js → mbwChatHead) se abre esta mini ventana flotante, abajo a la
// derecha, encima de lo que estés haciendo. Tiene lo mismo que el chat grande:
//   · mensajes con separadores por día, "Visto / Enviado", "está escribiendo…", activo ahora, cargar mensajes anteriores
//   · al pasar el mouse por un mensaje: reaccionar 😀, responder ↩, editar ✎ (los míos) y ⋯ (más)
//   · clic derecho en un mensaje: reacciones rápidas (+ el selector completo), responder, editar, copiar, eliminar (los míos)
//   · reacciones con emojis y con los emotes propios (:minifrank:), VARIAS por persona; tocar una reacción la pone o la quita
//   · caja de escribir con emojis/emotes, barra de "Respondiendo a…" / "Editando mensaje" (Esc cancela), ↑ edita el último mío
//   · menú ⋮: silenciar, archivar, añadir/eliminar amigo, bloquear
//   · "—" (o un clic en la cabecera, o en su burbuja) la minimiza: vuelve a ser solo la burbuja con la foto. "✕" cierra. "⤢" abre el chat grande.
// Usa los mismos datos que el chat grande (private_chats/, user_chats/, typing_status/, users_status/), envía con window.dmSendTo
// (multiplayer.js) y reacciona con window.toggleReaction (chat-dm.js), así todo queda guardado exactamente igual.
// Todo el texto que llega de otras personas entra como TEXTO (textContent / dmFillText): un mensaje raro no puede ejecutar nada.
// =====================================================================
(function () {
    'use strict';

    const FIRST = 30;                                      // mensajes que se bajan al abrir (los últimos)
    const PAGE = 20;                                       // cuántos más con "Cargar mensajes anteriores"
    const GROUP_MS = 7 * 60 * 1000;                        // mensajes seguidos de la misma persona (7 min) van juntitos
    const DELETED_TEXT = '🚫 Este mensaje fue eliminado'; // (el mismo texto que guarda el chat grande)
    const DEFAULT_PFP = 'assets/default pfp.png';
    const T = function (k, fb, vars) {
        if (typeof window.tmsg === 'function') return window.tmsg(k, fb, vars || null);
        let s = fb; if (vars) Object.keys(vars).forEach(function (n) { s = s.replace('{' + n + '}', vars[n]); }); return s;
    };
    const dmt = function (k, fb) { return (typeof dmT === 'function') ? dmT(k, fb) : fb; };
    const ICON = function (name) { try { return (typeof DM_ICONS !== 'undefined' && DM_ICONS[name]) || ''; } catch (e) { return ''; } };
    function myUid() { try { return localStorage.getItem('mbw_uid'); } catch (e) { return null; } }
    function myName() { try { return localStorage.getItem('mbw_username') || 'Player'; } catch (e) { return 'Player'; } }
    function db() { try { return (typeof database !== 'undefined' && database) ? database : null; } catch (e) { return null; } }
    function safePfp(u) { u = String(u || ''); return /^(assets\/|data:image\/|https:\/\/)/.test(u) ? u : DEFAULT_PFP; }
    function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function focusHidden() { return typeof window.mbwFocusModeActive === 'function' && window.mbwFocusModeActive(); }
    function iconBtn(cls, svgName, fallback, title, fn) {
        const b = el('button', cls); b.type = 'button';
        const svg = ICON(svgName);
        if (svg) b.innerHTML = svg; else b.textContent = fallback;   // (svg = constante fija de chat-dm.js, no viene de usuarios)
        if (title) { b.title = title; b.setAttribute('aria-label', title); }
        b.addEventListener('click', function (e) { e.stopPropagation(); fn(b); });
        return b;
    }
    function menuOpen() { const m = document.getElementById('chat-context-menu'); return !!(m && m.style.display !== 'none' && m.offsetWidth > 0); }
    function closeMenu() { const m = document.getElementById('chat-context-menu'); if (m) m.style.display = 'none'; }

    const mc = {
        root: null, uid: null, who: '', face: '', chatId: null, open: false, token: 0, loaded: false,
        msgs: new Map(),                                   // key -> mensaje (los que se ven)
        subs: [],                                          // [ref, evento, función] para apagarlos al cerrar
        hasMore: false, loadingOlder: false,
        reply: null,                                       // { msgId, senderName, text } al responder
        edit: null,                                        // clave del mensaje mío que se está editando
        drafts: {}, typingSent: 0, typingTimer: null, typingChat: null, readTimer: null, renderTimer: null, stickNext: false,
        lastStatus: null, theyType: false, focusAtOpen: false
    };

    // ------------------------------------------------------------------ la ventana
    function build() {
        if (mc.root) return;
        const r = el('div', 'mc'); r.id = 'mini-chat'; r.setAttribute('role', 'dialog');
        const head = el('div', 'mc-head');
        const pfp = el('img', 'mc-pfp'); pfp.alt = ''; pfp.onerror = function () { pfp.onerror = null; pfp.src = DEFAULT_PFP; };
        const who = el('div', 'mc-who');
        const name = el('div', 'mc-name'); const status = el('div', 'mc-status');
        who.appendChild(name); who.appendChild(status);
        const muted = el('span', 'mc-muted'); muted.innerHTML = ICON('bellOff');
        const menu = iconBtn('mc-btn mc-menu', 'kebab', '⋮', '', openHeadMenu);
        const full = iconBtn('mc-btn mc-full', '', '⤢', '', openFull);
        const min = iconBtn('mc-btn mc-min', '', '—', '', minimize);
        const x = iconBtn('mc-btn mc-close', '', '✕', '', function () { close(); });
        [pfp, who, muted, menu, full, min, x].forEach(function (n) { head.appendChild(n); });
        head.addEventListener('click', minimize);          // como en Messenger: tocar la cabecera la minimiza
        const msgs = el('div', 'mc-msgs'); msgs.setAttribute('role', 'log'); msgs.setAttribute('aria-live', 'polite');
        const typing = el('div', 'mc-typing');
        const note = el('div', 'mc-note');
        const bar = el('div', 'mc-bar'); bar.hidden = true;
        const comp = el('div', 'mc-compose');
        const emoji = iconBtn('mc-emoji', 'emoji', '😀', '', function (b) { window.dmOpenEmojiInsert && window.dmOpenEmojiInsert(b, insertAtCursor); });
        const input = el('textarea', 'mc-in'); input.rows = 1; input.maxLength = 2000; input.spellcheck = true;
        const send = el('button', 'mc-send'); send.type = 'button';
        if (ICON('send')) send.innerHTML = ICON('send'); else send.textContent = '➤';
        comp.appendChild(emoji); comp.appendChild(input); comp.appendChild(send);
        [head, msgs, typing, note, bar, comp].forEach(function (n) { r.appendChild(n); });
        document.body.appendChild(r);
        if (window.dmAttachEmoteSuggest) window.dmAttachEmoteSuggest(input);   // sugerencias al escribir ":"
        input.addEventListener('keydown', onKey);
        input.addEventListener('keyup', function (e) { e.stopPropagation(); });
        input.addEventListener('input', function () { autoSize(); updateSendBtn(); if (input.value.trim()) typingPing(); else stopTyping(); });
        send.addEventListener('click', sendNow);
        msgs.addEventListener('wheel', function (e) { e.stopPropagation(); if (e.deltaY < 0 && msgs.scrollTop <= 0) loadOlder(); }, { passive: true });   // la rueda no hace zoom en el mapa
        r.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        Object.assign(mc, { root: r, pfp: pfp, name: name, status: status, mutedEl: muted, msgsEl: msgs, typing: typing, note: note, bar: bar, input: input, send: send,
            btnMenu: menu, btnFull: full, btnMin: min, btnClose: x, btnEmoji: emoji });
        texts();
    }
    function setTip(b, k, fb) { const t = T(k, fb); b.title = t; b.setAttribute('aria-label', t); }
    function texts() {
        if (!mc.root) return;
        mc.root.setAttribute('aria-label', T('mc_title', 'Chat with {name}', { name: mc.who || '' }));
        setTip(mc.btnMenu, 'mc_menu', 'Options');
        setTip(mc.btnFull, 'mc_full', 'Open in the big chat');
        setTip(mc.btnMin, 'mc_min', 'Minimize');
        setTip(mc.btnClose, 'mc_close', 'Close chat');
        setTip(mc.btnEmoji, 'mc_emoji', 'Emojis and emotes');
        setTip(mc.send, 'mc_send', 'Send');
        mc.input.placeholder = T('mc_placeholder', 'Write a message…');
        mc.mutedEl.title = T('mc_muted', 'Muted');
        paintStatus(); paintTyping(); paintNote(); paintBar(); paintMuted();
        if (mc.uid) renderMsgs({ keep: true });
    }
    // Alto de la caja de escribir según lo escrito. Si la ventanita todavía no se ve (recién abierta), el navegador dice
    // que el texto mide 0: antes la caja se quedaba "aplastada" con ese 0; ahora se deja con su alto normal.
    function autoSize() {
        const i = mc.input;
        i.style.height = 'auto';
        const h = i.scrollHeight;
        if (!h || !i.offsetParent) { i.style.height = ''; return; }
        i.style.height = Math.min(Math.max(h + 2, 36), 110) + 'px';
    }
    function updateSendBtn() { mc.send.disabled = !mc.input.value.trim() || isBlockedNow(); }
    function isBlockedNow() { return !!(mc.uid && typeof window.isBlocked === 'function' && window.isBlocked(mc.uid)); }
    function paintNote() {
        const b = isBlockedNow();
        mc.note.textContent = b ? T('mc_blocked', 'You blocked this person. Unblock them to write.') : '';
        mc.note.style.display = b ? '' : 'none';
        mc.input.disabled = b;
        updateSendBtn();
    }
    function paintMuted() { if (mc.mutedEl) mc.mutedEl.style.display = (mc.uid && typeof window.isChatMuted === 'function' && window.isChatMuted(mc.uid)) ? '' : 'none'; }
    function insertAtCursor(text) {
        const i = mc.input;
        const s = typeof i.selectionStart === 'number' ? i.selectionStart : i.value.length;
        const e = typeof i.selectionEnd === 'number' ? i.selectionEnd : s;
        i.value = i.value.slice(0, s) + text + i.value.slice(e);
        const pos = s + text.length;
        i.focus(); try { i.setSelectionRange(pos, pos); } catch (err) { /* nada */ }
        i.dispatchEvent(new Event('input'));
    }
    // En Zen / pantalla completa la ventana se esconde... salvo que la hayas abierto ahí mismo (desde el globito de aviso)
    function visibleNow() { return mc.open && !!mc.uid && (!focusHidden() || mc.focusAtOpen); }
    function paintVisibility() {
        if (!focusHidden()) mc.focusAtOpen = false;
        if (!mc.root) return;
        const v = visibleNow();
        mc.root.classList.toggle('show', v);
        document.body.classList.toggle('has-mini-chat', v);
    }

    // ------------------------------------------------------------------ dibujar los mensajes
    function tsOf(m) { const n = Number(m && m.timestamp); return n > 0 ? n : Date.now(); }
    function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
    function dayLabel(ts) { return (typeof dmDayLabel === 'function') ? dmDayLabel(ts) : new Date(ts).toLocaleDateString(); }
    // solo la hora (el día ya lo dicen los separadores "Hoy", "Ayer"...)
    function fmtTime(ts) { try { return (typeof dmTime === 'function') ? dmTime(ts) : new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
    function sortedKeys() { return Array.from(mc.msgs.keys()).sort(); }
    function canGroup(prev, m) {
        if (!prev || m.replyTo) return false;
        if (prev.sender !== m.sender) return false;
        const a = tsOf(prev), b = tsOf(m);
        return dayKey(a) === dayKey(b) && Math.abs(b - a) < GROUP_MS;
    }
    function nameOf(uid, m) { return uid === myUid() ? myName() : (isGroupId(mc.uid) ? String((m && m.senderName) || '?') : (uid === mc.uid ? mc.who : '?')); }
    function nearBottom() { const b = mc.msgsEl; return b.scrollHeight - b.scrollTop - b.clientHeight < 60; }
    function toBottom() { const b = mc.msgsEl; b.scrollTop = b.scrollHeight; requestAnimationFrame(function () { b.scrollTop = b.scrollHeight; }); }
    function scheduleRender(stick) {
        if (stick) mc.stickNext = true;
        if (mc.renderTimer) return;
        mc.renderTimer = setTimeout(function () { mc.renderTimer = null; const s = mc.stickNext || nearBottom(); mc.stickNext = false; renderMsgs({ stick: s }); }, 0);
    }
    function renderMsgs(opts) {
        opts = opts || {};
        const box = mc.msgsEl;
        if (!box) return;
        const prevH = box.scrollHeight, prevTop = box.scrollTop;
        const stick = opts.keep ? nearBottom() : !!opts.stick;
        box.textContent = '';
        const keys = sortedKeys();
        const me = myUid();
        if (mc.hasMore) {
            const b = el('button', 'mc-older', mc.loadingOlder ? dmt('dm_loading', 'Loading…') : dmt('dm_load_older', 'Load older messages'));
            b.type = 'button'; b.disabled = mc.loadingOlder; b.addEventListener('click', loadOlder);
            box.appendChild(b);
        } else if (!keys.length && mc.loaded) box.appendChild(el('div', 'mc-empty', T('mc_empty', 'No messages yet. Say hi!')));
        let lastMine = null;
        for (let i = keys.length - 1; i >= 0; i--) { const m = mc.msgs.get(keys[i]); if (m.sender === me && !m.isDeleted) { lastMine = keys[i]; break; } }
        let prev = null, lastDay = '';
        keys.forEach(function (k) {
            const m = mc.msgs.get(k);
            const ts = tsOf(m), day = dayKey(ts);
            if (day !== lastDay) { const d = el('div', 'mc-day'); d.appendChild(el('span', null, dayLabel(ts))); box.appendChild(d); lastDay = day; prev = null; }
            box.appendChild(buildRow(k, m, canGroup(prev, m), k === lastMine));
            prev = m;
        });
        // 👥 en un grupo: las fotitos de quién vio hasta dónde
        if (isGroupId(mc.uid) && window.mbwGroupSeenPaint) window.mbwGroupSeenPaint(box, keys, function (k) { return box.querySelector('[data-key="' + k + '"]'); }, mc.reads, null);
        if (opts.anchorOlder) box.scrollTop = box.scrollHeight - prevH + prevTop;
        else if (stick) toBottom();
        else box.scrollTop = prevTop;
    }
    function buildRow(k, m, cont, isLastMine) {
        const me = myUid();
        if (m && m.system) {                                      // 🤖 aviso del sistema (grupos)
            const sr = el('div', 'mc-sys', window.mbwSystemText ? window.mbwSystemText(m) : String(m.text || ''));
            sr.dataset.key = k; sr.title = fmtTime(tsOf(m));
            sr.addEventListener('contextmenu', function (e) { e.preventDefault(); e.stopPropagation(); openMsgMenu(e.clientX, e.clientY, k); });
            return sr;
        }
        const mine = m.sender === me;
        const row = el('div', 'mc-row ' + (mine ? 'me' : 'them') + (cont ? ' cont' : '') + (m.isDeleted ? ' deleted' : ''));
        row.dataset.key = k;
        if (!mine && !cont && isGroupId(mc.uid)) row.appendChild(el('div', 'mc-author', String(m.senderName || '?').slice(0, 40)));
        const line = el('div', 'mc-line');
        const b = el('div', 'mc-bubble');
        if (m.replyTo && typeof m.replyTo === 'object' && !m.isDeleted) {
            const q = el('div', 'mc-quote');
            q.appendChild(el('span', 'mc-quote-name', String(m.replyTo.senderName || '?').slice(0, 30)));
            const qt = el('span', 'mc-quote-text');
            qt.textContent = String(m.replyTo.text == null ? '' : m.replyTo.text).replace(/\s+/g, ' ').slice(0, 120);
            q.appendChild(qt);
            q.addEventListener('click', function (e) { e.stopPropagation(); jumpTo(m.replyTo.msgId); });
            b.appendChild(q);
        }
        const t = el('div', 'mc-text');
        if (m.isDeleted) { t.classList.add('deleted'); t.textContent = T('mc_deleted', 'Message deleted'); }
        else if (typeof dmFillText === 'function') { try { dmFillText(t, String(m.text == null ? '' : m.text)); } catch (e) { t.textContent = String(m.text == null ? '' : m.text); } }
        else t.textContent = String(m.text == null ? '' : m.text);
        b.appendChild(t);
        if (m.isEdited && !m.isDeleted) b.appendChild(el('span', 'mc-edited', T('mc_edited', '(edited)')));
        if (m.pinned && !m.isDeleted) b.appendChild(el('span', 'mc-pin', '📌'));
        if (m.thread && typeof m.thread === 'object' && !m.isDeleted) {
            const n = Number(m.thread.count) || 0;
            const chip = el('button', 'mc-thread', '🧵 ' + String(m.thread.name || 'Thread').slice(0, 40) + ' · ' + n);
            chip.type = 'button';
            chip.addEventListener('click', function (e) { e.stopPropagation(); const cid = mc.chatId; openFull(); setTimeout(function () { window.mbwThreadOpen && window.mbwThreadOpen(cid, k); }, 450); });
            b.appendChild(chip);
        }
        b.title = fmtTime(tsOf(m));
        line.appendChild(b);
        if (!m.isDeleted) line.appendChild(buildTools(k, mine));
        row.appendChild(line);
        if (!m.isDeleted && typeof dmReactionList === 'function') {
            const list = dmReactionList(m);
            if (list.length) row.appendChild(buildReactions(k, list));
        }
        if (isLastMine && !isGroupId(mc.uid)) {          // (en un grupo: las fotitos de quién lo vio)
            const read = m.status === 'read';
            // las palomitas se dibujan aquí mismo (juntas, en una línea con el texto); el texto "✓✓" lo cambiaba
            // el sistema de íconos por dos dibujos que la ventanita ponía uno ENCIMA del otro
            const st = el('div', read ? 'mc-seen' : 'mc-sent');
            st.setAttribute('data-no-icons', '');
            st.innerHTML = window.mbwTicksSVG(read);
            st.appendChild(document.createTextNode(read ? T('mc_seen', 'Seen') : dmt('dm_sent', 'Sent')));
            row.appendChild(st);
        }
        row.addEventListener('contextmenu', function (e) { e.preventDefault(); e.stopPropagation(); openMsgMenu(e.clientX, e.clientY, k); });
        return row;
    }
    function buildTools(k, mine) {
        const t = el('div', 'mc-tools');
        t.appendChild(iconBtn('mc-tool mc-t-react', 'emoji', '😀', dmt('dm_react', 'Add reaction'), function (b) { window.dmOpenReactPicker(b, reactCtx(k)); }));
        t.appendChild(iconBtn('mc-tool mc-t-reply', 'reply', '↩', dmt('dm_reply', 'Reply'), function () { startReply(k); }));
        if (mine) t.appendChild(iconBtn('mc-tool mc-t-edit', 'edit', '✎', dmt('dm_edit', 'Edit'), function () { startEdit(k); }));
        t.appendChild(iconBtn('mc-tool mc-t-more', 'more', '⋯', dmt('dm_more', 'More'), function (b) { const r = b.getBoundingClientRect(); openMsgMenu(r.left, r.bottom + 4, k); }));
        return t;
    }
    function buildReactions(k, list) {
        const me = myUid();
        const wrap = el('div', 'mc-reacts');
        list.forEach(function (r) {
            const mine = r.uids.indexOf(me) >= 0;
            const b = el('button', 'mc-react' + (mine ? ' mine' : ''));
            b.type = 'button';
            b.title = r.uids.map(nameOf).join(', ');
            b.setAttribute('aria-pressed', mine ? 'true' : 'false');
            b.dataset.emoji = r.emoji;
            if (typeof window.dmReactionGlyph === 'function') b.appendChild(window.dmReactionGlyph(r.emoji, 'mc-react-emoji'));
            else b.appendChild(el('span', 'mc-react-emoji', r.emoji));
            b.appendChild(el('span', 'mc-react-n', String(r.uids.length)));
            b.addEventListener('click', function (e) { e.stopPropagation(); reactCtx(k).toggle(r.emoji); });
            wrap.appendChild(b);
        });
        return wrap;
    }
    function jumpTo(key) {
        const row = key && mc.msgsEl.querySelector('.mc-row[data-key="' + (window.CSS && CSS.escape ? CSS.escape(key) : key) + '"]');
        if (!row) return;
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        row.classList.remove('mc-flash'); void row.offsetWidth; row.classList.add('mc-flash');
        setTimeout(function () { row.classList.remove('mc-flash'); }, 1600);
    }

    // ------------------------------------------------------------------ acciones sobre un mensaje
    // Mis reacciones de un mensaje y cómo cambiar una (lo usan los botones, el selector y el menú)
    function reactCtx(k) {
        return {
            mine: function () { const m = mc.msgs.get(k) || {}; return (typeof dmUserReactions === 'function') ? dmUserReactions((m.reactions || {})[myUid()]) : {}; },
            toggle: function (emoji) {
                if (typeof window.toggleReaction !== 'function') return Promise.resolve(null);
                return window.toggleReaction(k, emoji, mc.chatId).then(function (res) { refreshMsg(k); return res; });
            }
        };
    }
    // Vuelve a leer UN mensaje (los anteriores que se cargaron a mano no se escuchan en vivo)
    function refreshMsg(k) {
        const d = db(); if (!d || !mc.chatId || !k) return;
        const token = mc.token;
        d.ref('private_chats/' + mc.chatId + '/' + k).once('value').then(function (s) {
            if (token !== mc.token) return;
            const v = s.val();
            if (v && typeof v === 'object') { mc.msgs.set(k, v); scheduleRender(); }
        }).catch(function () { /* sin conexión */ });
    }
    function openMsgMenu(x, y, k) {
        const m = mc.msgs.get(k);
        if (!m || m.isDeleted || typeof window.dmOpenMenu !== 'function') return;
        const mine = m.sender === myUid();
        window.dmOpenMenu(x, y, function (menu) {
            if (typeof dmAddReactStrip === 'function') { dmAddReactStrip(menu, k, false, reactCtx(k)); menu.appendChild(el('div', 'dc-menu-sep')); }
            if (!m.system) window.dmMenuItem(menu, dmt('dm_reply', 'Reply'), ICON('reply'), function () { startReply(k); });
            if (mine && !m.system) window.dmMenuItem(menu, dmt('dm_edit_msg', 'Edit message'), ICON('edit'), function () { startEdit(k); });
            window.dmMenuItem(menu, dmt('dm_copy', 'Copy text'), ICON('copy'), function () { copyText(k); });
            if (window.mbwPinToggle) {                     // 📌 fijar / quitar
                const pinned = !!m.pinned;
                window.dmMenuItem(menu, '📌 ' + (pinned ? dmt('dm_unpin', 'Unpin message') : dmt('dm_pin', 'Pin message')), null, function () { window.mbwPinToggle(mc.chatId, k, !pinned); });
            }
            if (mine && !m.system) { menu.appendChild(el('div', 'dc-menu-sep')); window.dmMenuItem(menu, dmt('dm_delete', 'Delete message'), ICON('trash'), function () { deleteMsg(k); }, true); }
        });
    }
    function startReply(k) {
        const m = mc.msgs.get(k); if (!m || m.isDeleted) return;
        mc.edit = null;
        mc.reply = { msgId: k, senderName: m.sender === myUid() ? myName() : (isGroupId(mc.uid) ? (m.senderName || '?') : (mc.who || m.senderName || '?')), text: String(m.text == null ? '' : m.text).slice(0, 200) };
        paintBar(); mc.input.focus();
    }
    function cancelReply() { mc.reply = null; paintBar(); }
    function startEdit(k) {
        const m = mc.msgs.get(k); if (!m || m.isDeleted || m.sender !== myUid()) return;
        if (mc.chatId && !mc.edit) mc.drafts[mc.chatId] = mc.input.value;
        mc.reply = null; mc.edit = k;
        mc.input.value = String(m.text == null ? '' : m.text);
        autoSize(); updateSendBtn(); paintBar();
        mc.input.focus(); try { mc.input.setSelectionRange(mc.input.value.length, mc.input.value.length); } catch (e) { /* nada */ }
    }
    function cancelEdit() {
        mc.edit = null;
        mc.input.value = (mc.chatId && mc.drafts[mc.chatId]) || '';
        autoSize(); updateSendBtn(); paintBar();
    }
    function paintBar() {
        if (!mc.bar) return;
        mc.bar.textContent = '';
        if (!mc.reply && !mc.edit) { mc.bar.hidden = true; return; }
        const t = el('div', 'mc-bar-text');
        if (mc.edit) { t.appendChild(el('strong', null, dmt('dm_editing', 'Editing message'))); t.appendChild(el('span', 'mc-bar-sub', ' · ' + dmt('dm_esc_cancel', 'Esc to cancel'))); }
        else { t.appendChild(document.createTextNode(dmt('dm_replying_to', 'Replying to') + ' ')); t.appendChild(el('strong', null, mc.reply.senderName)); t.appendChild(el('span', 'mc-bar-sub', ' ' + mc.reply.text.replace(/\s+/g, ' ').slice(0, 60))); }
        mc.bar.appendChild(t);
        mc.bar.appendChild(iconBtn('mc-bar-x', 'close', '✕', dmt('dm_cancel', 'Cancel'), function () { if (mc.edit) cancelEdit(); else cancelReply(); mc.input.focus(); }));
        mc.bar.hidden = false;
    }
    function copyText(k) {
        const m = mc.msgs.get(k); if (!m) return;
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(String(m.text || '')).catch(function () { /* sin permiso */ }); } catch (e) { /* nada */ }
    }
    // Si lo que cambió es el ÚLTIMO mensaje, la lista de chats de los dos también muestra el texto nuevo
    function syncLast(k, text) {
        const keys = sortedKeys();
        if (keys[keys.length - 1] !== k) return;
        const d = db(), me = myUid(); if (!d || !me || !mc.uid) return;
        ['user_chats/' + me + '/' + mc.uid, 'user_chats/' + mc.uid + '/' + me].forEach(function (p) {
            const ref = d.ref(p);
            ref.once('value').then(function (s) { if (s.exists()) ref.update({ lastMsg: text }); }).catch(function () { /* nada */ });
        });
    }
    function deleteMsg(k) {
        const d = db(), m = mc.msgs.get(k);
        if (!d || !m || m.sender !== myUid() || !mc.chatId) return;
        d.ref('private_chats/' + mc.chatId + '/' + k).update({ isDeleted: true, text: DELETED_TEXT })
            .then(function () { syncLast(k, DELETED_TEXT); refreshMsg(k); })
            .catch(function (err) { console.error('No se pudo borrar:', err); });
        if (mc.edit === k) cancelEdit();
    }
    function saveEdit(k, text) {
        const d = db(), m = mc.msgs.get(k);
        if (!d || !m || m.sender !== myUid() || !mc.chatId) return false;
        d.ref('private_chats/' + mc.chatId + '/' + k).update({ text: text, isEdited: true })
            .then(function () { syncLast(k, text); refreshMsg(k); })
            .catch(function (err) { console.error('No se pudo editar:', err); });
        return true;
    }

    // ------------------------------------------------------------------ teclado de la caja de escribir
    function onKey(e) {
        e.stopPropagation();                               // las teclas son para escribir, no atajos del editor
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendNow(); return; }
        if (e.key === 'Escape') {
            e.preventDefault();
            if (menuOpen()) { closeMenu(); return; }
            if (mc.edit) { cancelEdit(); return; }
            if (mc.reply) { cancelReply(); return; }
            minimize();
            return;
        }
        // Flecha arriba con la caja vacía = editar mi último mensaje (como en el chat grande)
        if (e.key === 'ArrowUp' && mc.input.value === '' && !mc.edit) {
            const me = myUid(), keys = sortedKeys();
            for (let i = keys.length - 1; i >= 0; i--) { const m = mc.msgs.get(keys[i]); if (m.sender === me && !m.isDeleted) { e.preventDefault(); startEdit(keys[i]); break; } }
        }
    }

    // ------------------------------------------------------------------ escuchar a Firebase (solo el chat abierto en la mini ventana)
    function listen(ref, evt, fn) { ref.on(evt, fn); mc.subs.push([ref, evt, fn]); }
    function detach() {
        mc.subs.forEach(function (s) { try { s[0].off(s[1], s[2]); } catch (e) { /* ya no estaba */ } });
        mc.subs = [];
        if (mc.readsOff) { mc.readsOff(); mc.readsOff = null; }
        mc.reads = null;
        mc.token++;
    }
    function attach() {
        const d = db(); if (!d || !mc.chatId) return;
        const token = ++mc.token;
        const q = d.ref('private_chats/' + mc.chatId).orderByKey().limitToLast(FIRST);
        listen(q, 'child_added', function (snap) {
            if (token !== mc.token) return;
            const v = snap.val(); if (!v || typeof v !== 'object') return;
            const isNew = !mc.msgs.has(snap.key);
            mc.msgs.set(snap.key, v);
            scheduleRender(isNew && v.sender === myUid());
            if (v.sender !== myUid()) scheduleRead();
        });
        listen(q, 'child_changed', function (snap) {
            if (token !== mc.token) return;
            const v = snap.val(); if (!v || typeof v !== 'object') return;
            mc.msgs.set(snap.key, v);
            scheduleRender();
        });
        if (isGroupId(mc.uid) && window.mbwGroupReadsWatch) {   // 👀 quién vio qué
            const off = window.mbwGroupReadsWatch(mc.uid, function (r) { if (token !== mc.token) return; mc.reads = r; scheduleRender(); });
            mc.readsOff = off;
            if (window.mbwGroupPfpOf) window.mbwGroupPfpOf(mc.uid).then(function (p) { if (token === mc.token && mc.pfp) { mc.face = p; mc.pfp.src = safePfp(p); } });
        }
        if (isGroupId(mc.uid)) {                        // 👥 grupo: cuántos miembros (sin "escribiendo" ni "activo")
            listen(d.ref(window.mbwGroupRef(mc.uid) + '/members'), 'value', function (snap) { if (token !== mc.token) return; const n = Object.keys(snap.val() || {}).length; if (mc.status) { mc.status.classList.remove('on'); mc.status.textContent = '👥 ' + n; } });
        } else {
        listen(d.ref('typing_status/' + mc.chatId + '/' + mc.uid), 'value', function (snap) { if (token !== mc.token) return; mc.theyType = snap.val() === true; paintTyping(); if (mc.theyType && nearBottom()) toBottom(); });
        listen(d.ref('users_status/' + mc.uid), 'value', function (snap) { if (token !== mc.token) return; mc.lastStatus = snap.val() || null; paintStatus(); });
        }
        q.once('value').then(function (snap) {
            if (token !== mc.token) return;
            mc.loaded = true;
            mc.hasMore = snap.numChildren() >= FIRST;
            renderMsgs({ stick: true });
        }).catch(function () { mc.loaded = true; });
    }
    function loadOlder() {
        const d = db();
        if (!d || mc.loadingOlder || !mc.hasMore || !mc.chatId) return;
        const keys = sortedKeys(), oldest = keys[0];
        if (!oldest) { mc.hasMore = false; renderMsgs({ keep: true }); return; }
        const token = mc.token;
        mc.loadingOlder = true; renderMsgs({ keep: true });
        d.ref('private_chats/' + mc.chatId).orderByKey().endAt(oldest).limitToLast(PAGE + 1).once('value').then(function (snap) {
            if (token !== mc.token) return;
            let n = 0;
            snap.forEach(function (ch) { const v = ch.val(); if (ch.key !== oldest && !mc.msgs.has(ch.key) && v && typeof v === 'object') { mc.msgs.set(ch.key, v); n++; } });
            mc.hasMore = n >= PAGE; mc.loadingOlder = false;
            renderMsgs({ anchorOlder: true });
        }).catch(function () { mc.loadingOlder = false; renderMsgs({ keep: true }); });
    }
    function paintStatus() {
        const s = mc.lastStatus;
        if (!mc.status) return;
        if (s && s.isOnline) { mc.status.textContent = dmt('dm_active_now', 'Active now'); mc.status.classList.add('on'); }
        else {
            mc.status.classList.remove('on');
            mc.status.textContent = (s && s.lastSeen && typeof window.formatTimeAgo === 'function') ? window.formatTimeAgo(s.lastSeen) : '';
        }
    }
    function paintTyping() {
        if (!mc.typing) return;
        mc.typing.textContent = mc.theyType ? T('mc_typing', '{name} is typing…', { name: mc.who }) : '';
        mc.typing.classList.toggle('on', !!mc.theyType);
    }

    // ------------------------------------------------------------------ leído
    function scheduleRead() { clearTimeout(mc.readTimer); mc.readTimer = setTimeout(markRead, 60); }
    function markRead() {
        const d = db(), me = myUid();
        if (!d || !me || !visibleNow() || document.visibilityState !== 'visible') return;
        const upd = {}; let n = 0;
        mc.msgs.forEach(function (m, key) {
            if (m.sender !== me && m.status !== 'read' && !m.isDeleted && !isGroupId(mc.uid)) {
                upd[key + '/status'] = 'read';
                upd[key + '/readAt'] = firebase.database.ServerValue.TIMESTAMP;
                n++;
            }
        });
        if (n) d.ref('private_chats/' + mc.chatId).update(upd).catch(function () { /* sin conexión */ });
        if (isGroupId(mc.uid) && window.mbwGroupReadMark) { const ks = sortedKeys(); if (ks.length) window.mbwGroupReadMark(mc.chatId, ks[ks.length - 1]); }   // 👀
        const ref = d.ref('user_chats/' + me + '/' + mc.uid);
        ref.once('value').then(function (s) { if (s.exists() && s.val() && s.val().unreadCount) ref.update({ unreadCount: 0 }); }).catch(function () { /* sin conexión */ });
    }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') scheduleRead(); });

    // ------------------------------------------------------------------ "está escribiendo…" (lo que aviso yo)
    function typingPing() {
        const d = db(), me = myUid(); if (!d || !me || !mc.chatId || mc.edit || isGroupId(mc.uid)) return;
        const now = Date.now();
        if (now - mc.typingSent > 2500) {
            const ref = d.ref('typing_status/' + mc.chatId + '/' + me);
            try { ref.set(true); ref.onDisconnect().set(false); } catch (e) { /* sin conexión */ }
            mc.typingSent = now; mc.typingChat = mc.chatId;
        }
        clearTimeout(mc.typingTimer);
        mc.typingTimer = setTimeout(stopTyping, 3000);
    }
    function stopTyping() {
        clearTimeout(mc.typingTimer);
        const d = db(), me = myUid();
        if (d && me && mc.typingSent && mc.typingChat) { try { d.ref('typing_status/' + mc.typingChat + '/' + me).set(false); } catch (e) { /* nada */ } }
        mc.typingSent = 0;
    }

    // ------------------------------------------------------------------ enviar
    function sendNow() {
        const text = mc.input.value.trim();
        if (!text || !mc.uid || isBlockedNow()) return;
        if (mc.edit) {
            if (!saveEdit(mc.edit, text)) return;
            mc.edit = null;
            mc.input.value = (mc.chatId && mc.drafts[mc.chatId]) || '';
            autoSize(); updateSendBtn(); paintBar(); stopTyping();
            mc.input.focus();
            return;
        }
        if (typeof window.dmSendTo !== 'function') return;
        const ok = window.dmSendTo({ uid: mc.uid, name: mc.who, pfp: mc.face }, text, mc.reply ? { replyTo: mc.reply } : null);
        if (!ok) return;
        mc.reply = null; paintBar();
        mc.input.value = '';
        if (mc.chatId) delete mc.drafts[mc.chatId];
        autoSize(); updateSendBtn(); stopTyping();
        mc.stickNext = true;
        mc.input.focus();
    }

    // ------------------------------------------------------------------ menú ⋮ de la cabecera
    function openHeadMenu(btn) {
        const uid = mc.uid, name = mc.who;
        if (!uid || typeof window.dmOpenMenu !== 'function') return;
        const r = btn.getBoundingClientRect();
        window.dmOpenMenu(r.right - 210, r.bottom + 6, function (menu) {
            const muted = typeof window.isChatMuted === 'function' && window.isChatMuted(uid);
            window.dmMenuItem(menu, muted ? dmt('dm_unmute', 'Turn notifications on') : dmt('dm_mute', 'Mute chat'), ICON(muted ? 'bell' : 'bellOff'), function () { if (window.toggleChatMute) window.toggleChatMute(uid); paintMuted(); });
            const arch = typeof window.isChatArchived === 'function' && window.isChatArchived(uid);
            if (isGroupId(uid) && window.mbwGroupPickPfp) window.dmMenuItem(menu, '🖼 ' + dmt('grp_change_pfp', 'Change group picture'), null, function () { window.mbwGroupPickPfp(uid); });
            window.dmMenuItem(menu, arch ? dmt('dm_unarchive', 'Unarchive chat') : dmt('dm_archive', 'Archive chat'), ICON(arch ? 'unarchive' : 'archive'), function () { if (window.toggleChatArchive) window.toggleChatArchive(uid); });
            if (isGroupId(uid)) return;                     // (un grupo: sin amigos / bloquear)
            menu.appendChild(el('div', 'dc-menu-sep'));
            let friends = [];
            try { if (typeof misAmigosConfirmados !== 'undefined' && Array.isArray(misAmigosConfirmados)) friends = misAmigosConfirmados; } catch (e) { friends = []; }
            if (friends.indexOf(uid) >= 0) window.dmMenuItem(menu, '❌ ' + dmt('dm_remove_friend', 'Remove friend'), null, function () { if (window.removeFriend) window.removeFriend(uid, name); }, true);
            else window.dmMenuItem(menu, '➕ ' + dmt('dm_add_friend', 'Add friend'), null, function () { if (window.sendFriendRequest) window.sendFriendRequest(uid, name); });
            window.dmMenuItem(menu, '🚫 ' + dmt('dm_block', 'Block'), null, function () { if (window.blockUser) window.blockUser(uid, name); setTimeout(paintNote, 400); }, true);
        });
    }

    // ------------------------------------------------------------------ abrir / minimizar / cerrar
    function isGroupId(id) { return !!(window.mbwIsGroup && window.mbwIsGroup(id)); }
    // 🖼 cambió la foto de un grupo: se ve al momento en la mini ventana
    window.addEventListener('mbw-group-pfp', function (e) { const d = e.detail || {}; if (mc.uid === d.gid && mc.pfp) { mc.face = d.pfp; mc.pfp.src = safePfp(d.pfp); } });
    function open(uid, name, pfp) {
        const me = myUid();
        if (!uid || !me || !db()) return false;
        const grp = isGroupId(uid);
        if (!grp && typeof window.isBlocked === 'function' && window.isBlocked(uid)) {
            if (typeof window.mpToast === 'function') window.mpToast('🚫', T('mc_blocked', 'You blocked this person. Unblock them to write.'));
            return false;
        }
        const inf = grp ? { name: name || 'Group', pfp: pfp || window.mbwGroupPfp } : (typeof window.resolveChatInfo === 'function') ? window.resolveChatInfo(uid, { name: name, pfp: pfp }) : { name: name || '?', pfp: pfp };
        build();
        if (mc.uid !== uid) {
            if (mc.chatId) { if (!mc.edit) mc.drafts[mc.chatId] = mc.input.value; stopTyping(); }
            detach();
            mc.uid = uid;
            mc.chatId = grp ? uid : (me < uid ? me + '_' + uid : uid + '_' + me);
            mc.msgs = new Map(); mc.msgsEl.textContent = '';
            mc.loaded = false; mc.hasMore = false; mc.loadingOlder = false;
            mc.reply = null; mc.edit = null;
            mc.lastStatus = null; mc.theyType = false;
            mc.input.value = mc.drafts[mc.chatId] || '';
            attach();
        }
        mc.who = String(inf.name || '?'); mc.face = inf.pfp;
        mc.name.textContent = mc.who;
        mc.pfp.src = safePfp(inf.pfp);
        mc.open = true;
        mc.focusAtOpen = focusHidden();
        texts();
        autoSize();
        paintVisibility();
        requestAnimationFrame(autoSize);
        if (window.mbwChatHead) { window.mbwChatHead.pin(uid, mc.who, inf.pfp); window.mbwChatHead.setActive(uid); }
        // (📱 en celular/tablet no: el teclado taparía el chat. Se abre al tocar la caja de escribir)
        setTimeout(function () { toBottom(); if (!document.body.classList.contains('is-touch')) { try { mc.input.focus(); } catch (e) { /* sin foco */ } } }, 0);
        scheduleRead();
        return true;
    }
    function minimize() {
        if (!mc.root || !mc.open) return;
        mc.open = false;
        stopTyping();
        closeMenu();
        paintVisibility();
        if (window.mbwChatHead) window.mbwChatHead.setActive(null);
    }
    function close(fromHead) {
        if (!mc.uid) return;
        const uid = mc.uid;
        if (mc.chatId && !mc.edit) mc.drafts[mc.chatId] = mc.input.value;
        stopTyping();
        detach();
        closeMenu();
        mc.open = false; mc.uid = null; mc.chatId = null;
        mc.msgs = new Map(); if (mc.msgsEl) mc.msgsEl.textContent = '';
        mc.reply = null; mc.edit = null; paintBar();
        paintVisibility();
        if (window.mbwChatHead && !fromHead) window.mbwChatHead.unpin(uid);
        if (window.mbwChatHead) window.mbwChatHead.setActive(null);
    }
    function openFull() {
        const u = { uid: mc.uid, name: mc.who, pfp: mc.face };
        if (!u.uid) return;
        close();
        if (typeof window.openFileMenu === 'function') window.openFileMenu('multiplayer');
        setTimeout(function () {
            if (typeof window.openMpSidebar === 'function') window.openMpSidebar('chats');
            setTimeout(function () { if (typeof window.openPrivateChat === 'function') window.openPrivateChat(u.uid, u.name, u.pfp); }, 60);
        }, 100);
    }

    // La ✕ de la burbuja cierra también su mini ventana
    if (window.mbwChatHead && typeof window.mbwChatHead.onDismiss === 'function') {
        window.mbwChatHead.onDismiss(function (uid) { if (mc.uid === uid) close(true); });
    }
    // Zen / pantalla completa: la ventana se esconde (y vuelve al salir)
    try { new MutationObserver(paintVisibility).observe(document.body, { attributes: true, attributeFilter: ['class'] }); } catch (e) { /* sin observador */ }
    document.addEventListener('fullscreenchange', paintVisibility);

    window.mbwMiniChat = {
        open: open,
        minimize: minimize,
        close: function () { close(); },
        refresh: function () { paintVisibility(); if (mc.root && mc.uid) { paintNote(); paintMuted(); } },
        isOpenFor: function (uid) { return !!uid && mc.uid === uid; },
        // ¿La persona está viendo ahora mismo este chat en la mini ventana? (abierta, no minimizada, pestaña a la vista)
        isViewing: function (uid) { return !!uid && mc.uid === uid && visibleNow() && document.visibilityState === 'visible'; },
        markRead: scheduleRead,
        loadOlder: loadOlder,
        state: function () { return { uid: mc.uid, open: mc.open, shown: !!(mc.root && mc.root.classList.contains('show')), msgs: mc.msgs.size, chatId: mc.chatId, hasMore: mc.hasMore, reply: mc.reply ? mc.reply.msgId : null, edit: mc.edit }; }
    };
    window.miniChatOnLanguageChanged = function () { texts(); };
})();
