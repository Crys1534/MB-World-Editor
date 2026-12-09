// =====================================================================
// 🛡 IRON GOLEM (mod Villagers)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        FPS, FR, PLAYER_ID, S, W, addDrop, addPart, bd, colTop, fg, hitRemote, hurtMob, intersects, isPl, isRemoteId, isVill, isZVill, migSpeed, mobBounds,
        mpFollow, mpSend, npcCanHit, npcRand, ouch, plBounds, plPos, reduceSelected, setBlock, skinSheet, sndAt, solidAt, spawnMob, standable, tmpOf, tr,
        villOn
    } = K;

    // ================================================================== 🛡 IRON GOLEM (mod Villagers)
    //  Como el gólem de hierro de Minecraft (skin 20651, 1.5 veces más grande):
    //  · 🏗 Se arma con una T de 4 bloques de hierro y una calabaza (o calabaza con luz) arriba (la calabaza es lo último que pones).
    //    Uno hecho por un jugador NUNCA ataca a los jugadores.
    //  · 🏘 Las aldeas lo tienen solas: donde hay 3 o más aldeanos juntos y ningún gólem cerca, aparece uno (cada tanto).
    //  · ⚔ Mata a los mobs hostiles que andan cerca (zombis, esqueletos, creepers, nether eyes, arañas, slimes...): 7 a 21 de daño
    //    y los avienta hacia arriba. Al jugador que le pega a él o a un aldeano lo persigue un rato (si es de la aldea).
    //    Sus golpes SIEMPRE avientan a los jugadores 6 bloques hacia arriba.
    //  · 🌹 A veces le ofrece una amapola a un aldeano. Camina despacio, no lo empujan, no le hace nada caer ni el agua.
    //  · 🔧 Con 100 de vida; se le ven grietas cuando está lastimado. Clic derecho con un lingote de hierro: +25 de vida.
    //  · Al morir suelta de 3 a 5 lingotes de hierro y hasta 2 amapolas. Nunca desaparece solo.
    //  Datos: el mob { type: 'spawnskin', skin: '20651', mbweGolem: { pc: 1 si lo hizo un jugador, hx: dónde vive } }
    const GOLEM_SKIN = '20651', GOLEM_HP = 100;
    const isGolem = (m) => !!(m && m.type === 'spawnskin' && m.mbweGolem && typeof m.mbweGolem === 'object');
    const GOLEM_PREY = { zombie: 1, skeleton: 1, spider: 1, slime: 1, magmacube: 1, blaze: 1, nethereye: 1, creeper: 1, ghast: 1, enderman: 0 };
    // (¿lo ataca? los de la lista y cualquier otro mob hostil: creepers, nether eyes, brujas... nunca aldeanos, gólems ni NPCs)
    const golemPrey = (q) => !!(q && (GOLEM_PREY[q.type] || isZVill(q) || (K.alignment(q) === 'hostile' && q.type !== 'enderman' && !(q.type === 'spawnskin' && (q.mbweNPC || q.mbweVillager || q.mbweGolem)))));
    function golemSpawn(x, y, pc) {
        const id = spawnMob('spawnskin', x, y, { skin: GOLEM_SKIN, aggro: 'passive', mbweGolem: { pc: pc ? 1 : 0, hx: x } });
        const m = mbwom.mobs[id]; if (m) m.health = GOLEM_HP;
        for (let i = 0; i < 14; i++) addPart({ x: x + (Math.random() - .5) * 1.4, y: -y + Math.random() * 3.6, vy: .02, life: 25, size: .12, col: Math.random() < .5 ? '#d8d8d8' : '#9a9a9a' });
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return id;
    }
    // 🏗 ¿se armó la T de hierro con la calabaza arriba? (se llama al poner un bloque)
    function ironGolemCheck(x, y) {
        const t = fg(x, y);
        if (!villOn() || (t !== 'pk' && t !== 'jl')) return false;
        const ok = fg(x - 1, y - 1) === 'ib' && fg(x, y - 1) === 'ib' && fg(x + 1, y - 1) === 'ib' && fg(x, y - 2) === 'ib' && !solidAt(x - 1, y - 2) && !solidAt(x + 1, y - 2);
        if (!ok) return false;
        [[x, y], [x - 1, y - 1], [x, y - 1], [x + 1, y - 1], [x, y - 2]].forEach(function (q) { setBlock(q[0], q[1], null); });
        golemSpawn(x + .5, -(y - 2), true);
        sndAt('anvil', x + .5, -(y - 1), { vol: .4 });
        return true;
    }
    // 🏘 las aldeas: 3+ aldeanos juntos (en 16 bloques) y ningún gólem en 32 → a veces aparece uno junto a ellos
    function golemVillageTick(force) {
        if (mpFollow()) return null;
        const V = [], G = [];
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (!m || m.dead > 0) continue; if (isVill(m)) V.push(m); else if (isGolem(m)) G.push(m); }
        if (V.length < 3) return null;
        for (let i = 0; i < V.length; i++) {
            const v = V[i];
            const near = V.filter(function (q) { return Math.abs(q.x - v.x) < 16 && Math.abs(q.y - v.y) < 8; }).length;
            if (near < 3) continue;
            const g = G.filter(function (q) { return Math.abs(q.x - v.x) < 32 && Math.abs(q.y - v.y) < 16; }).length;
            if (g >= 1 + Math.floor(near / 10) || (!force && Math.random() > .35)) continue;   // (uno por cada 10 aldeanos)
            for (let k = 0; k < 14; k++) {
                const x = Math.floor(v.x + (Math.random() - .5) * 16), top = colTop(x);
                if (Math.abs(top - (-v.y)) > 4 || !standable(x, top)) continue;
                let room = true; for (let h = 0; h < 4; h++) if (solidAt(x, top + h)) room = false;
                if (!room || bd(fg(x, top - 1), 'liquid') == 1) continue;
                return golemSpawn(x + .5, -top, false);
            }
        }
        return null;
    }
    // (el que le pega a él o a un aldeano: lo persigue un rato si es un gólem de la aldea)
    function golemHurtHook(id, m, by) {
        if (isGolem(m) && !isPl(by) && mbwom.mobs[by] && mbwom.mobs[by].type !== 'creeper' && !isGolem(mbwom.mobs[by]) && !isVill(mbwom.mobs[by])) tmpOf(id).gtg = by;   // (un mob le pegó: se defiende)
        if (!isPl(by) || !(isGolem(m) || isVill(m))) return;
        for (const k in mbwom.mobs) {
            const g = mbwom.mobs[k]; if (!isGolem(g) || g.mbweGolem.pc || g.dead > 0) continue;
            if (k !== id && (Math.abs(g.x - m.x) > 32 || Math.abs(g.y - m.y) > 16)) continue;
            const d = tmpOf(k); d.gAng = d.gAng || {}; d.gAng[by] = Date.now() + 30000;
        }
    }
    function golemPos(t) { if (isPl(t)) return plPos(t); const m = mbwom.mobs[t]; return m && !(m.dead > 0) ? { x: Number(m.x), y: Number(m.y) } : null; }
    function golemThink(id, c, d) {
        const G = c.mbweGolem, now = Date.now();
        // 🎯 a quién: el que lo hizo enojar (jugador), o el mob hostil más cercano (16 bloques)
        let tg = d.gtg && golemPos(d.gtg) ? d.gtg : null;
        if (tg && isPl(tg) && (G.pc || !(d.gAng && d.gAng[tg] > now) || !npcCanHit(tg))) tg = null;
        if (tg && !isPl(tg) && (!mbwom.mobs[tg] || mbwom.mobs[tg].dead > 0)) tg = null;
        if (!tg && !G.pc && d.gAng) { for (const p in d.gAng) { if (d.gAng[p] > now && npcCanHit(p)) { const pp = plPos(p); if (pp && Math.abs(pp.x - c.x) < 24 && Math.abs(pp.y - c.y) < 10) { tg = p; break; } } } }
        if (!tg) {
            let best = 16;
            for (const k in mbwom.mobs) {
                const q = mbwom.mobs[k]; if (!q || q.dead > 0 || !golemPrey(q)) continue;
                const dd = Math.hypot(q.x - c.x, (q.y - c.y) * 1.5); if (dd < best) { best = dd; tg = k; }
            }
        }
        d.gtg = tg;
        // 🌹 a veces le ofrece una amapola a un aldeano que tenga cerca
        if (!tg && !(d.gpop > now) && Math.random() < 1 / 40) {
            for (const k in mbwom.mobs) { const v = mbwom.mobs[k]; if (isVill(v) && Math.abs(v.x - c.x) < 4 && Math.abs(v.y - c.y) < 2) { d.gpop = now + 8000; d.gpopTo = k; break; } }
        }
        c.handItems = (!tg && d.gpop > now) ? [['fw2', 1, 0, {}], null] : [];
        // 🚶 a dónde: tras su objetivo; si no, cerca de los aldeanos (o de donde vive)
        if (tg) { const p = golemPos(tg); d.gGo = { x: p.x, y: p.y, max: 30, min: .3 }; return; }
        if (d.gpop > now && d.gpopTo && mbwom.mobs[d.gpopTo]) { const v = mbwom.mobs[d.gpopTo]; c.direction = v.x > c.x ? 1 : 0; d.gGo = null; return; }
        if (!d.gWander || now > d.gWander.until) {
            let cx = Number(G.hx) || c.x, n = 0, sx = 0;
            for (const k in mbwom.mobs) { const v = mbwom.mobs[k]; if (isVill(v) && Math.abs(v.x - c.x) < 32 && Math.abs(v.y - c.y) < 12) { sx += v.x; n++; } }
            if (n) cx = sx / n;
            d.gWander = Math.random() < .45 ? { x: null, until: now + npcRand(4000, 9000) } : { x: cx + (Math.random() - .5) * 16, until: now + npcRand(6000, 12000) };
        }
        d.gGo = d.gWander.x != null ? { x: d.gWander.x, y: c.y, max: 40, min: 1 } : null;
    }
    function golemHook(id, c, d) {
        if (mpFollow()) return;
        if ((S.tick + (d.salt | 0) * 3) % 10 === 0 || d.gGo === undefined) golemThink(id, c, d);
        d.isFrightened = false; c.aggro = 'passive'; c.target = null;
        const g = d.gGo;
        if (g) { d.following = true; d.followPoint.x = g.x; d.followPoint.y = g.y; d.followMax = g.max; d.followMin = g.min; }
        else { d.following = false; d.keys.left = d.keys.right = false; }
        if (d.gSwing > 0) d.gSwing--;
        // ⚔ el golpe (1 por segundo): mucho daño y para arriba
        if (!d.gtg || (d.gAtk | 0) > S.tick) return;
        const tg = d.gtg, me = mobBounds(id), tb = isPl(tg) ? plBounds(tg) : mobBounds(tg);
        if (!me || !tb) return;
        const near = Math.min(Math.abs(tb.l - me.r), Math.abs(me.l - tb.r)) < .9 || intersects(me, tb);
        if (!near || tb.b < me.t - .2 || tb.t > me.b + .2) return;
        d.gAtk = S.tick + FPS; d.gSwing = 12;
        c.direction = (tb.l + tb.r) / 2 > c.x ? 1 : 0;
        const diff = W().difficulty, base = 7 + Math.random() * 14;
        sndAt('anvil', c.x, c.y, { vol: .25 });
        if (tg === PLAYER_ID) {
            const w = W(), k = diff === 'easy' ? .63 : diff === 'hard' ? 1.5 : diff === 'peaceful' ? 0 : 1;
            if (k > 0) { S.hitBy = { m: 'spawnskin', t: Date.now(), nm: tr('mob_irongolem', 'Iron Golem') }; ouch(1, Math.round(base * k), 'attack'); }
            golemUp();
        } else if (isRemoteId(tg)) { hitRemote(tg, Math.round(base), 'attack', tr('mob_irongolem', 'Iron Golem')); mpSend({ tipo: 'juego_golem', op: 'up', a: tg.slice(K.RP.length), s: mbwom.currentScene || 1 }); }
        else {
            const q = mbwom.mobs[tg]; hurtMob(tg, Math.round(base), 'attack', id);
            if (q && !(q.dead > 0)) { q.speedY = (Number(q.speedY) || 0) + migSpeed(12); q.y -= .3; }
        }
    }
    function golemUse(mid, m, id) {                                      // 🔧 lingote de hierro: +25
        if (id !== 'ii') return false;
        if (!(m.health < GOLEM_HP)) return true;
        if (W().gamemode != 1) reduceSelected(1);
        if (mpFollow()) mpSend({ tipo: 'juego_golem', op: 'fix', id: mid, s: mbwom.currentScene || 1 });
        else m.health = Math.min(GOLEM_HP, (Number(m.health) || 0) + 25);
        sndAt('anvil', m.x, m.y, { vol: .5 });
        for (let i = 0; i < 6; i++) addPart({ x: m.x + (Math.random() - .5), y: -m.y + 1 + Math.random() * 2.5, vy: .02, life: 20, size: .1, col: '#e6e6e6', glow: true });
        return true;
    }
    function golemUp() { const w = W(); if (w.dead > 0 || w.gamemode == 3) return; w.ySpeed = migSpeed(24); w.worldY -= 24 / 2 / 30; }   // (🚀 6 bloques para arriba)
    function golemNet(d) {                                               // 🎮 (anfitrión) un invitado lo reparó · (invitado) el gólem me aventó
        if (d && d.op === 'up') { const me = window.mbwMpPlay && window.mbwMpPlay.myId ? window.mbwMpPlay.myId() : null; if (me && d.a === me) golemUp(); return; }
        if (!d || d.op !== 'fix' || mpFollow()) return;
        const m = mbwom.mobs[d.id]; if (isGolem(m)) m.health = Math.min(GOLEM_HP, (Number(m.health) || 0) + 25);
    }
    function golemLoot(m) {
        const n = 3 + (Math.random() * 3 | 0), p = Math.random() * 3 | 0;
        for (let i = 0; i < n; i++) addDrop('ii', m.x + (Math.random() - .5), m.y - 1, 1, 0, {});
        for (let i = 0; i < p; i++) addDrop('fw2', m.x + (Math.random() - .5), m.y - 1, 1, 0, {});
    }
    // 🖌 jugando: animado (camina, levanta los brazos al pegar), 1.5 veces más grande y con grietas cuando está lastimado
    function drawGolems(c2) {
        const frank = window.mbwPlay && window.mbwPlay.frank;
        const ts = tileSize, pw = ts * 16 / 11 * 1.5, ph = ts * 3;
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (!isGolem(m)) continue;
            const sx = (Number(m.x) - camera.x) * ts, sy = canvas.height - (-Number(m.y) - camera.y) * ts;
            if (sx < -pw * 2 || sx > canvas.width + pw * 2 || sy < -ph || sy > canvas.height + ph * 2) continue;
            const d = tmpOf(id), last = d.animX === undefined ? m.x : d.animX; d.animX = m.x;
            d.walkDist = (d.walkDist || 0) + Math.abs(m.x - last);
            let a = 'idle';
            if (m.dead > 0 || d.hurt > 0) a = 'hurt'; else if (d.gSwing > 0) a = 'mine'; else if (Math.abs(m.x - last) > .002) a = 'walk';
            const L = FR[a]; const fi = a === 'walk' ? L[Math.floor(d.walkDist / .55) % L.length] : a === 'mine' ? L[Math.floor(S.tick / 4) % L.length] : L[0];
            const sheet = skinSheet(m.skin) || frank; if (!sheet || !(sheet.naturalWidth || sheet.width)) continue;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(sx, sy);
            if (m.dead > 0) { c2.globalAlpha = Math.max(0, 1 - m.dead / 40); c2.rotate(Math.min(1.4, m.dead / 12) * (m.direction === 1 ? -1 : 1)); }
            if (m.direction === 1) c2.scale(-1, 1);
            const nf = Math.max(1, Math.floor((sheet.naturalWidth || sheet.width) / 16)), ff = fi < nf ? fi : 0;
            if (window.mbwPlay.frameOf) c2.drawImage(window.mbwPlay.frameOf(sheet, ff), 0, 0, 16, 22, -pw / 2, -ph, pw, ph); else c2.drawImage(sheet, ff * 16, 0, 16, 22, -pw / 2, -ph, pw, ph);
            const h = Array.isArray(m.handItems) && m.handItems[0];
            if (h && h[0] && window.mbwPlay.drawHeld) { try { window.mbwPlay.drawHeld(c2, h[0], fi, pw, ph); } catch (e) { /* nada */ } }
            // grietas (como el juego: con menos de 3/4, 1/2 y 1/4 de vida)
            const hp = Number(m.health) / GOLEM_HP, lv = hp < .25 ? 3 : hp < .5 ? 2 : hp < .75 ? 1 : 0;
            if (lv) {
                c2.strokeStyle = 'rgba(40,40,40,.75)'; c2.lineWidth = Math.max(1, ts / 12);
                const CR = [[[-.2, -.8, .05, -.7, -.05, -.62], [.25, -.5, .1, -.42]], [[-.3, -.35, -.1, -.3, -.15, -.2], [.2, -.75, .3, -.66]], [[.05, -.25, .25, -.18], [-.25, -.6, -.15, -.52, -.3, -.45]]];
                for (let k = 0; k < lv; k++) CR[k].forEach(function (seg) { c2.beginPath(); c2.moveTo(seg[0] * pw, seg[1] * ph); for (let j = 2; j < seg.length; j += 2) c2.lineTo(seg[j] * pw, seg[j + 1] * ph); c2.stroke(); });
            }
            if (d.hurt > 0) { c2.globalCompositeOperation = 'source-atop'; c2.fillStyle = 'rgba(255,0,0,0.35)'; c2.fillRect(-pw / 2, -ph, pw, ph); }
            c2.restore();
        }
    }
    window.mbwPlay.golem = { is: isGolem, check: ironGolemCheck, spawn: golemSpawn, village: golemVillageTick, net: golemNet, think: function (id) { const m = mbwom.mobs[id]; if (isGolem(m)) golemThink(id, m, tmpOf(id)); return tmpOf(id).gtg; }, hp: GOLEM_HP };

    K.def({
        GOLEM_HP: GOLEM_HP, drawGolems: drawGolems, golemHook: golemHook, golemHurtHook: golemHurtHook, golemLoot: golemLoot, golemUse: golemUse,
        golemVillageTick: golemVillageTick, ironGolemCheck: ironGolemCheck, isGolem: isGolem
    });
})();
