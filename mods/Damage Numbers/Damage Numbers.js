// =====================================================================
// 💥 Damage Numbers
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        FPS, PLAYER_ID, RP, S, W, mobBounds, modOn, plBounds, toScreen
    } = K;

    // ------------------------------------------------------------------ 💥 Damage Numbers
    //  Cada vez que a un mob o a un jugador (yo o los demás) le baja la vida, sale un número flotante con cuánto le quitaron.
    //  (Se mira la vida de todos en cada paso: así también se ven los golpes que da otro jugador o los que pasan en el anfitrión.)
    const DN = { hp: {}, list: [] };
    function dnReset() { DN.hp = {}; DN.list.length = 0; }
    function tickDmgNums() {
        if (!modOn('dmgnum')) { if (DN.list.length || Object.keys(DN.hp).length) dnReset(); return; }
        const w = W(), seen = {};
        const chk = function (k, hp, b) {
            if (!isFinite(hp)) return;
            seen[k] = 1;
            const p = DN.hp[k]; DN.hp[k] = { v: hp, t: S.tick };
            if (p && hp < p.v && S.tick - p.t >= 0 && S.tick - p.t <= 3 && b) {
                if (DN.list.length >= 60) DN.list.shift();
                DN.list.push({ x: (b.l + b.r) / 2 + (Math.random() - .5) * .35, y: b.t - .15, n: Math.round((p.v - hp) * 10) / 10, t: 0, vx: (Math.random() - .5) * .015 });
            }
        };
        const ms = mbwom.mobs || {};
        for (const id in ms) { const m = ms[id]; if (!m || !m.type || Math.abs(Number(m.x) - w.worldX) > 40) continue; chk('m' + id, Number(m.health), mobBounds(id)); }
        if (w.gamemode != 1 && w.gamemode != 3) chk('me', w.dead > 0 ? 0 : Number(w.health), plBounds(PLAYER_ID));
        if (S.mp && window.mbwMpPlay) { const R = window.mbwMpPlay.remotes || {}; for (const k in R) { const r = R[k]; if (!r || r.gm == 1 || r.gm == 3) continue; chk('r' + k, Number(r.hp), plBounds(RP + k)); } }
        for (const k in DN.hp) if (!seen[k]) delete DN.hp[k];
        const life = FPS * 1.1;
        for (let i = DN.list.length - 1; i >= 0; i--) { const d = DN.list[i]; d.t++; d.x += d.vx; d.y -= .028 * Math.max(.15, 1 - d.t / life); if (d.t > life) DN.list.splice(i, 1); }
    }
    function drawDmgNums(c2) {
        if (!DN.list.length) return;
        const life = FPS * 1.1;
        c2.save();
        c2.textAlign = 'center'; c2.textBaseline = 'bottom'; c2.lineJoin = 'round';
        DN.list.forEach(function (d) {
            const k = d.t / life, big = d.n >= 8, fs = Math.max(16, Math.round(tileSize * (big ? 1.05 : .85) * (k < .12 ? 1 + (.12 - k) * 4 : 1)));
            const p = toScreen(d.x, d.y), txt = '-' + d.n;
            c2.globalAlpha = k > .6 ? Math.max(0, (1 - k) / .4) : 1;
            c2.font = fs + 'px Pixeltype, monospace';
            c2.lineWidth = Math.max(3, fs / 5); c2.strokeStyle = 'rgba(40,0,0,.9)'; c2.strokeText(txt, p.x, p.y);
            c2.fillStyle = big ? '#ffd23a' : '#ff4a3a'; c2.fillText(txt, p.x, p.y);
        });
        c2.restore();
    }

    K.def({
        DN: DN, dnReset: dnReset, drawDmgNums: drawDmgNums, tickDmgNums: tickDmgNums
    });
})();
