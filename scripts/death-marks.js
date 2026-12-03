// 💀 Dónde murió cada jugador (lo guarda el modo jugar en mbwom.world.mbweDeaths: la última muerte de cada uno).
//    En el editor: una calaverita en el mapa en ese lugar (con el nombre y hace cuánto) y, en la pestaña Player, el botón
//    "Deaths" con la lista y un botón "Go" para llevar la cámara ahí (cambia de dimensión si hace falta).
(function () {
    'use strict';
    const T = (k, d) => (typeof tr === 'function' ? tr(k, d) : d);
    const SCN = { 1: ['dim_overworld', 'Overworld'], 2: ['dim_nether', 'Nether'], 3: ['dim_end', 'The End'] };
    function list() {
        const w = (typeof mbwom !== 'undefined' && mbwom.world) ? mbwom.world : null, D = w && w.mbweDeaths;
        if (!D || typeof D !== 'object') return [];
        return Object.keys(D).map(function (k) { return Object.assign({ uid: k }, D[k]); })
            .filter(function (d) { return d && isFinite(Number(d.x)) && isFinite(Number(d.y)); })
            .sort(function (a, b) { return (Number(b.t) || 0) - (Number(a.t) || 0); });
    }
    function ago(t) {
        const s = Math.max(0, (Date.now() - (Number(t) || 0)) / 1000);
        if (!t) return '';
        if (s < 60) return T('death_ago_now', 'just now');
        if (s < 3600) return T('death_ago_min', '{n} min ago').replace('{n}', Math.floor(s / 60));
        if (s < 86400) return T('death_ago_h', '{n} h ago').replace('{n}', Math.floor(s / 3600));
        return T('death_ago_d', '{n} days ago').replace('{n}', Math.floor(s / 86400));
    }
    const coords = (d) => 'X: ' + Math.floor(Number(d.x)) + '  Y: ' + Math.floor(Number(d.y));
    const dimName = (s) => { const q = SCN[Number(s) || 1] || SCN[1]; return T(q[0], q[1]); };
    // 🎨 la calaverita en el mapa (solo editando, no jugando)
    window.mbwDeathMarks = function (ctx) {
        if (window.mbwPlaying || typeof camera === 'undefined' || typeof tileSize === 'undefined') return;
        const L = list(); if (!L.length) return;
        const sc = (typeof mbwom !== 'undefined' && mbwom.currentScene) || 1, ts = tileSize, cv = ctx.canvas;
        ctx.save();
        L.forEach(function (d) {
            if ((Number(d.s) || 1) !== sc) return;
            const x = (Number(d.x) - camera.x) * ts, y = cv.height - (Number(d.y) - camera.y) * ts;
            if (x < -200 || x > cv.width + 200 || y < -100 || y > cv.height + 100) return;
            const sz = Math.max(26, Math.round(ts * 1.1));
            ctx.globalAlpha = .95;
            ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(x, y, sz * .45, sz * .14, 0, 0, Math.PI * 2); ctx.fill();
            ctx.font = sz + 'px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
            ctx.fillText('💀', x, y - sz * .05);
            const fs = Math.max(11, Math.round(ts * .42)), txt = (d.n || '?') + ' · ' + coords(d) + (d.t ? ' · ' + ago(d.t) : '');
            ctx.font = 'bold ' + fs + 'px Arial, sans-serif';
            const tw = ctx.measureText(txt).width, ty = y - sz * 1.15;
            ctx.fillStyle = 'rgba(20,20,24,.78)'; ctx.fillRect(x - tw / 2 - 6, ty - fs - 4, tw + 12, fs + 8);
            ctx.fillStyle = '#ffdede'; ctx.fillText(txt, x, ty + 1);
        });
        ctx.restore();
    };
    // 🎥 llevar la cámara a esa muerte
    function goTo(d) {
        const s = Number(d.s) || 1;
        if (typeof mbwom !== 'undefined' && (mbwom.currentScene || 1) !== s && typeof changeDimension === 'function') changeDimension(s);
        if (typeof camera === 'undefined' || typeof grid === 'undefined') return;
        camera.x = Number(d.x) - grid.width / 2;
        camera.y = Number(d.y) - grid.height / 2;
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        if (typeof window.mbwToast === 'function') window.mbwToast('💀 ' + (d.n || '?') + ' — ' + coords(d) + ' (' + dimName(s) + ')');
    }
    // 📋 la lista (botón "Deaths" de la pestaña Player)
    window.mbwDeathsMenu = function (btn) {
        let pop = document.getElementById('death-pop');
        if (pop && pop.style.display === 'block') { pop.style.display = 'none'; return; }
        if (!pop) {
            pop = document.createElement('div'); pop.id = 'death-pop'; pop.className = 'death-pop';
            document.body.appendChild(pop);
            document.addEventListener('pointerdown', function (e) { if (pop.style.display === 'block' && !pop.contains(e.target) && !(e.target.closest && e.target.closest('#btn-deaths'))) pop.style.display = 'none'; });
        }
        pop.textContent = '';
        const h = document.createElement('div'); h.className = 'death-pop-h'; h.textContent = '💀 ' + T('death_title', 'Where players died'); pop.appendChild(h);
        const L = list();
        if (!L.length) { const e = document.createElement('div'); e.className = 'death-pop-empty'; e.textContent = T('death_none', 'Nobody has died in this world yet (deaths are saved when you play).'); pop.appendChild(e); }
        L.forEach(function (d) {
            const r = document.createElement('div'); r.className = 'death-row';
            const t = document.createElement('div'); t.className = 'death-txt';
            const n = document.createElement('b'); n.textContent = d.n || '?'; t.appendChild(n);
            const c = document.createElement('span'); c.textContent = coords(d) + ' · ' + dimName(d.s) + (d.v ? ' · ' + T('death_void', 'fell into the void') : ''); t.appendChild(c);
            const a = document.createElement('small'); a.textContent = ago(d.t); t.appendChild(a);
            r.appendChild(t);
            const g = document.createElement('button'); g.type = 'button'; g.className = 'death-go'; g.textContent = T('death_go', 'Go'); g.title = T('death_go_tip', 'Move the camera there');
            g.addEventListener('click', function () { goTo(d); pop.style.display = 'none'; });
            r.appendChild(g);
            pop.appendChild(r);
        });
        const b = (btn || document.getElementById('btn-deaths')).getBoundingClientRect();
        pop.style.display = 'block';
        const pw = pop.offsetWidth;
        pop.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, b.left)) + 'px';
        pop.style.top = Math.round(b.bottom + 6) + 'px';
    };
    window.mbwDeaths = { list: list, goTo: goTo };
})();
