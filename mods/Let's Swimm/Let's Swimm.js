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
    //  · nadar normal: moverte dentro del agua · ⚡ nadar rápido: doble toque a la flecha (como para correr) estando en el agua
    //  · el jugador pasa de estar de pie a acostado poco a poco (y al revés al salir), y mientras nada cambia entre el cuadro
    //    de saltar y el de caminar (más rápido al nadar rápido)
    const isWaterT = (t) => t === 'wr' || t === 'sw';
    function swimCheck(w, P, bx, by) {
        const was = !!S.swimming;
        // (en el agua: las piernas, o los pies si ya venía nadando — así no parpadea al ir por la superficie)
        const wet = isWaterT(fg(bx, by + 1)) || (was && isWaterT(fg(bx, by)));
        const can = modOn('swim') && w.gamemode != 3 && !w.fly && !(w.dead > 0) && wet;
        if (can && (P.keysX || Math.abs(Number(w.xSpeed) || 0) > migSpeed(1.5))) { S.swimming = true; S.swimOff = 0; }
        else S.swimming = !!(can && was && (S.swimOff = (S.swimOff | 0) + 1) <= 6);   // (unos instantes de gracia: no se para de golpe por un tropiezo)
        const K2 = S.keys || {}, held = !!(K2.left || K2.right);
        if (!held || w.food <= 300 || !wet) S.swimWant = false;
        else if (P.leftSprinting || P.rightSprinting) S.swimWant = true;           // (el doble toque: se queda mientras sigas con la flecha)
        S.swimFast = !!(S.swimming && S.swimWant);
        const t = Number(S.swimT) || 0, go = S.swimming ? 1 : 0;                   // 0 = de pie · 1 = acostado (en ~0.2 s)
        S.swimT = go > t ? Math.min(1, t + .11) : go < t ? Math.max(0, t - .11) : t;
        if (S.swimFast && S.tick % 4 === 0 && K.addPart) K.addPart({ x: Number(w.worldX) + (P.xScale < 0 ? -.6 : .6), y: -Number(w.worldY) + .6 + Math.random() * .4, vx: (Math.random() - .5) * .02, vy: .03, life: 22, size: .09, col: 'rgba(220,240,255,.85)' });   // 🫧
        if (was !== S.swimming) hud.dirty = true;
    }
    // 🎞 el cuadro mientras nada: salto ↔ caminar
    function swimFrame() {
        if (!S.swimming) return null;
        const per = S.swimFast ? 6 : 11, jump = Math.floor(S.tick / per) % 2 === 0;
        return jump ? { a: 'jump', f: 8 } : { a: 'walk', f: 3 };
    }

    K.def({
        isWaterT: isWaterT, swimCheck: swimCheck, swimFrame: swimFrame
    });
})();
