// =====================================================================
// 🌱 Replant
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        FPS, PICKUP_DELAY, S, blockSnd, fg, growParts, modOn, mpSend, setBlock, setCrop
    } = K;

    // ------------------------------------------------------------------ 🌱 Replant
    //  Al cosechar un cultivo maduro (trigo, zanahoria, papa, betabel, verruga del Nether), un segundo después una de las semillas
    //  que soltó se vuelve a plantar sola en el mismo lugar (la toma del suelo: tienes una semilla menos para recoger).
    const REPLANT = { seed: 1, carrot: 1, potato: 1, bseed: 1, nw: 1 };
    function replantStart(x, y, t, below, nd0) {
        if (!modOn('replant') || !REPLANT[t]) return;
        const k = x + ',' + y;
        for (let i = nd0; i < S.drops.length; i++) { const d = S.drops[i]; if (d && d.id === t) { d.rp = k; d.pd = Math.max(PICKUP_DELAY, Math.round(FPS * 1.25)); } }   // (que no las recojas antes de tiempo)
        S.replant = S.replant || [];
        S.replant.push({ x: x, y: y, t: t, below: below, k: k, at: S.tick + FPS });
    }
    function tickReplant() {
        const L = S.replant; if (!L || !L.length) return;
        for (let i = L.length - 1; i >= 0; i--) {
            const R = L[i]; if (S.tick < R.at) continue;
            L.splice(i, 1);
            if (fg(R.x, R.y) !== 'air' || fg(R.x, R.y - 1) !== R.below) continue;   // (ya pusieron otra cosa o quitaron la tierra)
            const cx = R.x + .5, cy = -(R.y + .5);
            let j = S.drops.findIndex(function (d) { return d.rp === R.k && d.id === R.t; });
            if (j < 0) j = S.drops.findIndex(function (d) { return d.id === R.t && Math.abs(d.x - cx) < 2 && Math.abs(d.y - cy) < 2.5 && !(d.ex && Object.keys(d.ex).length); });
            if (j < 0) continue;                                          // (ya no hay semillas en el suelo)
            const d = S.drops[j];
            d.n = (d.n | 0) - 1;
            if (d.n <= 0) S.drops.splice(j, 1);
            if (S.mp && d.nid) mpSend({ tipo: 'juego_tomado', nid: d.nid, n: Math.max(0, d.n) });
            setBlock(R.x, R.y, R.t);
            setCrop(R.x, R.y, 1);
            blockSnd(R.t, 'place', R.x, R.y);
            growParts(R.x, R.y);
        }
    }

    K.def({
        replantStart: replantStart, tickReplant: tickReplant
    });
})();
