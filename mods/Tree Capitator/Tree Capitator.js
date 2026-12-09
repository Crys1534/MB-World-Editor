// =====================================================================
// 🪓 Tree Capitator
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        FPS, S, W, fg, mineBlock, modOn, zoneBlocks
    } = K;

    // ------------------------------------------------------------------ 🪓 Tree Capitator
    //  Al romper un tronco, los troncos del mismo árbol que están arriba (y a los lados, en ramas) se rompen solos, de abajo hacia arriba.
    //  SOLO en árboles de verdad: el tronco de árbol (Tree Wood, el que no es sólido, el que traen los árboles que salen solos o que
    //  crecen de un brote) y con hojas arriba. La madera de las construcciones (Wood sólida, tablas...) no se tumba toda de golpe.
    function treecapStart(x, y, t) {
        if (!modOn('treecap') || t !== 'wd1') return;
        const seen = {}, out = [], q = [[x, y]];
        seen[x + ',' + y] = 1;
        while (q.length && out.length < 160) {
            const p = q.shift();
            for (let dy = 0; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                const nx = p[0] + dx, ny = p[1] + dy, k = nx + ',' + ny;
                if (seen[k] || Math.abs(nx - x) > 6) continue;
                seen[k] = 1;
                if (fg(nx, ny) === t) { out.push([nx, ny]); q.push([nx, ny]); }
            }
        }
        if (!out.length) return;
        const leaf = (a, b) => { const t0 = fg(a, b); return typeof t0 === 'string' && t0.slice(0, 2) === 'lv'; };   // (¿tiene hojas? entonces es un árbol)
        if (!out.concat([[x, y]]).some(function (p) { return leaf(p[0], p[1] + 1) || leaf(p[0] - 1, p[1]) || leaf(p[0] + 1, p[1]) || leaf(p[0], p[1] + 2); })) return;
        out.sort(function (a, b) { return a[1] - b[1] || Math.abs(a[0] - x) - Math.abs(b[0] - x); });
        S.treecap = { list: out, t: t, next: 0 };
    }
    function tickTreecap() {
        const T = S.treecap; if (!T) return;
        if (!modOn('treecap') || W().dead > 0) { S.treecap = null; return; }
        if (S.tick < T.next) return;
        T.next = S.tick + Math.max(1, Math.round(FPS / 12));         // (unos 12 troncos por segundo)
        while (T.list.length) {
            const p = T.list.shift();
            if (fg(p[0], p[1]) !== T.t || zoneBlocks(p[0], p[1])) continue;
            mineBlock(p[0], p[1]);
            break;
        }
        if (!T.list.length) S.treecap = null;
    }

    K.def({
        tickTreecap: tickTreecap, treecapStart: treecapStart
    });
})();
