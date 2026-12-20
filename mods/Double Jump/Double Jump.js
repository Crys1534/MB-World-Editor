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
    //  En el aire, volver a presionar saltar = otro salto igual de alto que el primero (uno solo hasta tocar el suelo;
    //  el anfitrión, los que quiera).
    //  No en el agua, escaleras de mano, telarañas, volando ni en espectador.
    // 👑 ¿soy el anfitrión? (jugando solo, el mundo es tuyo: también)
    function hostNow() {
        const S = K.S; if (!S || !S.mp) return true;
        try { return !!K.roomHost(); } catch (e) { return false; }
    }
    function doubleJump(w, P, bx, by) {
        if (w.fly || w.gamemode == 3 || bd(fg(bx, by + 1), 'liquidCollision') == 1 || bd(fg(bx, by), 'climbable') == 1 || fg(bx, by) === 'web') return false;
        P.djUsed = true; P.djInf = hostNow();                            // 👑 el anfitrión: saltos dobles sin límite (uno por cada toque de saltar)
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
