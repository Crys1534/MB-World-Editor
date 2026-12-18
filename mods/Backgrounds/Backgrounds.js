// =====================================================================
// 🖼 BACKGROUNDS (mod)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
//  · Una capa de FONDO detrás de los bloques: ahí se puede poner cualquier bloque (se ve 33% más oscuro, salvo los
//    "Backdrop" de Mine Blocks, que ya son de fondo y se ven igual). Los bloques de fondo no chocan con nada.
//  · Jugando, el botón 🖼 junto a la barra (o la tecla B) cambia de capa: Bloques ↔ Fondo.
//    En la capa de Fondo: clic derecho con un bloque en la mano = ponerlo en el fondo · clic izquierdo con un bloque
//    en la mano = quitar el bloque de fondo (se rompe muy rápido; en supervivencia lo recuperas).
//  · NO se guarda en el archivo del mundo (el juego original no lo vería y no le afecta en nada): se guarda en este
//    navegador, por mundo (con el nombre del archivo). Solo se ve en el editor, con el mod instalado en ese mundo.
//    En multijugador, quien lleva la partida le pasa su fondo a los demás y todos ven lo que se pone o se quita.
//  · main.js lo dibuja con window.mbwBgLayer.draw(...) antes de los bloques (renderWorldToBuffer / renderSmoothBuffers).
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const { S, W, bd, tr, modOn, selItem, reduceSelected, addDrop, blockDist, REACH, mouseWorld, hud, mpSend, mpFollow, flashMsg, blockSnd, zoneDeny, zoneItemSize, addPart, FPS } = K;

    const DARK = .33, BREAK_T = 8;                                   // (33% más oscuro · se rompe en 8 pasos: ~0.16 s)
    const NOT_BG = { bed: 1, dr: 1, bbdr: 1, idr: 1, bk: 1, wbk: 1, lbk: 1, abk: 1 };   // (camas y puertas son de 2 bloques; las cubetas no son bloques)
    const BG = { data: {}, key: null, world: null, on: false, mine: null, wasPlaying: false, testSnap: null, asked: false, saveT: 0 };
    const worldOn = () => { try { return !!(typeof mbwom !== 'undefined' && mbwom.world && mbwom.world.mbweMods && mbwom.world.mbweMods.backgrounds); } catch (e) { return false; } };
    const scene = () => { try { return (typeof mbwom !== 'undefined' && mbwom.currentScene) || 1; } catch (e) { return 1; } };
    const dirty = () => { if (typeof worldDirty !== 'undefined') { try { worldDirty = true; } catch (e) { /* nada */ } } };

    // ---------------------------------------------------------------- guardar en este navegador (por mundo)
    function worldKey() { const d = document.getElementById('filename-display'); return ((d && d.value) || 'world').trim() || 'world'; }
    const SK = (k) => 'mbw_bg:' + k;
    function layer(sc) { sc = String(sc || scene()); return BG.data[sc] || (BG.data[sc] = new Map()); }   // Map x → Map y → celda
    function cellAt(x, y, sc) { const col = layer(sc).get(x); return col ? col.get(y) : undefined; }
    function setCell(x, y, c, sc) {
        const L = layer(sc); let col = L.get(x);
        if (c) { if (!col) L.set(x, col = new Map()); col.set(y, c); }
        else if (col) { col.delete(y); if (!col.size) L.delete(x); }
        dirty();
    }
    function pack() {
        const o = {};
        Object.keys(BG.data).forEach(function (sc) { const a = []; BG.data[sc].forEach(function (col, x) { col.forEach(function (c, y) { a.push([x, y, c.t, c.s == null ? null : c.s, c.i || null, c.e == null ? null : c.e]); }); }); if (a.length) o[sc] = a; });
        return o;
    }
    function unpack(o) {
        BG.data = {};
        if (o && typeof o === 'object') Object.keys(o).forEach(function (sc) { if (Array.isArray(o[sc])) o[sc].forEach(function (q) { if (Array.isArray(q) && typeof q[2] === 'string') setCell(q[0] | 0, q[1] | 0, { t: q[2], s: q[3] == null ? undefined : q[3], i: q[4] || undefined, e: q[5] == null ? undefined : q[5] }, sc); }); });
        dirty();
    }
    function load() {
        BG.key = worldKey(); BG.world = (typeof mbwom !== 'undefined') ? mbwom.world : null;
        let o = null; try { o = JSON.parse(localStorage.getItem(SK(BG.key)) || 'null'); } catch (e) { o = null; }
        unpack(o);
    }
    function canSave() { return !(BG.testSnap || BG.guest || (S.playing && (S.test || mpFollow()))); }   // (🧪 Test no guarda nada; un invitado usa el fondo de quien lleva la partida)
    function save() {
        if (!canSave()) return;
        try { const o = pack(); if (Object.keys(o).length) localStorage.setItem(SK(BG.key || worldKey()), JSON.stringify(o)); else localStorage.removeItem(SK(BG.key || worldKey())); } catch (e) { /* lleno o bloqueado: solo no se guarda */ }
    }
    function saveSoon() { clearTimeout(BG.saveT); BG.saveT = setTimeout(save, 400); }
    function stored(k) { try { return localStorage.getItem(SK(k)) != null; } catch (e) { return false; } }
    function sync(force) {                                              // (otro mundo abierto: su fondo)
        if (S.playing && BG.key && !force) return;                        // (jugando no se cambia: el fondo de la partida)
        const w = (typeof mbwom !== 'undefined') ? mbwom.world : null, k = worldKey();
        if (!BG.key) { load(); return; }
        if (k !== BG.key) {
            clearTimeout(BG.saveT);
            if (!S.playing) save();
            if (w === BG.world && !stored(k)) { BG.key = k; save(); return; }   // (le cambiaron el nombre al archivo: el fondo se va con él)
            load(); return;
        }
        if (w !== BG.world && !S.playing) { clearTimeout(BG.saveT); save(); load(); }
    }

    // ---------------------------------------------------------------- dibujar (main.js, antes de los bloques)
    const texCache = new Map();
    function tex(c) {
        const k = c.t + '|' + (c.s == null ? '' : c.s);
        let t = texCache.get(k); if (t) return t;
        const blocks = window.images && window.images.blocks;
        if (!blocks || !blocks.complete || !blocks.naturalWidth || typeof getBlockObject !== 'function') return null;
        let o; try { o = getBlockObject({ type: c.t, states1: c.s }); } catch (e) { o = null; }
        if (!o) return null;
        if (o.img && !(o.img.tagName === 'CANVAS' || (o.img.complete && o.img.naturalWidth))) return null;
        t = document.createElement('canvas'); t.width = 16; t.height = 16;
        const g = t.getContext('2d'); g.imageSmoothingEnabled = false;
        try { if (o.img) g.drawImage(o.img, 0, 0, 16, 16, 0, 0, 16, 16); else g.drawImage(blocks, o.x, o.y, 16, 16, 0, 0, 16, 16); } catch (e) { return null; }
        if (!isBackdrop(c.t)) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(0,0,0,' + DARK + ')'; g.fillRect(0, 0, 16, 16); }   // (33% más oscuro)
        texCache.set(k, t); return t;
    }
    function isBackdrop(t) { try { if (bd(t, 'backdrop') == 1) return true; } catch (e) { /* nada */ } return /^bd[a-z]/.test(t) && !/^bdr[0-9]/.test(t); }
    // cx, cy: el bloque de abajo a la izquierda de la pantalla · gw, gh: cuántos · H: el alto del lienzo
    function draw(g, cx, cy, gw, gh, H) {
        if (!worldOn()) return;
        sync();
        const L = layer(); if (!L.size) return;
        const ts = tileSize, tw = Math.ceil(ts) + .8;
        g.save(); g.imageSmoothingEnabled = false;
        for (let x = 0; x <= gw; x++) {
            const col = L.get(cx + x); if (!col) continue;
            const draw1 = function (c, Y) { const y = Y - cy; if (y < 0 || y > gh) return; const t = tex(c); if (t) g.drawImage(t, 0, 0, 16, 16, Math.floor(x * ts), Math.floor(H - y * ts) - tw, tw, tw); };
            if (col.size < gh) col.forEach(draw1); else for (let y = 0; y <= gh; y++) { const c = col.get(cy + y); if (c) draw1(c, cy + y); }
        }
        g.restore();
    }

    // ---------------------------------------------------------------- jugando: poner y quitar en la capa de fondo
    const active = () => !!(S.playing && BG.on && modOn('backgrounds') && W().gamemode != 3 && !(W().dead > 0) && !(window.mbwMMX && window.mbwMMX.active && window.mbwMMX.active()));
    function heldBlock() {                                             // el bloque en la mano (o null)
        const it = selItem(); if (!it || !it[0]) return null;
        let id = String(it[0]), s;
        if (bd(id, 'placeable') != 1) { const mv = /^(.+)_([0-9]+)$/.exec(id); if (mv && bd(mv[1], 'placeable') == 1) { id = mv[1]; s = Number(mv[2]); } else return null; }
        if (NOT_BG[id] || bd(id, 'liquid') == 1 || zoneItemSize(it)) return null;
        if (it[3] && typeof it[3].type === 'string') s = it[3].type;
        return { t: id, s: s, i: String(it[0]) !== id ? String(it[0]) : undefined, e: it[3] && typeof it[3].type === 'string' ? it[3].type : undefined };
    }
    function hint() { if (!BG.hintAt || Date.now() - BG.hintAt > 2500) { BG.hintAt = Date.now(); flashMsg(tr('bg_need_block', 'Hold a block to place or remove background blocks')); } }
    function apply(x, y, c, sc) { setCell(x, y, c, sc); saveSoon(); }
    function send(x, y, c) { if (S.mp) mpSend({ tipo: 'juego_bg', k: 'set', x: x, y: y, c: c ? [c.t, c.s == null ? null : c.s, c.i || null, c.e == null ? null : c.e] : null, s: scene() }); }
    // clic derecho (cada paso mientras está apretado). true = el clic era para el fondo
    function bgRight(mw) {
        const b = heldBlock(); if (!b) return false;
        if (S.placeDelay < 6) return true;
        const x = Math.floor(mw.x), y = Math.floor(mw.y);
        if (y < 0 || blockDist(x, y) > REACH + 1 || cellAt(x, y) || zoneDeny(x, y)) return true;
        apply(x, y, b); send(x, y, b);
        try { blockSnd(b.t, 'place', x, y); } catch (e) { /* nada */ }
        if (W().gamemode != 1) reduceSelected(1);
        S.placeDelay = 0; S.swing = 15; if (hud) hud.dirty = true;
        return true;
    }
    // clic izquierdo (cada paso mientras está apretado): se rompe muy rápido. true = el clic era para el fondo
    function bgLeft(mw) {
        if (!heldBlock()) { hint(); BG.mine = null; return true; }
        const x = Math.floor(mw.x), y = Math.floor(mw.y), c = cellAt(x, y);
        if (!c || blockDist(x, y) > REACH + 1 || zoneDeny(x, y)) { BG.mine = null; return true; }
        if (!BG.mine || BG.mine.x !== x || BG.mine.y !== y) BG.mine = { x: x, y: y, left: W().gamemode == 1 ? 0 : BREAK_T };
        S.swing = 15;
        if (BG.mine.left-- > 0) return true;
        BG.mine = null;
        apply(x, y, null); send(x, y, null);
        try { blockSnd(c.t, 'break', x, y); } catch (e) { /* nada */ }
        for (let k = 0; k < 5; k++) addPart({ x: x + Math.random(), y: y + Math.random(), vx: (Math.random() - .5) * .05, vy: .03 * Math.random(), life: 14, size: .1, col: 'rgba(90,90,90,.9)' });
        if (W().gamemode != 1) addDrop(c.i || c.t, x + .5, -(y + .5), 1, 0, c.e != null ? { type: c.e } : {});
        S.placeDelay = 0;
        return true;
    }
    function toggle(v) {
        BG.on = v == null ? !BG.on : !!v; BG.mine = null;
        flashMsg(BG.on ? '🖼 ' + tr('bg_mode_bg', 'Layer: Background') : '🧱 ' + tr('bg_mode_fg', 'Layer: Blocks'));
        syncBtn(); if (hud) hud.dirty = true;
    }
    // 🎮 multijugador
    function net(d) {
        if (d.k === 'set') { const c = Array.isArray(d.c) && typeof d.c[0] === 'string' ? { t: d.c[0], s: d.c[1] == null ? undefined : d.c[1], i: d.c[2] || undefined, e: d.c[3] == null ? undefined : d.c[3] } : null; apply(d.x | 0, d.y | 0, c, d.s || 1); }
        else if (d.k === 'req' && !mpFollow()) mpSend({ tipo: 'juego_bg', k: 'all', to: d.peerId, data: pack() });
        else if (d.k === 'all' && mpFollow() && (!d.to || !window.mbwMpPlay || !window.mbwMpPlay.myId || d.to === window.mbwMpPlay.myId())) unpack(d.data);
    }

    // ---------------------------------------------------------------- el botón 🖼 junto a la barra, el cuadrito donde apuntas y la rotura
    function syncBtn() {
        const el = hud && hud.el; if (!el) return;
        let b = el.querySelector('.ph-bglayer');
        const show = S.playing && modOn('backgrounds');
        if (!b && show) {
            b = document.createElement('button'); b.type = 'button'; b.className = 'ph-bglayer ph-side';
            b.innerHTML = '<span class="ph-bgl-a"></span><span class="ph-bgl-b"></span>';
            b.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
            ['pointerdown', 'mousedown', 'touchstart'].forEach(function (n) { b.addEventListener(n, function (e) { e.stopPropagation(); }); });
            el.appendChild(b);
        }
        if (!b) return;
        b.style.display = show ? '' : 'none';
        b.classList.toggle('on', !!BG.on);
        b.title = (BG.on ? tr('bg_mode_bg', 'Layer: Background') : tr('bg_mode_fg', 'Layer: Blocks')) + ' · ' + tr('bg_btn_tip', 'Switch between the blocks layer and the background layer (B)');
    }
    function overlay() {
        if (!S.playing || !BG.on || !active()) return;
        const c2 = window.ctx || (typeof ctx !== 'undefined' ? ctx : null); if (!c2) return;
        const mw = mouseWorld(), x = Math.floor(mw.x), y = Math.floor(mw.y), ts = tileSize;
        const sx = (x - camera.x) * ts, sy = canvas.height - (y + 1 - camera.y) * ts;
        c2.save();
        c2.setLineDash([Math.max(2, ts / 6), Math.max(2, ts / 8)]); c2.lineWidth = Math.max(1, ts / 14);
        c2.strokeStyle = blockDist(x, y) <= REACH + 1 ? 'rgba(170,220,255,.95)' : 'rgba(255,120,120,.8)';
        c2.strokeRect(Math.round(sx) + .5, Math.round(sy) + .5, Math.round(ts) - 1, Math.round(ts) - 1);
        if (BG.mine && BG.mine.x === x && BG.mine.y === y) { const p = 1 - Math.max(0, BG.mine.left) / BREAK_T; c2.setLineDash([]); c2.fillStyle = 'rgba(255,255,255,' + (.15 + p * .35) + ')'; c2.fillRect(sx + ts * (1 - p) / 2, sy + ts * (1 - p) / 2, ts * p, ts * p); }
        c2.restore();
    }
    function wrapExtras() {
        const X = window.mbwExtras; if (!X || typeof X.afterMobs !== 'function' || X.__wBg) return;   // (la marca va en mbwExtras: si otro mod envuelve encima, no se vuelve a envolver sin fin)
        const o = X.afterMobs;
        const nw = function () { const r = o.apply(this, arguments); try { overlay(); } catch (e) { /* nada */ } return r; };
        nw.__bg = true; X.__wBg = true; X.afterMobs = nw;
    }
    function house() {                                                  // (cada medio segundo) botón, empezar / terminar de jugar, invitado
        wrapExtras();
        if (typeof mbwom === 'undefined' || !mbwom.world) return;
        if (S.playing && !BG.wasPlaying) { sync(true); BG.world = mbwom.world; BG.wasPlaying = true; BG.asked = false; BG.testSnap = S.test ? pack() : null; BG.guest = !!(S.mp && mpFollow()); }
        if (!S.playing && BG.wasPlaying) {                             // terminó: 🧪 Test o invitado = el fondo vuelve a como estaba
            BG.wasPlaying = false; BG.on = false; BG.mine = null;
            if (BG.testSnap) unpack(BG.testSnap); else if (BG.guest) load(); else save();
            BG.testSnap = null; BG.guest = false;
        }
        sync();
        if (S.playing && S.mp && mpFollow() && !BG.asked && modOn('backgrounds')) { BG.asked = true; BG.guest = true; mpSend({ tipo: 'juego_bg', k: 'req' }); }
        if (S.playing && !modOn('backgrounds') && BG.on) { BG.on = false; BG.mine = null; }
        syncBtn();
    }
    setInterval(house, 500);
    (K.MI.keyHandlers = K.MI.keyHandlers || []).push(function (e) {   // B = cambiar de capa (play-mode.js: onKeyDown)
        if (e.code !== 'KeyB' || !modOn('backgrounds')) return false;
        if (window.mbwMMX && window.mbwMMX.active && window.mbwMMX.active()) return false;
        if (!e.repeat) toggle();
        return true;
    });

    window.mbwBgLayer = {
        draw: draw, net: net, worldOn: worldOn, active: active, toggle: toggle, mode: function () { return !!BG.on; },
        get: function (x, y, sc) { const c = cellAt(x, y, sc); return c ? c.t : null; }, set: function (x, y, t, sc) { apply(x, y, t ? { t: String(t) } : null, sc); },
        count: function (sc) { let n = 0; layer(sc).forEach(function (col) { n += col.size; }); return n; }, key: function () { return SK(BG.key || worldKey()); }, reload: load, house: house
    };
    K.def({ bgAct: active, bgRight: bgRight, bgLeft: bgLeft });
})();
