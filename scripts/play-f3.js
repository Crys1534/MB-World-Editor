// =====================================================================
// 🐞 F3: PANTALLA DE INFORMACIÓN (parte normal del Modo Jugar; antes era el mod Better F3)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Basado en el mod "Better F3" de Mine Blocks (main.js de melonbrick) que dio Crystal: jugando, F3 muestra / esconde
// la pantalla de información, como el F3 de Minecraft:
//  · Izquierda: versión del juego y del editor, FPS, coordenadas, velocidad, estado (parado, caminando, saltando,
//    cayendo, nadando, agachado, volando...), el bloque en la cabeza, en los pies, sobre el que estás parado, el que
//    apuntas con el mouse y lo que tienes en la mano.
//  · Derecha: día y hora, dificultad, modo de juego, semilla, archivo, dimensión, todas las entidades (mobs por tipo,
//    objetos tirados, flechas, experiencia, bloques cayendo, jugadores), el tamaño del mundo y la oscuridad.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const { S, W, fg, tr, modOn, hud, selItem, itemDisplayName, mouseWorld, isNpc, isVill, isGolem, isWither } = K;

    const F3 = { on: false, el: null, fps: 0, stamps: [], raf: 0, t: 0 };
    const num = (n) => (typeof n === 'number' && isFinite(n) ? n : 0).toFixed(2);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
    let VER = null;
    function editorVer() {                                              // (el texto "v4.1 - Snapshot N" de la ventana Acerca de)
        if (VER !== null) return VER;
        VER = '';
        try { const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { const m = /v\d+\.\d+[^\n<]*Snapshot\s*\d+/.exec(n.nodeValue || ''); if (m) { VER = m[0].trim(); break; } } } catch (e) { /* nada */ }
        return VER;
    }
    function blockName(t) {
        if (!t || t === 'air') return tr('f3_air', 'air');
        let nm = t; try { nm = itemDisplayName([t, 1, 0, {}]) || t; } catch (e) { /* nada */ }
        return nm === t ? t : nm + ' <i>(' + esc(t) + ')</i>';
    }
    function mobLabel(m) {
        try {
            if (isNpc(m)) return 'NPC';
            if (isWither(m)) return 'Wither';
            if (isGolem(m)) return 'Iron Golem';
            if (window.mbwMMX && window.mbwMMX.isMob(m)) return (m.mbweMMX && m.mbweMMX.c === 'zero') || String(m.skin) === window.mbwMMX.skins.zero ? 'Zero' : 'X';
            if (isVill(m)) return 'Villager';
            if (m.type === 'zombie' && m.mbweZV) return 'Zombie Villager';
        } catch (e) { /* nada */ }
        const t = String(m.type || 'unknown');
        return t.charAt(0).toUpperCase() + t.slice(1);
    }
    function stats() {
        const o = { mobs: {}, mobTotal: 0, other: {} };
        const mobs = (typeof mbwom !== 'undefined' && mbwom.mobs) || {};
        for (const k in mobs) { const m = mobs[k]; if (!m || m.dead > 0) continue; const l = mobLabel(m); o.mobs[l] = (o.mobs[l] || 0) + 1; o.mobTotal++; }
        const add = (k, n) => { if (n > 0) o.other[k] = n; };
        add(tr('f3_items', 'Items'), (S.drops || []).length);
        add(tr('f3_arrows', 'Arrows'), (S.arrows || []).length + (S.shots || []).length);
        add(tr('f3_xp', 'XP orbs'), (S.orbs || []).length);
        add(tr('f3_falling', 'Falling blocks'), (S.falling || []).length);
        add(tr('f3_fireballs', 'Fireballs'), (S.fballs || []).length);
        if (window.mbwMMX && window.mbwMMX.shots) add(tr('f3_energy', 'Energy shots'), window.mbwMMX.shots().length);
        const rem = window.mbwMpPlay && window.mbwMpPlay.remotes ? Object.keys(window.mbwMpPlay.remotes).length : 0;
        add(tr('f3_players', 'Players'), 1 + rem);
        o.total = o.mobTotal; Object.keys(o.other).forEach(function (k) { o.total += o.other[k]; });
        return o;
    }
    function state(w, P) {
        const a = [];
        const air = !!(P.wasFalling || P.falling) && !w.fly;
        if (S.sleep) a.push(tr('f3_sleeping', 'Sleeping'));
        if (S.ride) a.push(tr('f3_riding', 'Riding'));
        if (w.fly) a.push(tr('f3_flying', 'Flying'));
        if (S.swimming || P.inWater) a.push(tr('f3_swimming', 'Swimming'));
        if (air && (Number(w.ySpeed) || 0) > 0) a.push(tr('f3_jumping', 'Jumping'));
        else if (air) a.push(tr('f3_falling_st', 'Falling'));
        if (P.sneaking) a.push(tr('f3_sneaking', 'Sneaking'));
        if (!a.length) a.push(Math.abs(Number(w.xSpeed) || 0) > .3 ? tr('f3_walking', 'Walking') : tr('f3_standing', 'Standing'));
        return a.join(', ');
    }
    const DIM = { 1: 'Overworld', 2: 'Nether', 3: 'End' };
    function update() {
        const el = F3.el; if (!el) return;
        const w = W(), P = S.p || {};
        const bx = Math.floor(Number(w.worldX) || 0), by = Math.floor(-(Number(w.worldY) || 0) + .1);
        const mw = mouseWorld(), mx = Math.floor(mw.x), my = Math.floor(mw.y);
        const it = selItem();
        const held = it && it[0] && it[0] !== 'air' ? esc(itemDisplayName(it)) + (it[1] > 1 ? ' ×' + it[1] : '') + ' <i>(' + esc(it[0]) + ')</i>' : tr('f3_none', 'none');
        const sc = (typeof mbwom !== 'undefined' && mbwom.currentScene) || 1;
        el.querySelector('.f3-l').innerHTML = [
            '<b>Mine Blocks</b> ' + esc(w.worldVer || '?') + ' · MB World Editor ' + esc(editorVer()),
            'FPS: ' + F3.fps,
            'XY: ' + bx + ' / ' + by + ' <i>(' + num(Number(w.worldX)) + ' / ' + num(-Number(w.worldY)) + ')</i>',
            tr('f3_speed', 'Speed') + ': X ' + num(-(Number(w.xSpeed) || 0)) + '  Y ' + num(Number(w.ySpeed) || 0),
            tr('f3_state', 'State') + ': ' + esc(state(w, P)),
            '',
            tr('f3_head', 'Block at head') + ': ' + blockName(fg(bx, by + 1)),
            tr('f3_feet', 'Block at feet') + ': ' + blockName(fg(bx, by)),
            tr('f3_on', 'Standing on') + ': ' + blockName(fg(bx, by - 1)),
            tr('f3_looking', 'Looking at') + ': ' + blockName(fg(mx, my)) + ' <i>(' + mx + ' / ' + my + ')</i>',
            '',
            tr('f3_holding', 'Holding') + ': ' + held
        ].join('<br>');
        const st = stats();
        const list = (o) => Object.keys(o).sort(function (a, b) { return o[b] - o[a]; }).map(function (k) { return '&nbsp;&nbsp;' + esc(k) + ': ' + o[k]; }).join('<br>');
        const seed = w.seed != null ? w.seed : (window.fileInfo && window.fileInfo.seed != null ? window.fileInfo.seed : '?');
        const fn = document.getElementById('filename-display');
        const GM = ['Survival', 'Creative', 'Adventure', 'Spectator'];
        let dark = 0; try { dark = window.mbwPlay && window.mbwPlay.nightAlpha ? window.mbwPlay.nightAlpha() : 0; } catch (e) { dark = 0; }
        const scn = (typeof mbwom !== 'undefined' && mbwom.scene) || [];
        el.querySelector('.f3-r').innerHTML = [
            tr('f3_day', 'Day') + ' ' + (Number(w.day) || 0) + ' · ' + tr('f3_time', 'Time') + ' ' + (Number(w.tim) || 0) + '/100',
            tr('f3_diff', 'Difficulty') + ': ' + esc(w.difficulty || 'normal') + ' · ' + esc(GM[Number(w.gamemode) || 0] || w.gamemode),
            tr('f3_seed', 'Seed') + ': ' + esc(seed),
            tr('f3_file', 'File') + ': ' + esc((fn && fn.value) || '?'),
            tr('f3_dim', 'Dimension') + ': ' + esc(DIM[sc] || sc),
            '',
            tr('f3_entities', 'Entities') + ': ' + st.total,
            tr('f3_mobs', 'Mobs') + ': ' + st.mobTotal,
            list(st.mobs) || '&nbsp;&nbsp;(' + tr('f3_none', 'none') + ')',
            list(st.other),
            '',
            tr('f3_width', 'World width') + ': ' + scn.length,
            tr('f3_height', 'World height') + ': ' + (Number(w.worldHeight) || (scn[0] && scn[0].length) || 0),
            tr('f3_dark', 'Darkness') + ': ' + num(dark)
        ].join('<br>');
    }
    function frame(now) {
        if (!F3.on || !S.playing) { F3.raf = 0; return; }
        F3.stamps.push(now); while (F3.stamps.length && now - F3.stamps[0] > 1000) F3.stamps.shift();
        F3.fps = F3.stamps.length;
        if (now - F3.t > 150) { F3.t = now; try { ensure(); update(); } catch (e) { /* nada */ } }
        F3.raf = requestAnimationFrame(frame);
    }
    function ensure() {
        const root = hud && hud.el && (hud.el.querySelector('.ph-area') || hud.el); if (!root) return;
        if (!F3.el || !root.contains(F3.el)) {
            F3.el = document.createElement('div'); F3.el.className = 'ph-f3';
            F3.el.innerHTML = '<div class="f3-l"></div><div class="f3-r"></div>';
            root.appendChild(F3.el);
        }
        F3.el.style.display = F3.on ? '' : 'none';
    }
    function set(v) {
        F3.on = !!v; ensure(); F3.stamps = [];
        if (F3.el) F3.el.style.display = F3.on ? '' : 'none';
        if (F3.on && !F3.raf) F3.raf = requestAnimationFrame(frame);
    }
    (K.MI.keyHandlers = K.MI.keyHandlers || []).push(function (e) {   // F3 (play-mode.js: onKeyDown)
        if ((e.code !== 'F3' && e.key !== 'F3') ) return false;
        if (!e.repeat) set(!F3.on);
        return true;
    });
    setInterval(function () { if (F3.on && !S.playing) { F3.on = false; if (F3.el) F3.el.style.display = 'none'; } }, 500);

    window.mbwBetterF3 = { on: function () { return F3.on; }, set: set, text: function () { try { ensure(); update(); } catch (e) { /* nada */ } return F3.el ? F3.el.innerText : ''; }, stats: stats };
})();
