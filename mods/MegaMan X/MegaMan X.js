// =====================================================================
// 🎮 MEGAMAN X (mod)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
//  · Mob Browser > pestaña "MegaMan X": X y Zero como mobs. Pelean solos contra los mobs hostiles (si los pones "hostile",
//    también contra los jugadores). X dispara (a veces cargado); Zero corta con el sable y de lejos lanza su disparo cargado.
//  · Pausa > MegaMan X: jugar COMO X o Zero (lo eliges tú; cada jugador el suyo). Solo controles estilo MegaMan:
//      ← →  caminar · X  saltar (mantener = más alto) · Z  dash (saltar en el dash = salto largo)
//      C  disparar (X) / sable (Zero, hasta 3 cortes seguidos) · mantener C = cargar y soltar = disparo cargado
//      En el aire, contra una pared: se resbala despacio; X = patada a la pared (wall kick).
//    No se pican ni se ponen bloques y no te lastimas al caer (como en el juego). Los demás te ven como X o Zero.
//  · Las imágenes son las hojas de sprites que dio Crystal (X.png y Zero.png de esta carpeta). La hoja de Zero no trae
//    cuadros de caminar ni de sable: camina con sus cuadros de dash y el corte del sable se dibuja encima.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const { S, W, fg, bd, solidAt, hurtMob, mobBounds, intersects, addPart, snd, sndAt, isPl, plPos, plBounds, mpSend, mpFollow, tmpOf, tr, FPS,
        migSpeed, modOn, ouch, PLAYER_ID, isRemoteId, hitRemote, hud, isAggro, alignment, OPTS } = K;

    // (los cuadros de cada animación en X.png / Zero.png: [x, y, ancho, alto, pies x, pies y, ¿mira a la izquierda?])
    const FRAMES = {"x":{"beam":[[115,3,8,48,3.5,48],[127,22,22,29,10.5,29]],"mat":[[153,9,30,42,13.5,42],[187,12,30,39,13.5,39],[221,15,30,36,13.5,36],[255,17,30,34,13.5,34],[289,19,30,32,13.5,32]],"idle":[[323,17,30,34,13.5,34],[357,17,30,34,13.5,34],[391,17,30,34,13.5,34]],"shoot":[[133,66,30,34,14.0,34],[168,66,29,34,14.0,34]],"jump":[[202,63,24,37,8.5,37],[231,59,15,41,8.0,41],[252,54,19,46,8.0,46],[274,59,23,41,13.0,41],[299,58,27,42,14.0,42],[331,62,24,38,4.0,38],[356,68,30,32,13.5,32]],"run":[[106,107,30,34,11.5,34],[137,107,20,34,6.5,34],[158,106,23,35,7.0,35],[181,107,32,34,3.5,34],[213,108,34,33,25.5,33],[247,108,26,33,20.0,33],[276,107,22,34,10.5,34],[298,106,25,35,5.5,35],[326,107,30,34,11.5,34],[357,108,34,33,21.5,33],[391,108,29,33,19.0,33]],"jshoot":[[66,152,29,37,8.5,37],[97,148,24,41,8.0,41],[121,143,27,46,8.0,46],[149,148,31,41,13.0,41],[181,147,31,42,11.0,42],[213,151,30,38,4.0,38],[243,157,36,32,13.5,32]],"dash":[[285,158,28,31,11.5,31],[317,163,38,26,11.0,26],[361,158,38,31,11.5,31],[404,163,49,26,11.0,26]],"rshoot":[[61,192,35,34,11.5,34],[97,193,29,34,6.5,34],[126,192,32,35,7.0,35],[158,193,35,34,3.5,34],[194,194,38,33,25.5,33],[233,194,34,33,20.0,33],[267,193,31,34,10.5,34],[298,192,33,35,5.5,35],[331,193,35,34,11.5,34],[367,194,37,33,21.5,33],[404,194,35,33,19.0,33]],"wall":[[88,527,25,42,15.5,42],[115,526,27,43,19.0,43],[144,527,28,42,24.0,42],[177,530,30,39,18.0,39],[207,525,27,44,22.5,44],[237,531,31,38,18.0,38],[272,527,32,43,24.0,43],[310,526,32,42,28.0,42],[346,530,31,39,15.5,39],[379,529,33,39,22.5,39]],"hurt":[[40,702,22,36,12.5,36],[65,702,25,36,17.0,36]],"shots":[[88,817,14,14,6.5,14],[114,813,20,23,9.5,23]]},"zero":{"beam":[[14,20,8,40,3.5,40],[25,31,22,29,10.5,29]],"mat":[[50,6,28,54,15.0,54],[80,8,28,52,15.0,52],[110,10,28,50,15.0,50],[140,12,28,48,15.0,48]],"idle":[[169,16,28,44,15.0,44],[199,123,28,43,15.0,43],[232,122,28,44,15.0,44],[265,123,28,44,15.0,44]],"shoot":[[10,68,37,44,12.5,44],[201,20,34,40,15.0,40]],"jump":[[237,6,25,54,13.5,54],[268,16,43,44,19.0,44],[255,231,24,35,17.0,35,1],[298,230,24,35,17.0,35,1]],"run":[[11,177,46,38,12.0,38],[58,177,45,38,11.0,38],[104,177,45,38,11.0,38],[150,177,44,38,10.0,38]],"dash":[[197,177,57,38,35.3,38],[257,179,57,38,35.3,38]],"hurt":[[6,236,35,33,17.0,33],[43,236,35,33,17.0,33]]}};

    const BASE = (function () { const s = document.currentScript && document.currentScript.src; return s ? s.slice(0, s.lastIndexOf('/') + 1) : 'mods/MegaMan%20X/'; })();
    const SHEET = {};
    function sheet(c) {
        let im = SHEET[c];
        if (!im) { im = SHEET[c] = new Image(); im.onload = function () { if (typeof worldDirty !== 'undefined') { try { worldDirty = true; } catch (e) { /* nada */ } } ICON[c] = null; }; im.src = BASE + (c === 'zero' ? 'Zero.png' : 'X.png'); }
        return im.complete && im.naturalWidth ? im : null;
    }
    sheet('x'); sheet('zero');
    const CHAR = { x: { name: 'X' }, zero: { name: 'Zero' } };
    const MOB_HP = 32;
    const modOnNow = () => modOn('megamanx');
    const worldOn = () => { try { return !!(typeof mbwom !== 'undefined' && mbwom.world && mbwom.world.mbweMods && mbwom.world.mbweMods.megamanx); } catch (e) { return false; } };
    const isMMX = (m) => !!(m && m.type === 'spawnskin' && m.mbweMMX && typeof m.mbweMMX === 'object' && (m.mbweMMX.c === 'x' || m.mbweMMX.c === 'zero'));

    // ---------------------------------------------------------------- dibujar un cuadro (los pies en 0,0; mirando a la derecha si dir = 1)
    function drawFrame(c2, c, f, dir, k, flash, alpha) {
        const im = sheet(c); if (!im || !f) return false;
        const s = (tileSize / 16) * (k || 1), flip = (dir === 1) === !!f[6];   // (la hoja mira a la derecha; algunos cuadros, a la izquierda)
        c2.save();
        if (alpha != null) c2.globalAlpha *= alpha;
        if (flip) c2.scale(-1, 1);
        if (flash) c2.filter = 'brightness(1.9) saturate(.6)';
        c2.drawImage(im, f[0], f[1], f[2], f[3], -f[4] * s, -f[5] * s, f[2] * s, f[3] * s);
        c2.restore();
        return true;
    }
    // ---------------------------------------------------------------- qué cuadro toca
    // st: { air, vy (>0 sube), moving, dist, dash, shoot, wall, hurt, beam, saber, tick }
    function pickFrame(c, st) {
        const F = FRAMES[c], t = st.tick | 0;
        if (st.beam > 0) {
            if (st.beam > 22) return { f: F.beam[0], dy: (st.beam - 22) * .45 };
            if (st.beam > 18) return { f: F.beam[1], dy: 0 };
            const L = F.mat; return { f: L[Math.min(L.length - 1, Math.floor((18 - st.beam) / (18 / L.length)))], dy: 0 };
        }
        if (st.hurt) return { f: F.hurt[Math.floor(t / 6) % F.hurt.length] };
        if (c === 'x') {
            if (st.wall) return { f: F.wall[st.shoot ? 5 : 0] };
            if (st.air) {
                const i = st.vy > 3 ? (t % 8 < 4 ? 1 : 2) : st.vy > -1 ? 3 : st.vy > -4 ? 4 : 5;
                return { f: (st.shoot ? F.jshoot : F.jump)[i] };
            }
            if (st.dash) return { f: F.dash[(st.shoot ? 2 : 0) + (st.dash > 1 ? 1 : 0)] };
            if (st.moving) { const i = 1 + Math.floor(st.dist / .32) % 10; return { f: (st.shoot ? F.rshoot : F.run)[i] }; }
            if (st.shoot) return { f: F.shoot[0] };
            return { f: F.idle[(t % 150) < 140 ? 0 : 1 + Math.floor((t % 150 - 140) / 5) % 2] };
        }
        // Zero
        if (st.saber || st.shoot) return { f: F.shoot[0] };
        if (st.wall) return { f: F.jump[1] };
        if (st.air) return { f: st.vy > 1 ? F.jump[0] : F.jump[t % 12 < 6 ? 2 : 3] };
        if (st.dash) return { f: F.dash[Math.floor(t / 4) % F.dash.length] };
        if (st.moving) return { f: F.run[Math.floor(st.dist / .45) % F.run.length], bob: Math.floor(st.dist / .45) % 2 };
        return { f: F.idle[Math.floor(t / 14) % F.idle.length] };
    }
    // ---------------------------------------------------------------- la carga (alrededor del cuerpo) y el sable de Zero
    function drawCharge(c2, lv, t, h) {
        if (!(lv > 0)) return;
        const r = tileSize * (lv > 1 ? 1.15 : .9), n = lv > 1 ? 10 : 6;
        c2.save();
        for (let i = 0; i < n; i++) {
            const a = (t * (lv > 1 ? .35 : .22)) + i * Math.PI * 2 / n, rr = r * (.75 + .25 * Math.sin(t * .5 + i));
            const x = Math.cos(a) * rr * .8, y = -h * .5 + Math.sin(a) * rr;
            c2.fillStyle = lv > 1 ? (i % 2 ? '#bff4ff' : '#4fc3ff') : (i % 2 ? '#fff6a8' : '#ffd23a');
            const s = Math.max(2, tileSize * (lv > 1 ? .12 : .09));
            c2.fillRect(x - s / 2, y - s / 2, s, s);
        }
        c2.restore();
    }
    function drawSaber(c2, p, dir, combo) {                              // p: 0 → 1 (cuánto va del corte)
        const R = tileSize * (combo === 3 ? 2.3 : 1.9), cy = -tileSize * 1.15;
        const a0 = combo === 2 ? .9 : -1.25, a1 = combo === 2 ? -1.1 : 1.05;   // (de arriba abajo; el 2º, de abajo arriba)
        const a = a0 + (a1 - a0) * Math.min(1, p * 1.4);
        c2.save(); c2.scale(dir, 1);
        c2.globalAlpha = Math.max(0, 1 - Math.max(0, p - .55) * 2.2);
        const g = c2.createRadialGradient(0, cy, R * .35, 0, cy, R);
        g.addColorStop(0, 'rgba(40,200,60,0)'); g.addColorStop(.55, 'rgba(70,230,90,.85)'); g.addColorStop(.85, 'rgba(220,255,210,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c2.fillStyle = g;
        c2.beginPath(); c2.moveTo(0, cy);
        const from = Math.min(a0, a), to = Math.max(a0, a);
        c2.arc(0, cy, R, from, to); c2.closePath(); c2.fill();
        c2.strokeStyle = 'rgba(255,255,255,.9)'; c2.lineWidth = Math.max(2, tileSize / 10);
        c2.beginPath(); c2.arc(0, cy, R * .92, from, to); c2.stroke();
        c2.restore();
    }

    // ================================================================== 🎮 jugar COMO X o Zero
    const KEY = 'mbw_mmx_char';
    const ME = { c: (function () { try { const v = localStorage.getItem(KEY); return v === 'x' || v === 'zero' ? v : null; } catch (e) { return null; } })() };
    function setChar(c) {
        ME.c = (c === 'x' || c === 'zero') ? c : null;
        try { if (ME.c) localStorage.setItem(KEY, ME.c); else localStorage.removeItem(KEY); } catch (e) { /* nada */ }
        S.keys = {};
        const st = pst(); st.beam = ME.c ? 36 : 0; st.charge = -1; st.dash = 0;
        if (ME.c) sndAt('teleporter', W().worldX, W().worldY, { vol: .5 });
        if (hud) hud.dirty = true;
    }
    const mmxActive = () => !!(S.playing && ME.c && modOnNow() && W().gamemode != 3);
    function pst() {
        const P = S.p; if (!P.mmx) P.mmx = { dash: 0, dashDir: 1, dashAir: false, jumpHeld: false, jumpPress: false, keyZ: false, dashPress: false, kick: 0, kickDir: 1, charge: -1, shootT: 0, saber: 0, combo: 0, comboT: 0, beam: 0, wall: 0, hitSet: null, dist: 0, lastX: null, dead: false };
        return P.mmx;
    }
    const V_WALK = 3, V_DASH = 7, JUMP = 16.5, CH1 = Math.round(.45 * FPS), CH2 = Math.round(1.4 * FPS);
    function chargeLv(n) { return n >= CH2 ? 2 : n >= CH1 ? 1 : 0; }
    function mmxKey(e, down) {
        const st = pst(), code = e.code;
        if (code === 'ArrowLeft' || code === 'ArrowRight') { S.keys[code === 'ArrowLeft' ? 'left' : 'right'] = down; return true; }
        if (code === 'KeyX') { if (down && !e.repeat) st.jumpPress = true; st.jumpHeld = down; return true; }
        if (code === 'KeyZ') { if (down && !e.repeat) st.dashPress = true; st.keyZ = down; return true; }
        if (code === 'KeyC') {
            if (down && !e.repeat) { if (!(st.beam > 0) && !(W().dead > 0)) attackPress(st); st.charge = 0; }
            else if (!down) { if (st.charge >= 0 && !(W().dead > 0)) attackRelease(st, chargeLv(st.charge)); st.charge = -1; }
            return true;
        }
        // (solo controles estilo MegaMan: WASD, espacio, flechas arriba / abajo y Shift no hacen nada)
        if (/^(KeyW|KeyA|KeyS|KeyD|Space|ArrowUp|ArrowDown|ShiftLeft|ShiftRight)$/.test(code)) return true;
        return false;
    }
    // (cada paso, dentro de doPlayerLogic) caminar, dash, saltar, pared
    function mmxStep(w, P, bx, by) {
        const st = pst(), ground = !P.falling;
        if (w.dead > 0) { st.dead = true; return; }
        if (st.dead) { st.dead = false; st.beam = 36; }                    // (reapareció: vuelve a bajar en su rayo)
        if (st.beam > 0) { st.beam--; w.xSpeed = 0; if (st.beam > 18) w.ySpeed = Math.min(w.ySpeed, 0); st.jumpPress = st.dashPress = false; return; }
        const L = !!S.keys.left, R = !!S.keys.right;
        if (R && !L) P.xScale = -1; else if (L && !R) P.xScale = 1;
        const dir = P.xScale < 0 ? 1 : -1;                                 // (1 = derecha)
        if (ground) { st.dashAir = false; st.kick = 0; }
        if (st.dashPress) { st.dashPress = false; if (ground && !(st.saber > 0)) { st.dash = Math.round(.55 * FPS); st.dashDir = dir; sndAt('kick', w.worldX, w.worldY, { vol: .35 }); dashDust(w, dir); } }
        if (st.dash > 0) { st.dash--; if (!st.keyZ || !ground || (dir !== st.dashDir && (L || R))) st.dash = 0; }
        // saltar (en el suelo) o patada a la pared (en el aire, pegado a una)
        if (st.jumpPress) {
            st.jumpPress = false;
            if (ground) { w.ySpeed = migSpeed(JUMP); w.worldY -= JUMP / 2 / 30; if (st.dash > 0 || st.keyZ) st.dashAir = true; st.dash = 0; }
            else if (st.wall) { w.ySpeed = migSpeed(JUMP * .9); st.kick = Math.round(.16 * FPS); st.kickDir = -st.wall; st.dashAir = !!st.keyZ; sndAt('kick', w.worldX, w.worldY, { vol: .4 }); P.xScale = st.kickDir > 0 ? -1 : 1; }
        }
        if (!st.jumpHeld && P.falling && w.ySpeed > migSpeed(4)) w.ySpeed = migSpeed(4);   // (soltar X: salto más bajito)
        // de lado
        let vx;
        if (st.kick > 0) { st.kick--; vx = st.kickDir * V_WALK * 1.25; }
        else if (st.dash > 0) vx = st.dashDir * V_DASH;
        else vx = ((R ? 1 : 0) - (L ? 1 : 0)) * (st.dashAir ? V_DASH : V_WALK);
        if (st.saber > 0 && ground && ME.c === 'zero') vx = 0;               // (Zero corta quieto en el suelo)
        // la pared: en el aire, bajando y empujando hacia ella
        st.wall = 0;
        if (P.falling && w.ySpeed <= 0 && st.kick <= 0) { if (R && !P.rightable) st.wall = 1; else if (L && !P.leftable) st.wall = -1; }
        if (st.wall) { if (w.ySpeed < -migSpeed(3.5)) w.ySpeed = -migSpeed(3.5); st.dashAir = false; if (S.tick % 4 === 0) addPart({ x: w.worldX + st.wall * .45, y: -w.worldY + .3, vy: .01, life: 12, size: .08, col: 'rgba(230,230,230,.8)' }); }
        w.xSpeed = -vx;                                                    // (en este juego, a la derecha es xSpeed negativo)
        if (vx > 0 && !P.rightable) w.xSpeed = 0; if (vx < 0 && !P.leftable) w.xSpeed = 0;
        P.leftSprinting = P.rightSprinting = 0;
    }
    function dashDust(w, dir) { for (let i = 0; i < 5; i++) addPart({ x: w.worldX - dir * (.3 + Math.random() * .4), y: -w.worldY + .1 + Math.random() * .2, vx: -dir * .02, vy: .01, life: 14, size: .1, col: 'rgba(235,235,255,.85)' }); }

    // ---------------------------------------------------------------- disparos (los míos, los de los mobs y los de otros jugadores)
    //  kind: lemon (X, normal) · mid (X, carga 1) · full (X, carga 2: atraviesa) · zbig (Zero cargado: atraviesa)
    //  team: 'p' jugador (le pega a los mobs) · 'f' mob amigo (solo a los mobs hostiles) · 'e' mob hostil (a los jugadores) · 'g' fantasma (de otro jugador: solo se ve)
    const SHOTS = [];
    const KIND = { lemon: { v: .42, dmg: 2, r: .18 }, mid: { v: .38, dmg: 4, r: .3 }, full: { v: .36, dmg: 9, r: .45, pierce: 1 }, zbig: { v: .38, dmg: 9, r: .45, pierce: 1 } };
    function addShot(o) { SHOTS.push(Object.assign({ age: 0, hit: {} }, o)); }
    function myLemons() { return SHOTS.filter(function (q) { return q.team === 'p' && q.kind === 'lemon' && !q.ghost; }).length; }
    function shoot(kind, x, y, dir, team, by) {
        const K0 = KIND[kind]; addShot({ kind: kind, x: x, y: y, vx: dir * K0.v, team: team, by: by });
        sndAt(kind === 'lemon' ? 'throwsfx' : 'firethrow', x, -y, { vol: kind === 'lemon' ? .35 : .55 });
        if (S.mp && (team === 'p' || !mpFollow())) mpSend({ tipo: 'juego_mmx', k: 'shot', kind: kind, x: +x.toFixed(2), y: +y.toFixed(2), d: dir, s: mbwom.currentScene || 1 });
    }
    function attackPress(st) {
        const w = W(), dir = S.p.xScale < 0 ? 1 : -1;
        if (ME.c === 'x') {
            if (myLemons() >= 3) return;
            st.shootT = Math.round(.3 * FPS);
            shoot('lemon', w.worldX + dir * .95, -w.worldY + 1.05, dir, 'p', PLAYER_ID);
        } else {
            st.combo = st.comboT > 0 && st.combo < 3 ? st.combo + 1 : 1;
            st.saber = Math.round(.26 * FPS); st.saberMax = st.saber; st.hitSet = {}; st.comboT = Math.round(.55 * FPS);
            sndAt('shurikenthrow', w.worldX, w.worldY, { vol: .5 });
        }
    }
    function attackRelease(st, lv) {
        if (lv <= 0) return;
        const w = W(), dir = S.p.xScale < 0 ? 1 : -1;
        st.shootT = Math.round(.35 * FPS);
        if (ME.c === 'x') shoot(lv > 1 ? 'full' : 'mid', w.worldX + dir * 1.05, -w.worldY + 1.05, dir, 'p', PLAYER_ID);
        else if (lv > 1) shoot('zbig', w.worldX + dir * 1.05, -w.worldY + 1.1, dir, 'p', PLAYER_ID);
    }
    // golpe a un mob (si soy invitado, se lo mando a quien lleva la partida)
    function hitMob(id, dmg, cause, by, dir) {
        const m = mbwom.mobs[id]; if (!m || m.dead > 0) return;
        if (by === PLAYER_ID && mpFollow()) { mpSend({ tipo: 'juego_pega', id: id, dmg: dmg, kx: dir * 6, ky: migSpeed(3) }); return; }
        hurtMob(id, dmg, cause, by);
        if (!isMMX(m) || by === PLAYER_ID) { m.speedX = (Number(m.speedX) || 0) + dir * 5; }
    }
    const canHitMob = (team, m, by) => {
        if (!m || m.dead > 0 || m === mbwom.mobs[by]) return false;
        if (team === 'p') return true;
        if (team === 'f') return isAggro(m) || alignment(m) === 'hostile';
        return false;
    };
    function tickShots() {
        const w = W();
        for (let i = SHOTS.length - 1; i >= 0; i--) {
            const q = SHOTS[i], K0 = KIND[q.kind];
            q.age++; q.x += q.vx;
            if (q.age > 1.4 * FPS || Math.abs(q.x - w.worldX) > 40) { SHOTS.splice(i, 1); continue; }
            if (q.kind !== 'lemon' && OPTS.particles !== 'none' && q.age % 2 === 0) addPart({ x: q.x - Math.sign(q.vx) * .3, y: q.y + (Math.random() - .5) * .3, vx: -q.vx * .1, vy: 0, life: 10, size: .1, col: q.kind === 'mid' ? '#ffe46a' : '#9fe8ff', glow: true });
            if (solidAt(Math.floor(q.x), Math.floor(q.y))) { SHOTS.splice(i, 1); continue; }   // (chocan con los bloques)
            if (q.ghost) continue;
            const box = { l: q.x - K0.r, r: q.x + K0.r, t: -q.y - K0.r, b: -q.y + K0.r }, dir = q.vx > 0 ? 1 : -1;
            let gone = false;
            if (q.team === 'e') {                                          // (de un mob hostil: a los jugadores)
                if (w.gamemode != 1 && w.gamemode != 3 && !(w.dead > 0) && intersects(box, mobBounds(PLAYER_ID))) { S.hitBy = { m: 'spawnskin', t: Date.now(), nm: q.nm || 'X' }; ouch(1, K0.dmg, 'attack'); gone = !K0.pierce; }
                if (!gone && K.mpAuth && K.mpAuth() && window.mbwMpPlay && window.mbwMpPlay.remotes) for (const k in window.mbwMpPlay.remotes) { const b = plBounds('rp:' + k); if (b && !q.hit['rp:' + k] && intersects(box, b)) { q.hit['rp:' + k] = 1; hitRemote('rp:' + k, K0.dmg, 'attack', q.nm || 'X'); if (!K0.pierce) { gone = true; break; } } }
            } else {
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
    // el sable (el mío o el de un mob Zero): todo lo que esté enfrente, una vez por corte
    function saberHits(x, y, dir, combo, set, team, by) {
        const reach = combo === 3 ? 2.4 : 2;
        const box = { l: dir > 0 ? x - .3 : x - reach, r: dir > 0 ? x + reach : x + .3, t: y - 2.4, b: y + .1 };   // (y: los pies, en coordenadas de mob)
        const dmg = combo === 3 ? 9 : 6;
        if (team === 'e') {
            const w = W();
            if (!set[PLAYER_ID] && w.gamemode != 1 && w.gamemode != 3 && !(w.dead > 0) && intersects(box, mobBounds(PLAYER_ID))) { set[PLAYER_ID] = 1; S.hitBy = { m: 'spawnskin', t: Date.now(), nm: 'Zero' }; ouch(1, dmg, 'attack'); }
            return;
        }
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
        if (!mmxActive()) return;
        const st = pst(), w = W(), dir = S.p.xScale < 0 ? 1 : -1;
        if (st.shootT > 0) st.shootT--;
        if (st.comboT > 0) st.comboT--;
        if (st.charge >= 0) {
            st.charge++;
            if (st.charge === CH1 || st.charge === CH2) sndAt('orb' + (st.charge === CH2 ? 3 : 1), w.worldX, w.worldY, { vol: .3 });
        }
        if (st.saber > 0) { st.saber--; saberHits(w.worldX, w.worldY, dir, st.combo, st.hitSet, 'p', PLAYER_ID); }
        // (para la animación de correr)
        if (st.lastX != null) st.dist += Math.abs(w.worldX - st.lastX);
        st.lastX = w.worldX;
    }
    function playerAnimState() {
        const st = pst(), w = W(), P = S.p;
        return { air: !!(P.wasFalling || P.falling) && !st.wall, vy: Number(w.ySpeed) || 0, moving: Math.abs(Number(w.xSpeed) || 0) > .5, dist: st.dist,
            dash: st.dash > 0 ? (st.dash > Math.round(.55 * FPS) - 4 ? 1 : 2) : 0, shoot: st.shootT > 0, wall: st.wall, hurt: P.hurt > 0, beam: st.beam, saber: st.saber > 0, tick: S.tick };
    }
    function mmxDrawPlayer() {
        if (!mmxActive()) return false;
        const w = W(), st = pst(), c2 = window.ctx || ctx, P = S.p;
        if (w.dead > 0) return true;
        const as = playerAnimState(); if (st.wall) as.air = false;
        const pf = pickFrame(ME.c, as), dir = P.xScale < 0 ? 1 : -1, fdir = st.wall ? -st.wall : dir;
        const sx = (w.worldX - camera.x) * tileSize, sy = canvas.height - (-w.worldY - camera.y) * tileSize;
        c2.save(); c2.imageSmoothingEnabled = false; c2.translate(Math.round(sx), Math.round(sy - (pf.dy || 0) * tileSize));
        if (P.hurt > 0 && S.tick % 4 < 2) c2.globalAlpha = .55;
        const lv = st.charge >= 0 ? chargeLv(st.charge) : 0, flash = lv > 0 && S.tick % (lv > 1 ? 4 : 6) < 2;
        if (!drawFrame(c2, ME.c, pf.f, fdir, 1, flash)) { c2.restore(); return false; }
        drawCharge(c2, lv, S.tick, (pf.f[5] || 34) * tileSize / 16);
        if (st.saber > 0) drawSaber(c2, 1 - st.saber / (st.saberMax || 13), dir, st.combo);
        c2.restore();
        return true;
    }
    // (lo que ven los demás: quién soy y qué cuadro)
    function netState() {
        if (!mmxActive()) return undefined;
        const st = pst(), as = playerAnimState(); if (st.wall) as.air = false;
        const F = FRAMES[ME.c], pf = pickFrame(ME.c, as);
        let a = null, i = 0; for (const k in F) { const j = F[k].indexOf(pf.f); if (j >= 0) { a = k; i = j; break; } }
        return { c: ME.c, a: a, i: i, d: st.wall ? -st.wall : (S.p.xScale < 0 ? 1 : -1), y: +(pf.dy || 0).toFixed(2), ch: st.charge >= 0 ? chargeLv(st.charge) : 0, sb: st.saber > 0 ? +(1 - st.saber / (st.saberMax || 13)).toFixed(2) : 0, cb: st.combo | 0 };
    }
    function drawRemote(c2, mx, hurt) {
        if (!mx || !FRAMES[mx.c] || !FRAMES[mx.c][mx.a]) return false;
        const f = FRAMES[mx.c][mx.a][mx.i | 0]; if (!f) return false;
        c2.save(); c2.translate(0, -(Number(mx.y) || 0) * tileSize);
        if (hurt && S.tick % 4 < 2) c2.globalAlpha = .6;
        const ok = drawFrame(c2, mx.c, f, mx.d === 1 ? 1 : -1, 1, mx.ch > 0 && S.tick % 4 < 2);
        if (ok) { drawCharge(c2, mx.ch, S.tick, f[5] * tileSize / 16); if (mx.sb > 0) drawSaber(c2, mx.sb, mx.d === 1 ? 1 : -1, mx.cb); }
        c2.restore();
        return ok;
    }
    function net(d) {
        if (d.k === 'shot' && KIND[d.kind]) addShot({ kind: d.kind, x: Number(d.x), y: Number(d.y), vx: (d.d > 0 ? 1 : -1) * KIND[d.kind].v, team: 'g', ghost: true });
    }
    // ---------------------------------------------------------------- los disparos y el sable (encima del mundo)
    function drawShots(c2) {
        const im = sheet('x'), F = FRAMES.x.shots;
        SHOTS.forEach(function (q) {
            const p = { x: (q.x - camera.x) * tileSize, y: canvas.height - (q.y - camera.y) * tileSize }, s = tileSize / 16, dir = q.vx > 0 ? 1 : -1;
            c2.save(); c2.translate(p.x, p.y); c2.imageSmoothingEnabled = false;
            if (q.kind === 'lemon' && im) { const f = F[0]; c2.drawImage(im, f[0], f[1], f[2], f[3], -f[2] * s / 2, -f[3] * s / 2, f[2] * s, f[3] * s); }
            else if (q.kind === 'mid' && im) { const f = F[1]; c2.drawImage(im, f[0], f[1], f[2], f[3], -f[2] * s / 2, -f[3] * s / 2, f[2] * s, f[3] * s); }
            else {                                                         // (el cargado: una bola grande de plasma con cola)
                c2.scale(dir, 1);
                const R = tileSize * .55, pul = 1 + .08 * Math.sin(q.age * .8);
                const g = c2.createRadialGradient(0, 0, 0, 0, 0, R * pul);
                g.addColorStop(0, '#ffffff'); g.addColorStop(.35, q.kind === 'zbig' ? '#d9f3ff' : '#e9fff0'); g.addColorStop(.7, q.kind === 'zbig' ? '#3aa8ff' : '#4fe08a'); g.addColorStop(1, 'rgba(40,120,255,0)');
                c2.fillStyle = g; c2.beginPath(); c2.ellipse(0, 0, R * 1.25 * pul, R * pul, 0, 0, Math.PI * 2); c2.fill();
                c2.fillStyle = q.kind === 'zbig' ? 'rgba(120,200,255,.55)' : 'rgba(120,255,170,.55)';
                c2.beginPath(); c2.moveTo(-R * .6, -R * .55); c2.lineTo(-R * 2.6, 0); c2.lineTo(-R * .6, R * .55); c2.closePath(); c2.fill();
            }
            c2.restore();
        });
    }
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
    function mmxMobHook(id, c, d) {
        const X = c.mbweMMX; c.name = undefined;
        if (!(Number(c.health) > 0) && !(c.dead > 0)) c.health = MOB_HP;
        d.mx = d.mx || { shootT: 0, saber: 0, combo: 0, dist: 0, lastX: c.x, beam: 30, cd: 0, burst: 0, charge: 0 };
        const M = d.mx;
        M.dist += Math.abs(c.x - M.lastX); M.lastX = c.x;
        if (M.beam > 0) { M.beam--; d.following = false; d.keys.left = d.keys.right = false; return; }
        if (M.shootT > 0) M.shootT--; if (d.mmxDash > 0) d.mmxDash--;
        if (mpFollow()) return;
        if (M.saber > 0 && !M.tg) M.saber--;                              // (se acabó el corte aunque ya no haya enemigo)
        d.isFrightened = false;
        if ((S.tick + (d.salt | 0) * 3) % 10 === 0 || M.tg === undefined) M.tg = mobTarget(id, c);
        const tp = M.tg ? tPos(M.tg) : null;
        if (!tp) { M.tg = null; d.following = false; return; }
        const dx = tp.x - c.x, adx = Math.abs(dx), dirT = dx > 0 ? 1 : -1, team = c.aggro === 'hostile' && isPl(M.tg) ? 'e' : 'f';
        c.direction = dirT > 0 ? 1 : 0;
        const keep = X.c === 'zero' ? .9 : 4.5;
        d.following = true; d.followPoint.x = tp.x - dirT * keep; d.followPoint.y = tp.y; d.followMax = 30; d.followMin = .3;
        if (adx > 7 && !(d.mmxDash > 0) && Math.random() < .02) d.mmxDash = Math.round(.5 * FPS);   // (dash para acercarse)
        if (M.cd > 0) { M.cd--; }
        const sameRow = Math.abs(tp.y - c.y) < 1.6;
        if (X.c === 'x') {
            if (M.cd <= 0 && adx < 11 && sameRow) {
                const charged = M.burst <= 0 && Math.random() < .18;
                shoot(charged ? 'full' : 'lemon', c.x + dirT * .95, -c.y + 1.05, dirT, team, id);
                const q = SHOTS[SHOTS.length - 1]; if (q) q.nm = 'X';
                M.shootT = Math.round(.3 * FPS);
                if (charged) { M.cd = Math.round(1.3 * FPS); M.burst = 3; }
                else { M.burst = (M.burst > 0 ? M.burst : 3) - 1; M.cd = M.burst > 0 ? Math.round(.22 * FPS) : Math.round(.9 * FPS); }
            }
        } else {
            if (M.saber > 0) { M.saber--; saberHits(c.x, c.y, dirT, M.combo, M.set, team, id); d.following = false; d.keys.left = d.keys.right = false; }
            else if (M.cd <= 0 && adx < 2.1 && sameRow) {
                M.combo = M.comboT > S.tick && M.combo < 3 ? M.combo + 1 : 1; M.comboT = S.tick + Math.round(.6 * FPS);
                M.saber = Math.round(.26 * FPS); M.saberMax = M.saber; M.set = {}; M.cd = M.combo < 3 ? Math.round(.18 * FPS) : Math.round(.8 * FPS);
                sndAt('shurikenthrow', c.x, c.y, { vol: .45 });
            } else if (M.cd <= 0 && adx > 3 && adx < 10 && sameRow && Math.random() < .015) {
                shoot('zbig', c.x + dirT * 1.05, -c.y + 1.1, dirT, team, id); const q = SHOTS[SHOTS.length - 1]; if (q) q.nm = 'Zero';
                M.shootT = Math.round(.35 * FPS); M.cd = Math.round(2.2 * FPS);
            }
        }
    }
    function mmxDrawMobs(c2) {
        if (!Object.keys(mbwom.mobs).some(function (k) { return isMMX(mbwom.mobs[k]); })) return;
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (!isMMX(m)) continue;
            const sx = (Number(m.x) - camera.x) * tileSize, sy = canvas.height - (-Number(m.y) - camera.y) * tileSize;
            if (sx < -tileSize * 4 || sx > canvas.width + tileSize * 4 || sy < -tileSize * 2 || sy > canvas.height + tileSize * 5) continue;
            const d = tmpOf(id), M = d.mx || { dist: 0, beam: 0 };
            const last = d.animX === undefined ? m.x : d.animX; d.animX = m.x; d.walkDist = (d.walkDist || 0) + Math.abs(m.x - last);
            const st = { air: !!m.falling && Math.abs(Number(m.speedY) || 0) > .01, vy: (Number(m.speedY) || 0) * 2, moving: Math.abs(m.x - last) > .002, dist: d.walkDist,
                dash: d.mmxDash > 0 ? 2 : 0, shoot: M.shootT > 0, wall: 0, hurt: d.hurt > 0 || m.dead > 0, beam: M.beam || 0, saber: M.saber > 0, tick: S.tick + (d.salt | 0) * 7 };
            const pf = pickFrame(m.mbweMMX.c, st), dir = m.direction === 1 ? 1 : -1;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(Math.round(sx), Math.round(sy - (pf.dy || 0) * tileSize));
            if (m.dead > 0) c2.globalAlpha = Math.max(0, 1 - m.dead / 40);
            drawFrame(c2, m.mbweMMX.c, pf.f, dir, 1, d.hurt > 0 && S.tick % 4 < 2);
            if (M.saber > 0) drawSaber(c2, 1 - M.saber / (M.saberMax || 13), dir, M.combo);
            c2.restore();
        }
    }
    // ---------------------------------------------------------------- en el editor: su dibujo quieto (y su nombre)
    const ICON = {};
    function iconCanvas(c) {
        if (ICON[c]) return ICON[c];
        const im = sheet(c); if (!im) return null;
        const f = FRAMES[c].idle[0], W0 = 31, H0 = 44;
        const cv = document.createElement('canvas'); cv.width = W0; cv.height = H0;
        const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
        g.drawImage(im, f[0], f[1], f[2], f[3], Math.round(W0 / 2 - f[4]), H0 - f[3], f[2], f[3]);
        ICON[c] = cv; return cv;
    }
    (function () {
        const o = window.mbwVillDraw;
        window.mbwVillDraw = function (m) {
            if (isMMX(m)) { const cv = iconCanvas(m.mbweMMX.c); return cv ? { img: cv, scale: 44 / 32 } : null; }
            return typeof o === 'function' ? o(m) : null;
        };
        const ol = window.mbwMobLabel;
        window.mbwMobLabel = function (m) { if (isMMX(m)) return CHAR[m.mbweMMX.c].name.toUpperCase(); return typeof ol === 'function' ? ol(m) : null; };
    })();

    // ================================================================== afuera: Mob Browser, menú de pausa, pruebas
    window.mbwMMX = {
        on: function () { return !!(S.playing && modOnNow()); }, worldOn: worldOn, isMob: isMMX, char: function () { return ME.c; }, set: setChar, active: mmxActive,
        netState: netState, drawRemote: drawRemote, net: net, shots: function () { return SHOTS; }, frames: FRAMES, state: pst,
        browserItems: function () {
            return ['x', 'zero'].map(function (c) { const cv = iconCanvas(c); let url = null; try { url = cv ? cv.toDataURL() : null; } catch (e) { url = null; } return { vill: 'mmx_' + c, name: CHAR[c].name, img: url }; });
        },
        // (Pausa) Normal / X / Zero
        menuRow: function (btn, redo) {
            const r = document.createElement('div'); r.className = 'pm-mmx';
            const t = document.createElement('span'); t.className = 'pm-mmx-t'; t.textContent = '🎮 ' + tr('mmx_play_as', 'Play as'); r.appendChild(t);
            [[null, tr('mmx_normal', 'Normal')], ['x', 'X'], ['zero', 'Zero']].forEach(function (q) {
                const b = btn(q[1], 'pm-mini pm-mmx-b' + (ME.c === q[0] ? ' on' : ''), function () { setChar(q[0]); if (redo) redo(); });
                r.appendChild(b);
            });
            r.title = tr('mmx_keys', '← → walk · X jump · Z dash · C shoot (hold to charge)');
            return r;
        }
    };
    K.def({ mmxActive: mmxActive, mmxKey: mmxKey, mmxStep: mmxStep, mmxDrawPlayer: mmxDrawPlayer, mmxDrawFx: mmxDrawFx, mmxTick: mmxTick, isMMX: isMMX, mmxMobHook: mmxMobHook, mmxDrawMobs: mmxDrawMobs });
})();
