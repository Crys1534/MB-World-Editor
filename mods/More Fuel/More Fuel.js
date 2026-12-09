// =====================================================================
// 🔥 More Fuel
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        bd, modOn
    } = K;

    // ------------------------------------------------------------------ 🔥 More Fuel
    //  Lo que se craftea SOLO con madera, tablas, palos o bambú (o con otras cosas así) sirve de combustible.
    let MOREFUEL = null;
    function moreFuelTable() {
        if (MOREFUEL) return MOREFUEL;
        const R = Array.isArray(window.MB_RECIPES) ? window.MB_RECIPES : [];
        const val = {}, BASE = { wd: 10, wd1: 10, wp: 10, st: 5, bb: 5, bbb: 20 };
        Object.keys(BASE).forEach(function (k) { val[k] = Number(bd(k, 'fuel')) || BASE[k]; });
        for (let pass = 0, changed = true; changed && pass < 12; pass++) {
            changed = false;
            R.forEach(function (r) {
                if (!r || !Array.isArray(r.o) || !Array.isArray(r.i) || !r.i.length) return;
                if (['relative', 'absolute', 'contains', 'large box'].indexOf(r.t) < 0) return;
                const o = String(r.o[0]); if (val[o] != null) return;
                let sum = 0;
                for (let i = 0; i < r.i.length; i++) {
                    const e = r.i[i]; const a = val[e.ty] != null ? e.ty : (e.ty2 && val[e.ty2] != null ? e.ty2 : null);
                    if (!a) return;
                    sum += val[a];
                }
                val[o] = Math.max(5, Math.min(30, Math.round(sum / Math.max(1, Number(r.o[1]) || 1))));
                changed = true;
            });
        }
        MOREFUEL = val;
        return val;
    }
    function fuelOf(id) {
        id = String(id || '');
        const f = Number(bd(id, 'fuel')) || 0; if (f) return f;
        if (!modOn('morefuel')) return 0;
        return moreFuelTable()[id] || 0;
    }

    K.def({
        fuelOf: fuelOf, moreFuelTable: moreFuelTable
    });
})();
