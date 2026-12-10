// =====================================================================
// 📦 Double Chests
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        S, W, bd, drawDmgNums, drawScan, fg, hud, inv, invRedraw, isWaterT, modOn, mouseWorld, mpSend, selIndex, snd, st
    } = K;

    // ------------------------------------------------------------------ 📦 Double Chests
    //  Dos cofres juntos (uno al lado del otro) se abren como UN cofre grande de 54 espacios: arriba el de la izquierda y abajo
    //  el de la derecha. Cada uno sigue guardando sus cosas (si rompes uno, suelta solo lo suyo). Con 3 o más en fila, se
    //  juntan de 2 en 2 empezando por la izquierda.
    function chestPartner(x, y) {
        if (!modOn('dblchest') || fg(x, y) !== 'chest') return null;
        let s = x; while (s > x - 64 && fg(s - 1, y) === 'chest') s--;
        const p = (x - s) % 2 === 0 ? x + 1 : x - 1;
        return fg(p, y) === 'chest' ? p : null;
    }

    // 💀 la última muerte de cada jugador se guarda en el mundo (mbweDeaths: { uid: { n: nombre, x, y (como las coordenadas
    //    de la pantalla), s: dimensión, t: cuándo, v: cayó al vacío } }). El editor la muestra (scripts/play-extras.js).
    function deathSave(uid, name, p) {
        const w = W(); if (!uid || !p) return null;
        if (!w.mbweDeaths || typeof w.mbweDeaths !== 'object') w.mbweDeaths = {};
        const r = { n: String(name || 'Player').slice(0, 40), x: Math.round(Number(p.x) * 100) / 100, y: Math.round(-Number(p.y) * 100) / 100, s: Number(p.s) || 1, t: Date.now(), v: p.v ? 1 : 0 };
        if (!isFinite(r.x) || !isFinite(r.y)) return null;
        w.mbweDeaths[String(uid)] = r;
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return r;
    }
    window.mbwPlay.deathNet = function (d) {                            // (otro jugador murió: se guarda también en mi copia del mundo)
        if (!d || !d.uid || !d.dr || typeof d.dr !== 'object') return;
        const w = W(); if (!w.mbweDeaths || typeof w.mbweDeaths !== 'object') w.mbweDeaths = {};
        const r = d.dr; if (!isFinite(Number(r.x)) || !isFinite(Number(r.y))) return;
        w.mbweDeaths[String(d.uid)] = { n: String(r.n || d.autor || 'Player').slice(0, 40), x: Number(r.x), y: Number(r.y), s: Number(r.s) || 1, t: Number(r.t) || Date.now(), v: r.v ? 1 : 0 };
    };

    // 🎯 (creativo) tecla C sobre un bloque: ese bloque (con su color/variante) va a la casilla seleccionada de la barra
    function pickBlock() {
        const w = W(); if (w.gamemode != 1) return false;
        const mw = mouseWorld(), bx = Math.floor(mw.x), by = Math.floor(mw.y), t = fg(bx, by);
        if (!t || t === 'air' || isWaterT(t) || t === 'lava' || bd(t, 'liquid') != null) return false;
        const dm = /^(dr|bdr|idr)[1-4]$/.exec(t);
        const id = (t === 'bed1' || t === 'bed2') ? 'bed' : dm ? ({ dr: 'dr', bdr: 'bbdr', idr: 'idr' })[dm[1]] : t;
        const s1 = st(bx, by), ex = (typeof s1 === 'string' && s1 && !/^\d+$/.test(s1)) ? { type: s1 } : {};
        inv()[selIndex()] = [id, 1, 0, ex];
        hud.dirty = true; invRedraw();
        snd('click');
        return true;
    }

    // 🧹 /clear: quitar todos los objetos tirados en todo el mundo (esta dimensión y las otras). fromNet = lo pidió otro jugador
    function clearDrops(fromNet) {
        let n = 0;
        S.drops.forEach(function (d) { n += Math.max(1, d.n | 0); }); S.drops = [];
        Object.keys(S.dimStash || {}).forEach(function (k) { const b = S.dimStash[k]; if (b && b.drops) { b.drops.forEach(function (d) { n += Math.max(1, d.n | 0); }); b.drops = []; } });
        if (S.mp && !fromNet) mpSend({ tipo: 'juego_clear' });
        return n;
    }
    window.mbwPlay.clearDrops = function (fromNet) { return S.playing ? clearDrops(!!fromNet) : 0; };

    // (lo de encima de la oscuridad: números de daño y el escáner de minerales)
    window.mbwPlay.overDark = function (c2) {
        if (!S.playing || !c2) return;
        try { drawScan(c2); } catch (e) { /* nada */ }
        try { drawDmgNums(c2); } catch (e) { /* nada */ }
    };

    K.def({
        chestPartner: chestPartner, clearDrops: clearDrops, deathSave: deathSave, pickBlock: pickBlock
    });
})();
