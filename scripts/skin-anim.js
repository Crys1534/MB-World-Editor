// ==========================================================
// 🎞 VER LAS SKINS ANIMADAS
// Una skin de Mine Blocks es una tira de 17 cuadros de 16 × 22 (los mismos del Modo Jugar, FR en play-mode.js):
//   0 quieto · 1-5 caminar · 6-7 agachado · 8 saltar · 9-13 picar · 14 lastimado · 15 sentado · 16 en carrito
// window.mbwSkinAnim.attach(lienzo, () => la imagen de la skin, { strip: lienzo de la tira })  →  la anima en el lienzo
// window.mbwSkinAnim.controls(anim)  →  los botones: Todas, Quieto, Caminar, Agachado, Saltar, Picar, Lastimado, Sentado, Carrito
// Se usa en la galería de skins (la vista previa grande) y en el menú de pausa (tu skin).
// ==========================================================
(function () {
    'use strict';
    const tr = (k, fb) => { try { const s = window.tmsg ? window.tmsg(k, fb) : fb; return s || fb; } catch (e) { return fb; } };
    // [nombre, cuadros, milisegundos por cuadro]
    const ANIMS = [['idle', [0], 500], ['walk', [1, 2, 3, 4, 5], 90], ['sneak', [6, 7], 260], ['jump', [8], 500], ['mine', [9, 10, 11, 12, 13], 70], ['hurt', [14, 0], 150], ['sit', [15], 500], ['cart', [16], 500]];
    const LABEL = { all: ['skin_anim_all', '▶ All'], idle: ['skin_anim_idle', 'Idle'], walk: ['skin_anim_walk', 'Walk'], sneak: ['skin_anim_sneak', 'Sneak'], jump: ['skin_anim_jump', 'Jump'],
        mine: ['skin_anim_mine', 'Mine'], hurt: ['skin_anim_hurt', 'Hurt'], sit: ['skin_anim_sit', 'Sit'], cart: ['skin_anim_cart', 'Cart'] };
    const ALL_MS = 1600;                                                // (en "Todas", cada animación dura 1.6 s)
    function frameNow(name, t) {
        let A = ANIMS.find(function (q) { return q[0] === name; });
        if (!A) { const k = Math.floor(t / ALL_MS) % ANIMS.length; A = ANIMS[k]; }
        return { f: A[1][Math.floor(t / A[2]) % A[1].length], anim: A[0] };
    }
    function attach(cv, getSheet, o) {
        o = o || {};
        const ctl = { anim: o.anim || 'all', cur: null, onFrame: null };
        const g = cv.getContext('2d');
        let raf = 0, t0 = performance.now();
        function draw() {
            if (!cv.isConnected) { raf = 0; return; }
            raf = requestAnimationFrame(draw);
            const sh = getSheet();
            if (!sh || !(sh.naturalWidth || sh.width) || sh.hasFailed) return;
            const nf = Math.max(1, Math.floor((sh.naturalWidth || sh.width) / 16));
            const fr = frameNow(ctl.anim, performance.now() - t0), f = fr.f < nf ? fr.f : 0;
            const key = f + '|' + nf;
            if (key === ctl.cur && !o.always) return;
            ctl.cur = key;
            g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height);
            try { g.drawImage(sh, f * 16, 0, 16, 22, 0, 0, cv.width, cv.height); } catch (e) { /* nada */ }
            if (o.strip) paintStrip(o.strip, sh, nf, f);
            if (ctl.onFrame) ctl.onFrame(fr.anim, f);
        }
        ctl.set = function (name) { ctl.anim = name; ctl.cur = null; t0 = performance.now(); if (!raf) raf = requestAnimationFrame(draw); };
        ctl.redraw = function () { ctl.cur = null; if (!raf) raf = requestAnimationFrame(draw); };
        raf = requestAnimationFrame(draw);
        return ctl;
    }
    // la tira con los 17 cuadros (el que se está viendo, marcado)
    function paintStrip(sc, sh, nf, f) {
        const g = sc.getContext('2d'), n = Math.min(17, nf);
        if (sc.width !== n * 18 + 2) { sc.width = n * 18 + 2; sc.height = 26; }
        g.imageSmoothingEnabled = false; g.clearRect(0, 0, sc.width, sc.height);
        for (let i = 0; i < n; i++) {
            if (i === f) { g.fillStyle = '#ffd23a'; g.fillRect(i * 18, 0, 20, 26); g.clearRect(i * 18 + 2, 2, 16, 22); }
            try { g.drawImage(sh, i * 16, 0, 16, 22, i * 18 + 2, 2, 16, 22); } catch (e) { /* nada */ }
        }
    }
    // Un solo botón: cada clic pasa a la siguiente animación (Todas → Quieto → Caminar → ... → Todas)
    function controls(ctl) {
        const box = document.createElement('div'); box.className = 'skan-btns';
        const names = ['all'].concat(ANIMS.map(function (q) { return q[0]; }));
        const b = document.createElement('button'); b.type = 'button'; b.className = 'skan-btn skan-cycle on';
        const paint = function () { b.dataset.anim = ctl.anim; b.textContent = '🎞 ' + tr(LABEL[ctl.anim] ? LABEL[ctl.anim][0] : 'skin_anim_all', LABEL[ctl.anim] ? LABEL[ctl.anim][1] : 'All').replace(/^▶\s*/, ''); b.title = tr('skin_anim_next', 'Next animation'); };
        b.addEventListener('click', function (e) { e.stopPropagation(); const k = names.indexOf(ctl.anim); ctl.set(names[(k + 1) % names.length]); paint(); });
        paint();
        box.appendChild(b);
        return box;
    }
    window.mbwSkinAnim = { attach: attach, controls: controls, anims: ANIMS.map(function (q) { return { name: q[0], frames: q[1].slice(), ms: q[2] }; }), frameNow: frameNow };
})();
