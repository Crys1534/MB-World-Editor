// =====================================================================
// 🐈 MC MOBS (mod)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Mobs de Minecraft hechos con skins de la galería de Mine Blocks (en el juego original se ven como esas skins):
//  · 🧙 Bruja (74860): de lejos te avienta pociones (lentitud si estás lejos, veneno, debilidad si estás cerca, daño);
//    se toma pociones: curación si está lastimada, resistencia al fuego si se quema. 26 de vida. Sale de noche.
//  · 🐔 Chicken Jockey (22948): un zombie bebé montado en una gallina: rapidísimo, cae despacio (la gallina aletea) y al
//    morir queda la gallina. Sale de noche (pocas veces). Con el sol se quema.
//  · 🧟 Drowned (73842): un zombie del agua: nada hacia ti (sube y baja), no se ahoga; algunos traen tridente y te lo
//    avientan de lejos (8 de daño). Sale de noche en el agua. Con el sol, fuera del agua, se quema.
//  · 🐷 Piglin (71695, el Nether): te ataca si no traes puesta ninguna pieza de armadura de ORO (o si le pegas). Con espada
//    de oro o con ballesta. Clic derecho con un lingote de oro: lo agarra, lo revisa 6 segundos y te da algo (trueque).
//  · 🐛 Silverfish (25074): chiquito y rápido. Se esconde en la piedra (piedra infestada): al picar esa piedra sale. Si le
//    pegas, sus amigos escondidos cerca salen a ayudarle. Picando piedra muy abajo, a veces sale uno.
//  · 🐈 Gato (15184): con pescado crudo se domestica (1 de cada 3): te sigue, se sienta / se para con clic derecho, te trae
//    regalos cuando despiertas, y dos gatos domesticados con pescado tienen un gatito. Salen en las aldeas.
//  · 🐆 Ocelote (15273): tímido y rápido: huye si te acercas corriendo. Dándole pescado sin moverte (o agachado) te tiene
//    confianza. Caza gallinas. Sale en el pasto cerca de los árboles, pocas veces.
//  · 💥 Los creepers les tienen miedo a los gatos y a los ocelotes: huyen y no explotan.
//  · Este mod también trae TODO lo de los mods Villagers (aldeanos, aldeano zombie, Iron Golem) y Wither.
//  Datos: el mob { type: 'spawnskin', skin, mbweMC: { t: 'witch' | 'jockey' | 'drowned' | 'piglin' | 'silverfish' | 'cat' | 'ocelot', ... } }
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const { S, W, FPS, FR, PLAYER_ID, RP, solidAt, fg, bd, setBlock, spawnMob, hurtMob, mobBounds, plBounds, plPos, intersects, isPl, isRemoteId,
        isAggro, addPart, sndAt, addDrop, tmpOf, modOn, mpFollow, mpSend, ouch, hitRemote, addEffect, effLv, selItem, reduceSelected, flashMsg, tr,
        migSpeed, skinSheet, isNpc, isVill, colTop, hud } = K;

    const KINDS = {
        witch:      { skin: '74860', hp: 26, box: [.8, 1.9], speed: 1.1, aggro: 'hostile', dmg: 2, name: ['mcm_witch', 'Witch'], dim: 'Overworld' },
        jockey:     { skin: '22948', hp: 20, box: [.8, 1.6], speed: 2.3, aggro: 'hostile', dmg: 3, name: ['mcm_jockey', 'Chicken Jockey'], dim: 'Overworld' },
        drowned:    { skin: '73842', hp: 20, box: [.8, 1.9], speed: 1.2, aggro: 'hostile', dmg: 3, name: ['mcm_drowned', 'Drowned'], dim: 'Overworld' },
        silverfish: { skin: '25074', hp: 8, box: [.7, .45], speed: 1.7, aggro: 'hostile', dmg: 1, name: ['mcm_silverfish', 'Silverfish'], dim: 'Overworld' },
        piglin:     { skin: '71695', hp: 16, box: [.8, 1.9], speed: 1.5, aggro: 'passive', dmg: 5, name: ['mcm_piglin', 'Piglin'], dim: 'Nether' },
        cat:        { skin: '15184', hp: 10, box: [.8, .7], speed: 1.6, aggro: 'passive', dmg: 0, name: ['mcm_cat', 'Cat'], dim: 'Animals' },
        ocelot:     { skin: '15273', hp: 10, box: [.8, .7], speed: 2.2, aggro: 'passive', dmg: 3, name: ['mcm_ocelot', 'Ocelot'], dim: 'Animals' }
    };
    const BY_SKIN = {}; Object.keys(KINDS).forEach(function (k) { BY_SKIN[KINDS[k].skin] = k; });
    const on = () => !!(S.playing && modOn('mcmobs'));
    const worldOn = () => { try { const M0 = mbwom.world && mbwom.world.mbweMods; return !!(M0 && M0.mcmobs); } catch (e) { return false; } };
    const myUid = () => { try { return localStorage.getItem('mbw_uid') || 'local'; } catch (e) { return 'local'; } };
    const myPeer = () => (window.mbwMpPlay && window.mbwMpPlay.myId) ? window.mbwMpPlay.myId() : null;
    function kindOf(m) {
        if (!m || m.type !== 'spawnskin' || m.mbweNPC || m.mbweVillager || m.mbweGolem) return null;
        if (m.mbweMC && KINDS[m.mbweMC.t]) return m.mbweMC.t;
        return on() ? (BY_SKIN[String(m.skin)] || null) : null;
    }
    const isMC = (m) => !!kindOf(m);
    function send(o) { if (S.mp) { o.tipo = 'juego_mcm'; o.s = mbwom.currentScene || 1; mpSend(o); } }
    function make(c, k) {                                               // (le pone todo lo de su tipo)
        const T = KINDS[k];
        if (!c.mbweMC || typeof c.mbweMC !== 'object' || c.mbweMC.t !== k) c.mbweMC = { t: k };
        if (!c.mbweMC.hs) { c.mbweMC.hs = 1; c.health = T.hp; }        // (su vida, la primera vez)
        if (k === 'drowned' && c.mbweMC.tr == null) c.mbweMC.tr = Math.random() < .15 ? 1 : 0;   // (🔱 15% con tridente)
        if (k === 'piglin' && c.mbweMC.w == null) c.mbweMC.w = Math.random() < .5 ? 'bow' : 'sword';
        if (!c.skin) c.skin = Number(T.skin);
        c.mbweBox = T.box.slice(); c.mbweSpeed = T.speed; c.attackDamage = T.dmg || 1;
        if (k !== 'piglin') c.aggro = T.aggro;
        if (k === 'drowned') c.mbweSwim = 1;
        c.name = undefined;
    }
    function targetPl(c) { const t = c.target; return (t === PLAYER_ID || isRemoteId(t)) && isAggro(c) ? t : null; }
    const dist = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.2);
    function hitPl(tgt, dmg, who) {
        if (tgt === PLAYER_ID) { const w = W(); if (w.gamemode == 1 || w.gamemode == 3 || w.dead > 0) return; S.hitBy = { m: 'spawnskin', t: Date.now(), nm: who }; ouch(1, dmg, 'attack'); }
        else hitRemote(tgt, dmg, 'attack', who);
    }
    function fxPl(tgt, e, secs, lv) {                                   // (un efecto de poción a un jugador: a mí directo, a otro por la red)
        if (tgt === PLAYER_ID) { const w = W(); if (w.gamemode == 1 || w.gamemode == 3 || w.dead > 0) return; addEffect(e, secs, lv || 1); if (hud) hud.dirty = true; }
        else send({ k: 'fx', a: tgt.slice(RP.length), e: e, d: secs, lv: lv || 1 });
    }
    const label = (k) => tr(KINDS[k].name[0], KINDS[k].name[1]);
    function inWater(c) { const x = Math.floor(c.x), y = Math.floor(-c.y + .3); return bd(fg(x, y), 'liquid') == 1 && fg(x, y) !== 'la' || bd(fg(x, y + 1), 'liquid') == 1 && fg(x, y + 1) !== 'la'; }
    function skyOpen(x, y) { const top = colTop(x); for (let yy = y + 2; yy < top; yy++) { const t = fg(x, yy); if (t && t !== 'air' && !(bd(t, 'walkThroughBlock') == 1 && t.slice(0, 2) !== 'lv')) return false; } return true; }
    function sunBurns(c, d) {
        const w = W(); if (!c.mbweNt || (mbwom.currentScene || 1) !== 1 || (Number(w.tim) || 0) >= 50 || Number(w.raining) > 0 || inWater(c)) return;
        const x = Math.floor(c.x), y = Math.floor(-c.y + .5); if (y < 70 || !skyOpen(x, y)) return;
        d.onFire = Math.max(d.onFire || 0, 3 * FPS);
    }

    // ---------------------------------------------------------------- 🧪 lo que se avienta: pociones, tridentes, flechas
    const PROJ = [];
    const POT_COL = { slowness: '#5a6c81', poison: '#4e9331', weakness: '#484d48', instantdamage: '#430a09' };
    function throwAt(kind, from, to, team, by, extra) {
        const dx = to.x - from.x, dy = to.y - from.y;
        let vx, vy, g;
        if (kind === 'potion') { const t = Math.max(14, Math.min(40, Math.abs(dx) * 3)); g = .012; vx = dx / t; vy = dy / t + g * t / 2; }
        else { const sp = kind === 'trident' ? .42 : .5, L = Math.max(.1, Math.hypot(dx, dy)); g = .004; vx = dx / L * sp; vy = dy / L * sp + .03; }
        const q = Object.assign({ kind: kind, x: from.x, y: from.y, vx: vx, vy: vy, g: g, team: team, by: by, age: 0 }, extra || {});
        PROJ.push(q);
        sndAt(kind === 'potion' ? 'throwsfx' : 'bow', from.x, -from.y, { vol: .5 });
        if (S.mp && team !== 'g') send({ k: 'proj', kind: kind, x: +q.x.toFixed(2), y: +q.y.toFixed(2), vx: +vx.toFixed(4), vy: +vy.toFixed(4), g: g, e: q.e || null });
    }
    function splash(q) {
        const col = POT_COL[q.e] || '#8f5fd0';
        for (let i = 0; i < 16; i++) addPart({ x: q.x, y: q.y, vx: (Math.random() - .5) * .12, vy: Math.random() * .1, g: .006, life: 22, size: .12, col: i % 3 ? col : '#ffffff' });
        sndAt('glass1', q.x, -q.y, { vol: .6 });
        if (q.team === 'g') return;
        const hit = function (tgt, p) { if (Math.hypot(p.x - q.x, (-p.y + 1) - q.y) > 2.4) return; if (q.e === 'instantdamage') fxPl(tgt, 'instantdamage', 1, 1); else fxPl(tgt, q.e, q.e === 'poison' ? 22 : q.e === 'slowness' ? 30 : 30, 1); };
        hit(PLAYER_ID, { x: W().worldX, y: W().worldY });
        if (window.mbwMpPlay && window.mbwMpPlay.remotes) for (const k in window.mbwMpPlay.remotes) { const p = plPos(RP + k); if (p) hit(RP + k, p); }
    }
    function tickProj() {
        for (let i = PROJ.length - 1; i >= 0; i--) {
            const q = PROJ[i]; q.age++; q.vy -= q.g; q.x += q.vx; q.y += q.vy;
            if (q.age > 6 * FPS) { PROJ.splice(i, 1); continue; }
            const box = { l: q.x - .25, r: q.x + .25, t: -q.y - .25, b: -q.y + .25 };
            let done = false;
            if (q.team !== 'g') {
                const tryHit = function (tgt) { const b = plBounds(tgt); if (!done && b && intersects(box, b)) { done = true; if (q.kind === 'potion') splash(q); else hitPl(tgt, q.kind === 'trident' ? 8 : 4, label(q.who || 'drowned')); } };
                if (W().gamemode != 1 && W().gamemode != 3) tryHit(PLAYER_ID);
                if (window.mbwMpPlay && window.mbwMpPlay.remotes) for (const k in window.mbwMpPlay.remotes) tryHit(RP + k);
            }
            if (!done && solidAt(Math.floor(q.x), Math.floor(q.y))) { done = true; if (q.kind === 'potion') splash(q); else if (q.kind === 'trident' && q.team !== 'g' && Math.random() < .25) addDrop('st', q.x, -q.y, 1, 0, {}); }
            if (done) PROJ.splice(i, 1);
        }
    }

    // ---------------------------------------------------------------- 🧠 cada paso de cada mob (lo decide quien lleva la partida)
    function hook(id, c, a, d) {
        if (!on()) return;
        if (c.type === 'creeper') { creeperFear(id, c, d); return; }
        const k = kindOf(c); if (!k) return;
        make(c, k);
        if (k === 'drowned') { c.air = 11; c.airTimer = 60; }            // (no se ahoga)
        if (mpFollow()) return;
        const M = d.mc || (d.mc = { cd: FPS, swing: 0, hp: Number(c.health) });
        if (M.cd > 0) M.cd--; if (M.swing > 0) M.swing--;
        const hurtBy = Number(c.health) < M.hp ? c.lastDamageID : null; M.hp = Number(c.health);
        if (S.tick % FPS === (d.salt | 0) % FPS) { if (k === 'jockey' || k === 'drowned') sunBurns(c, d); }
        const tgt = targetPl(c), tp = tgt ? plPos(tgt) : null;
        const dx = tp ? tp.x - c.x : 0, adx = Math.abs(dx), dir = dx > 0 ? 1 : -1;
        const me = { x: c.x, y: -c.y + 1.2 };
        if (k === 'witch') {
            if (M.drink > 0) {                                           // 🧪 tomándose una poción: quieta
                M.drink--; d.following = false; d.keys.left = d.keys.right = false; M.swing = 4;
                if (M.drink === 0) {
                    if (M.what === 'heal') c.health = Math.min(KINDS.witch.hp, Number(c.health) + 4);
                    if (M.what === 'fire') { M.fireImm = S.tick + 30 * FPS; d.onFire = 0; }
                    sndAt('drink', c.x, c.y, { vol: .5 });
                }
                return;
            }
            if (M.fireImm > S.tick) d.onFire = 0;
            if (d.onFire > 0 && !(M.fireImm > S.tick)) { M.drink = Math.round(1.6 * FPS); M.what = 'fire'; return; }
            if (Number(c.health) < KINDS.witch.hp - 6 && Math.random() < .01) { M.drink = Math.round(1.6 * FPS); M.what = 'heal'; return; }
            if (!tp) return;
            const D2 = dist(tp, c);
            d.following = true; d.followPoint.x = tp.x - dir * 5; d.followPoint.y = tp.y; d.followMax = 20; d.followMin = .5;   // (se queda a unos 5 bloques)
            c.attackCooldown = 999; c.direction = dir > 0 ? 1 : 0;
            if (M.cd <= 0 && D2 < 10) {
                const w = W(), local = tgt === PLAYER_ID;
                const slowed = local ? effLv('slowness') > 0 : false, pois = local ? effLv('poison') > 0 : false, weak = local ? effLv('weakness') > 0 : false, hp = local ? Number(w.health) : 20;
                const e = D2 >= 8 && !slowed ? 'slowness' : hp >= 8 && !pois ? 'poison' : D2 <= 3 && !weak && Math.random() < .25 ? 'weakness' : 'instantdamage';
                throwAt('potion', me, { x: tp.x, y: -tp.y + 1 }, 'e', id, { e: e });
                M.cd = 3 * FPS; M.swing = 10;
            }
            return;
        }
        if (k === 'jockey') {                                            // 🐔 la gallina aletea: cae despacio
            if (c.falling && Number(c.speedY) < -migSpeed(3)) c.speedY = -migSpeed(3);
            return;
        }
        if (k === 'drowned') {
            const wet = inWater(c);
            if (wet) {                                                   // 🌊 nada hacia su objetivo (sube y baja)
                const ty = tp ? -tp.y : -c.y;
                c.speedY = Math.max(-migSpeed(4), Math.min(migSpeed(4), (ty - (-c.y)) * migSpeed(3)));
                if (tp) { c.speedX = (Number(c.speedX) || 0) * .8 + dir * 1.2; c.direction = dir > 0 ? 1 : 0; }
            }
            if (c.mbweMC.tr && tp && M.cd <= 0 && adx > 3.5 && adx < 14 && Math.abs(dx) > 0) {   // 🔱 avienta el tridente
                throwAt('trident', me, { x: tp.x, y: -tp.y + 1 }, 'e', id, { who: 'drowned' });
                M.cd = 3 * FPS; M.swing = 10;
            }
            return;
        }
        if (k === 'piglin') {
            if (M.barter > 0) {                                          // 🪙 revisando el oro
                d.following = false; d.keys.left = d.keys.right = false; c.aggro = 'passive'; c.target = null;
                if (Date.now() >= M.barter) { M.barter = 0; barterLoot(c); }
                return;
            }
            if (hurtBy && isPl(hurtBy)) M.angry = { who: hurtBy, until: Date.now() + 25000 };
            if (S.tick % 10 === 0) {                                     // (¿alguien sin oro cerca? → hostil)
                let mad = M.angry && M.angry.until > Date.now();
                if (!mad) { const P0 = nearestPl(c, 12); mad = !!(P0 && !wearsGold(P0)); }
                c.aggro = mad ? 'hostile' : 'passive';
                if (!mad) c.target = null;
            }
            if (c.mbweMC.w === 'bow' && tp) {                            // 🏹 con ballesta: de lejos
                d.following = true; d.followPoint.x = tp.x - dir * 6; d.followPoint.y = tp.y; d.followMax = 20; d.followMin = .5;
                c.attackCooldown = 999; c.direction = dir > 0 ? 1 : 0;
                if (M.cd <= 0 && adx > 2.5 && adx < 14) { throwAt('arrow', me, { x: tp.x, y: -tp.y + 1.1 }, 'e', id, { who: 'piglin' }); M.cd = Math.round(2 * FPS); M.swing = 8; }
            } else if (tp && adx < 1.6) M.swing = Math.max(M.swing, c.attackCooldown > 20 ? 8 : 0);
            return;
        }
        if (k === 'silverfish') {
            if (hurtBy && isPl(hurtBy) && !(c.dead > 0)) callFriends(c);  // 🐛 llama a sus amigos escondidos
            if (c.attackCooldown > 12 && c.attackCooldown < 26) c.attackCooldown = 12;   // (muerde rapidito)
            if (!tp && !M.hide && Math.random() < .006) {                 // (sin nadie cerca: se mete en la piedra)
                const x = Math.floor(c.x), y = Math.floor(-c.y + .3);
                for (const dx2 of [1, -1]) { const t0 = fg(x + dx2, y); if (t0 === 'r' || t0 === 'cs' || t0 === 'stbr') { hideIn(id, c, x + dx2, y); return 'gone'; } }
            }
            return;
        }
        if (k === 'cat') return catThink(id, c, d, M);
        if (k === 'ocelot') return ocelotThink(id, c, d, M);
    }
    function nearestPl(c, r) {
        let best = null, bd2 = r;
        const L = [PLAYER_ID]; if (window.mbwMpPlay && window.mbwMpPlay.remotes) for (const k in window.mbwMpPlay.remotes) L.push(RP + k);
        L.forEach(function (t) { const p = plPos(t); if (!p) return; if (t === PLAYER_ID) { const w = W(); if (w.gamemode == 1 || w.gamemode == 3 || w.dead > 0) return; } const dd = dist(p, c); if (dd < bd2) { bd2 = dd; best = t; } });
        return best;
    }
    function wearsGold(t) {                                             // (¿trae puesta una pieza de oro?)
        if (t === PLAYER_ID) return (W().armors || []).some(function (q) { return q && /^Gold/.test(String(q[0] || '')); });
        const r = window.mbwMpPlay && window.mbwMpPlay.remotes && window.mbwMpPlay.remotes[t.slice(RP.length)];
        return !!(r && Array.isArray(r.ar) && r.ar.some(function (q) { return q && /^Gold/.test(String(q[0] || '')); }));
    }
    // 🪙 el trueque (como Minecraft): lo que puede dar por un lingote de oro [objeto, mínimo, máximo, peso]
    const BARTER = [['ep', 2, 4, 10], ['fiber', 3, 9, 20], ['ob', 1, 1, 40], ['leather', 2, 4, 40], ['ssd', 2, 8, 40], ['nbr', 2, 8, 40], ['gv', 8, 16, 40], ['ironn', 10, 36, 10], ['potion', 1, 1, 8]];
    function barterLoot(c) {
        let t = 0; BARTER.forEach(function (q) { t += q[3]; });
        let r = Math.random() * t, pick = BARTER[0];
        for (let i = 0; i < BARTER.length; i++) { r -= BARTER[i][3]; if (r <= 0) { pick = BARTER[i]; break; } }
        const n = pick[1] + (Math.random() * (pick[2] - pick[1] + 1) | 0);
        addDrop(pick[0], c.x + (c.direction === 1 ? .6 : -.6), c.y - 1, n, 0, pick[0] === 'potion' ? { type: 'fireresistance' } : {});
        sndAt('pop', c.x, c.y, { vary: .3 });
    }
    // 🐛 esconderse en la piedra / salir de ella (la piedra infestada: mbweMcmInf en el mundo)
    function infTable() { const w = W(); if (!w.mbweMcmInf || typeof w.mbweMcmInf !== 'object') w.mbweMcmInf = {}; return w.mbweMcmInf; }
    const ikey = (x, y) => (mbwom.currentScene || 1) + ':' + x + ',' + y;
    function hideIn(id, c, x, y) {
        infTable()[ikey(x, y)] = 1;
        for (let i = 0; i < 6; i++) addPart({ x: x + Math.random(), y: y + Math.random(), vx: (Math.random() - .5) * .04, vy: .02, life: 14, size: .1, col: '#8a8a8a' });
        delete mbwom.mobs[id]; S.tmp.delete(id);
        if (S.mp && window.mbwMpPlay && window.mbwMpPlay.mobGone) window.mbwMpPlay.mobGone(id);
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    function popOut(x, y) {
        const id = spawnMob('spawnskin', x + .5, -y, { skin: Number(KINDS.silverfish.skin), aggro: 'hostile', mbweMC: { t: 'silverfish' } });
        const m = mbwom.mobs[id]; if (m) { make(m, 'silverfish'); tmpOf(id).mc = { cd: FPS, swing: 0, hp: m.health, emerge: 20 }; }
        return id;
    }
    function callFriends(c) {
        const T = infTable(), sc = mbwom.currentScene || 1; let n = 0;
        Object.keys(T).forEach(function (k) {
            if (n >= 4) return;
            const m = /^(\d+):(-?\d+),(-?\d+)$/.exec(k); if (!m || Number(m[1]) !== sc) return;
            const x = Number(m[2]), y = Number(m[3]);
            if (Math.abs(x + .5 - c.x) > 10 || Math.abs(y - (-c.y)) > 6) return;
            delete T[k];
            if (fg(x, y) !== 'air') setBlock(x, y, null);
            popOut(x, y); n++;
        });
    }
    function mined(x, y, t) {                                           // (play-mode.js mineBlock) ¿había un silverfish adentro?
        if (!on() || mpFollow()) return;
        const T = infTable(), k = ikey(x, y);
        if (T[k]) { delete T[k]; popOut(x, y); return; }
        const w = W();
        if (t === 'r' && y < 50 && (mbwom.currentScene || 1) === 1 && w.gamemode != 1 && Math.random() < .004) popOut(x, y);   // (muy abajo: a veces había uno)
    }
    // 🐈 gatos
    function ownerPos(uid) {
        if (uid === myUid()) return plPos(PLAYER_ID);
        const R = window.mbwMpPlay && window.mbwMpPlay.remotes; if (!R) return null;
        for (const k in R) if (R[k] && R[k].uid === uid) return plPos(RP + k);
        return null;
    }
    function catThink(id, c, d, M) {
        const C = c.mbweMC;
        if (C.own) {
            if (C.sit) { d.following = false; d.keys.left = d.keys.right = false; return; }
            const p = ownerPos(C.own);
            if (p) {
                const dd = dist(p, c);
                if (dd > 16) { c.x = p.x + (Math.random() - .5) * 2; c.y = p.y; c.speedX = c.speedY = 0; return; }   // (muy lejos: aparece junto a ti)
                if (dd > 3.5) { d.following = true; d.followPoint.x = p.x; d.followPoint.y = p.y; d.followMax = 30; d.followMin = 1.5; }
                else d.following = false;
            }
        }
        if (C.love > Date.now()) {                                      // 💕 buscando otro gato enamorado
            for (const k in mbwom.mobs) {
                const q = mbwom.mobs[k]; if (k === id || kindOf(q) !== 'cat' || !(q.mbweMC.love > Date.now()) || Math.abs(q.x - c.x) > 8) continue;
                C.love = 0; q.mbweMC.love = 0;
                const kid = spawnMob('spawnskin', (c.x + q.x) / 2, c.y, { skin: Number(KINDS.cat.skin), aggro: 'passive', mbweMC: { t: 'cat', own: C.own || q.mbweMC.own } });
                if (mbwom.mobs[kid]) { make(mbwom.mobs[kid], 'cat'); mbwom.mobs[kid].babyTimer = 20 * 60 * FPS; }
                hearts(c.x, c.y); break;
            }
        }
    }
    function ocelotThink(id, c, d, M) {
        const C = c.mbweMC;
        // 🐔 caza gallinas
        if (!M.prey || !mbwom.mobs[M.prey] || mbwom.mobs[M.prey].dead > 0) {
            M.prey = null;
            if (S.tick % 20 === 0) for (const k in mbwom.mobs) { const q = mbwom.mobs[k]; if (q && q.type === 'chicken' && !(q.dead > 0) && Math.abs(q.x - c.x) < 8 && Math.abs(q.y - c.y) < 3) { M.prey = k; break; } }
        }
        if (M.prey) {
            const q = mbwom.mobs[M.prey];
            d.following = true; d.followPoint.x = q.x; d.followPoint.y = q.y; d.followMax = 20; d.followMin = .2;
            if (M.cd <= 0 && intersects(mobBounds(id), mobBounds(M.prey))) { hurtMob(M.prey, 3, 'attack', id); M.cd = FPS; }
            return;
        }
        // 🏃 tímido: si alguien se acerca corriendo, huye (a menos que le tenga confianza)
        if (C.trust) return;
        const P0 = nearestPl(c, 6); if (!P0) return;
        const p = plPos(P0), moving = P0 === PLAYER_ID ? Math.abs(Number(W().xSpeed) || 0) > 1.2 && !(S.p && S.p.sneaking) : true;
        if (moving) { const away = c.x > p.x ? 1 : -1; d.following = true; d.followPoint.x = c.x + away * 10; d.followPoint.y = c.y; d.followMax = 30; d.followMin = .2; d.isFrightened = true; }
    }
    // 💥 los creepers les tienen miedo a gatos y ocelotes
    function creeperFear(id, c, d) {
        if (mpFollow()) return;
        for (const k in mbwom.mobs) {
            const q = mbwom.mobs[k], kk = kindOf(q); if (kk !== 'cat' && kk !== 'ocelot' || q.dead > 0) continue;
            if (Math.abs(q.x - c.x) > 6 || Math.abs(q.y - c.y) > 3) continue;
            c.fuse = 0; const away = c.x > q.x ? 1 : -1;
            d.following = true; d.followPoint.x = c.x + away * 10; d.followPoint.y = c.y; d.followMax = 30; d.followMin = .2; d.isFrightened = true;
            return;
        }
    }
    function hearts(x, y) { for (let i = 0; i < 6; i++) addPart({ x: x + (Math.random() - .5), y: -y + 1 + Math.random() * .6, vy: .03, life: 30, size: .14, col: '#ff4d6d' }); }
    function smoke(x, y) { for (let i = 0; i < 6; i++) addPart({ x: x + (Math.random() - .5), y: -y + .8 + Math.random() * .5, vy: .02, life: 24, size: .14, col: 'rgba(90,90,90,.85)' }); }

    // ---------------------------------------------------------------- clic derecho sobre uno de ellos (domar, sentar, trueque)
    function use(mid, m, item) {
        const k = kindOf(m); if (!k || !on()) return false;
        const fish = item === 'fi' || item === 'salmon';
        if (k === 'piglin' && item === 'gi') { useApply(mid, item, myUid(), !!(S.p && S.p.sneaking), Math.abs(Number(W().xSpeed) || 0)); if (W().gamemode != 1) reduceSelected(1); return true; }
        if ((k === 'cat' || k === 'ocelot') && fish) { useApply(mid, item, myUid(), !!(S.p && S.p.sneaking), Math.abs(Number(W().xSpeed) || 0)); if (W().gamemode != 1) reduceSelected(1); return true; }
        if (k === 'cat' && m.mbweMC.own === myUid()) { useApply(mid, '', myUid(), false, 0); return true; }   // (sentarse / pararse)
        return false;
    }
    function useApply(mid, item, uid, sneak, speed) {
        if (mpFollow()) { send({ k: 'use', id: mid, it: item, uid: uid, sn: sneak ? 1 : 0, sp: speed }); return; }
        const m = mbwom.mobs[mid], k = kindOf(m); if (!k) return;
        const C = m.mbweMC, d = tmpOf(mid), M = d.mc || (d.mc = { cd: 0, swing: 0, hp: Number(m.health) });
        if (k === 'piglin' && item === 'gi') { if (!(M.angry && M.angry.until > Date.now())) { M.barter = Date.now() + 6000; C.hold = 1; setTimeout(function () { C.hold = 0; }, 6000); sndAt('pop', m.x, m.y); } return; }
        if (k === 'cat' && (item === 'fi' || item === 'salmon')) {
            if (!C.own) { if (Math.random() < 1 / 3) { C.own = uid; C.sit = 0; hearts(m.x, m.y); } else smoke(m.x, m.y); return; }
            if (Number(m.health) < KINDS.cat.hp) { m.health = Math.min(KINDS.cat.hp, Number(m.health) + 2); hearts(m.x, m.y); return; }
            C.love = Date.now() + 30000; hearts(m.x, m.y); return;
        }
        if (k === 'cat' && !item && C.own === uid) { C.sit = C.sit ? 0 : 1; return; }
        if (k === 'ocelot' && (item === 'fi' || item === 'salmon')) {
            if (C.trust) { if (Number(m.health) < KINDS.ocelot.hp) m.health = Math.min(KINDS.ocelot.hp, Number(m.health) + 2); hearts(m.x, m.y); return; }   // (🐟 si ya confía en ti, el pescado lo cura)
            if ((sneak || speed < .6) && Math.random() < 1 / 3) { C.trust = 1; hearts(m.x, m.y); } else smoke(m.x, m.y);
        }
    }
    // 🎁 al despertar: los gatos domesticados cerca te traen un regalo
    let wasSleep = false;
    function gifts() {
        const sl = !!S.sleep;
        if (wasSleep && !sl && !mpFollow()) {
            const w = W(), uid = myUid();
            for (const k in mbwom.mobs) {
                const m = mbwom.mobs[k]; if (kindOf(m) !== 'cat' || m.mbweMC.own !== uid || m.mbweMC.sit || Math.abs(m.x - w.worldX) > 16) continue;
                if (Math.random() < .7) { const G = ['fiber', 'rleather', 'feather', 'rf', 'chicken'][Math.random() * 5 | 0]; addDrop(G, w.worldX + (Math.random() - .5), w.worldY - .5, 1, 0, {}); hearts(m.x, m.y); }
            }
        }
        wasSleep = sl;
    }
    // ☠ al morir
    const LOOT = { witch: [['potion', 0, 2], ['yellowdust', 0, 2], ['gp', 0, 2], ['rsd', 0, 2], ['se', 0, 2], ['sugar', 0, 2], ['st', 0, 2]], jockey: [['rf', 0, 2], ['feather', 0, 2]], drowned: [['rf', 0, 2]], silverfish: [], cat: [['fiber', 0, 2]], ocelot: [], piglin: [] };
    function died(id, m) {
        const k = kindOf(m); if (!k) return;
        (LOOT[k] || []).forEach(function (q) { if (k === 'witch' && Math.random() > .4) return; const n = q[1] + (Math.random() * (q[2] - q[1] + 1) | 0); if (n > 0) addDrop(q[0], m.x, m.y - .5, n, 0, {}); });
        if (k === 'drowned' && m.mbweMC.tr && Math.random() < .25) addDrop('st', m.x, m.y - .5, 1, 0, {});
        if (k === 'piglin' && Math.random() < .085) addDrop(m.mbweMC.w === 'bow' ? 'bow' : 'GoldSword', m.x, m.y - .5, 1, 0, {});
        if (k === 'jockey') spawnMob('chicken', m.x, m.y, {});         // 🐔 queda la gallina
    }
    // 🌙 los que salen solos (cada segundo, play-mode.js tickNight): [tipo, peso] y, aparte, los drowned en el agua, los gatos de
    //    las aldeas y los ocelotes cerca de los árboles
    function night(sc) {
        if (!on()) return null;
        gifts();
        try { extraSpawns(sc); } catch (e) { /* nada */ }
        if (sc === 1) return [['mcm:witch', 4], ['mcm:jockey', 2]];
        if (sc === 2) return [['mcm:piglin', 45]];
        return null;
    }
    function spawnKind(k, x, y, extra) {
        const T = KINDS[k];
        const id = spawnMob('spawnskin', x, y, Object.assign({ skin: Number(T.skin), aggro: T.aggro, mbweMC: { t: k } }, extra || {}));
        const m = mbwom.mobs[id]; if (m) make(m, k);
        return m ? id : null;
    }
    function spawnNat(k, x, y) { return KINDS[k] ? spawnKind(k, x, y, { mbweSp: 1, mbweNt: 1 }) : null; }
    function countNear(k, x, y, r) { let n = 0; for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (kindOf(m) === k && Math.abs(m.x - x) < r && Math.abs(m.y - y) < r) n++; } return n; }
    function extraSpawns(sc) {
        if (sc !== 1 || mpFollow()) return;
        const w = W(), px = w.worldX, py = -w.worldY, night0 = (Number(w.tim) || 0) >= 50;
        // 🌊 drowned: de noche, en el agua (de 2 o más de hondo), fuera de la pantalla
        if (night0 && w.difficulty !== 'peaceful' && Math.random() < .25 && countNear('drowned', px, -py, 48) < 4) {
            const x = Math.floor(px + (Math.random() < .5 ? -1 : 1) * (18 + Math.random() * 16));
            for (let y = Math.floor(py) + 10; y > Math.floor(py) - 20; y--) { if (fg(x, y) === 'wr' && fg(x, y - 1) === 'wr' && fg(x, y + 1) === 'wr') { spawnNat('drowned', x + .5, -(y - 1)); break; } }
        }
        // 🐈 gatos callejeros en las aldeas (4 o más aldeanos cerca y ningún gato)
        if (Math.random() < .03) {
            const V = []; for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (isVill(m) && Math.abs(m.x - px) < 48) V.push(m); }
            if (V.length >= 4) { const v = V[Math.random() * V.length | 0]; if (countNear('cat', v.x, v.y, 32) < 1) spawnKind('cat', v.x + (Math.random() - .5) * 6, v.y, { mbweSp: 2 }); }
        }
        // 🐆 ocelotes: de día, en el pasto con árboles cerca (pocas veces)
        if (!night0 && Math.random() < .01 && countNear('ocelot', px, -py, 64) < 2) {
            const x = Math.floor(px + (Math.random() < .5 ? -1 : 1) * (20 + Math.random() * 14)), top = colTop(x);
            let leaves = false; for (let dx = -3; dx <= 3 && !leaves; dx++) for (let dy = 1; dy <= 6; dy++) { const t = fg(x + dx, top + dy); if (typeof t === 'string' && t.slice(0, 2) === 'lv') { leaves = true; break; } }
            if (leaves && fg(x, top - 1) === 'dtg' && !solidAt(x, top) && !solidAt(x, top + 1)) spawnKind('ocelot', x + .5, -top, { mbweSp: 2 });
        }
    }

    // ---------------------------------------------------------------- 🎨 dibujarlos (su skin, con los cuadros del jugador)
    function sheetOf(k) { const sk = skinSheet(KINDS[k].skin); return sk && (sk.naturalWidth || sk.width) ? sk : null; }
    function poseOf(k, m, d) {
        const M = d.mc || {}, C = m.mbweMC || {};
        if (m.dead > 0 || (d.hurt > 0 && S.tick % 6 < 3)) return FR.hurt[0];
        if (k === 'silverfish' && M.emerge > 0) { M.emerge--; return FR.sneak[M.emerge % 2]; }
        if (k === 'cat' && C.sit) return FR.sit[0];
        if ((M.swing | 0) > 0 || (M.drink | 0) > 0 || M.barter > 0) return FR.mine[Math.floor((S.tick / 3)) % FR.mine.length];
        if (m.falling && Math.abs(Number(m.speedY) || 0) > .02) return FR.jump[0];
        const last = d.mcAnimX === undefined ? m.x : d.mcAnimX; d.mcAnimX = m.x;
        d.mcWalk = (d.mcWalk || 0) + Math.abs(m.x - last);
        if (Math.abs(m.x - last) > .002) return FR.walk[Math.floor(d.mcWalk / .3) % FR.walk.length];
        return FR.idle[0];
    }
    function held(k, m, d) {
        const M = d.mc || {}, C = m.mbweMC || {};
        if (k === 'witch' && (M.drink | 0) > 0) return 'potion';
        if (k === 'piglin') return M.barter > 0 || C.hold ? 'gi' : C.w === 'bow' ? 'bow' : 'GoldSword';
        return null;
    }
    function drawAll(c2) {
        const ts = tileSize, pw = ts * 16 / 11, ph = ts * 2;
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id], k = kindOf(m); if (!k) continue;
            const sx = (Number(m.x) - camera.x) * ts, sy = canvas.height - (-Number(m.y) - camera.y) * ts;
            if (sx < -ts * 3 || sx > canvas.width + ts * 3 || sy < -ts * 2 || sy > canvas.height + ts * 4) continue;
            const sh = sheetOf(k); if (!sh) continue;
            const d = tmpOf(id), f = poseOf(k, m, d), nf = Math.max(1, Math.floor((sh.naturalWidth || sh.width) / 16));
            const sc = m.babyTimer > 0 ? .6 : 1;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(Math.round(sx), Math.round(sy));
            if (m.dead > 0) c2.globalAlpha = Math.max(0, 1 - m.dead / 40);
            if (m.direction === 1) c2.scale(-1, 1);
            c2.scale(sc, sc);
            const fr = window.mbwPlay.frameOf ? window.mbwPlay.frameOf(sh, f < nf ? f : 0) : sh;
            c2.drawImage(fr, 0, 0, 16, 22, -pw / 2, -ph, pw, ph);
            const h = held(k, m, d);
            if (h && window.mbwPlay.drawHeld) { try { window.mbwPlay.drawHeld(c2, h, f, pw, ph); } catch (e) { /* nada */ } }
            if (k === 'drowned' && m.mbweMC && m.mbweMC.tr) drawTrident(c2, pw, ph);
            c2.restore();
            if (k === 'cat' && m.mbweMC && m.mbweMC.own) { c2.save(); c2.fillStyle = '#d23a3a'; c2.fillRect(Math.round(sx - ts * .12), Math.round(sy - ts * .55), Math.round(ts * .24), Math.max(2, Math.round(ts * .07))); c2.restore(); }   // (🔴 collar)
        }
        drawProj(c2);
    }
    function drawTrident(c2, pw, ph) {                                  // 🔱 (Mine Blocks no tiene tridente: dibujado)
        const u = pw / 16; c2.save(); c2.translate(-pw * .32, -ph * .42); c2.rotate(-.25);
        c2.fillStyle = '#3fb6a8'; c2.fillRect(-u * .5, -u * 9, u, u * 14);
        c2.fillRect(-u * 2.5, -u * 9, u * 5, u); c2.fillRect(-u * 2.5, -u * 11, u, u * 2); c2.fillRect(u * 1.5, -u * 11, u, u * 2); c2.fillRect(-u * .5, -u * 12, u, u * 3);
        c2.restore();
    }
    function drawProj(c2) {
        PROJ.forEach(function (q) {
            const px = (q.x - camera.x) * tileSize, py = canvas.height - (q.y - camera.y) * tileSize, u = tileSize / 16;
            c2.save(); c2.translate(Math.round(px), Math.round(py)); c2.imageSmoothingEnabled = false;
            if (q.kind === 'potion') {
                c2.rotate(q.age * .3);
                c2.fillStyle = '#dfe8ff'; c2.fillRect(-u * 1.5, -u * 4, u * 3, u * 2);        // (el cuello de la botella)
                c2.fillStyle = POT_COL[q.e] || '#8f5fd0'; c2.fillRect(-u * 3, -u * 2, u * 6, u * 5);
                c2.fillStyle = 'rgba(255,255,255,.6)'; c2.fillRect(-u * 2, -u, u, u * 2);
            } else {
                c2.rotate(Math.atan2(-q.vy, q.vx));
                if (q.kind === 'trident') { c2.fillStyle = '#3fb6a8'; c2.fillRect(-u * 9, -u * .5, u * 14, u); c2.fillRect(u * 4, -u * 2.5, u, u * 5); c2.fillRect(u * 4, -u * 2.5, u * 3, u); c2.fillRect(u * 4, u * 1.5, u * 3, u); c2.fillRect(u * 5, -u * .5, u * 3, u); }
                else { c2.fillStyle = '#6b4a2b'; c2.fillRect(-u * 6, -u * .5, u * 11, u); c2.fillStyle = '#cfcfcf'; c2.fillRect(u * 5, -u, u * 2, u * 2); c2.fillStyle = '#eee'; c2.fillRect(-u * 7, -u * 1.5, u * 2, u * 3); }
            }
            c2.restore();
        });
    }
    // (main.js: jugando no se dibujan como mobs normales; los dibuja este mod)
    (function () { const prev = window.mbwNpcHide; window.mbwNpcHide = function (m) { return !!(window.mbwPlaying && isMC(m)) || (typeof prev === 'function' && prev(m)); }; })();
    function wrapExtras() {
        const X = window.mbwExtras; if (!X || typeof X.afterMobs !== 'function' || X.__wMcm) return;   // (la marca va en mbwExtras: si otro mod envuelve encima, no se vuelve a envolver sin fin)
        const o = X.afterMobs;
        const nw = function () { const r = o.apply(this, arguments); if (S.playing) { try { drawAll(window.ctx || ctx); } catch (e) { /* nada */ } } return r; };
        nw.__mcm = true; X.__wMcm = true; X.afterMobs = nw;
    }
    setInterval(function () { if (!(window.mbwExtras && window.mbwExtras.__wMcm)) wrapExtras(); if (!S.playing) PROJ.length = 0; }, 500);
    // (cada paso: las pociones y tridentes que van volando) — se cuelga del paso de cada mob del primer mob; si no hay mobs, no hay nada volando
    let lastProjTick = -1;
    function projStep() { if (S.tick !== lastProjTick) { lastProjTick = S.tick; tickProj(); } }
    // (editor) su nombre arriba
    (function () { const ol = window.mbwMobLabel; window.mbwMobLabel = function (m) { const k = m && m.type === 'spawnskin' && m.mbweMC && KINDS[m.mbweMC.t] ? m.mbweMC.t : null; if (k && !window.mbwPlaying) return label(k).toUpperCase(); return typeof ol === 'function' ? ol(m) : null; }; })();

    // 🎮 multijugador
    function net(d) {
        if (d.k === 'proj') { PROJ.push({ kind: d.kind, x: Number(d.x), y: Number(d.y), vx: Number(d.vx), vy: Number(d.vy), g: Number(d.g) || .004, team: 'g', e: d.e, age: 0 }); return; }
        if (d.k === 'fx') { if (d.a && d.a === myPeer()) { addEffect(String(d.e), Number(d.d) || 10, Number(d.lv) || 1); if (hud) hud.dirty = true; } return; }
        if (d.k === 'use' && !mpFollow()) useApply(d.id, String(d.it || ''), String(d.uid || ''), !!d.sn, Number(d.sp) || 0);
    }

    window.mbwMcm = {
        worldOn: worldOn, on: on, kinds: KINDS, kindOf: kindOf, net: net, spawn: spawnKind, proj: function () { return PROJ; }, inf: infTable, use: useApply,
        browserItems: function (dim) { return Object.keys(KINDS).filter(function (k) { return KINDS[k].dim === dim; }).map(function (k) { return { vill: 'mcm_' + k, name: label(k), skin: KINDS[k].skin, hp: KINDS[k].hp }; }); }
    };
    K.def({
        mcmHook: function (id, c, a, d) { if (on()) projStep(); return hook(id, c, a, d); }, mcmUse: use, mcmMined: mined, mcmDied: died, mcmNight: night, mcmSpawnNat: spawnNat
    });
})();
