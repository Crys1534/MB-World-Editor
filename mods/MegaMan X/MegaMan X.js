// =====================================================================
// 🎮 MEGAMAN X (mod)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
//  · X y Zero usan skins de la galería de Mine Blocks: X = 21575 · Zero = 40150 (así, en el juego original se ven
//    como esas skins). Cualquier spawnskin con una de esas dos skins también se vuelve X o Zero (con el mod instalado).
//  · Mob Browser > pestaña "MegaMan X": X y Zero como mobs. Pelean solos contra los mobs hostiles (si los pones
//    "hostile", también contra los jugadores). Se acercan con dash y suben paredes con patadas a la pared.
//  · Pausa > Jugar como: Normal / X / Zero (cada jugador el suyo; los demás te ven así). Controles estilo MegaMan:
//      ← →  caminar · X  saltar (mantener = más alto) · Z  dash (saltar en el dash = salto largo)
//      C  X dispara energía / Zero corta con el sable (hasta 3 cortes seguidos)
//      mantener C = cargar y soltar = ataque cargado:
//         X:    1 verde (disparo mediano) · 2 azul (disparo cargado, atraviesa) · 3 rosa (doble espiral, atraviesa)
//         Zero: 1 verde (corte gigante) · 2 blanco (corte gigante + onda de energía que vuela)
//      Paredes (como MegaMan X y X3): en el aire, empujando contra una pared te resbalas despacio; X = patada a la
//      pared (se sube la pared patada tras patada). Con Z apretado, la patada sale más lejos.
//    No se pican ni se ponen bloques y no te lastimas al caer (como en el juego).
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const { S, W, FR, solidAt, hurtMob, mobBounds, intersects, addPart, sndAt, isPl, plPos, plBounds, mpSend, mpFollow, tmpOf, tr, FPS,
        migSpeed, modOn, ouch, PLAYER_ID, hitRemote, hud, isAggro, alignment, OPTS, skinSheet, spawnMob } = K;

    const SKIN = { x: '21575', zero: '40150' };
    const CHAR = { x: { name: 'X', beam: '#4fc3ff' }, zero: { name: 'Zero', beam: '#ff5a5a' } };
    const MOB_HP = 32;
    const modOnNow = () => modOn('megamanx');
    const worldOn = () => { try { return !!(typeof mbwom !== 'undefined' && mbwom.world && mbwom.world.mbweMods && mbwom.world.mbweMods.megamanx); } catch (e) { return false; } };
    function charOfSkin(s) { s = String(s); return s === SKIN.x ? 'x' : s === SKIN.zero ? 'zero' : null; }
    function isMMX(m) {
        if (!m || m.type !== 'spawnskin') return false;
        if (m.mbweMMX && typeof m.mbweMMX === 'object' && (m.mbweMMX.c === 'x' || m.mbweMMX.c === 'zero')) return true;
        return !!(charOfSkin(m.skin) && !m.mbweNPC && !m.mbweVillager && !m.mbweGolem && !m.mbweWither && S.playing && modOnNow());
    }
    const charOf = (m) => (m.mbweMMX && m.mbweMMX.c) || charOfSkin(m.skin) || 'x';

    // ---------------------------------------------------------------- dibujar (los pies en 0,0)
    const PW = () => tileSize * 16 / 11, PH = () => tileSize * 2;
    function sheetOf(c) {
        const sk = skinSheet(SKIN[c]); if (sk) return sk;
        const f = window.mbwPlay && window.mbwPlay.frank;
        return f && (f.naturalWidth || f.width) ? f : null;
    }
    function cut(sheet, fi) {
        const nf = Math.max(1, Math.floor((sheet.naturalWidth || sheet.width) / 16)), ff = fi < nf ? fi : 0;
        return window.mbwPlay.frameOf ? window.mbwPlay.frameOf(sheet, ff) : sheet;
    }
    const tints = new Map();                                        // (el cuadro pintado de un color: destello al cargar o al recibir un golpe)
    function tinted(cv, col) {
        let m = tints.get(cv); if (!m) { m = {}; tints.set(cv, m); }
        if (m[col]) return m[col];
        const t = document.createElement('canvas'); t.width = 16; t.height = 22;
        const g = t.getContext('2d'); g.imageSmoothingEnabled = false;
        try { g.drawImage(cv, 0, 0, 16, 22, 0, 0, 16, 22); } catch (e) { return cv; }
        g.globalCompositeOperation = 'source-atop'; g.fillStyle = col; g.fillRect(0, 0, 16, 22);
        m[col] = t; return t;
    }
    // o: { lean, alpha, flash (color), rot (girando: ángulo, alrededor del centro del cuerpo) }
    function drawBody(c2, c, fi, dir, o) {
        const sh = sheetOf(c); if (!sh) return false;
        const pw = PW(), ph = PH(), cv = cut(sh, fi);
        o = o || {};
        c2.save();
        if (o.alpha != null) c2.globalAlpha *= o.alpha;
        if (dir === 1) c2.scale(-1, 1);                                 // (el dibujo mira a la izquierda)
        if (o.lean) c2.rotate(-o.lean);
        if (o.rot) { c2.translate(0, -ph / 2); c2.rotate(o.rot); c2.translate(0, ph / 2); }
        c2.drawImage(cv, 0, 0, 16, 22, -pw / 2, -ph, pw, ph);
        if (o.flash) { c2.globalAlpha *= .45; c2.drawImage(tinted(cv, o.flash), 0, 0, 16, 22, -pw / 2, -ph, pw, ph); c2.globalAlpha /= .45; }
        c2.restore();
        return true;
    }
    // la carga: chispas que giran alrededor del cuerpo (X: verde, azul, rosa · Zero: verde, blanco)
    const CH_COL = { x: [null, ['#8dff6a', '#f2ffd0'], ['#4fc3ff', '#d6f6ff'], ['#ff5fd2', '#ffd8f4']], zero: [null, ['#5dff7a', '#d8ffe0'], ['#ffffff', '#8dffb0']] };
    function drawCharge(c2, c, lv, t) {
        const C = CH_COL[c] && CH_COL[c][lv]; if (!C) return;
        const r = tileSize * (.75 + lv * .18), n = 4 + lv * 3, h = PH() * .5;
        c2.save();
        for (let i = 0; i < n; i++) {
            const a = t * (.18 + lv * .07) + i * Math.PI * 2 / n, rr = r * (.7 + .3 * Math.sin(t * .45 + i * 1.7));
            const x = Math.cos(a) * rr * .75, y = -h + Math.sin(a) * rr;
            c2.fillStyle = C[i % 2];
            const s = Math.max(2, tileSize * (.06 + lv * .025));
            c2.fillRect(x - s / 2, y - s / 2, s, s);
        }
        if (lv >= 2) { c2.globalAlpha = .18 + .1 * Math.sin(t * .6); c2.fillStyle = C[0]; c2.beginPath(); c2.ellipse(0, -h, PW() * .65, PH() * .62, 0, 0, Math.PI * 2); c2.fill(); }
        c2.restore();
    }
    // el corte del sable de Zero (p: 0 → 1). big: el cargado (más grande y más brillante)
    function drawSaber(c2, p, dir, combo, big) {
        const R = tileSize * (big ? 2.9 : combo === 3 ? 2.2 : 1.8), cy = -tileSize * 1.05;
        const a0 = combo === 2 ? .95 : -1.3, a1 = combo === 2 ? -1.15 : 1.1;   // (de arriba abajo; el 2º, de abajo arriba)
        const a = a0 + (a1 - a0) * Math.min(1, p * 1.5);
        c2.save(); c2.scale(dir, 1);
        c2.globalAlpha = Math.max(0, 1 - Math.max(0, p - .55) * 2.2);
        const g = c2.createRadialGradient(0, cy, R * .3, 0, cy, R);
        g.addColorStop(0, 'rgba(40,200,60,0)'); g.addColorStop(.55, big ? 'rgba(120,255,140,.9)' : 'rgba(70,230,90,.8)'); g.addColorStop(.86, 'rgba(225,255,215,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c2.fillStyle = g;
        const from = Math.min(a0, a), to = Math.max(a0, a);
        c2.beginPath(); c2.moveTo(0, cy); c2.arc(0, cy, R, from, to); c2.closePath(); c2.fill();
        c2.strokeStyle = 'rgba(255,255,255,.95)'; c2.lineWidth = Math.max(2, tileSize / (big ? 6 : 10));
        c2.beginPath(); c2.arc(0, cy, R * .93, from, to); c2.stroke();
        c2.restore();
    }
    // 🌀 el giro de 360° de Zero en el aire (p: 0 → 1): un anillo verde alrededor del cuerpo
    function drawSpin(c2, p) {
        const R = tileSize * 1.75, cy = -PH() / 2, a1 = -Math.PI / 2 + p * Math.PI * 2;
        c2.save();
        c2.globalAlpha = Math.max(0, 1 - Math.max(0, p - .75) * 4);
        c2.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
            c2.strokeStyle = ['rgba(70,230,90,.55)', 'rgba(150,255,160,.85)', 'rgba(255,255,255,.95)'][k];
            c2.lineWidth = Math.max(2, tileSize * [.55, .3, .1][k]);
            c2.beginPath(); c2.arc(0, cy, R * [.95, .97, 1][k], Math.max(-Math.PI / 2, a1 - Math.PI * 1.3), a1); c2.stroke();
        }
        c2.restore();
    }
    function drawBeam(c2, c, b) {                                      // 💫 bajando en su rayo de luz (b: 36 → 0)
        const ph = PH(), pw = PW();
        if (b > 14) { const k = (b - 14) / 22, top = -ph - k * tileSize * 9;
            c2.save(); c2.fillStyle = CHAR[c].beam; c2.globalAlpha = .9; c2.fillRect(-pw * .12, top, pw * .24, ph * .9);
            c2.fillStyle = '#ffffff'; c2.fillRect(-pw * .05, top, pw * .1, ph * .9); c2.restore(); return true; }
        if (b > 8) { c2.save(); c2.globalAlpha = .8; c2.fillStyle = '#ffffff'; c2.beginPath(); c2.ellipse(0, -ph * .45, pw * .5 * (15 - b) / 6, ph * .55, 0, 0, Math.PI * 2); c2.fill(); c2.restore(); return true; }
        return false;
    }
    function ghosts(c2, c, fi, dir, trail) {                          // 💨 las sombras del dash
        (trail || []).forEach(function (g, i) {
            c2.save(); c2.translate((g.x - (trail.ox || 0)) * tileSize, 0);
            drawBody(c2, c, fi, dir, { lean: .14, alpha: .18 + i * .1, flash: c === 'x' ? '#6fd0ff' : '#ff8080' });
            c2.restore();
        });
    }

    // ---------------------------------------------------------------- qué cuadro de la skin toca (FR de play-mode.js)
    // st: { air, moving, dist, dash, wall, hurt, saber (0..1 o -1), spin (0..1 o -1), shoot, tick }
    function pose(c, st) {
        if (st.spin >= 0) return { f: FR.mine[1], rot: st.spin * Math.PI * 2 };
        if (st.hurt) return { f: FR.hurt[0] };
        if (c === 'zero' && st.saber >= 0) { const L = FR.mine; return { f: L[Math.min(L.length - 1, Math.floor(st.saber * L.length))] }; }
        if (st.wall) return { f: FR.jump[0], wall: true };
        if (st.air) return { f: FR.jump[0] };
        if (st.dash) return { f: FR.walk[2], lean: .16 };
        if (st.moving) return { f: FR.walk[Math.floor(st.dist / .32) % FR.walk.length] };
        return { f: FR.idle[0] };
    }

    // ================================================================== 🎮 jugar COMO X o Zero
    const KEY = 'mbw_mmx_char';
    const ME = { c: (function () { try { const v = localStorage.getItem(KEY); return v === 'x' || v === 'zero' ? v : null; } catch (e) { return null; } })() };
    function setChar(c) {
        ME.c = (c === 'x' || c === 'zero') ? c : null;
        try { if (ME.c) localStorage.setItem(KEY, ME.c); else localStorage.removeItem(KEY); } catch (e) { /* nada */ }
        S.keys = {};
        const st = pst(); st.beam = ME.c ? 36 : 0; st.charge = -1; st.dash = 0; st.saber = 0;
        if (ME.c) { skinSheet(SKIN[ME.c]); sndAt('teleporter', W().worldX, W().worldY, { vol: .5 }); }
        if (ME.c === 'zero' && W().mbweZhp == null) W().mbweZhp = ZHP;
        if (hud) hud.dirty = true;
    }
    const mmxActive = () => !!(S.playing && ME.c && modOnNow() && W().gamemode != 3);
    function pst() {
        const P = S.p; if (!P.mmx) P.mmx = { dash: 0, dashDir: 1, dashAir: false, jumpHeld: false, jumpPress: false, keyZ: false, dashPress: false, kick: 0, kickDir: 1, charge: -1, shootT: 0, saber: 0, saberMax: 1, combo: 0, comboT: 0, big: 0, beam: 0, wall: 0, touch: 0, hitSet: null, dist: 0, lastX: null, dead: false, trail: [], dj: false, down: false, spin: 0, spinSet: null, lastHurt: -1e9 };
        return P.mmx;
    }
    const V_WALK = 3, V_DASH = 7, JUMP = 16.5;
    // ❤ la vida estilo MegaMan (arriba a la izquierda): corazones AMARILLOS. Encima, en la misma fila:
    //    💙 los de Zero: una segunda barra azul (20 de vida más) que SÍ se regenera sola
    //    🩵 los de la manzana dorada (absorción): celestes, se gastan primero y NO se regeneran
    const ZHP = 20;
    const surv = () => { const g = Number(W().gamemode) || 0; return g === 0 || g === 2; };
    function mmxSoak(a) {                                               // (play-mode.js: ouch) Zero recibe el golpe primero en sus corazones azules
        const st = pst(); st.lastHurt = S.tick;
        if (ME.c !== 'zero' || !surv()) return a;
        const w = W(); if (w.mbweZhp == null) w.mbweZhp = ZHP;
        const t = Math.min(Math.max(0, w.mbweZhp | 0), a); w.mbweZhp -= t;
        return a - t;
    }
    function hudMMX() {
        const el = hud && hud.el; if (!el) return;
        const on = mmxActive() && surv();
        if (el.classList.contains('mmx-hud') !== on) { el.classList.toggle('mmx-hud', on); hud.dirty = true; }
        let p = el.querySelector('.ph-mmxhp');
        if (!on) { if (p) p.style.display = 'none'; return; }
        if (!p) {
            p = document.createElement('div'); p.className = 'ph-mmxhp';
            p.innerHTML = '<div class="mr mr-y"></div><div class="mr mr-b"></div><div class="mr mr-a"></div>';
            (el.querySelector('.ph-area') || el).appendChild(p);
        }
        p.style.display = '';
        const w = W(), hp = Math.max(0, Math.min(20, w.health | 0)), zb = ME.c === 'zero' ? Math.max(0, Math.min(ZHP, (w.mbweZhp == null ? ZHP : w.mbweZhp) | 0)) : 0, ab = Math.max(0, Math.min(20, Number(w.mbweAbs) | 0));
        const key = hp + ',' + zb + ',' + ab;
        if (p.__k === key) return; p.__k = key;
        const row = function (v, base) {
            let h = '';
            for (let i = 0; i < 10; i++) {
                if (v >= (i + 1) * 2) h += '<i><b></b></i>';
                else if (v === i * 2 + 1) h += '<i>' + (base ? '<b class="e"></b>' : '') + '<b class="hl"></b></i>';
                else h += base ? '<i><b class="e"></b></i>' : '<i class="n"></i>';
            }
            return h;
        };
        p.querySelector('.mr-y').innerHTML = row(hp, true);
        p.querySelector('.mr-b').innerHTML = zb > 0 ? row(zb, false) : '';
        p.querySelector('.mr-a').innerHTML = ab > 0 ? row(ab, false) : '';
        p.title = 'HP ' + hp + (ME.c === 'zero' ? ' + ' + zb : '') + (ab ? ' + ' + ab : '');
    }
    const CHT = { x: [0, Math.round(.45 * FPS), Math.round(1.3 * FPS), Math.round(2.4 * FPS)], zero: [0, Math.round(.6 * FPS), Math.round(1.6 * FPS)] };
    function chargeLv(c, n) { const T = CHT[c] || CHT.x; for (let i = T.length - 1; i > 0; i--) if (n >= T[i]) return i; return 0; }
    function mmxKey(e, down) {
        const st = pst(), code = e.code;
        if (code === 'ArrowLeft' || code === 'ArrowRight') { S.keys[code === 'ArrowLeft' ? 'left' : 'right'] = down; return true; }
        if (code === 'KeyX') { if (down && !e.repeat) st.jumpPress = true; st.jumpHeld = down; return true; }
        if (code === 'KeyZ') { if (down && !e.repeat) st.dashPress = true; st.keyZ = down; return true; }
        if (code === 'KeyC') {
            if (down && !e.repeat) { if (!(st.beam > 0) && !(W().dead > 0)) attackPress(st); st.charge = 0; }
            else if (!down) { if (st.charge >= 0 && !(W().dead > 0) && !(st.beam > 0)) attackRelease(st, chargeLv(ME.c, st.charge)); st.charge = -1; }
            return true;
        }
        if (code === 'ArrowDown') { st.down = down; return true; }      // (↓ + C en el aire: Zero gira con el sable)
        // (solo controles estilo MegaMan: WASD, espacio, flecha arriba y Shift no hacen nada)
        if (/^(KeyW|KeyA|KeyS|KeyD|Space|ArrowUp|ArrowDown|ShiftLeft|ShiftRight)$/.test(code)) return true;
        return false;
    }
    // (cada paso, dentro de doPlayerLogic) caminar, dash, saltar, paredes
    function mmxStep(w, P) {
        const st = pst(), ground = !P.falling;
        if (w.dead > 0) { st.dead = true; return; }
        if (st.dead) { st.dead = false; st.beam = 36; st.charge = -1; st.spin = 0; if (ME.c === 'zero') w.mbweZhp = ZHP; }   // (reapareció: vuelve a bajar en su rayo, con sus corazones azules)
        if (st.beam > 0) { st.beam--; w.xSpeed = 0; if (st.beam > 14) w.ySpeed = Math.min(w.ySpeed, 0); st.jumpPress = st.dashPress = false; return; }
        const L = !!S.keys.left, R = !!S.keys.right;
        if (R && !L) P.xScale = -1; else if (L && !R) P.xScale = 1;
        const dir = P.xScale < 0 ? 1 : -1;                                 // (1 = derecha)
        if (ground) { st.dashAir = false; st.kick = 0; st.dj = false; if (st.spin > 0) st.spin = 0; }
        // pegado a una pared en el aire (empujando hacia ella)
        st.touch = 0;
        if (!ground) { if (R && !P.rightable) st.touch = 1; else if (L && !P.leftable) st.touch = -1; }
        if (st.dashPress) { st.dashPress = false; if (ground && !(st.saber > 0 && ME.c === 'zero')) { st.dash = Math.round(.55 * FPS); st.dashDir = dir; sndAt('kick', w.worldX, w.worldY, { vol: .35 }); dashDust(w, dir); } }
        if (st.dash > 0) { st.dash--; if (!st.keyZ || !ground || (dir !== st.dashDir && (L || R))) st.dash = 0; }
        // saltar (en el suelo) o patada a la pared (en el aire, pegado a una)
        if (st.jumpPress) {
            st.jumpPress = false;
            if (ground) { w.ySpeed = migSpeed(JUMP); w.worldY -= JUMP / 2 / 30; if (st.dash > 0 || st.keyZ) st.dashAir = true; st.dash = 0; }
            else if (st.touch) {
                w.ySpeed = migSpeed(JUMP * .92); st.kick = Math.round(.15 * FPS); st.kickDir = -st.touch; st.dashAir = !!st.keyZ; st.dj = false;
                sndAt('kick', w.worldX, w.worldY, { vol: .4 });
                for (let i = 0; i < 4; i++) addPart({ x: w.worldX + st.touch * .45, y: -w.worldY + .3 + Math.random() * .4, vx: -st.touch * .03, vy: .02, life: 12, size: .09, col: 'rgba(240,240,255,.9)' });
            } else if (ME.c === 'zero' && !st.dj) {                     // 🦘 Zero: doble salto (uno en el aire, hasta volver a tocar el suelo o una pared)
                st.dj = true; w.ySpeed = migSpeed(JUMP * .88); if (st.keyZ) st.dashAir = true;
                sndAt('kick', w.worldX, w.worldY, { vol: .35 });
                for (let i = 0; i < 6; i++) addPart({ x: w.worldX + (Math.random() - .5) * .8, y: -w.worldY + Math.random() * .2, vx: (Math.random() - .5) * .04, vy: -.02, life: 14, size: .1, col: i % 2 ? 'rgba(255,120,120,.9)' : 'rgba(255,255,255,.9)' });
            }
        }
        if (!st.jumpHeld && P.falling && w.ySpeed > migSpeed(4)) w.ySpeed = migSpeed(4);   // (soltar X: salto más bajito)
        // de lado
        let vx;
        if (st.kick > 0) { st.kick--; vx = st.kickDir * (st.dashAir ? V_DASH : V_WALK * 1.25); }
        else if (st.dash > 0) vx = st.dashDir * V_DASH;
        else vx = ((R ? 1 : 0) - (L ? 1 : 0)) * (st.dashAir ? V_DASH : V_WALK);
        if (st.saber > 0 && ground && ME.c === 'zero') vx = 0;               // (Zero corta quieto en el suelo)
        // resbalarse por la pared: en el aire, bajando y empujando hacia ella
        st.wall = 0;
        if (st.touch && w.ySpeed <= 0 && st.kick <= 0) {
            st.wall = st.touch;
            if (w.ySpeed < -migSpeed(3)) w.ySpeed = -migSpeed(3);
            st.dashAir = false;
            if (S.tick % 4 === 0) addPart({ x: w.worldX + st.wall * .45, y: -w.worldY + .2, vy: .01, life: 12, size: .08, col: 'rgba(230,230,230,.8)' });
        }
        w.xSpeed = -vx;                                                    // (en este juego, a la derecha es xSpeed negativo)
        if (vx > 0 && !P.rightable) w.xSpeed = 0; if (vx < 0 && !P.leftable) w.xSpeed = 0;
        P.leftSprinting = P.rightSprinting = 0;
    }
    function dashDust(w, dir) { for (let i = 0; i < 5; i++) addPart({ x: w.worldX - dir * (.3 + Math.random() * .4), y: -w.worldY + .1 + Math.random() * .2, vx: -dir * .02, vy: .01, life: 14, size: .1, col: 'rgba(235,235,255,.85)' }); }

    // ---------------------------------------------------------------- energía (la mía, la de los mobs y la de otros jugadores)
    //  kind: lemon (X normal) · mid (X carga 1) · full (X carga 2: atraviesa) · spiral (X carga 3: doble espiral, atraviesa)
    //        zwave (Zero carga 2: onda del sable, atraviesa)
    //  team: 'p' jugador (le pega a los mobs) · 'f' mob amigo (solo a los mobs hostiles) · 'e' mob hostil (a los jugadores) · 'g' de otro jugador (solo se ve)
    const SHOTS = [];
    const KIND = { lemon: { v: .42, dmg: 2, r: .22 }, mid: { v: .4, dmg: 4, r: .55 }, full: { v: .38, dmg: 8, r: .8, pierce: 1 }, spiral: { v: .36, dmg: 12, r: 1.15, pierce: 1 }, zwave: { v: .4, dmg: 8, r: .95, pierce: 1 } };
    function addShot(o) { SHOTS.push(Object.assign({ age: 0, hit: {} }, o)); }
    function myLemons() { return SHOTS.filter(function (q) { return q.team === 'p' && q.kind === 'lemon'; }).length; }
    function shoot(kind, x, y, dir, team, by, nm) {
        const K0 = KIND[kind]; addShot({ kind: kind, x: x, y: y, vx: dir * K0.v, team: team, by: by, nm: nm });
        sndAt(kind === 'lemon' ? 'throwsfx' : kind === 'zwave' ? 'shurikenthrow' : 'firethrow', x, -y, { vol: kind === 'lemon' ? .35 : .6 });
        if (S.mp && (team === 'p' || !mpFollow())) mpSend({ tipo: 'juego_mmx', k: 'shot', kind: kind, x: +x.toFixed(2), y: +y.toFixed(2), d: dir, s: mbwom.currentScene || 1 });
    }
    const myDir = () => S.p.xScale < 0 ? 1 : -1;
    function startSaber(st, big) {
        if (big) { st.combo = 1; st.big = big; st.saber = Math.round(.34 * FPS); }
        else { st.combo = st.comboT > 0 && st.combo < 3 ? st.combo + 1 : 1; st.big = 0; st.saber = Math.round(.26 * FPS); st.comboT = Math.round(.55 * FPS); }
        st.saberMax = st.saber; st.hitSet = {};
        const w = W(); sndAt('shurikenthrow', w.worldX, w.worldY, { vol: big ? .7 : .5 });
    }
    const SPIN_T = Math.round(.45 * FPS);
    function startSpin(st) {
        if (st.spin > 0) return;
        st.spin = SPIN_T; st.spinSet = {}; st.saber = 0;
        const w = W(); sndAt('shurikenthrow', w.worldX, w.worldY, { vol: .65 }); sndAt('shurikenthrow', w.worldX, w.worldY, { vol: .4, rate: 1.3 });
    }
    // 🌀 el giro: le pega a todo lo que está alrededor (a cada uno, una vez cada 0.15 s)
    function spinHits(x, y, set, team, by, k) {
        const box = { l: x - 1.9, r: x + 1.9, t: y - 2.9, b: y + .9 };   // (y: los pies, en coordenadas de mob)
        if (k % 8 === 0) for (const q in set) delete set[q];
        if (team === 'e') { hitPlayers(box, 6, set, 'Zero'); return; }
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (set[id] || !canHitMob(team, m, by)) continue;
            const b = mobBounds(id); if (!b || !intersects(box, b)) continue;
            set[id] = 1; hitMob(id, 6, 'attack', by, m.x > x ? 1 : -1);
        }
    }
    function attackPress(st) {
        const w = W(), dir = myDir();
        if (ME.c === 'x') {
            if (myLemons() >= 3) return;
            st.shootT = Math.round(.3 * FPS);
            shoot('lemon', w.worldX + dir * .95, -w.worldY + .9, dir, 'p', PLAYER_ID);
        } else if (st.down && P_air()) startSpin(st);
        else startSaber(st, 0);
    }
    function attackRelease(st, lv) {
        if (lv <= 0) return;
        const w = W(), dir = myDir();
        if (ME.c === 'x') { st.shootT = Math.round(.35 * FPS); shoot(lv >= 3 ? 'spiral' : lv === 2 ? 'full' : 'mid', w.worldX + dir * 1.05, -w.worldY + .9, dir, 'p', PLAYER_ID); }
        else { startSaber(st, lv); if (lv >= 2) shoot('zwave', w.worldX + dir * 1.2, -w.worldY + 1, dir, 'p', PLAYER_ID); }
    }
    // golpe a un mob (si soy invitado, se lo mando a quien lleva la partida)
    function hitMob(id, dmg, cause, by, dir) {
        const m = mbwom.mobs[id]; if (!m || m.dead > 0) return;
        if (by === PLAYER_ID && mpFollow()) { mpSend({ tipo: 'juego_pega', id: id, dmg: dmg, kx: dir * 6, ky: migSpeed(3) }); return; }
        hurtMob(id, dmg, cause, by);
        if (!isMMX(m) || by === PLAYER_ID) m.speedX = (Number(m.speedX) || 0) + dir * 5;
    }
    const canHitMob = (team, m, by) => {
        if (!m || m.dead > 0 || m === mbwom.mobs[by]) return false;
        if (team === 'p') return true;
        if (team === 'f') return isAggro(m) || alignment(m) === 'hostile';
        return false;
    };
    function hitPlayers(box, dmg, set, nm) {                          // (de un mob hostil: a mí y, si llevo la partida, a los demás)
        const w = W(); let n = 0;
        if (!set[PLAYER_ID] && w.gamemode != 1 && w.gamemode != 3 && !(w.dead > 0) && intersects(box, mobBounds(PLAYER_ID))) { set[PLAYER_ID] = 1; S.hitBy = { m: 'spawnskin', t: Date.now(), nm: nm }; ouch(1, dmg, 'attack'); n++; }
        if (K.mpAuth && K.mpAuth() && window.mbwMpPlay && window.mbwMpPlay.remotes) for (const k in window.mbwMpPlay.remotes) { const b = plBounds('rp:' + k); if (b && !set['rp:' + k] && intersects(box, b)) { set['rp:' + k] = 1; hitRemote('rp:' + k, dmg, 'attack', nm); n++; } }
        return n;
    }
    function tickShots() {
        const w = W();
        for (let i = SHOTS.length - 1; i >= 0; i--) {
            const q = SHOTS[i], K0 = KIND[q.kind];
            q.age++; q.x += q.vx;
            if (q.age > 1.5 * FPS || Math.abs(q.x - w.worldX) > 40) { SHOTS.splice(i, 1); continue; }
            if (q.kind !== 'lemon' && OPTS.particles !== 'none' && q.age % 2 === 0) addPart({ x: q.x - Math.sign(q.vx) * .35, y: q.y + (Math.random() - .5) * .35, vx: -q.vx * .1, vy: 0, life: 10, size: .1, col: SHOT_COL[q.kind][0], glow: true });
            if (solidAt(Math.floor(q.x), Math.floor(q.y))) { SHOTS.splice(i, 1); for (let k = 0; k < 3; k++) addPart({ x: q.x, y: q.y, vx: (Math.random() - .5) * .06, vy: (Math.random() - .5) * .06, life: 8, size: .08, col: '#fff7c0', glow: true }); continue; }   // (chocan con los bloques)
            if (q.team === 'g') continue;
            const box = { l: q.x - K0.r, r: q.x + K0.r, t: -q.y - K0.r, b: -q.y + K0.r }, dir = q.vx > 0 ? 1 : -1;
            let gone = false;
            if (q.team === 'e') { if (hitPlayers(box, K0.dmg, q.hit, q.nm || 'X') && !K0.pierce) gone = true; }
            else {
                for (const id in mbwom.mobs) {
                    const m = mbwom.mobs[id]; if (q.hit[id] || !canHitMob(q.team, m, q.by)) continue;
                    const b = mobBounds(id); if (!b || !intersects(box, b)) continue;
                    q.hit[id] = 1; hitMob(id, K0.dmg, 'projectile', q.by, dir);
                    for (let k = 0; k < 4; k++) addPart({ x: q.x, y: q.y, vx: (Math.random() - .5) * .08, vy: (Math.random() - .5) * .08, life: 10, size: .08, col: '#fff7c0', glow: true });
                    if (!K0.pierce) { gone = true; break; }
                }
            }
            if (gone) SHOTS.splice(i, 1);
        }
    }
    // el sable (el mío o el de un mob Zero): lo que esté enfrente, una vez por corte. big: el cargado
    function saberHits(x, y, dir, combo, big, set, team, by) {
        const reach = big ? 3 : combo === 3 ? 2.4 : 2;
        const box = { l: dir > 0 ? x - .4 : x - reach, r: dir > 0 ? x + reach : x + .4, t: y - (big ? 3 : 2.4), b: y + .2 };   // (y: los pies, en coordenadas de mob)
        const dmg = big ? (big >= 2 ? 14 : 12) : combo === 3 ? 8 : 5;
        if (team === 'e') { hitPlayers(box, dmg, set, 'Zero'); return; }
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (set[id] || !canHitMob(team, m, by)) continue;
            const b = mobBounds(id); if (!b || !intersects(box, b)) continue;
            set[id] = 1; hitMob(id, dmg, 'attack', by, dir);
        }
    }
    // (cada paso del juego)
    function mmxTick() {
        if (!S.playing) { SHOTS.length = 0; return; }
        tickShots();
        hudMMX();
        if (!mmxActive()) return;
        const st = pst(), w = W(), dir = myDir();
        // 💙 Zero: sus corazones azules se regeneran solos (si no lo lastimaron en los últimos 4 s)
        if (ME.c === 'zero' && surv()) { if (w.mbweZhp == null) w.mbweZhp = ZHP; if (w.mbweZhp < ZHP && !(w.dead > 0) && S.tick - st.lastHurt > 4 * FPS && S.tick % Math.round(1.5 * FPS) === 0) w.mbweZhp++; }
        if (st.spin > 0) { st.spin--; spinHits(w.worldX, w.worldY, st.spinSet, 'p', PLAYER_ID, st.spin); }
        if (st.shootT > 0) st.shootT--;
        if (st.comboT > 0) st.comboT--;
        if (st.charge >= 0 && !(st.beam > 0)) {
            st.charge++;
            const T = CHT[ME.c]; for (let i = 1; i < T.length; i++) if (st.charge === T[i]) sndAt('orb' + Math.min(3, i), w.worldX, w.worldY, { vol: .3 });
        }
        if (st.saber > 0) { st.saber--; saberHits(w.worldX, w.worldY, dir, st.combo, st.big, st.hitSet, 'p', PLAYER_ID); }
        // (para la animación de correr y las sombras del dash)
        if (st.lastX != null) st.dist += Math.abs(w.worldX - st.lastX);
        st.lastX = w.worldX;
        const dashing = st.dash > 0 || (st.dashAir && P_air());
        if (dashing && S.tick % 2 === 0) st.trail.push({ x: w.worldX }); else if (!dashing && S.tick % 2 === 0) st.trail.shift();
        while (st.trail.length > 3) st.trail.shift();
    }
    const P_air = () => !!(S.p && (S.p.wasFalling || S.p.falling));
    function playerAnim() {
        const st = pst(), w = W(), P = S.p;
        return { air: P_air() && !st.wall, moving: Math.abs(Number(w.xSpeed) || 0) > .5, dist: st.dist, dash: st.dash > 0, wall: st.wall, hurt: P.hurt > 0 && S.tick % 6 < 3,
            saber: st.saber > 0 ? 1 - st.saber / (st.saberMax || 13) : -1, spin: st.spin > 0 ? 1 - st.spin / SPIN_T : -1, shoot: st.shootT > 0, tick: S.tick };
    }
    function fxOf(c, lv, t) { const C = CH_COL[c] && CH_COL[c][lv]; return C && t % (lv > 1 ? 4 : 6) < 2 ? C[0] : null; }
    function mmxDrawPlayer() {
        if (!mmxActive()) return false;
        const w = W(), st = pst(), c2 = window.ctx || ctx, P = S.p;
        if (w.dead > 0) return true;
        if ((w.scene || 1) !== (mbwom.currentScene || 1)) return true;
        const sx = (w.worldX - camera.x) * tileSize, sy = canvas.height - (-w.worldY - camera.y) * tileSize;
        const dir = myDir(), as = playerAnim(), ps = pose(ME.c, as), fdir = st.wall ? -st.wall : dir;
        const lv = st.charge >= 0 ? chargeLv(ME.c, st.charge) : 0;
        c2.save(); c2.imageSmoothingEnabled = false; c2.translate(Math.round(sx), Math.round(sy));
        if (st.beam > 0 && drawBeam(c2, ME.c, st.beam)) { c2.restore(); return true; }
        if (st.trail.length) { const tr0 = st.trail.slice(); tr0.ox = w.worldX; ghosts(c2, ME.c, ps.f, fdir, tr0); }
        if (st.wall) c2.translate(st.wall * PW() * .12, 0);
        const ok = drawBody(c2, ME.c, ps.f, fdir, { lean: ps.lean, rot: ps.rot ? ps.rot * fdir : 0, alpha: P.hurt > 0 && S.tick % 4 < 2 ? .55 : 1, flash: fxOf(ME.c, lv, S.tick) || (st.beam > 0 ? '#ffffff' : null) });
        if (!ok) { c2.restore(); return false; }
        if (st.spin > 0) drawSpin(c2, 1 - st.spin / SPIN_T);
        drawCharge(c2, ME.c, lv, S.tick);
        if (st.saber > 0) drawSaber(c2, 1 - st.saber / (st.saberMax || 13), dir, st.combo, st.big);
        c2.restore();
        return true;
    }
    // (lo que ven los demás: quién soy, qué cuadro y los efectos)
    function netState() {
        if (!mmxActive()) return undefined;
        const st = pst(), as = playerAnim(), ps = pose(ME.c, as);
        return { c: ME.c, f: ps.f, d: st.wall ? -st.wall : myDir(), l: ps.lean ? 1 : 0, w: st.wall | 0, b: st.beam | 0, ch: st.charge >= 0 ? chargeLv(ME.c, st.charge) : 0,
            sb: st.saber > 0 ? +(1 - st.saber / (st.saberMax || 13)).toFixed(2) : 0, cb: st.combo | 0, bg: st.big | 0, sp: st.spin > 0 ? +(1 - st.spin / SPIN_T).toFixed(2) : 0 };
    }
    function drawRemote(c2, mx, hurt) {
        if (!mx || !SKIN[mx.c]) return false;
        const dir = mx.d === 1 ? 1 : -1;
        if (mx.b > 0 && drawBeam(c2, mx.c, mx.b)) return true;
        c2.save(); if (mx.w) c2.translate(mx.w * PW() * .12, 0);
        const ok = drawBody(c2, mx.c, Math.max(0, Math.min(16, mx.f | 0)), dir, { lean: mx.l ? .16 : 0, rot: mx.sp > 0 ? mx.sp * Math.PI * 2 * dir : 0, alpha: hurt && S.tick % 4 < 2 ? .6 : 1, flash: fxOf(mx.c, mx.ch, S.tick) });
        if (ok) { drawCharge(c2, mx.c, mx.ch, S.tick); if (mx.sb > 0) drawSaber(c2, mx.sb, dir, mx.cb, mx.bg); if (mx.sp > 0) drawSpin(c2, mx.sp); }
        c2.restore();
        return ok;
    }
    function net(d) {
        if (d.k === 'shot' && KIND[d.kind]) addShot({ kind: d.kind, x: Number(d.x), y: Number(d.y), vx: (d.d > 0 ? 1 : -1) * KIND[d.kind].v, team: 'g' });
    }
    // ---------------------------------------------------------------- la energía (encima del mundo)
    // 🎨 cada disparo es pixel art (se arma una vez, 2 cuadros que parpadean) y lleva un aura de luz
    //   paleta: [orilla, medio, claro, centro] · el amarillo queda chiquito, el verde más grande, el azul más y el morado todavía más
    const SHOT_PAL = { lemon: ['#a86a00', '#ffcc1a', '#fff07a', '#ffffff'], mid: ['#1b6e10', '#45d62a', '#b8ff8c', '#ffffff'], full: ['#0b3a96', '#2a86ff', '#9fe0ff', '#ffffff'],
        spiral: ['#5c0b72', '#c633ff', '#ff98f0', '#ffffff'], zwave: ['#0c6420', '#36d85a', '#c6ffcf', '#ffffff'], orbB: ['#0b3a96', '#2a86ff', '#9fe0ff', '#ffffff'], orbP: ['#7a0b5c', '#ff3fbf', '#ffb0ea', '#ffffff'] };
    const SHOT_PX = { lemon: [9, 6], mid: [20, 14], full: [28, 20], spiral: [38, 28], zwave: [14, 34], orbB: [10, 10], orbP: [10, 10] };
    const SHOT_COL = { lemon: ['#ffcc1a', '#fff07a'], mid: ['#45d62a', '#b8ff8c'], full: ['#2a86ff', '#9fe0ff'], spiral: ['#c633ff', '#ff98f0'], zwave: ['#36d85a', '#c6ffcf'] };
    const SPRITES = {};
    function shotSprite(kind, fr) {
        const k = kind + fr; if (SPRITES[k]) return SPRITES[k];
        const P = SHOT_PAL[kind], wh = SHOT_PX[kind], W0 = wh[0], H0 = wh[1];
        const cv = document.createElement('canvas'); cv.width = W0; cv.height = H0;
        const g = cv.getContext('2d');
        const px = (i, j, c) => { g.fillStyle = c; g.fillRect(i, j, 1, 1); };
        for (let j = 0; j < H0; j++) for (let i = 0; i < W0; i++) {
            const x = i + .5, y = j + .5;
            if (kind === 'zwave') {                                         // 🌙 media luna (mira a la derecha)
                const cy = H0 / 2, R1 = H0 / 2, d1 = Math.hypot(x - (W0 - R1), y - cy), d2 = Math.hypot(x - (W0 - R1 - W0 * .55), y - cy);
                if (d1 > R1 || d2 < R1 * .98) continue;
                const t = (R1 - d1) / (R1 * .45);
                px(i, j, t < .18 ? P[3] : t < .45 ? P[2] : t < .8 ? P[1] : ((i + j + fr) % 2 ? P[0] : P[1]));
                continue;
            }
            const round = kind === 'orbB' || kind === 'orbP';
            const cx = round ? W0 / 2 : W0 * .66, cy = H0 / 2, rx = round ? W0 / 2 : W0 * .34, ry = H0 / 2;
            const d = Math.hypot((x - cx) / rx, (y - cy) / ry) * (fr ? 1.04 : 1);
            if (d <= 1) { px(i, j, d < .34 ? P[3] : d < .6 ? P[2] : d < .84 ? P[1] : P[0]); continue; }
            if (round || x >= cx) continue;
            const th = ry * .8 * Math.pow(x / cx, 1.3);                       // la cola, cada vez más delgada
            const dy = Math.abs(y - cy);
            if (dy < th && (i + j * 2 + fr) % 3 !== 0) px(i, j, dy > th - 1 ? P[0] : x > cx * .55 ? P[2] : P[1]);
        }
        SPRITES[k] = cv; return cv;
    }
    function glow(c2, R, col, a) {
        c2.save(); c2.globalCompositeOperation = 'lighter';
        const g = c2.createRadialGradient(0, 0, 0, 0, 0, R);
        g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
        c2.globalAlpha = a; c2.fillStyle = g; c2.beginPath(); c2.arc(0, 0, R, 0, Math.PI * 2); c2.fill();
        c2.restore();
    }
    function blit(c2, kind, fr, dir) {
        const sp = shotSprite(kind, fr), s = tileSize / 16;
        c2.save(); c2.imageSmoothingEnabled = false; if (dir < 0) c2.scale(-1, 1);
        c2.drawImage(sp, Math.round(-sp.width * s * .62), Math.round(-sp.height * s / 2), Math.round(sp.width * s), Math.round(sp.height * s));
        c2.restore();
    }
    function drawShots(c2) {
        SHOTS.forEach(function (q) {
            const px = (q.x - camera.x) * tileSize, py = canvas.height - (q.y - camera.y) * tileSize, dir = q.vx > 0 ? 1 : -1, ts = tileSize, fr = (q.age >> 2) & 1;
            if (px < -ts * 5 || px > canvas.width + ts * 5) return;
            const wpx = SHOT_PX[q.kind][0] * ts / 16;
            c2.save(); c2.translate(Math.round(px), Math.round(py));
            glow(c2, Math.max(ts * .9, wpx * 1.1), SHOT_COL[q.kind][1], q.kind === 'lemon' ? .4 : .55);   // ✨ el aura de luz
            blit(c2, q.kind, fr, dir);
            if (q.kind === 'spiral') for (let k = 0; k < 2; k++) {        // 🌀 dos bolitas que giran alrededor
                const a = q.age * .45 + k * Math.PI; c2.save(); c2.translate(-dir * ts * .3, Math.sin(a) * ts * .9); blit(c2, k ? 'orbB' : 'orbP', fr, dir); c2.restore();
            }
            c2.restore();
        });
    }
    // las luces que mueven la oscuridad (scripts/darkness.js)
    const DYN = { lemon: 'dynS', mid: 'dynG', full: 'dynB', spiral: 'dynP', zwave: 'dynG' };
    (function () { const prev = window.mbwDynLights; window.mbwDynLights = function () { const a = typeof prev === 'function' ? (prev() || []) : []; if (S.playing) SHOTS.forEach(function (q) { a.push({ x: q.x, y: q.y, kind: DYN[q.kind] }); }); return a; }; })();
    function mmxDrawFx(c2) { drawShots(c2); }

    // ================================================================== 🤖 X y Zero como mobs (Mob Browser > MegaMan X)
    function mobTarget(id, c) {
        let best = null, bd2 = 14;
        const hostile = c.aggro === 'hostile';
        for (const k in mbwom.mobs) {
            const m = mbwom.mobs[k]; if (!m || k === id || m.dead > 0 || isMMX(m)) continue;
            if (!(isAggro(m) || alignment(m) === 'hostile')) continue;
            const dd = Math.hypot(m.x - c.x, (m.y - c.y) * 1.4); if (dd < bd2) { bd2 = dd; best = k; }
        }
        if (hostile) {
            const w = W();
            if (w.gamemode != 1 && w.gamemode != 3 && !(w.dead > 0)) { const dd = Math.hypot(w.worldX - c.x, (w.worldY - c.y) * 1.4); if (dd < bd2) { bd2 = dd; best = PLAYER_ID; } }
            if (window.mbwMpPlay && window.mbwMpPlay.remotes) for (const k in window.mbwMpPlay.remotes) { const p = plPos('rp:' + k); if (p) { const dd = Math.hypot(p.x - c.x, (p.y - c.y) * 1.4); if (dd < bd2) { bd2 = dd; best = 'rp:' + k; } } }
        }
        return best;
    }
    const tPos = (t) => isPl(t) ? plPos(t) : (mbwom.mobs[t] && !(mbwom.mobs[t].dead > 0) ? { x: Number(mbwom.mobs[t].x), y: Number(mbwom.mobs[t].y) } : null);
    const wallAt = (c, dir) => { const x = Math.floor(c.x + dir * .8), y = Math.floor(-c.y + .5); return solidAt(x, y) && solidAt(x, y + 1); };
    function mmxMobHook(id, c, d) {
        if (!c.mbweMMX || typeof c.mbweMMX !== 'object') { c.mbweMMX = { c: charOfSkin(c.skin) || 'x' }; if (!(Number(c.health) > 20)) c.health = MOB_HP; }
        const ch = c.mbweMMX.c; c.name = undefined;
        if (!c.skin) c.skin = Number(SKIN[ch]);
        if (!(Number(c.health) > 0) && !(c.dead > 0)) c.health = MOB_HP;
        d.mx = d.mx || { shootT: 0, saber: 0, saberMax: 1, combo: 0, comboT: 0, big: 0, dist: 0, lastX: c.x, beam: 30, cd: 0, burst: 0, charge: -1, goal: 0, kick: 0, wall: 0, trail: [], dj: false, spin: 0, spinSet: {} };
        const M = d.mx;
        M.dist += Math.abs(c.x - M.lastX); M.lastX = c.x;
        if (M.beam > 0) { M.beam--; d.following = false; d.keys.left = d.keys.right = false; return; }
        if (M.shootT > 0) M.shootT--; if (d.mmxDash > 0) d.mmxDash--; if (M.kick > 0) M.kick--;
        if (d.mmxDash > 0 && S.tick % 2 === 0) M.trail.push({ x: c.x }); else if (S.tick % 2 === 0) M.trail.shift();
        while (M.trail.length > 3) M.trail.shift();
        if (mpFollow()) return;
        if (M.saber > 0 && !M.tg) M.saber--;                              // (se acabó el corte aunque ya no haya enemigo)
        d.isFrightened = false;
        if ((S.tick + (d.salt | 0) * 3) % 10 === 0 || M.tg === undefined) M.tg = mobTarget(id, c);
        const tp = M.tg ? tPos(M.tg) : null;
        M.wall = 0;
        if (!tp) { M.tg = null; d.following = false; M.charge = -1; return; }
        const dx = tp.x - c.x, adx = Math.abs(dx), dirT = dx > 0 ? 1 : -1, team = c.aggro === 'hostile' && isPl(M.tg) ? 'e' : 'f', nm = CHAR[ch].name;
        c.direction = dirT > 0 ? 1 : 0;
        const keep = ch === 'zero' ? .9 : 4.5;
        d.following = true; d.followPoint.x = tp.x - dirT * keep; d.followPoint.y = tp.y; d.followMax = 30; d.followMin = .3;
        if (adx > 7 && !(d.mmxDash > 0) && !c.falling && Math.random() < .02) d.mmxDash = Math.round(.5 * FPS);   // (dash para acercarse)
        // 🧗 subir paredes: si hay una pared de 2 o más bloques hacia donde va, salta y se impulsa con patadas a la pared
        const want = adx > keep + .5 ? dirT : 0;
        if (want && wallAt(c, want)) {
            if (!c.falling) { if (M.kick <= 0) { c.speedY = migSpeed(15); c.y -= 15 / 2 / 30; M.kick = 6; } }
            else {
                if (c.speedY < -migSpeed(3)) c.speedY = -migSpeed(3);
                M.wall = want;
                if (c.speedY <= migSpeed(2) && M.kick <= 0) { c.speedY = migSpeed(14); c.y -= 14 / 2 / 30; M.kick = Math.round(.32 * FPS); sndAt('kick', c.x, c.y, { vol: .3 }); }
            }
        }
        if (M.cd > 0) M.cd--;
        const sameRow = Math.abs(tp.y - c.y) < 1.6;
        if (!c.falling) M.dj = false;
        if (ch === 'zero') {
            // 🦘 doble salto si el enemigo está más arriba · 🌀 en el aire, cerca: el giro de 360°
            if (c.falling && !M.dj && !M.wall && Number(c.speedY) < 0 && tp.y < c.y - 1.5) { M.dj = true; c.speedY = migSpeed(14); c.y -= 14 / 2 / 30; }
            if (M.spin > 0) { M.spin--; spinHits(c.x, c.y, M.spinSet, team, id, M.spin); return; }
            if (c.falling && M.cd <= 0 && adx < 2.3 && Math.abs(tp.y - c.y) < 2.6 && Math.random() < .12) { M.spin = SPIN_T; M.spinSet = {}; M.cd = Math.round(.8 * FPS); sndAt('shurikenthrow', c.x, c.y, { vol: .5 }); return; }
        }
        if (ch === 'x') {
            if (M.charge >= 0) {                                             // (cargando: suelta cuando llega a la carga que quería)
                M.charge++;
                if (chargeLv('x', M.charge) >= M.goal && sameRow && adx < 12) { shoot(M.goal >= 3 ? 'spiral' : M.goal === 2 ? 'full' : 'mid', c.x + dirT * 1.05, -c.y + .9, dirT, team, id, nm); M.charge = -1; M.shootT = Math.round(.35 * FPS); M.cd = Math.round(.9 * FPS); }
                else if (M.charge > CHT.x[3] + FPS) M.charge = -1;
            } else if (M.cd <= 0 && adx < 11 && sameRow) {
                if (M.burst <= 0 && Math.random() < .3) { M.charge = 0; M.goal = Math.random() < .3 ? 3 : 2; }
                else {
                    shoot('lemon', c.x + dirT * .95, -c.y + .9, dirT, team, id, nm);
                    M.shootT = Math.round(.3 * FPS);
                    M.burst = (M.burst > 0 ? M.burst : 3) - 1; M.cd = M.burst > 0 ? Math.round(.22 * FPS) : Math.round(.9 * FPS);
                }
            }
        } else {
            if (M.comboT > 0) M.comboT--;
            if (M.saber > 0) { M.saber--; saberHits(c.x, c.y, dirT, M.combo, M.big, M.set, team, id); if (!c.falling) { d.following = false; d.keys.left = d.keys.right = false; } }
            else if (M.charge >= 0) {
                M.charge++;
                if (chargeLv('zero', M.charge) >= M.goal && (M.goal >= 2 ? sameRow : adx < 3 && sameRow)) {
                    M.combo = 1; M.big = M.goal; M.saber = Math.round(.34 * FPS); M.saberMax = M.saber; M.set = {}; M.charge = -1; M.cd = Math.round(1 * FPS);
                    sndAt('shurikenthrow', c.x, c.y, { vol: .6 });
                    if (M.big >= 2) shoot('zwave', c.x + dirT * 1.2, -c.y + 1, dirT, team, id, nm);
                } else if (M.charge > CHT.zero[2] + 2 * FPS) M.charge = -1;
            } else if (M.cd <= 0 && adx < 2.1 && sameRow) {
                if (Math.random() < .15) { M.charge = 0; M.goal = 1; }
                else {
                    M.combo = M.comboT > 0 && M.combo < 3 ? M.combo + 1 : 1; M.comboT = Math.round(.6 * FPS); M.big = 0;
                    M.saber = Math.round(.26 * FPS); M.saberMax = M.saber; M.set = {}; M.cd = M.combo < 3 ? Math.round(.18 * FPS) : Math.round(.8 * FPS);
                    sndAt('shurikenthrow', c.x, c.y, { vol: .45 });
                }
            } else if (M.cd <= 0 && adx > 3 && adx < 10 && sameRow && Math.random() < .015) { M.charge = 0; M.goal = 2; }
        }
    }
    function mmxDrawMobs(c2) {
        let any = false; for (const k in mbwom.mobs) if (isMMX(mbwom.mobs[k])) { any = true; break; }
        if (!any) return;
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (!isMMX(m)) continue;
            const ch = charOf(m);
            const sx = (Number(m.x) - camera.x) * tileSize, sy = canvas.height - (-Number(m.y) - camera.y) * tileSize;
            if (sx < -tileSize * 4 || sx > canvas.width + tileSize * 4 || sy < -tileSize * 2 || sy > canvas.height + tileSize * 5) continue;
            const d = tmpOf(id), M = d.mx || { dist: 0, beam: 0, trail: [] };
            const last = d.animX === undefined ? m.x : d.animX; d.animX = m.x; d.walkDist = (d.walkDist || 0) + Math.abs(m.x - last);
            const st = { air: !!m.falling && Math.abs(Number(m.speedY) || 0) > .01 && !M.wall, moving: Math.abs(m.x - last) > .002, dist: d.walkDist, dash: d.mmxDash > 0, wall: M.wall, hurt: (d.hurt > 0 && S.tick % 6 < 3) || m.dead > 0,
                saber: M.saber > 0 ? 1 - M.saber / (M.saberMax || 13) : -1, spin: M.spin > 0 ? 1 - M.spin / SPIN_T : -1, tick: S.tick + (d.salt | 0) * 7 };
            const ps = pose(ch, st), dir = m.direction === 1 ? 1 : -1, fdir = M.wall ? -M.wall : dir;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(Math.round(sx), Math.round(sy));
            if (M.beam > 0 && drawBeam(c2, ch, M.beam)) { c2.restore(); continue; }
            if (m.dead > 0) c2.globalAlpha = Math.max(0, 1 - m.dead / 40);
            if (M.trail && M.trail.length) { const tr0 = M.trail.slice(); tr0.ox = m.x; ghosts(c2, ch, ps.f, fdir, tr0); }
            if (M.wall) c2.translate(M.wall * PW() * .12, 0);
            const lv = M.charge >= 0 ? chargeLv(ch, M.charge) : 0;
            drawBody(c2, ch, ps.f, fdir, { lean: ps.lean, rot: ps.rot ? ps.rot * fdir : 0, flash: d.hurt > 0 && S.tick % 4 < 2 ? '#ffffff' : fxOf(ch, lv, S.tick) });
            if (M.spin > 0) drawSpin(c2, 1 - M.spin / SPIN_T);
            drawCharge(c2, ch, lv, S.tick);
            if (M.saber > 0) drawSaber(c2, 1 - M.saber / (M.saberMax || 13), dir, M.combo, M.big);
            c2.restore();
        }
    }
    // en el editor: su nombre (el dibujo es su skin normal)
    (function () {
        const ol = window.mbwMobLabel;
        window.mbwMobLabel = function (m) { if (m && m.type === 'spawnskin' && m.mbweMMX && CHAR[m.mbweMMX.c]) return CHAR[m.mbweMMX.c].name.toUpperCase(); return typeof ol === 'function' ? ol(m) : null; };
    })();
    // /summon x · /summon zero
    function summon(c, x, y) { return spawnMob('spawnskin', x, y, { skin: Number(SKIN[c]), aggro: 'passive', health: MOB_HP, mbweMMX: { c: c } }); }

    // ================================================================== afuera: Mob Browser, menú de pausa, pruebas
    window.mbwMMX = {
        on: function () { return !!(S.playing && modOnNow()); }, worldOn: worldOn, isMob: isMMX, char: function () { return ME.c; }, set: setChar, active: mmxActive,
        netState: netState, drawRemote: drawRemote, net: net, shots: function () { return SHOTS; }, state: pst, skins: SKIN, summon: summon, chargeLv: chargeLv, sprite: shotSprite, zhp: ZHP,
        browserItems: function () { return ['x', 'zero'].map(function (c) { return { vill: 'mmx_' + c, name: CHAR[c].name, skin: SKIN[c] }; }); },
        // (Pausa) Normal / X / Zero
        menuRow: function (btn, redo) {
            const r = document.createElement('div'); r.className = 'pm-mmx';
            const t = document.createElement('span'); t.className = 'pm-mmx-t'; t.textContent = '🎮 ' + tr('mmx_play_as', 'Play as'); r.appendChild(t);
            [[null, tr('mmx_normal', 'Normal')], ['x', 'X'], ['zero', 'Zero']].forEach(function (q) {
                const b = btn(q[1], 'pm-mini pm-mmx-b' + (ME.c === q[0] ? ' on' : ''), function () { setChar(q[0]); if (redo) redo(); });
                r.appendChild(b);
            });
            r.title = tr('mmx_keys3', '← → walk · X jump (Zero: double jump · against a wall: wall kick) · Z dash · C shoot / slash (hold to charge) · Zero in the air: ↓ + C = 360° spin');
            return r;
        }
    };
    K.def({ mmxSoak: mmxSoak, mmxActive: mmxActive, mmxKey: mmxKey, mmxStep: mmxStep, mmxDrawPlayer: mmxDrawPlayer, mmxDrawFx: mmxDrawFx, mmxTick: mmxTick, isMMX: isMMX, mmxMobHook: mmxMobHook, mmxDrawMobs: mmxDrawMobs });
})();
