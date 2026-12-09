// =====================================================================
// 🦘 Double Jump
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        addPart, bd, effLv, fg, migSpeed, snd
    } = K;

    // ------------------------------------------------------------------ 🦘 Double Jump
    //  En el aire, volver a presionar saltar = otro salto igual de alto que el primero (uno solo hasta tocar el suelo).
    //  No en el agua, escaleras de mano, telarañas, volando ni en espectador.
    function doubleJump(w, P, bx, by) {
        if (w.fly || w.gamemode == 3 || bd(fg(bx, by + 1), 'liquidCollision') == 1 || bd(fg(bx, by), 'climbable') == 1 || fg(bx, by) === 'web') return false;
        P.djUsed = true;
        const dj = 15 + 3 * effLv('jumpboost');                         // (igual de alto que el primer salto)
        w.ySpeed = migSpeed(dj); w.worldY -= dj / 2 / 30;
        for (let i = 0; i < 7; i++) addPart({ x: w.worldX + (Math.random() - .5) * .7, y: -w.worldY + Math.random() * .2, vx: (Math.random() - .5) * .04, vy: -.005, life: 18, size: .13, col: 'rgba(255,255,255,.85)', glow: false });
        snd('pop', { vary: .3 });
        return true;
    }

    K.def({
        doubleJump: doubleJump
    });
})();
