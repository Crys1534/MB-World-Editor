// =====================================================================
// healthbars/healthbars.js
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        RP, S, W, foodImg, heartImg, iconRows, iconSet, isNpc, maxHealth, modOn, mouseWorld, npcRoster, plBounds, remoteOf, selIndex, selItem, selType, slotBox,
        toScreen
    } = K;

    // ❤ (mod Health Bars) la vida solo se ve del que señalas con el mouse y, por 3 segundos, de los que golpeaste
    const HB_MS = 3000;
    function hbMark(k) { S.hbHit = S.hbHit || {}; S.hbHit[k] = Date.now(); }
    function hbAlpha(k, hover, now) {                                   // 0 = no se ve; 1 = se ve (se desvanece al final de los 3 s)
        if (hover) return 1;
        const t = S.hbHit && S.hbHit[k]; if (!t) return 0;
        const dt = now - t; if (dt > HB_MS) { delete S.hbHit[k]; return 0; }
        return Math.min(1, (HB_MS - dt) / 400);
    }
    function hoverMob() {                                          // (qué mob está bajo el mouse; se calcula una vez por cuadro)
        const ck = S.tick + '|' + S.mouse.x + ',' + S.mouse.y + '|' + camera.x + ',' + camera.y;
        if (S.mumF === ck) return S.mum;
        S.mumF = ck; S.mum = null;
        if (document.body.classList.contains('is-touch')) return null;
        // (un área más grande que el mob: medio bloque de más por cada lado y arriba, para que la barra no desaparezca de golpe;
        //  es solo para ver la vida / el nombre, el mob se sigue golpeando con su tamaño normal)
        const mw = mouseWorld(), PAD = .6; let m = null, best = 1e9;
        try {
            for (const id in mbwom.mobs) {
                const q = mbwom.mobs[id]; if (!q || !q.type || q.dead > 0) continue;
                const mx = Number(q.x); if (Math.abs(mx - mw.x) > 12) continue;
                let iw = 1, ih = 2; try { if (typeof getMobDrawInfo === 'function') { const inf = getMobDrawInfo(q, true); iw = inf.w || 1; ih = inf.h || 2; } } catch (e) { /* nada */ }
                const bot = -Number(q.y) - (q.type === 'enderdragon' ? ih / 2 : 0);
                if (mw.x < mx - iw / 2 - PAD || mw.x > mx + iw / 2 + PAD || mw.y < bot - PAD * .5 || mw.y > bot + ih + PAD * 1.4) continue;
                const d = Math.hypot(mw.x - mx, mw.y - (bot + ih / 2)); if (d < best) { best = d; m = id; }
            }
        } catch (e) { /* nada */ }
        S.mum = m; return m;
    }
    function hbHover() {                                                // (qué mob / qué jugador está bajo el mouse)
        if (document.body.classList.contains('is-touch')) return { m: null, r: null };
        const mw = mouseWorld(), PAD = .6; let m = hoverMob(), r = null;
        if (S.mp && window.mbwMpPlay) { const R = window.mbwMpPlay.remotes || {}, gy = -mw.y; for (const k in R) { const b = plBounds(RP + k); if (b && mw.x >= b.l - PAD && mw.x <= b.r + PAD && gy >= b.t - PAD * 1.4 && gy <= b.b + PAD * .5) { r = k; break; } } }
        // (al quitar el mouse, la barra se queda un ratito y se desvanece)
        const now = Date.now(), prev = S.hbPrev || {}; S.hbHit = S.hbHit || {};
        [['m', prev.m, m], ['r', prev.r, r]].forEach(function (z) { if (z[1] && z[1] !== z[2]) S.hbHit[z[0] + z[1]] = Math.max(S.hbHit[z[0] + z[1]] || 0, now - HB_MS + 900); });
        S.hbPrev = { m: m, r: r };
        return { m: m, r: r };
    }
    function drawBars(c2) {
        const hs = iconSet(heartImg), fs2 = iconSet(foodImg);
        const ts = tileSize, sz = Math.max(6, Math.round(ts * .24)), now = Date.now();
        const vx0 = camera.x - 2, vx1 = camera.x + canvas.width / ts + 2;
        const HB = modOn('healthbars'), hov = HB ? hbHover() : { m: null, r: null };
        S.hbDrawn = [];
        c2.imageSmoothingEnabled = false;
        // los mobs
        if (hs && HB) for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id];
            if (!m || !m.type || m.dead > 0 || m.x < vx0 || m.x > vx1) continue;
            const al = hbAlpha('m' + id, hov.m === id, now); if (!al) continue;
            c2.globalAlpha = al; S.hbDrawn.push('m' + id);
            const mx = maxHealth(m), hp = Math.max(0, Math.min(mx, Number(m.health)));
            if (!isFinite(hp)) continue;
            if (isNpc(m)) {                                              // 🤖 como un jugador: arriba de su nombre, vida y hambre
                const E = npcRoster()[m.mbweNPC.id] || m.mbweNPC, fsN0 = Math.max(10, Math.round(ts * .42));
                let bottom = toScreen(m.x, m.y).y - ts * 2 - fsN0 - 11;
                const sx0 = (m.x - camera.x) * ts;
                bottom -= iconRows(c2, hs, hp, 20, sx0, bottom, sz) + 2;
                if (fs2 && isFinite(Number(E.fd))) iconRows(c2, fs2, Number(E.fd), 20, sx0, bottom, sz);
                S.hbDrawn[S.hbDrawn.length - 1] += '+food';
                c2.globalAlpha = 1; continue;
            }
            // arriba del dibujo del mob y de su nombre (main.js drawMobs: el nombre va 8 px arriba del dibujo)
            let dh = 2; try { if (typeof getMobDrawInfo === 'function') dh = getMobDrawInfo(m, true).h || 2; } catch (e) { /* nada */ }
            const top = toScreen(m.x, m.y).y - dh * ts;
            iconRows(c2, hs, hp, mx, (m.x - camera.x) * ts, top - (window.hideMobNames ? 4 : 22), sz);
            c2.globalAlpha = 1;
        }
        // los otros jugadores: vida y hambre arriba de su nombre (en supervivencia y aventura), y su casilla al cambiarla
        const fsN = Math.max(10, Math.round(ts * .42)), ph = ts * 2;
        if (S.mp && window.mbwMpPlay) {
            const MP = window.mbwMpPlay, R = MP.remotes || {};
            Object.keys(R).forEach(function (k) {
                const r = remoteOf(RP + k); if (!r || r.iv) return;
                const pos = MP.posOf ? MP.posOf(k) : { x: r.tx, y: r.ty };
                const sx = (pos.x - camera.x) * ts, feet = canvas.height - (-pos.y - camera.y) * ts;
                let bottom = feet - ph - fsN - 11;
                const al = HB ? hbAlpha('r' + k, hov.r === k, now) : 0;
                if (al && (r.gm == 0 || r.gm == 2) && hs && isFinite(Number(r.hp))) {
                    c2.globalAlpha = al; S.hbDrawn.push('r' + k + (isFinite(Number(r.fd)) ? '+food' : ''));
                    bottom -= iconRows(c2, hs, Number(r.hp), 20, sx, bottom, sz) + 2;
                    if (fs2 && isFinite(Number(r.fd))) bottom -= iconRows(c2, fs2, Number(r.fd) / 50, 20, sx, bottom, sz) + 2;
                    c2.globalAlpha = 1;
                }
                if (r.selT && now - r.selT < 1500) slotBox(c2, r.it, sx, bottom - 2, Math.round(ts * .7), Math.min(1, (1500 - (now - r.selT)) / 400));
            });
        }
        // yo: la casilla nueva arriba de la cabeza
        const w = W(), si = selIndex();
        if (S.selPrev === undefined || S.selPrev === null) S.selPrev = si;
        else if (S.selPrev !== si) { S.selPrev = si; S.selShow = now; }
        if (S.selShow && now - S.selShow < 1500 && !(w.dead > 0) && w.gamemode != 3) {
            const sx = (Number(w.worldX) - camera.x) * ts, feet = canvas.height - (-Number(w.worldY) - camera.y) * ts;
            slotBox(c2, selType(), sx, feet - ph - 6, Math.round(ts * .7), Math.min(1, (1500 - (now - S.selShow)) / 400), (selItem() || [])[3]);
        }
    }

    K.def({
        drawBars: drawBars, hbMark: hbMark, hoverMob: hoverMob
    });
})();
