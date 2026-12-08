// =====================================================================
// 🔍 Ore Scanner
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        S, W, closeModals, fg, hud, iconFor, itemDisplayName, modOn, snd, toScreen, tr
    } = K;

    // ------------------------------------------------------------------ 🔍 Ore Scanner
    //  Botón 🔍 arriba a la derecha: eliges el mineral que buscas y los que hay cerca (24 bloques a la redonda) brillan,
    //  aunque estén detrás de otros bloques o a oscuras. Arriba dice cuántos hay y a qué distancia está el más cercano
    //  (y si está fuera de la pantalla, una flecha apunta hacia él). Cada jugador elige el suyo.
    const ORES = ['clore', 'in', 'gd', 'rs', 'lap', 'dmore', 'to', 'os', 'egem'];
    const ORE_COL = { clore: '#e8e8e8', in: '#f0b98c', gd: '#ffd84a', rs: '#ff3b30', lap: '#4a7bff', dmore: '#5ff3ff', to: '#ffae42', os: '#d08cff', egem: '#59ffa0' };
    const SCAN_R = 24;
    function tickScan() {
        if (!S.scan || !modOn('orescan')) { S.scanHits = null; return; }
        if (S.scanHits && S.tick % 8) return;
        const w = W(), cx = Math.floor(w.worldX), cy = Math.floor(-w.worldY) + 1, out = [];
        for (let y = cy - SCAN_R; y <= cy + SCAN_R; y++) for (let x = cx - SCAN_R; x <= cx + SCAN_R; x++) {
            const dx = x - cx, dy = y - cy; if (dx * dx + dy * dy > SCAN_R * SCAN_R) continue;
            if (fg(x, y) === S.scan) out.push([x, y, Math.sqrt(dx * dx + dy * dy)]);
        }
        out.sort(function (a, b) { return a[2] - b[2]; });
        S.scanHits = out;
    }
    function drawScan(c2) {
        const H = S.scanHits; if (!S.scan || !H) return;
        const ts = tileSize, col = ORE_COL[S.scan] || '#fff', pulse = .55 + .45 * Math.sin(S.tick / 6), ic = iconFor(S.scan, {});
        c2.save();
        c2.imageSmoothingEnabled = false;
        H.forEach(function (h) {
            const a = toScreen(h[0], -(h[1] + 1));
            if (a.x > canvas.width || a.y > canvas.height || a.x + ts < 0 || a.y + ts < 0) return;
            c2.globalAlpha = .85; c2.drawImage(ic, a.x, a.y, ts, ts);
            c2.globalAlpha = .25 * pulse; c2.fillStyle = col; c2.fillRect(a.x, a.y, ts, ts);
            c2.globalAlpha = .5 + .5 * pulse; c2.strokeStyle = col; c2.lineWidth = Math.max(2, ts * .1);
            c2.shadowColor = col; c2.shadowBlur = ts * .5; c2.strokeRect(a.x + 1, a.y + 1, ts - 2, ts - 2); c2.shadowBlur = 0;
        });
        c2.globalAlpha = 1;
        // ➜ el más cercano, si no se ve en la pantalla
        const n = H[0];
        if (n) {
            const a = toScreen(n[0] + .5, -(n[1] + .5)), m = ts * .9;
            let V = { x: 0, y: 0, w: canvas.width, h: canvas.height };     // (lo que se ve: sin las barras negras de Aspect)
            try { const A = window.mbwAspect; if (A && A.active && A.screen) V = A.screen().f || V; } catch (e) { /* nada */ }   // (en el lienzo, antes de estirarlo)
            const vx0 = V.x + ts * .3, vy0 = V.y + ts * .3, vx1 = V.x + V.w - ts * .3, vy1 = V.y + V.h - ts * .3;
            if (a.x < vx0 || a.y < vy0 || a.x > vx1 || a.y > vy1) {
                const w = W(), me = toScreen(w.worldX, w.worldY - 1), ang = Math.atan2(a.y - me.y, a.x - me.x);
                const ex = Math.max(V.x + m, Math.min(V.x + V.w - m, me.x + Math.cos(ang) * 4000)), ey = Math.max(V.y + m, Math.min(V.y + V.h - m, me.y + Math.sin(ang) * 4000));
                const k = Math.min(Math.abs((ex - me.x) / (Math.cos(ang) || 1e-6)), Math.abs((ey - me.y) / (Math.sin(ang) || 1e-6)));
                const px = me.x + Math.cos(ang) * k, py = me.y + Math.sin(ang) * k, r = ts * .45;
                c2.translate(px, py); c2.rotate(ang);
                c2.beginPath(); c2.moveTo(r, 0); c2.lineTo(-r * .7, -r * .7); c2.lineTo(-r * .35, 0); c2.lineTo(-r * .7, r * .7); c2.closePath();
                c2.fillStyle = col; c2.strokeStyle = 'rgba(0,0,0,.8)'; c2.lineWidth = 2; c2.globalAlpha = .6 + .4 * pulse; c2.fill(); c2.stroke();
            }
        }
        c2.restore();
    }
    function scanLabel() {
        if (!S.scan || !modOn('orescan')) return '';
        const H = S.scanHits || [], name = oreName(S.scan);
        if (!H.length) return '🔍 ' + tr('scan_none', 'No {ore} nearby').replace('{ore}', name);
        return '🔍 ' + tr('scan_found', '{ore}: {n} nearby · the closest is {d} blocks away').replace('{ore}', name).replace('{n}', H.length).replace('{d}', Math.round(H[0][2]));
    }
    function oreName(id) { try { return itemDisplayName([id, 1, 0, {}]) || id; } catch (e) { return id; } }
    function scanPickOpen() {
        if (!S.playing || !modOn('orescan')) return false;
        closeModals();
        S.scanPick = true;
        let el = document.getElementById('play-scan-pick');
        if (!el) {
            el = document.createElement('div'); el.id = 'play-scan-pick'; el.className = 'pe-overlay pz-overlay';
            el.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (e.target === el) scanPickClose(); });
            el.addEventListener('click', function (e) { e.stopPropagation(); });
            document.body.appendChild(el);
        }
        el.style.display = 'flex';
        const mk = function (tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
        el.textContent = '';
        const box = mk('div', 'pe-box pz-box ps-box'); el.appendChild(box);
        const head = mk('div', 'pe-head'); head.appendChild(mk('span', 'pe-title', '🔍 ' + tr('scan_title', 'Ore Scanner')));
        const x = mk('button', 'pe-x', '✕'); x.type = 'button'; x.addEventListener('click', scanPickClose); head.appendChild(x);
        box.appendChild(head);
        box.appendChild(mk('p', 'pz-note', tr('scan_note', 'Choose the ore you are looking for: the ones within 24 blocks of you will glow.')));
        const grid = mk('div', 'ps-grid'); box.appendChild(grid);
        ORES.forEach(function (id) {
            const b = mk('button', 'ps-ore' + (S.scan === id ? ' on' : '')); b.type = 'button';
            const cv = mk('canvas'); cv.width = 16; cv.height = 16; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(iconFor(id, {}), 0, 0, 16, 16);
            b.appendChild(cv); b.appendChild(mk('span', null, oreName(id)));
            b.style.setProperty('--oc', ORE_COL[id]);
            b.addEventListener('click', function () { scanSet(id); scanPickClose(); });
            grid.appendChild(b);
        });
        const off = mk('button', 'pz-buy ps-off' + (S.scan ? '' : ' no'), tr('scan_off', 'Turn off the scanner')); off.type = 'button'; off.disabled = !S.scan;
        off.addEventListener('click', function () { scanSet(null); scanPickClose(); });
        box.appendChild(off);
        return true;
    }
    function scanPickClose() { S.scanPick = false; const el = document.getElementById('play-scan-pick'); if (el) el.style.display = 'none'; hud.dirty = true; }
    function scanSet(id) {
        S.scan = id && ORES.indexOf(id) >= 0 ? id : null; S.scanHits = null;
        snd('click'); hud.dirty = true;
        if (S.scan) tickScan();
    }

    K.def({
        ORE_COL: ORE_COL, drawScan: drawScan, scanLabel: scanLabel, scanPickClose: scanPickClose, scanPickOpen: scanPickOpen, scanSet: scanSet,
        tickScan: tickScan
    });
})();
