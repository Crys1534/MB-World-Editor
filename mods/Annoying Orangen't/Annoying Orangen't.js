// =====================================================================
// 🍊 Annoying Orangen't: cuánto llena la comida que traes en la mano
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        bd, modOn, selItem, selType
    } = K;

    // ------------------------------------------------------------------ 🍊 Annoying Orangen't: cuánto llena la comida que traes en la mano
    function foodPreview() {
        if (!modOn('orange')) return null;
        if (goldenFx(selItem())) return { f: 4, h: 0 };                 // (🍎 manzanas doradas como Minecraft: 4 de hambre)
        const fd = bd(selType(), 'food'); if (!fd) return null;
        return { f: (Number(fd.hunger) || 0) / 50, h: Number(fd.health) || 0 };
    }
    // 🍎✨ (mod Annoying Orangen't) las manzanas doradas como en Minecraft:
    //   · Golden Apple: 4 de hambre, Regeneración II 5 s y Absorción I 2 min (2 corazones dorados de más).
    //   · Enchanted Golden Apple (8 bloques de oro + 1 manzana, brilla): Regeneración II 20 s, Absorción IV 2 min (8 corazones
    //     dorados), Resistencia I 5 min (−20 % de daño) y Resistencia al fuego 5 min.
    //   Es una golden apple con extras.type = "enchanted" (así en Mine Blocks sigue siendo una manzana dorada normal).
    const isEgap = (it) => !!(it && it[0] === 'gap' && it[3] && it[3].type === 'enchanted');
    window.mbwIsEgap = function (id, ex) { return id === 'gap' && !!ex && typeof ex === 'object' && ex.type === 'enchanted'; };
    function goldenFx(it) {
        if (!modOn('orange') || !it || it[0] !== 'gap') return null;
        return isEgap(it) ? { food: 200, fx: [['regeneration', 20, 2], ['absorption', 120, 4], ['resistance', 300, 1], ['fireresistance', 300, 1]] }
            : { food: 200, fx: [['regeneration', 5, 2], ['absorption', 120, 1]] };
    }
    // (la receta: solo con el mod puesto — scripts/play-extras.js se salta las recetas de mods apagados)
    (function () {
        const R = window.MB_RECIPES; if (!Array.isArray(R) || R.some(function (r) { return r && r.mbweId === 'egap'; })) return;
        const i = []; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) i.push({ x: x, y: y, ty: x === 1 && y === 1 ? 'ap' : 'gb' });
        R.push({ t: 'absolute', o: ['gap', 1, 0, { type: 'enchanted' }], i: i, mod: 'orange', mbweId: 'egap' });
    })();

    K.def({
        foodPreview: foodPreview, goldenFx: goldenFx, isEgap: isEgap
    });
})();
