// =====================================================================
// 🥤 Thirst
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        FPS, REACH, S, W, addPart, blockDist, fg, hud, isEmpty, isWaterT, modOn, ouch, potionOf, snd
    } = K;

    // ------------------------------------------------------------------ 🥤 Thirst
    //  Una barra de sed (0 a 1000, como el hambre) arriba de la del hambre. Baja con el tiempo y más si caminas o corres (y en el
    //  Nether). Se llena tomando agua (botella), jugos, leche, sopas, sandía... o picándole al agua con la mano vacía (un sorbo).
    //  Con poca sed no se puede correr; sin nada, te hace daño cada rato.
    const THIRST_OF = { lade: 400, orade: 400, apade: 400, mbk: 300, soup: 200, beetsoup: 200, rabbitsoup: 200, mels: 150, gmels: 150, icec: 120, or: 80, ap: 50, lemon: 60, ccane: 20 };
    const thirstOn = () => { const w = W(); return modOn('thirst') && w && w.gamemode != 1 && w.gamemode != 3; };
    function thirstVal() { const w = W(); if (!isFinite(Number(w.mbweThirst))) w.mbweThirst = 1000; return Number(w.mbweThirst); }
    function thirstAdd(n) { if (!thirstOn() || !(n > 0)) return; const w = W(); w.mbweThirst = Math.min(1000, thirstVal() + n); hud.dirty = true; }
    const thirstLow = () => thirstOn() && thirstVal() <= 300;
    function thirstFor(it) {                                          // (cuánto quita la sed lo que traes en la mano)
        if (!it || isEmpty(it)) return 0;
        const id = String(it[0]);
        if (id === 'potion') { const po = potionOf(it); return po.type === 'empty' ? 0 : po.type === 'water' ? 300 : 150; }
        return THIRST_OF[id] || 0;
    }
    function tickThirst() {
        const w = W(), P = S.p, t = S.tick;
        if (!modOn('thirst')) return;
        if (w.gamemode == 1 || w.gamemode == 3) { if (w.mbweThirst !== 1000) { w.mbweThirst = 1000; hud.dirty = true; } return; }
        if (w.dead > 0) return;
        let v = thirstVal(), was = Math.floor(v / 50);
        if (t % (156 * FPS / 25 | 0) === (60 * FPS / 25 | 0)) v -= ((mbwom.currentScene || 1) == 2 ? 7 : 4);
        if (t % (27 * FPS / 25 | 0) === (9 * FPS / 25 | 0)) { if (P.keysX) v -= 4; if (P.leftSprinting > 0 || P.rightSprinting > 0) v -= 6; }
        if (t % (300 * FPS / 25 | 0) === (150 * FPS / 25 | 0) && v < 100 && w.health > 1 && w.difficulty !== 'peaceful') ouch(1, 1, 'thirst');
        w.mbweThirst = Math.max(0, Math.min(1000, Math.floor(v)));
        if (Math.floor(w.mbweThirst / 50) !== was) hud.dirty = true;
        if (thirstLow() && P) P.leftSprinting = P.rightSprinting = 0;
    }
    // un sorbo directo del agua (con la mano vacía, picándole a un bloque de agua cerca)
    function sipWater(bx, by) {
        if (!thirstOn() || !S.rightFresh || !isWaterT(fg(bx, by)) || fg(bx, by) === 'sw' || blockDist(bx, by) > REACH) return false;
        if (thirstVal() >= 1000) return false;
        thirstAdd(60);
        snd('drink' + ((Math.random() * 2 | 0) + 1));
        for (let i = 0; i < 5; i++) addPart({ x: bx + Math.random(), y: by + 1, vx: (Math.random() - .5) * .04, vy: .04 + Math.random() * .04, g: .006, life: 16, size: .08, col: Math.random() < .5 ? '#5aa9ff' : '#9fd3ff' });
        S.swing = 15;
        return true;
    }

    K.def({
        THIRST_OF: THIRST_OF, sipWater: sipWater, thirstAdd: thirstAdd, thirstFor: thirstFor, thirstLow: thirstLow, thirstOn: thirstOn, thirstVal: thirstVal,
        tickThirst: tickThirst
    });
})();
