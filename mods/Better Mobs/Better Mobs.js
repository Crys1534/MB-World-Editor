// =====================================================================
// 👾 BETTER MOBS (mod)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
//  · 🧟 Zombie: se te avienta (embiste) y si te alcanza te AGARRA y te muerde: no te puedes mover hasta que lo empujas
//    moviéndote rápido a los lados (← → ← → …, o A D A D …). Si no, te suelta solo a los 8 segundos.
//  · 🕷 Araña: da saltos largos hacia ti y si te alcanza se te PEGA: no te inmoviliza (caminas más lento) y te sigue
//    mordiendo hasta que le pegas.
//  · 🟪 Enderman: de cerca te puede aventar hacia ARRIBA.
//  · 💥 Creeper: al prenderse elige al azar si explota normal o hace una explosión MUY grande y potente (esa parpadea en
//    rojo). Se infla y parpadea en blanco al ir a explotar, y la explosión se ve en pixel art (fuego, humo, pedazos y la onda).
//  En multijugador lo decide quien lleva la partida y se lo avisa a los demás (juego_bmob).
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const { S, W, FPS, PLAYER_ID, modOn, isAggro, isPl, isRemoteId, plPos, plBounds, mobBounds, intersects, ouch, hitRemote, mpSend, mpFollow, sndAt, addPart, tmpOf, flashMsg, tr, migSpeed, hud } = K;

    const on = () => !!(S.playing && modOn('bettermobs'));
    const RP = 'rp:';
    const G = { grab: null, grabT: 0, mash: 0, pl: false, pr: false, stuck: {}, hintAt: 0 };   // (lo que me está pasando a MÍ)
    const myId = () => (window.mbwMpPlay && window.mbwMpPlay.myId) ? window.mbwMpPlay.myId() : null;
    const surv = () => { const g = Number(W().gamemode) || 0; return (g === 0 || g === 2) && !(W().dead > 0); };
    function send(o) { if (S.mp) { o.tipo = 'juego_bmob'; o.s = mbwom.currentScene || 1; mpSend(o); } }
    // a quién persigue (solo jugadores)
    function targetOf(c) {
        if (!isAggro(c)) return null;
        const t = c.target;
        if (t === PLAYER_ID) return surv() ? PLAYER_ID : null;
        if (isRemoteId(t)) return t;
        return null;
    }
    function bite(tgt, dmg, c) {
        if (tgt === PLAYER_ID) { S.hitBy = { m: c.type, t: Date.now() }; ouch(1, dmg, 'attack'); }
        else hitRemote(tgt, dmg, 'attack');
    }
    function tell(tgt, k, id) {                                       // (avisarle al jugador: a mí directo, a otro por la red)
        if (tgt === PLAYER_ID) apply({ k: k, id: id });
        else send({ k: k, a: tgt.slice(RP.length), id: id });
    }

    // ---------------------------------------------------------------- lo que hace cada mob (lo decide quien lleva la partida)
    function bmobHook(id, c, a, d) {
        if (!on() || mpFollow() || c.dead > 0) return;
        const B = d.bm || (d.bm = { cd: Math.round((.4 + Math.random()) * FPS), hp: Number(c.health) });
        if (B.cd > 0) B.cd--;
        if (c.type === 'creeper') {                                    // 💥 ¿explosión normal o gigante? (se decide al prenderse)
            if (c.fuse > 0 && c.mbweBig == null) { c.mbweBig = Math.random() < .3 ? 1 : 0; if (c.mbweBig) sndAt('fuse', c.x, c.y, { vol: .8, rate: .8 }); }
            else if (!(c.fuse > 0) && c.mbweBig != null) delete c.mbweBig;
            return;
        }
        const tgt = targetOf(c), tp = tgt ? plPos(tgt) : null;
        const dx = tp ? tp.x - c.x : 0, dy = tp ? tp.y - c.y : 0, adx = Math.abs(dx), dir = dx > 0 ? 1 : -1;
        if (c.type === 'zombie') {
            if (B.grab) {                                              // 🧟 agarrando: pegado al jugador, mordiendo
                const gp = plPos(B.grab);
                if (!gp || (B.grab === PLAYER_ID && !surv()) || ++B.t > 8 * FPS) { release(id, c, B, false); return; }
                c.x = gp.x - B.side * .55; c.y = gp.y; c.speedX = 0; c.speedY = 0; c.direction = B.side < 0 ? 1 : 0;
                d.following = false; d.keys.left = d.keys.right = d.keys.up = false; c.attackCooldown = 999;
                if (--B.bite <= 0) { B.bite = Math.round(.8 * FPS); bite(B.grab, 2, c); sndAt('zombie' + (1 + (Math.random() * 3 | 0)), c.x, c.y, { vol: .5 }); }
                return;
            }
            if (B.stun > 0) { B.stun--; d.following = false; d.keys.left = d.keys.right = false; return; }
            const pb = tgt && plBounds(tgt), touch = !!(pb && intersects(mobBounds(id), pb));
            const grab = function () { B.grab = tgt; B.side = c.x < tp.x ? 1 : -1; B.bite = Math.round(.4 * FPS); B.t = 0; B.lunge = 0; tell(tgt, 'grab', id); sndAt('zombie2', c.x, c.y, { vol: .7 }); };
            if (B.lunge > 0) { B.lunge--; if (touch && !grabbedBy(tgt)) grab(); return; }
            if (touch && B.cd <= 0 && !grabbedBy(tgt) && Math.random() < .05) { grab(); return; }   // (también si ya te alcanzó caminando)
            if (tgt && B.cd <= 0 && Math.abs(Number(c.speedY) || 0) < .05 && adx > 1.2 && adx < 5 && Math.abs(dy) < 1 && Math.random() < .06) {   // 🧟 ¡se avienta!
                B.lunge = Math.round(.5 * FPS); B.cd = Math.round((3 + Math.random() * 2) * FPS);
                c.speedX = dir * 13; c.speedY = migSpeed(5); c.y -= 5 / 2 / 30; c.direction = dir > 0 ? 1 : 0;
                sndAt('zombie1', c.x, c.y, { vol: .6 });
            }
            return;
        }
        if (c.type === 'spider') {
            const hp = Number(c.health);
            if (B.stuck) {                                             // 🕷 pegada al jugador: hasta que le pegan
                const gp = plPos(B.stuck);
                if (!gp || hp < B.hp || (B.stuck === PLAYER_ID && !surv()) || ++B.t > 20 * FPS) {
                    tell(B.stuck, 'unstick', id); B.stuck = null; B.cd = Math.round(2.5 * FPS);
                    c.speedY = migSpeed(8); c.speedX = (gp && c.x < gp.x ? -1 : 1) * 8; c.attackCooldown = 26;
                } else {
                    c.x = gp.x + B.ox; c.y = gp.y - .85; c.speedX = 0; c.speedY = 0;
                    d.following = false; d.keys.left = d.keys.right = d.keys.up = false; c.attackCooldown = 999;
                    if (--B.bite <= 0) { B.bite = FPS; bite(B.stuck, 2, c); sndAt('spider' + (1 + (Math.random() * 4 | 0)), c.x, c.y, { vol: .45 }); }
                }
                B.hp = Number(c.health); return;
            }
            B.hp = hp;
            const pb = tgt && plBounds(tgt), touch = !!(pb && intersects(mobBounds(id), pb));
            const stick = function () { B.stuck = tgt; B.ox = (Math.random() - .5) * .3; B.bite = Math.round(.5 * FPS); B.t = 0; B.leap = 0; tell(tgt, 'stick', id); sndAt('spider2', c.x, c.y, { vol: .6 }); };
            if (B.leap > 0) { B.leap--; if (touch) stick(); return; }
            if (touch && B.cd <= 0 && Math.random() < .04) { stick(); return; }   // (también si ya te alcanzó caminando)
            if (tgt && B.cd <= 0 && Math.abs(Number(c.speedY) || 0) < .05 && adx > 2 && adx < 8 && dy > -4 && dy < 2 && Math.random() < .05) {   // 🕷 salto largo
                B.leap = Math.round(1.2 * FPS); B.cd = Math.round((3.5 + Math.random() * 2) * FPS);
                c.speedY = migSpeed(12 + Math.min(4, Math.max(0, -dy) * 2)); c.y -= 12 / 2 / 30; c.speedX = dir * Math.min(22, 6 + adx * 2.2); c.direction = dir > 0 ? 1 : 0;
                sndAt('spider1', c.x, c.y, { vol: .6 });
            }
            return;
        }
        if (c.type === 'enderman') {                                   // 🟪 te avienta hacia arriba
            if (tgt && B.cd <= 0 && adx < 1.8 && Math.abs(dy) < 1.5 && Math.random() < .05) {
                B.cd = Math.round((4 + Math.random() * 3) * FPS);
                tell(tgt, 'launch', id); bite(tgt, 2, c);
                sndAt('tp' + (1 + (Math.random() * 2 | 0)), c.x, c.y, { vol: .6 });
                for (let i = 0; i < 10; i++) addPart({ x: tp.x + (Math.random() - .5), y: -tp.y + Math.random() * 1.8, vx: (Math.random() - .5) * .05, vy: .06 * Math.random(), life: 20, size: .1, col: i % 2 ? '#c64bff' : '#2a0a3a', glow: true });
            }
        }
    }
    function grabbedBy(tgt) { for (const k in mbwom.mobs) { const d = S.tmp.get(k); if (d && d.bm && d.bm.grab === tgt) return true; } return false; }
    function release(id, c, B, pushed) {
        const tgt = B.grab; B.grab = null; B.cd = Math.round(2.5 * FPS);
        if (pushed) { B.stun = Math.round(1.5 * FPS); c.speedX = -B.side * 14; c.speedY = migSpeed(6); c.y -= .1; sndAt('zombiehurt1', c.x, c.y, { vol: .6 }); }
        else c.attackCooldown = 26;
        if (tgt) tell(tgt, 'ungrab', id);
    }
    function freeZombie(id) {                                          // (quien lleva la partida) el jugador lo empujó
        const c = mbwom.mobs[id], d = c && S.tmp.get(id); if (!c || !d || !d.bm || !d.bm.grab) return;
        release(id, c, d.bm, true);
    }

    // ---------------------------------------------------------------- lo que me pasa a MÍ (cada paso, en doPlayerLogic)
    function apply(o) {
        if (o.k === 'grab') { G.grab = o.id; G.grabT = 0; G.mash = 0; G.pl = !!S.keys.left; G.pr = !!S.keys.right; G.hintAt = 0; }
        else if (o.k === 'ungrab') { if (G.grab === o.id) G.grab = null; }
        else if (o.k === 'stick') { G.stuck[o.id] = 1; flashMsg('🕷 ' + tr('bm_stuck', 'A spider is stuck to you! Hit it to get it off')); }
        else if (o.k === 'unstick') delete G.stuck[o.id];
        else if (o.k === 'launch') {
            const w = W(); if (!surv()) return;
            w.ySpeed = migSpeed(24); w.worldY -= 24 / 2 / 30; G.grab = null;
            if (hud) hud.dirty = true;
        }
    }
    function bmobStep(w, P) {
        if (!S.playing) return;
        if (!modOn('bettermobs') || w.dead > 0 || !surv()) { G.grab = null; G.stuck = {}; return; }
        if (G.grab) {
            const m = mbwom.mobs[G.grab];
            if (!m || m.dead > 0) { if (++G.grabT > FPS) G.grab = null; }
            else G.grabT = 0;
        }
        if (G.grab) {                                                  // 🧟 agarrado: no me muevo; ← → ← → rápido para empujarlo
            w.xSpeed = 0; if (w.ySpeed > 0) w.ySpeed = 0; P.leftSprinting = P.rightSprinting = 0;
            const L = !!S.keys.left, R = !!S.keys.right;
            if (S.tick - (G.keyAt || -1e9) > 15) { if (L && !G.pl) G.mash++; if (R && !G.pr) G.mash++; }   // (📱 el joystick; con teclado cuenta cada tecla)
            G.pl = L; G.pr = R;
            if (!G.hintAt || S.tick - G.hintAt > 3 * FPS) { G.hintAt = S.tick; flashMsg('🧟 ' + tr('bm_grabbed', 'A zombie grabbed you! Press ← → ← → quickly to push it away')); }
            if (G.mash >= 6) {
                const id = G.grab; G.grab = null; G.mash = 0;
                if (mpFollow()) send({ k: 'free', id: id }); else freeZombie(id);
                w.ySpeed = migSpeed(5);
            }
        }
        let n = 0; for (const id in G.stuck) { const m = mbwom.mobs[id]; if (!m || m.dead > 0) delete G.stuck[id]; else n++; }
        if (n) w.xSpeed *= .55;                                        // 🕷 con una araña encima se camina más lento
    }
    (K.MI.keyHandlers = K.MI.keyHandlers || []).push(function (e) {   // (agarrado: cada ← → / A D cuenta para empujar al zombie)
        if (G.grab && !e.repeat && /^(ArrowLeft|ArrowRight|KeyA|KeyD)$/.test(e.code)) { G.mash++; G.keyAt = S.tick; }
        return false;
    });
    function net(d) {
        const me = myId();
        if (d.k === 'free') { if (!mpFollow()) freeZombie(d.id); return; }
        if (d.k === 'boom') { addBoom(Number(d.x), Number(d.y), !!d.big); return; }
        if (d.a && me && d.a === me) apply(d);
    }

    // ---------------------------------------------------------------- 💥 creeper: potencia y explosión en pixel art
    function creeperPower(c) { if (!on()) return null; return c.mbweBig ? (c.charged ? 11 : 8) : (c.charged ? 8 : 4); }
    function creeperBoom(c, pw) {
        if (!on()) return;
        const big = pw >= 8, x = Number(c.x), y = -Number(c.y) + .9;
        addBoom(x, y, big); send({ k: 'boom', x: +x.toFixed(2), y: +y.toFixed(2), big: big ? 1 : 0 });
    }
    const FX = [];
    function addBoom(x, y, big) {
        const deb = []; for (let i = 0; i < (big ? 34 : 18); i++) { const a = Math.random() * Math.PI * 2, v = (big ? 9 : 6) * (.4 + Math.random() * .8); deb.push({ vx: Math.cos(a) * v, vy: Math.sin(a) * v + 3, c: ['#5a5a5a', '#7b5a3a', '#3f3f3f', '#2f7a2f', '#9a9a9a'][i % 5], s: 1 + (Math.random() * 2 | 0) }); }
        FX.push({ x: x, y: y, big: big, t0: performance.now(), dur: big ? 1300 : 900, seed: Math.random() * 1000, deb: deb });
        if (FX.length > 12) FX.shift();
    }
    function hash(i, j, s) { const n = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); }
    // (para que no dé lag: cada explosión se pinta en un lienzo chiquito, 1 pixel = 1 cuadrito, solo 24 veces en toda su vida,
    //  y en pantalla se dibuja ese lienzo agrandado: un solo dibujo por cuadro en lugar de cientos de cuadritos)
    const STEPS = 24;
    function paintBoom(f, p) {
        const RC = f.big ? 18 : 13.6, n = Math.ceil(RC * 1.5) + 1, N = 2 * n + 1;
        if (!f.cv) { f.cv = document.createElement('canvas'); f.cv.width = f.cv.height = N; f.n = n; }
        const g = f.cv.getContext('2d'); g.clearRect(0, 0, N, N);
        const grow = 1 - Math.pow(1 - Math.min(1, p * 2.2), 3), R = RC * (.25 + .75 * grow), m = Math.ceil(R);
        for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) {
            const d = Math.hypot(i, j) / R; if (d > 1) continue;
            const h = hash(i, j, f.seed), edge = d + (h - .5) * .35;
            if (edge > 1 || (p > .35 && h < (p - .35) * 1.4)) continue;              // (se va deshaciendo en pedazos)
            let col, smoke = false;
            if (p > .5 && edge > .55) { col = h > .5 ? '#4a4a4a' : '#6a6a6a'; smoke = true; }   // humo
            else if (edge < .25 - p * .3) col = '#ffffff';
            else if (edge < .45) col = p < .4 ? '#fff27a' : '#ffb02e';
            else if (edge < .75) col = '#ff7a1a';
            else col = h > .45 ? '#d8321c' : '#8f1d12';
            g.globalAlpha = smoke ? .8 : 1; g.fillStyle = col; g.fillRect(n + i, n + j, 1, 1);
        }
        if (p < .5) {                                                       // la onda (un anillo de cuadritos)
            const Rr = RC * (.4 + p * 2.1), k = Math.ceil(Rr * Math.PI * 2);
            g.globalAlpha = (1 - p / .5) * .9; g.fillStyle = '#ffffff';
            for (let q = 0; q < k; q++) { if (hash(q, 7, f.seed) < .25) continue; const a = q / k * Math.PI * 2; g.fillRect(n + Math.round(Math.cos(a) * Rr), n + Math.round(Math.sin(a) * Rr * .8), 1, 1); }
        }
        g.globalAlpha = 1;
    }
    function drawBooms(c2) {
        const now = performance.now(), ts = tileSize;
        for (let k = FX.length - 1; k >= 0; k--) {
            const f = FX[k], p = (now - f.t0) / f.dur;
            if (p >= 1) { FX.splice(k, 1); continue; }
            const cx = (f.x - camera.x) * ts, cy = canvas.height - (f.y - camera.y) * ts, cell = ts / (f.big ? 3 : 4);
            const step = Math.min(STEPS - 1, Math.floor(p * STEPS));
            if (f.step !== step) { f.step = step; paintBoom(f, step / STEPS); }
            const half = (f.n + .5) * cell, fade = p < .55 ? 1 : 1 - (p - .55) / .45;
            if (cx < -half || cx > canvas.width + half || cy < -half || cy > canvas.height + half) continue;
            c2.save(); c2.imageSmoothingEnabled = false;
            if (p < .12) { c2.globalAlpha = (1 - p / .12) * (f.big ? .55 : .35); c2.fillStyle = '#fff'; c2.fillRect(0, 0, canvas.width, canvas.height); }   // (destello)
            c2.globalAlpha = fade;
            c2.drawImage(f.cv, Math.round(cx - half), Math.round(cy - half), Math.round(half * 2), Math.round(half * 2));
            const tt = (now - f.t0) / 1000;                                 // pedazos que salen volando
            c2.globalAlpha = Math.min(1, fade * 1.4);
            f.deb.forEach(function (b) { c2.fillStyle = b.c; c2.fillRect(Math.round(cx + b.vx * tt * ts), Math.round(cy - (b.vy * tt - 9 * tt * tt) * ts), Math.ceil(cell * b.s), Math.ceil(cell * b.s)); });
            c2.restore();
        }
    }
    // 💡 el creeper a punto de explotar: se infla, parpadea en blanco (el gigante, también en rojo) y suelta chispas cuadradas
    const tintC = new Map();
    function tintImg(img, col) {
        let m = tintC.get(img); if (!m) { m = {}; tintC.set(img, m); }
        if (m[col]) return m[col];
        const t = document.createElement('canvas'); t.width = img.naturalWidth || img.width; t.height = img.naturalHeight || img.height;
        const g = t.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0);
        g.globalCompositeOperation = 'source-atop'; g.fillStyle = col; g.fillRect(0, 0, t.width, t.height);
        m[col] = t; return t;
    }
    function drawFuses(c2) {
        const ts = tileSize, L = (window.MB_PLAY_DATA && window.MB_PLAY_DATA.mobs.creeper && window.MB_PLAY_DATA.mobs.creeper.fuseLength) || 140;
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (!m || m.type !== 'creeper' || !(m.fuse > 0) || m.dead > 0) continue;
            if (typeof getMobDrawInfo !== 'function') return;
            const info = getMobDrawInfo(m, true), img = info && info.img; if (!img || !(img.naturalWidth || img.width)) continue;
            const p = Math.min(1, m.fuse / L), big = !!m.mbweBig;
            const sx = (Number(m.x) - camera.x) * ts, sy = canvas.height - (-Number(m.y) - camera.y) * ts;
            const sw = 1 + p * (big ? .45 : .22) + Math.sin(performance.now() / (big ? 45 : 70)) * .03 * p;
            const W0 = ts * info.w, H0 = ts * info.h;
            const per = Math.max(2, Math.round(10 - 8 * p)), lit = Math.floor(m.fuse / per) % 2 === 0;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(sx, sy);
            if (m.direction === 1) c2.scale(-1, 1);
            c2.scale(sw, sw);
            c2.drawImage(img, 0, 0, img.naturalWidth || img.width, img.naturalHeight || img.height, -W0 / 2, -H0, W0, H0);
            if (lit) { c2.globalAlpha = .55 + .35 * p; c2.drawImage(tintImg(img, big && Math.floor(m.fuse / per) % 4 === 0 ? '#ff2a2a' : '#ffffff'), -W0 / 2, -H0, W0, H0); }
            c2.restore();
            // chispas (cuadritos) y, en el gigante, un anillo rojo que late
            const cell = Math.max(2, Math.round(ts / 8));
            c2.save();
            for (let i = 0; i < (big ? 10 : 6); i++) {
                const h = hash(i, Math.floor(m.fuse / 3), id.length), a = h * Math.PI * 2, r = ts * (.5 + hash(i, 3, m.fuse) * (big ? 1.3 : .9)) * sw;
                c2.fillStyle = i % 3 === 0 ? '#ffffff' : big ? '#ff3a2a' : '#ffd23a';
                c2.fillRect(Math.round(sx + Math.cos(a) * r), Math.round(sy - H0 * .55 + Math.sin(a) * r), cell, cell);
            }
            if (big) {
                const Rr = ts * (1.4 + .25 * Math.sin(performance.now() / 90)) * sw, mm = 28;
                c2.globalAlpha = .35 + .45 * p; c2.fillStyle = '#ff2a2a';
                for (let q = 0; q < mm; q++) { const a = q / mm * Math.PI * 2; c2.fillRect(Math.round(sx + Math.cos(a) * Rr - cell / 2), Math.round(sy - H0 * .5 + Math.sin(a) * Rr - cell / 2), cell, cell); }
            }
            c2.restore();
        }
    }
    // (dibujar encima de los mobs: se envuelve window.mbwExtras.afterMobs)
    function wrapExtras() {
        const X = window.mbwExtras; if (!X || typeof X.afterMobs !== 'function' || X.__wBm) return;   // (la marca va en mbwExtras: si otro mod envuelve encima, no se vuelve a envolver sin fin)
        const o = X.afterMobs;
        const nw = function () { const r = o.apply(this, arguments); if (S.playing) { try { const c2 = window.ctx || ctx; drawFuses(c2); drawBooms(c2); } catch (e) { /* nada */ } } return r; };
        nw.__bm = true; X.__wBm = true; X.afterMobs = nw;
    }
    setInterval(function () { if (!(window.mbwExtras && window.mbwExtras.__wBm)) wrapExtras(); if (!S.playing) { FX.length = 0; G.grab = null; G.stuck = {}; } }, 500);
    (function () { const prev = window.mbwDynLights; window.mbwDynLights = function () { const a = typeof prev === 'function' ? (prev() || []) : []; const now = performance.now(); FX.forEach(function (f) { if (now - f.t0 < f.dur * .6) a.push({ x: f.x, y: f.y, kind: 'dynO' }); }); return a; }; })();

    window.mbwBetterMobs = {
        net: net, state: function () { return { grab: G.grab, stuck: Object.keys(G.stuck), mash: G.mash }; }, booms: function () { return FX.length; },
        boom: addBoom, power: creeperPower, free: freeZombie
    };
    K.def({ bmobHook: bmobHook, bmobStep: bmobStep, creeperBoom: creeperBoom, creeperPower: creeperPower });
})();
