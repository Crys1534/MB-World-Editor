// =====================================================================
// 🏊 Let's Swimm
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        S, fg, hud, migSpeed, modOn
    } = K;

    // ------------------------------------------------------------------ 🏊 Let's Swimm
    const isWaterT = (t) => t === 'wr' || t === 'sw';
    function swimCheck(w, P, bx, by) {
        const was = !!S.swimming;
        S.swimming = modOn('swim') && w.gamemode != 3 && !w.fly && !(w.dead > 0) && isWaterT(fg(bx, by + 1)) && (P.keysX || Math.abs(Number(w.xSpeed) || 0) > migSpeed(1.5));
        if (was !== S.swimming) hud.dirty = true;
    }

    K.def({
        isWaterT: isWaterT, swimCheck: swimCheck
    });
})();
