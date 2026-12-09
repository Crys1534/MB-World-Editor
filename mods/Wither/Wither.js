// =====================================================================
// 💀 WITHER (mod)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        FPS, OPTS, PLAYER_ID, RP, S, W, addDrop, addPart, bd, blockSnd, colTop, dropXP, effLv, explode, fg, hurtMob, isPl, isZVill, migSpeed, modOn, mpFollow,
        npcRand, npcZoned, plPos, remoteOf, say, setBlock, sndAt, solidAt, spawnMob, tmpOf, toScreen, tr
    } = K;

    // ================================================================== 💀 WITHER (mod)
    //  Como el Wither de Minecraft: una T de 4 arenas de almas con 3 cabezas de mob arriba (la última que pones es la que lo
    //  invoca). También se vuelve Wither una spawnskin 17652 (por ejemplo desde el Mob Browser).
    //  · ⏳ 10 s apareciendo: no se mueve, no le pasa nada, se le va llenando la vida (300) y al final explota (como TNT grande).
    //  · 🕊 vuela, se cura 1 de vida por segundo y persigue a todo lo que NO es no-muerto (jugadores, NPCs, animales, aldeanos...).
    //  · 💀 sus 3 cabezas lanzan calaveras negras (explotan y dan el efecto Wither II por 10 s); de vez en cuando una azul,
    //    más lenta, que rompe hasta los bloques duros.
    //  · 🛡 con menos de la mitad de vida: armadura (las flechas rebotan) y vuela bajito.
    //  · 🧱 cuando le pegan, rompe los bloques que tiene encima / alrededor (también si se mete en la tierra).
    //  · No le hace nada el fuego ni la lava. Al morir suelta una Ender Gem (Mine Blocks no tiene estrella del Nether) y 50 de experiencia.
    //  Datos: el mob { type: 'spawnskin', skin: '17652', mbweWither: { ph: 0 apareciendo | 1 peleando, sp, tg, brk } }
    const WTH_SKIN = '17652', WTH_HP = 300, WTH_SPAWN = 10 * FPS;
    const witherOn = () => modOn('wither') || modOn('mcmobs');     // (🐈 el mod MC Mobs también trae al Wither)
    const isWither = (m) => !!(m && m.type === 'spawnskin' && m.mbweWither && typeof m.mbweWither === 'object');
    const witherArmored = (m) => isWither(m) && m.mbweWither.ph === 1 && Number(m.health) <= WTH_HP / 2;
    const UNDEAD = { zombie: 1, skeleton: 1, zombiepigman: 1 };
    const WTH_HARD = { b: 1, br: 1, pf: 1, portal: 1, portalstone: 1 };
    function witherMake(c) { c.mbweWither = { ph: 0, sp: 0 }; c.health = 1; c.aggro = 'hostile'; c.name = undefined; return true; }
    function witherCanHurt(m, cause, by, id) {
        const W0 = m.mbweWither;
        if (W0.ph !== 1 || by === id) return false;
        if (by && mbwom.mobs[by] && isWither(mbwom.mobs[by])) return false;   // (otro Wither tampoco)
        if (cause === 'fire' || cause === 'lava' || cause === 'burning' || cause === 'wither' || cause === 'fall' || cause === 'water') return false;
        if (cause === 'projectile' && witherArmored(m)) { sndAt('Trrrr', m.x, m.y, { vol: .4 }); return false; }   // 🛡 las flechas rebotan
        W0.brk = W0.brk > 0 ? W0.brk : FPS;                                // (en un segundo rompe lo de alrededor)
        return true;
    }
    // 🏗 ¿se armó la T? (se llama al poner un bloque)
    function witherCheck(x, y) {
        if (!witherOn() || fg(x, y) !== 'mh') return false;
        const y0 = y - 2;
        for (const cx of [x - 1, x, x + 1]) {
            const ok = fg(cx, y0) === 'ssd' && fg(cx - 1, y0 + 1) === 'ssd' && fg(cx, y0 + 1) === 'ssd' && fg(cx + 1, y0 + 1) === 'ssd' &&
                fg(cx - 1, y0 + 2) === 'mh' && fg(cx, y0 + 2) === 'mh' && fg(cx + 1, y0 + 2) === 'mh' &&
                !solidAt(cx - 1, y0) && !solidAt(cx + 1, y0);
            if (!ok) continue;
            [[cx, y0], [cx - 1, y0 + 1], [cx, y0 + 1], [cx + 1, y0 + 1], [cx - 1, y0 + 2], [cx, y0 + 2], [cx + 1, y0 + 2]].forEach(function (q) { setBlock(q[0], q[1], null); });
            const id = spawnMob('spawnskin', cx + .5, -y0, { skin: WTH_SKIN, aggro: 'hostile', mbweWither: { ph: 0, sp: 0 } });
            const m = mbwom.mobs[id]; if (m) m.health = 1;
            for (let i = 0; i < 30; i++) addPart({ x: cx + .5 + (Math.random() - .5) * 3, y: y0 + Math.random() * 3.5, vx: (Math.random() - .5) * .05, vy: Math.random() * .04, life: 30, size: .14, col: Math.random() < .5 ? '#3d2b1f' : '#8fd0ff' });
            sndAt('boom', cx + .5, -(y0 + 1), { vol: .5 });
            say('💀 ' + tr('wither_summoned', 'The Wither has been summoned!'));
            if (typeof worldDirty !== 'undefined') worldDirty = true;
            return true;
        }
        return false;
    }
    // 🎯 a quién persigue: el más cercano que no sea no-muerto (en 32 bloques)
    function witherTargets(c) {
        const out = [], w = W();
        if (w.gamemode != 1 && w.gamemode != 3 && !(w.dead > 0) && !effLv('invisibility') && (w.scene || 1) === (mbwom.currentScene || 1)) out.push({ id: PLAYER_ID, x: Number(w.worldX), y: Number(w.worldY) });
        const N = window.mbwMpPlay;
        if (S.mp && N && N.remotes) Object.keys(N.remotes).forEach(function (k) { const r = remoteOf(RP + k); if (r && (r.gm == 0 || r.gm == 2)) out.push({ id: RP + k, x: Number(r.tx), y: Number(r.ty) }); });
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (!m || m === c || m.dead > 0 || UNDEAD[m.type] || isWither(m) || m.type === 'enderdragon' || isZVill(m)) continue; if (Math.abs(m.x - c.x) > 32 || Math.abs(m.y - c.y) > 32) continue; out.push({ id: id, x: Number(m.x), y: Number(m.y) }); }
        return out.filter(function (q) { return isFinite(q.x) && isFinite(q.y) && Math.hypot(q.x - c.x, q.y - c.y) < 32; });
    }
    function wTgPos(t) { if (isPl(t)) return plPos(t); const m = mbwom.mobs[t]; return m && !(m.dead > 0) ? { x: Number(m.x), y: Number(m.y) } : null; }
    function witherShoot(id, c, hx, hy, t, blue) {
        const p = wTgPos(t); if (!p) return;
        const ty = p.y - (isPl(t) ? 1 : .8), ang = Math.atan2(ty - hy, p.x - hx) + (Math.random() - .5) * .06, sp = migSpeed(blue ? 4 : 8);
        S.fballs.push({ x: hx + Math.cos(ang) * .6, y: hy + Math.sin(ang) * .6, vx: sp * Math.cos(ang), vy: sp * Math.sin(ang), by: id, big: false, wk: blue ? 2 : 1, age: 0, ret: null });
        sndAt('firethrow', hx, hy, { vol: .5 });
    }
    function skullHit(f, mobId) {
        if (f.ghost) return;
        if (mobId && mbwom.mobs[mobId]) {
            const m = mbwom.mobs[mobId];
            hurtMob(mobId, 8, 'explosion', f.by);
            if (!UNDEAD[m.type] && !isWither(m)) tmpOf(mobId).withered = 10 * FPS;   // (Wither II)
        }
        const bx = Math.floor(f.x), by = Math.floor(-f.y);
        if (f.wk === 2) { const t = fg(bx, by); if (t && t !== 'air' && !WTH_HARD[t] && bd(t, 'liquid') != 1 && !npcZoned(bx, by)) setBlock(bx, by, null); }   // (la azul rompe lo duro)
        explode(bx, by, 1, f.by);
    }
    function drawSkull(c2, f) {
        const p = toScreen(f.x, f.y), r = tileSize * .26;
        c2.save(); c2.translate(p.x, p.y); c2.rotate((f.age || 0) / 6);
        c2.fillStyle = f.wk === 2 ? '#5fa8e8' : '#2a2a2a'; c2.fillRect(-r, -r, r * 2, r * 2);
        c2.fillStyle = f.wk === 2 ? '#bfe4ff' : '#555'; c2.fillRect(-r, -r, r * 2, r * .5);
        c2.fillStyle = '#000'; c2.fillRect(-r * .6, -r * .15, r * .45, r * .4); c2.fillRect(r * .15, -r * .15, r * .45, r * .4); c2.fillRect(-r * .4, r * .45, r * .8, r * .25);
        c2.restore();
    }
    // (cada paso) los mobs con el efecto Wither: 1 de daño por segundo
    function tickWithered() {
        if (mpFollow() || S.tick % 5) return;
        S.tmp.forEach(function (d, id) {
            if (!(d.withered > 0)) return;
            d.withered -= 5;
            const m = mbwom.mobs[id]; if (!m || m.dead > 0) { d.withered = 0; return; }
            if (S.tick % FPS < 5) { hurtMob(id, 1, 'wither', null); if (OPTS.particles !== 'none') addPart({ x: m.x + (Math.random() - .5) * .6, y: -m.y + 1 + Math.random(), vy: .01, life: 20, size: .1, col: 'rgba(20,20,20,.8)' }); }
        });
    }
    function witherTick(id, c, d) {
        const W0 = c.mbweWither;
        c.x = Number(c.x) || 0; c.y = Number(c.y) || 0;
        if (!isFinite(Number(c.health))) c.health = WTH_HP;
        c.flyBob = ((Number(c.flyBob) || 0) + 1) % 100000;
        c.falling = false;
        if (c.dead > 0) { witherDying(id, c); return; }
        if (W0.ph !== 1) {                                                // ⏳ apareciendo
            W0.sp = (W0.sp | 0) + 1; c.speedX = c.speedY = 0;
            c.health = Math.max(1, Math.round(WTH_HP * Math.min(1, W0.sp / WTH_SPAWN)));
            if (Math.random() < .6) addPart({ x: c.x + (Math.random() - .5) * 2, y: -c.y + Math.random() * 3.5, vx: (Math.random() - .5) * .03, vy: .02, life: 22, size: .12, col: Math.random() < .5 ? '#8fd0ff' : '#e6f6ff', glow: true });
            if (mpFollow()) return;
            if (W0.sp >= WTH_SPAWN) {
                explode(Math.floor(c.x), Math.floor(-c.y) + 1, 7, id);
                W0.ph = 1; c.health = WTH_HP; W0.sht = 0;
                if (typeof worldDirty !== 'undefined') worldDirty = true;
            }
            return;
        }
        if (c.health <= 0) { c.dead = 1; c.speedX = c.speedY = 0; return; }
        const arm = witherArmored(c);
        if (arm && Math.random() < .25) addPart({ x: c.x + (Math.random() - .5) * 2, y: -c.y + Math.random() * 3.5, vx: 0, vy: .01, life: 16, size: .1, col: 'rgba(140,200,255,.8)', glow: true });   // 🛡
        else if (Math.random() < .12) addPart({ x: c.x + (Math.random() - .5) * 1.6, y: -c.y + 1 + Math.random() * 2.5, vy: .02, life: 24, size: .14, col: 'rgba(25,25,25,.7)' });
        if (mpFollow()) return;
        if (c.flyBob % FPS === 0 && c.health < WTH_HP) c.health = Math.min(WTH_HP, c.health + 1);   // (se cura solito)
        // 🎯 a quién
        if (c.flyBob % 10 === 0) {
            const L = witherTargets(c);
            const cur = W0.tg && L.find(function (q) { return q.id === W0.tg; });
            if (!cur) { let best = null, bd2 = Infinity; L.forEach(function (q) { const dd = Math.hypot(q.x - c.x, q.y - c.y) * (isPl(q.id) ? .6 : 1); if (dd < bd2) { bd2 = dd; best = q.id; } }); W0.tg = best; }
            W0.others = L.map(function (q) { return q.id; });
        }
        // 🕊 a dónde vuela: arriba del que persigue (con armadura, bajito); si no hay nadie, da vueltas
        const tp = W0.tg ? wTgPos(W0.tg) : null;
        let gx, gy;
        if (tp) { const side = c.x < tp.x ? -1 : 1; gx = tp.x + side * (arm ? 2.5 : 5); gy = tp.y - (arm ? 1 : 5); }
        else { if (W0.wx == null || Math.abs(W0.wx - c.x) < 2 || Math.random() < 1 / (8 * FPS)) { W0.wx = c.x + (Math.random() - .5) * 30; W0.wy = -(colTop(Math.floor(W0.wx)) + 4 + Math.random() * 6); } gx = W0.wx; gy = W0.wy; }
        const dx = gx - c.x, dy = gy - c.y, dd = Math.max(.01, Math.hypot(dx, dy));
        c.speedX = (Number(c.speedX) || 0) * .94 + dx / dd * .008;
        c.speedY = (Number(c.speedY) || 0) * .94 + dy / dd * .008;
        const vm = Math.hypot(c.speedX, c.speedY), VMAX = dd < 1 ? .04 : .14;
        if (vm > VMAX) { c.speedX *= VMAX / vm; c.speedY *= VMAX / vm; }
        c.x += c.speedX; c.y += c.speedY + Math.sin(c.flyBob / 14) * .006;
        if (tp) c.direction = tp.x > c.x ? 1 : 0; else if (Math.abs(c.speedX) > .01) c.direction = c.speedX > 0 ? 1 : 0;
        if (c.y < -400) c.y = -400; if (-c.y < 1) c.y = -1;
        // 🧱 rompe lo que tiene alrededor: un segundo después de que le pegan, o si se metió en la tierra
        const f0 = Math.floor(c.x), g0 = Math.floor(-c.y);
        let inside = false; for (let k = 0; k < 4 && !inside; k++) if (solidAt(f0, g0 + k)) inside = true;
        if (W0.brk > 0) W0.brk--;
        if ((W0.brk === 1 || (inside && c.flyBob % 20 === 0)) && !npcZoned(f0, g0)) {
            for (let ox = -1; ox <= 1; ox++) for (let oy = 0; oy <= 3; oy++) {
                const x = f0 + ox, y = g0 + oy, t = fg(x, y);
                if (!t || t === 'air' || WTH_HARD[t] || bd(t, 'liquid') == 1 || t === 'la' || npcZoned(x, y)) continue;
                blockSnd(t, 'break', x, y, .5); setBlock(x, y, null);
            }
        }
        // 💀 las calaveras: la cabeza del centro al que persigue; las de los lados, a otros (o al mismo)
        W0.sht = (W0.sht | 0) - 1;
        if (tp && W0.sht <= 0 && Math.hypot(tp.x - c.x, tp.y - c.y) < 24) { witherShoot(id, c, c.x, c.y - 3.1, W0.tg, Math.random() < .05); W0.sht = npcRand(35, 60); }
        [-1, 1].forEach(function (s0) {
            const k = 'sh' + s0; W0[k] = (W0[k] | 0) - 1; if (W0[k] > 0) return;
            W0[k] = npcRand(50, 110);
            const L = W0.others || []; if (!L.length) return;
            const t = Math.random() < .5 && W0.tg ? W0.tg : L[Math.random() * L.length | 0];
            const p = wTgPos(t); if (!p || Math.hypot(p.x - c.x, p.y - c.y) > 20) return;
            witherShoot(id, c, c.x + s0 * .9, c.y - 2.7, t, Math.random() < .04);
        });
    }
    function witherDying(id, c) {
        c.dead++;
        if (Math.random() < .8) addPart({ x: c.x + (Math.random() - .5) * 2.5, y: -c.y + Math.random() * 3.5, vx: (Math.random() - .5) * .1, vy: (Math.random() - .5) * .1, life: 24, size: .16, col: Math.random() < .5 ? '#2a2a2a' : '#8fd0ff', glow: true });
        if (c.dead === 2) sndAt('boom', c.x, c.y, { vol: .6 });
        if (c.dead < 60) return;
        if (!mpFollow()) {
            addDrop('egemd', c.x, c.y - 1.5, 1, 0, {});
            dropXP(c.x, c.y - 1, 50, 0, true);
            say('💀 ' + tr('wither_dead', 'The Wither was defeated!'));
        }
        delete mbwom.mobs[id]; S.tmp.delete(id);
        if (S.mp && window.mbwMpPlay && window.mbwMpPlay.mobGone) { try { window.mbwMpPlay.mobGone(id); } catch (e) { /* nada */ } }
    }

    K.def({
        WTH_HP: WTH_HP, WTH_SKIN: WTH_SKIN, WTH_SPAWN: WTH_SPAWN, drawSkull: drawSkull, isWither: isWither, skullHit: skullHit, tickWithered: tickWithered,
        witherArmored: witherArmored, witherCanHurt: witherCanHurt, witherCheck: witherCheck, witherMake: witherMake, witherOn: witherOn,
        witherTick: witherTick
    });
})();
