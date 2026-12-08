// =====================================================================
// ▶️ MODO JUGAR — probar el mapa dentro del editor
// =====================================================================
// Qué hace:
//   • El botón ▶ Play (barra de arriba) toma una FOTO completa del mundo (bloques, mobs, Player, cofres, hornos...)
//     y deja jugar el mapa con el Player del mundo: su posición, su inventario y su vida.
//   • Al salir (botón ■ Stop o Esc) la foto se vuelve a poner TAL CUAL: los bloques, los mobs y el Player regresan a
//     donde estaban antes de jugar. Nada de lo que pasa jugando se guarda ni entra al historial (Ctrl+Z).
//   • Mientras se juega, guardar / descargar / autoguardar usan la foto (el mundo de antes de jugar), nunca el mundo jugado.
//
// De dónde salen las reglas: del código decompilado de Mine Blocks 2.0.0 (Game.js, World.js, entities/Entity_Mob.js,
// entities/Entity_FallingBlock.js, blocks/Block_Sand.js). Las tablas de bloques y mobs están en scripts/play-data.js.
//   - Player: Game.doPlayerLogic (caminar, correr con doble toque, saltar, agacharse, escaleras, losas, agua, telarañas,
//     hielo, arena de almas, escalar escaleras de mano / cuerdas, caer y daño por caída, ahogarse, asfixia, lava, ácido,
//     cactus, magma, vacío), Game.collision (choques), Game.ouch (daño y armadura), Game.inGame1 (morir y reaparecer),
//     Game.onCertainInterval (hambre y curarse solo).
//   - Picar / poner: Game.mineAndPlaceCode + startMiningBlock (tiempo de picado por herramienta, qué suelta cada bloque).
//   - Mobs: Entity_Mob.run + mobCalculateTarget + mobAttack + hurtMob (caminar al azar, perseguir, saltar, no tirarse por
//     barrancos, nadar, daño, empujón al pegarles, creeper que explota, esqueleto que dispara flechas).
//   - Arena y grava que caen, TNT (con mechero), explosiones (Game.explode).
//   - Agua, lava y ácido que corren (blocks/Block_Water.js, Block_Lava.js, Block_Acid.js), cubetas, plantas que se rompen sin
//     soporte (placeOn / Block_Cactus), hornos que funden (Game.onCertainInterval → toSmelt), experiencia (dropXP / experience),
//     lo que suelta cada mob (Entity_Mob.killMob) y a quién persigue (mobCalculateTarget: comida en la mano, lobo, gólem, enderman).
//   - Día y noche, camas, cultivos, harina de hueso, mechero (fuego y portal), soporte de pociones, criar animales (crías),
//     ordeñar, balsas y vagonetas: ver el bloque "🌙 DÍA Y NOCHE" más abajo.
// APROXIMADO / NO INCLUIDO (se dice para no engañar): la lava no prende fuego; la pesca, cómo se extiende el fuego y cómo se
// mueven la balsa y la vagoneta no vienen en el código decompilado (son aproximados). Mine Blocks no tiene tocadiscos (jukebox).
// Cómo se mueven las bolitas de experiencia no viene en el código decompilado: es aproximado. Los mobs que vuelan o nadan
// (murciélago, ghast, calamar, blaze, ojo del Nether, dragón) usan una versión simple de su movimiento.
// El alcance de las manos (5 bloques) no aparece en el código decompilado: es un valor estimado.
// =====================================================================
(function () {
    'use strict';
    const D = window.MB_PLAY_DATA || { blocks: {}, mobs: {} };
    const FPS = 50;                                   // el juego corre a 50 pasos por segundo (Main.js: set_fps(50))
    const migAcc = (b, a) => b / 2 / (1 + Math.sqrt(a));
    const migDamp = (b) => Math.sqrt(b);
    const migSpeed = (b) => b / 2;
    const REACH = 5;                                  // (estimado)
    const PLAYER_ID = '__player__';
    const tr = (k, fb, p) => { try { const v = window.tmsg ? window.tmsg(k, fb, p) : fb; return v || fb; } catch (e) { return fb; } };
    const bd = (id, p) => { const o = D.blocks[id]; return o ? o[p] : undefined; };
    const modulus = (a, b) => { const r = a % b; return r < 0 ? r + b : r; };
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    // ------------------------------------------------------------------ estado
    const S = {
        playing: false, snapshot: null, scene: 1, old: null,
        p: null, keys: {}, dbl: {}, mouse: { x: 0, y: 0, left: false, right: false, inside: false, leftEdge: false, rightEdge: false },
        tmp: new Map(), drops: [], falling: [], arrows: [], shots: [], fballs: [], eyes: [], draw: null, sandCheck: new Map(), leafQ: new Map(), liqFresh: new Set(), orbs: [], xpT: 0,
        tick: 0, acc: 0, last: 0, raf: 0, mine: null, placeDelay: 0, useTimer: -1, msg: '', msgT: 0,
        sign: { text: '', a: 0, on: false }, iname: { key: null, text: '', t: 0 },
        touchMode: 'mine', fires: new Set(), ride: null, bob: null, sleep: null
    };
    window.mbwPlay = { isPlaying: () => S.playing, state: S };
    // un punto del mundo (y hacia arriba) -> punto de la pantalla (con la vista del juego estirada). Lo usan las pruebas.
    window.mbwPlay.toClient = function (wx, wy) {
        const cv = document.getElementById('canvas'), r = cv.getBoundingClientRect();
        let X = (wx - camera.x) * tileSize, Y = cv.height - (wy - camera.y) * tileSize;
        const A = window.mbwAspect;
        if (A && A.active && A.screen) { const sr = A.screen(), f = sr.f; X = sr.x + (X - f.x) * sr.w / f.w; Y = sr.y + (Y - f.y) * sr.h / f.h; }
        return { x: r.left + X * r.width / cv.width, y: r.top + Y * r.height / cv.height };
    };

    // ------------------------------------------------------------------ mundo
    const W = () => mbwom.world;
    function fg(x, y) {
        x = Math.floor(x); y = Math.floor(y);
        const sc = mbwom.scene;
        if (!sc || x < 0 || y < 0) return 'air';
        const col = sc[x];
        if (!col) return 'air';
        const v = col[y];
        return (v === null || v === undefined || v === '' || v === 0) ? 'air' : String(v);
    }
    const key = (x, y) => 'blockX' + x + 'Y' + y;
    const ach = (n) => { try { if (window.mbwAch) window.mbwAch.unlock(n); } catch (e) { /* nada */ } };   // 🏆 logro (scripts/play-ach.js)
    const nearMe = (x, y, r) => { const w = W(); return Math.hypot(x - w.worldX, y - w.worldY) <= (r || 8); };
    // 🔊 sonidos del juego (scripts/game-sfx.js). gx, gy = posición como la guarda el juego (y hacia abajo = negativo,
    // igual que worldY y los mobs): el volumen baja con la distancia al Player y suena del lado donde está.
    const SFX = () => window.mbSfx || null;
    function sndAt(name, gx, gy, o) {
        const X = SFX(); if (!X || !S.playing) return null;
        o = Object.assign({}, o || {});
        if (gx != null) { const w = W(); o.dx = gx - w.worldX; o.dy = gy - w.worldY; }
        return X.play(name, o);
    }
    function snd(name, o) { return sndAt(name, null, null, o); }
    function blockSnd(t, kind, bx, by, vol) { const X = SFX(); if (!X || !S.playing) return; const w = W(); X.block(t, kind, bx + .5 - w.worldX, -(by + .5) - w.worldY, vol); }
    function mobSnd(m, kind) { const X = SFX(); if (!X || !S.playing || !m) return; const w = W(); X.mob(m.type, kind, m.x - w.worldX, m.y - w.worldY, m.babyTimer > 0); }
    const st = (x, y) => (mbwom.states ? mbwom.states[key(x, y)] : undefined);
    // 🎮 multijugador: un cambio que no pasa por setBlockState (nota, nivel del agua...) se apunta para mandarlo a los demás
    const netMark = (x, y) => { const N = window.mbwMpPlay; if (S.mp && N && N.mark) N.mark(x, y); };
    // 🎮 invitado en una partida: lo que pasa SOLO en el mundo (agua que corre, hornos) lo hace el anfitrión y le llega por la red
    const mpGuest = () => !!(S.mp && window.mbwMpPlay && window.mbwMpPlay.role === 'guest');
    const mpHost = () => !!(S.mp && window.mbwMpPlay && window.mbwMpPlay.role === 'host');
    // 🌍 ¿yo muevo el mundo de esta dimensión? El que lleva la partida, en la suya; en una dimensión donde él NO está (el Nether,
    //    el End...), el jugador que esté ahí con el número de conexión más chico (scripts/mp-play.js: sceneLead). Antes, si el
    //    anfitrión no estaba en tu dimensión, ahí todo se quedaba congelado (mobs, agua, lava, fuego, redstone, objetos tirados).
    const mpLead = () => !!(S.mp && window.mbwMpPlay && window.mbwMpPlay.role === 'guest' && typeof window.mbwMpPlay.sceneLead === 'function' && window.mbwMpPlay.sceneLead());
    const mpFollow = () => mpGuest() && !mpLead();                   // (solo veo: lo mueve otro)
    const mpAuth = () => mpHost() || mpLead();                       // (lo muevo yo, y también por los demás jugadores de aquí)
    // 👑 Crystal (los admins de scripts/mp-saved.js): comandos sin restricciones, como el anfitrión
    // 🏠 el anfitrión de la SALA (comandos sin límite). Ojo: la partida la puede llevar otro jugador (el que empezó a jugar): eso es mpHost()
    const roomHost = () => !!(S.mp && typeof isHost !== 'undefined' && isHost && (typeof window.mbwIsBoss !== 'function' || window.mbwIsBoss()));   // (👑 servidor permanente: solo su creador)
    const isAdminMe = () => { try { return !!(window.mbwSavedServers && window.mbwSavedServers.isAdmin && window.mbwSavedServers.isAdmin()); } catch (e) { return false; } };
    const isAdminUid = (u) => { try { return !!(window.mbwSavedServers && window.mbwSavedServers.isAdminUid && window.mbwSavedServers.isAdminUid(u)); } catch (e) { return false; } };
    const myUidNet = () => { try { return localStorage.getItem('mbw_uid') || ''; } catch (e) { return ''; } };
    const mpSend = (d) => { if (!S.mp || typeof window.enviarMensajeEnRed !== 'function') return; if (!d.peerId && window.mbwMpPlay && window.mbwMpPlay.myId) d.peerId = window.mbwMpPlay.myId(); if (d.s == null && /^juego_(toma|pega|cria|mob_nuevo|domar)$/.test(d.tipo)) d.s = mbwom.currentScene || 1; window.enviarMensajeEnRed(d); };
    // 🎮 Etapa 2: los OTROS jugadores, para los mobs del anfitrión. Su id para los mobs es 'rp:' + su peerId.
    const RP = 'rp:';
    const isRemoteId = (id) => typeof id === 'string' && id.indexOf(RP) === 0;
    const isPl = (id) => id === PLAYER_ID || isRemoteId(id);
    function remoteOf(id) {
        const N = window.mbwMpPlay; if (!S.mp || !N || !N.remotes || !isRemoteId(id)) return null;
        const r = N.remotes[id.slice(RP.length)];
        if (!r || r.d || r.s !== (mbwom.currentScene || 1) || Date.now() - r.t > 3000 || r.gm == 3) return null;
        return r;
    }
    function plPos(id) { if (id === PLAYER_ID) { const w = W(); return { x: w.worldX, y: w.worldY }; } const r = remoteOf(id); return r ? { x: r.tx, y: r.ty } : null; }
    function plBounds(id) { const p = plPos(id); return p ? { l: p.x - .4, r: p.x + .4, t: p.y - 1.9, b: p.y } : null; }
    // el jugador (yo o uno de los otros) más cercano al que un mob hostil puede perseguir (no en creativo ni espectador)
    function nearestPl(m) {
        const w = W(); let best = null, bd2 = Infinity;
        if (w.gamemode != 1 && w.gamemode != 3 && !(w.dead > 0) && !effLv('invisibility')) { best = PLAYER_ID; bd2 = Math.pow(w.worldX - m.x, 2) + Math.pow(w.worldY - m.y, 2); }
        if (mpAuth()) { const R = window.mbwMpPlay.remotes; for (const k in R) { const r = remoteOf(RP + k); if (!r || r.gm == 1) continue; const dd = Math.pow(r.tx - m.x, 2) + Math.pow(r.ty - m.y, 2); if (dd < bd2) { bd2 = dd; best = RP + k; } } }
        return best;
    }
    // golpe a otro jugador (lo manda el anfitrión; el otro se lo quita de su vida)
    function hitRemote(id, amount, cause, nm) { if (!isRemoteId(id)) return; mpSend({ tipo: 'juego_golpe', a: id.slice(RP.length), dmg: amount, causa: cause, nm: nm || undefined }); }
    function setBlock(x, y, type, st1) {
        if (x < 0 || y < 0) return;
        const s = { type: (type && type !== 'air') ? type : null };
        if (st1 !== undefined && s.type) s.states1 = st1;
        mbwom.setBlockState(x, y, s);
        if (typeof window.renderBlock === 'function') window.renderBlock(x, y);
        // lo que había encima puede caerse (Block_Sand.inter: se revisa 2 pasos después)
        S.sandCheck.set(x + ',' + (y + 1), S.tick + 2);
        S.sandCheck.set(x + ',' + y, S.tick + 2);
        S.sandCheck.set((x - 1) + ',' + y, S.tick + 2);              // (el cactus se rompe si le ponen algo al lado)
        S.sandCheck.set((x + 1) + ',' + y, S.tick + 2);
    }
    function getWater(x, y) { const w = mbwom.water && mbwom.water[key(x, y)]; return Array.isArray(w) ? w : [0, 0]; }
    function gameRule(name) {
        const w = W();
        const gr = w && (w.gameRules || w.gamerules);
        if (gr && typeof gr === 'object' && name in gr) return gr[name];
        return undefined;
    }

    // Game.collision — ¿hay algo sólido en el rectángulo (x, y, ancho c, alto d), revisado cada "f"?
    // (y del juego crece hacia ABAJO: el bloque es floor(-y))
    function collision(b, a, c, d, f, l, g, k) {
        if (k == null) k = false; if (g == null) g = true; if (l == null) l = true;
        for (let n = b; n - (b + c) <= f / 2; n += f) {
            for (let m = a; m - (a + d) <= f / 2; m += f) {
                const p = Math.floor(n), Q = Math.floor(-m);
                let h = fg(p, Q);
                if (k && bd(h, 'liquidCollision') == 1) return true;
                if (bd(h, g ? 'walkThroughBlockHit' : 'walkThroughBlock') != 1) {
                    if (bd(h, 'halfBlock') == 1) {
                        if (st(p, Q) == 2) { if (modulus(-m, 1) > .5) return true; }
                        else if (modulus(-m, 1) < .5) return true;
                    } else if (bd(h, 'stairBlock') == 1) {
                        const s = st(p, Q);
                        if (s == 4) { if (modulus(n, 1) < .5 || modulus(-m, 1) > .5) return true; }
                        else if (s == 2) { if (modulus(n, 1) < .5 || modulus(-m, 1) < .5) return true; }
                        else if (s == 3) { if (modulus(n, 1) > .5 || modulus(-m, 1) > .5) return true; }
                        else if (modulus(n, 1) > .5 || modulus(-m, 1) < .5) return true;
                    } else if (h.substr(0, 2) === 'lp') {
                        if (modulus(-m, 1) < .5) return true;
                    } else if (h === 'bed1' || h === 'bed2') {
                        if (modulus(-m, 1) < .5) return true;            // 🛏 (solo en el Modo Jugar del editor) la cama choca como una losa: medio bloque
                    } else return true;
                } else if (h.substr(-3) === 'fnc') {
                    if ((fg(p - 1, Q).split('g')[0] !== h && bd(fg(p - 1, Q), 'walkThroughBlockHit') == 1 || fg(p + 1, Q).split('g')[0] !== h && bd(fg(p + 1, Q), 'walkThroughBlockHit') == 1) && modulus(n, 1) > 1 / 3 && modulus(n, 1) < 2 / 3) return true;
                } else if (h.substr(-4) === 'fncg' && st(p, Q) != 1) {
                    if (modulus(n, 1) > 1 / 3 && modulus(n, 1) < 2 / 3) return true;
                } else if (h === 'ibar') {
                    if ((fg(p - 1, Q) !== 'ibar' && bd(fg(p - 1, Q), 'walkThroughBlockHit') == 1 || fg(p + 1, Q) !== 'ibar' && bd(fg(p + 1, Q), 'walkThroughBlockHit') == 1) && modulus(n, 1) > 1 / 3 && modulus(n, 1) < 2 / 3) return true;
                } else if (l) {
                    h = fg(p, Q - 1);
                    const x2 = fg(p, Q - 2);
                    if (modulus(n, 1) > 1 / 3 && modulus(n, 1) < 2 / 3) {
                        if (h.substr(-3) === 'fnc') {
                            if (fg(p - 1, Q - 1).split('g')[0] !== h && bd(fg(p - 1, Q - 1), 'walkThroughBlockHit') == 1 || fg(p + 1, Q - 1).split('g')[0] !== h && bd(fg(p + 1, Q - 1), 'walkThroughBlockHit') == 1) return true;
                        } else if (x2.substr(-3) === 'fnc' && bd(h, 'walkThroughBlockHit') == 1) {
                            if (fg(p - 1, Q - 2).split('g')[0] !== x2 && bd(fg(p - 1, Q - 2), 'walkThroughBlockHit') == 1 || fg(p + 1, Q - 2).split('g')[0] !== x2 && bd(fg(p + 1, Q - 2), 'walkThroughBlockHit') == 1) return true;
                        } else if (h.substr(-4) === 'fncg' && st(p, Q - 1) != 1 || x2.substr(-4) === 'fncg' && st(p, Q - 2) != 1 && bd(h, 'walkThroughBlockHit') == 1) return true;
                    }
                }
            }
        }
        return false;
    }
    function collisionWithLiquid(b, a, c, d, f) {
        for (let n = b; n - (b + c) <= f / 2; n += f) for (let m = a; m - (a + d) <= f / 2; m += f) if (bd(fg(Math.floor(n), Math.floor(-m)), 'liquidCollision') == 1) return true;
        return false;
    }

    // ------------------------------------------------------------------ inventario
    const empty = () => ['air', 0, 0, {}];
    const isEmpty = (it) => !it || it[0] == null || it[0] === '' || it[0] === 'air' || it[0] === 'na' || !(Number(it[1]) >= 1);
    function inv() {
        const w = W();
        if (!Array.isArray(w.inventoryList)) w.inventoryList = [];
        while (w.inventoryList.length < 45) w.inventoryList.push(empty());
        if (typeof w.selectedInventoryItem !== 'number') w.selectedInventoryItem = 0;
        if (!Array.isArray(w.armors)) w.armors = [];
        while (w.armors.length < 4) w.armors.push(['air', 0, {}]);
        return w.inventoryList;
    }
    const selIndex = () => Math.max(0, Math.min(8, W().selectedInventoryItem | 0));
    const selItem = () => { const it = inv()[selIndex()]; return isEmpty(it) ? null : it; };
    const selType = () => { const it = selItem(); return it ? String(it[0]) : 'air'; };
    const selExtra = () => { const it = selItem(); return (it && it[3] && typeof it[3] === 'object') ? it[3] : {}; };
    const maxStack = (id) => bd(id, 'unstackable') == 1 ? 1 : 64;
    function sameExtras(a, b) { try { return JSON.stringify(a || {}) === JSON.stringify(b || {}); } catch (e) { return false; } }
    function addToInventory(id, count, dmg, extras) {
        const list = inv();
        const max = maxStack(id);
        let left = count | 0;
        for (let i = 0; i < 45 && left > 0; i++) {
            const it = list[i];
            if (!isEmpty(it) && it[0] === id && (Number(it[2]) || 0) === (Number(dmg) || 0) && sameExtras(it[3], extras) && it[1] < max) {
                const m = Math.min(left, max - it[1]); it[1] += m; left -= m;
            }
        }
        for (let i = 0; i < 45 && left > 0; i++) {
            if (isEmpty(list[i])) { const m = Math.min(left, max); list[i] = [id, m, dmg || 0, JSON.parse(JSON.stringify(extras || {}))]; left -= m; }
        }
        hud.dirty = true;
        return left;
    }
    function reduceSelected(n) {
        if (W().gamemode == 1) return;
        const list = inv(), i = selIndex();
        const it = list[i];
        if (isEmpty(it)) return;
        it[1] -= n;
        if (it[1] <= 0) list[i] = empty();
        hud.dirty = true;
    }
    function damageTool() {
        if (W().gamemode == 1) return;
        const it = selItem();
        if (!it || it[0] === 'bl') return;
        const life = bd(it[0], 'life');
        if (life == null) return;
        // (irrompible / irrompibilidad I-IV: como Game.damageTool se gasta con probabilidad 2/3, 1/2, 1/3 o 1/4)
        const ex = it[3] || {};
        if (ex.unbreakable != null) return;
        const P = ex.unbreaking1 != null ? 2 / 3 : ex.unbreaking2 != null ? 1 / 2 : ex.unbreaking3 != null ? 1 / 3 : ex.unbreaking4 != null ? 1 / 4 : 1;
        if (P < 1 && Math.random() >= P) return;
        it[2] = (Number(it[2]) || 0) + 1;
        if (it[2] >= life) { inv()[selIndex()] = empty(); flashMsg('💥 ' + tr('play_tool_broke', 'Your tool broke!')); }
        hud.dirty = true;
    }

    // 📳 Vibración (celular): al romper un bloque, mientras se pica (suave) y al recibir daño. Se apaga en Configuración.
    const VIB_KEY = 'mbw_play_vibrate';
    function vibOn() { try { if (localStorage.getItem(VIB_KEY) === '0') return false; } catch (e) { /* nada */ } return !!(navigator.vibrate && (document.body.classList.contains('is-touch') || (window.matchMedia && matchMedia('(pointer: coarse)').matches))); }
    function buzz(ms) { if (!S.playing || !vibOn()) return; try { navigator.vibrate(ms); S.lastBuzz = { ms: ms, at: performance.now() }; } catch (e) { /* nada */ } }
    window.setPlayVibration = function (on) { try { localStorage.setItem(VIB_KEY, on ? '1' : '0'); } catch (e) { /* no se recuerda */ } };
    (function () { const sync = function () { const c = document.getElementById('play-vibrate-toggle'); if (c) { let v = true; try { v = localStorage.getItem(VIB_KEY) !== '0'; } catch (e) { /* nada */ } c.checked = v; } }; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync); else sync(); })();

    // ------------------------------------------------------------------ objetos tirados en el suelo
    function addDrop(id, x, y, count, dmg, extras) {
        if (!id || id === 'air' || id === 'na' || !(count > 0)) return;
        const o = { id: String(id), n: count | 0, dmg: dmg || 0, ex: extras || {}, x: x, y: y, vx: migSpeed(4 * Math.random() - 2), vy: migSpeed(-4), age: 0, born: Date.now() };
        S.drops.push(o);
        // 🎮 multijugador: todos ven el objeto (con un número para saber cuál es) y cae igual en todas las pantallas
        if (S.mp && window.mbwMpPlay) { o.nid = window.mbwMpPlay.myId() + ':' + S.dropBase + ':' + (++S.dropSeq); mpSend({ tipo: 'juego_suelta', d: packDrop(o) }); }
    }
    const packDrop = (o, sc) => ({ nid: o.nid, id: o.id, n: o.n, dmg: o.dmg, ex: o.ex, x: o.x, y: o.y, vx: o.vx, vy: o.vy, age: o.age | 0, born: o.born || Date.now(), s: sc || mbwom.currentScene || 1 });
    // 🖥 SERVIDORES: los objetos tirados duran 24 horas (cada uno cuenta su propio tiempo, desde que cayó) y se guardan con el
    //   mundo del servidor (mbweDrops), así siguen ahí aunque el servidor se cierre y se vuelva a abrir. Fuera de un servidor:
    //   como en el juego, 5 minutos.
    const DROP_DAY = 24 * 60 * 60 * 1000;
    function isServer() { const w = W(); return !!(S.mp && !S.test && (window.mpServerKind || (w && w.mbweServerMap))); }
    function packAllDrops() {
        const out = [];
        S.drops.forEach(function (d) { if (d.nid) out.push(packDrop(d)); });
        Object.keys(S.dimStash || {}).forEach(function (k) { ((S.dimStash[k] || {}).drops || []).forEach(function (d) { if (d.nid) out.push(packDrop(d, Number(k))); }); });
        return out;
    }
    // (el que lleva la partida, al empezar: vuelven los objetos que estaban tirados, menos los que ya cumplieron 24 h)
    function restoreServerDrops() {
        S.dropsRestored = true;
        const w = W(), L = Array.isArray(w.mbweDrops) ? w.mbweDrops : [];
        if (!L.length) return;
        const now = Date.now(), cur = mbwom.currentScene || 1, sent = [];
        L.forEach(function (o) {
            if (!o || !o.nid || !(now - (Number(o.born) || 0) < DROP_DAY) || dropIdx(o.nid) >= 0) return;
            const d = { nid: String(o.nid), id: String(o.id), n: o.n | 0, dmg: o.dmg || 0, ex: o.ex || {}, x: Number(o.x), y: Number(o.y), vx: 0, vy: 0, age: o.age | 0, born: Number(o.born) };
            const sc = Number(o.s) || 1;
            if (sc === cur) S.drops.push(d);
            else { S.dimStash = S.dimStash || {}; const b = S.dimStash[sc] = S.dimStash[sc] || {}; b.drops = b.drops || []; b.drops.push(d); }
            sent.push(packDrop(d, sc));
        });
        for (let i = 0; i < sent.length; i += 40) mpSend({ tipo: 'juego_suelos', l: sent.slice(i, i + 40) });
    }
    window.mbwPlay.serverDrops = { pack: function () { return packAllDrops(); }, isServer: function () { return isServer(); }, DAY: DROP_DAY };   // (pruebas)
    const dropIdx = (nid) => { for (let i = 0; i < S.drops.length; i++) if (S.drops[i].nid === nid) return i; return -1; };
    // 🧭 ¿x está lejos de todos los jugadores? (S.simX = sus x, se calcula al empezar cada paso)
    const SIM_DIST = 64, MOB_SIM = 40;
    function simFar(x, r) {
        const L = S.simX; if (!L || !L.length) return false;
        r = r || SIM_DIST; x = Number(x);
        if (!(x === x)) return false;
        for (let i = 0; i < L.length; i++) if (Math.abs(x - L[i]) <= r) return false;
        return true;
    }
    window.mbwPlay.simFar = function (x, r) { return simFar(x, r); };   // (lo usan las pruebas)
    // 🫳 los objetos se toman casi enseguida (4 pasos = 0.08 s); los que tiras tú esperan un poco (si no, los vuelves a tomar)
    const PICKUP_DELAY = 4, THROW_DELAY = 40;
    let lastPop = 0;
    function pickSnd() { const n = performance.now(); if (n - lastPop < 60) return; lastPop = n; snd('pop', { vary: .45 }); }   // 🔊 el "pop" del juego
    window.mbwPlay.pickSnd = pickSnd;
    function solidAt(x, y) { const t = fg(x, y); return t !== 'air' && bd(t, 'walkThroughBlockHit') != 1 && bd(t, 'halfBlock') != 1 && bd(t, 'stairBlock') != 1; }   // (los objetos tirados atraviesan hojas, troncos, plantas...)
    function dropStuck(d) { return solidAt(Math.floor(d.x), Math.floor(-d.y)); }
    function freeNear(bx, by) {                                    // el hueco libre más cercano (primero arriba, luego a los lados)
        for (let r = 1; r <= 4; r++) {
            const c = [[0, r], [-r, 0], [r, 0], [-r, r], [r, r], [0, -r], [-r, -r], [r, -r]];
            for (let i = 0; i < c.length; i++) { const x = bx + c[i][0], y = by + c[i][1]; if (y >= 0 && !solidAt(x, y)) return [x, y]; }
        }
        return null;
    }
    window.mbwPlay.mineBlock = function (x, y) { mineBlock(x, y); };   // (lo usan las pruebas)
    window.mbwPlay.mobMoving = function (id) { if (!S.playing) return null; const d = S.tmp.get(id); return d && d.keys ? !!(d.keys.left || d.keys.right) : null; };   // 🐺 (scripts/mob-anim.js: para animar al caminar)
    window.mbwPlay.mine = function (x, y) { mineBlock(x, y); };   // (pruebas)
    window.mbwPlay.placeAt = function (x, y) { return placeBlock({ x: x + .5, y: y + .5 }); };   // (lo usan las pruebas)
    window.mbwPlay.dropStuck = function (i) { const d = S.drops[i]; return d ? dropStuck(d) : null; };
    const BURNS_DROPS = { la: 1, ad: 1 };
    function dropBurns(d) { const x = Math.floor(d.x); return !!(BURNS_DROPS[fg(x, Math.floor(-d.y))] || BURNS_DROPS[fg(x, Math.floor(-d.y + .3))]); }
    function tickDrops() {
        const w = W();
        const srv = isServer(), now = Date.now();
        if (srv && !S.dropsRestored && mpHost()) restoreServerDrops();
        if (srv && S.tick % 50 === 0) Object.keys(S.dimStash || {}).forEach(function (k) { const b = S.dimStash[k]; if (b && b.drops) b.drops = b.drops.filter(function (d) { return now - (d.born || now) < DROP_DAY; }); });
        for (let i = S.drops.length - 1; i >= 0; i--) {
            const d = S.drops[i];
            if (srv && now - (d.born || now) >= DROP_DAY) { S.drops.splice(i, 1); continue; }   // 🖥 (24 h tirado: se limpia, este solo)
            if (simFar(d.x)) continue;                              // 🧭 lejos de todos los jugadores: quieto
            d.age++;
            // 🧱 atrapado dentro de un bloque sólido (p. ej. rompiste grava y cayó la de arriba): sale al hueco libre más cercano
            if (d.age % 4 === 1 && dropStuck(d)) { const f = freeNear(Math.floor(d.x), Math.floor(-d.y)); if (f) { d.x = f[0] + .5; d.y = -(f[1] + .5); d.vx = 0; d.vy = 0; } }
            d.vy = Math.min(migSpeed(14), d.vy + .5);
            d.vx *= .9;
            const nx = d.x + d.vx / 30, ny = d.y + d.vy / 30;
            if (!collision(nx - .15, ny - .25, .3, 0, .1, true, true)) d.x = nx; else d.vx = 0;
            if (collision(d.x - .15, ny, .3, 0, .1, true, true)) { d.vy = 0; } else d.y = ny;
            if ((!srv && d.age > 300 * FPS) || d.y > 10) { S.drops.splice(i, 1); continue; }   // (fuera de un servidor: 5 minutos, como el juego)
            // 🔥 en la lava o el ácido se queman (como en Minecraft). En una partida lo decide quien la lleva
            if (d.age % 3 === 0 && !(S.mp && d.nid && mpFollow()) && dropBurns(d)) {
                const bx = d.x, by = -d.y;
                for (let k = 0; k < 6; k++) addPart({ x: bx + (Math.random() - .5) * .4, y: by + Math.random() * .3, vx: (Math.random() - .5) * .03, vy: .03 + Math.random() * .03, life: 18, size: .09, col: k % 2 ? 'rgba(60,60,60,.8)' : '#ff9a1f', glow: k % 2 === 0 });
                sndAt('sizzle', bx, -by, { vol: .5 });
                S.drops.splice(i, 1);
                if (S.mp && d.nid) mpSend({ tipo: 'juego_tomado', nid: d.nid, n: 0 });
                continue;
            }
            if (d.age > (d.pd != null ? d.pd : PICKUP_DELAY) && !(w.dead > 0) && w.gamemode != 3 && Math.abs(d.x - w.worldX) < 1.5 && Math.abs(d.y - (w.worldY - 1)) < 1.5) {
                // 🎮 invitado: se lo pide al anfitrión (si dos lo tocan a la vez, se lo lleva el primero)
                if (S.mp && d.nid && mpFollow()) { if (!d.pend || S.tick - d.pend > 75) { d.pend = S.tick; mpSend({ tipo: 'juego_toma', nid: d.nid }); } continue; }
                const n0 = d.n;
                const left = addToInventory(d.id, d.n, d.dmg, d.ex);
                if (left <= 0) S.drops.splice(i, 1); else d.n = left;
                if (left !== n0) pickSnd();
                if (S.mp && d.nid && left !== n0) mpSend({ tipo: 'juego_tomado', nid: d.nid, n: Math.max(0, left) });
            }
        }
    }

    // ------------------------------------------------------------------ arena / grava / TNT que caen (Entity_FallingBlock)
    // 🌵 Plantas que necesitan algo abajo (cactus, bambú, caña, flores, hongos, pasto alto, semillas...): si se lo quitan, se
    // rompen y sueltan su objeto (como en el juego: placeOn de BlockData + Block_Cactus.frameEvent).
    const PLANTS = { sl: 1, ct: 1, sw: 1, fw1: 1, fw2: 1, ms1: 1, ms2: 1, bb: 1, sc: 1, lgr: 1, shrub: 1, ds: 1, seed: 1, carrot: 1, potato: 1, nw: 1, bseed: 1, gasd: 1, lp: 1, pseed: 1, wseed: 1, moss: 1 };
    function matchPlaceOn(x, y, po) {                               // Game.matchBlockDataPlaceOn: [abajo, a los lados, arriba]
        const ok = function (set, n) { return !!(set && typeof set === 'object' && !Array.isArray(set) && (set.SOLID ? bd(n, 'walkThroughBlock') != 1 : set[n])); };
        const okSide = function (set) { return !!(set && typeof set === 'object' && !Array.isArray(set) && (set.SOLID ? (bd(fg(x - 1, y), 'walkThroughBlock') != 1 || bd(fg(x + 1, y), 'walkThroughBlock') != 1) : (set[fg(x - 1, y)] || set[fg(x + 1, y)]))); };
        return ok(po[0], fg(x, y - 1)) || ok(po[2], fg(x, y + 1)) || okSide(po[1]);
    }
    function plantSupported(x, y, t) {
        if (t === 'ct') {                                            // cactus: arena o cactus abajo y nada sólido a los lados
            const b = fg(x, y - 1);
            return (b === 'sd' || b === 'ct') && bd(fg(x - 1, y), 'waterWalkThroughBlock') == 1 && bd(fg(x + 1, y), 'waterWalkThroughBlock') == 1;
        }
        const po = bd(t, 'placeOn');
        return !Array.isArray(po) || matchPlaceOn(x, y, po);
    }
    // 🔥 antorchas: necesitan algo sólido donde están pegadas (abajo; o la pared, si están en la pared). Si no, se caen
    const TORCH_STICK = { th: 1, rstorch: 1, ortorch: 1 };
    function torchSupported(x, y) {
        const s1 = Number(st(x, y)), solid = function (q) { return q !== 'air' && bd(q, 'walkThroughBlock') == null && bd(q, 'liquid') == null; };
        if (s1 === 2) return solid(fg(x - 1, y));
        if (s1 === 3) return solid(fg(x + 1, y));
        return solid(fg(x, y - 1));
    }
    function checkSand(x, y) {
        const t = fg(x, y);
        if (PLANTS[t]) { if (!plantSupported(x, y, t)) mineBlock(x, y, true); return; }
        if (TORCH_STICK[t]) { if (!torchSupported(x, y)) mineBlock(x, y, true); return; }
        if (bd(t, 'falls') != 1) return;
        const below = fg(x, y - 1);
        if (below === 'la' || below === 'ad') { setBlock(x, y, null); return; }
        if (below === 'air' || bd(below, 'replaceable') == 1) {
            const s1 = st(x, y);
            setBlock(x, y, null);
            S.falling.push({ t: t, s: s1, x: x + .5, y: -y - .5, vx: 0, vy: 0, tnt: false, fuse: 0 });
        }
    }
    function igniteTNT(x, y) {
        sndAt('fuse', x + .5, -(y + .5));
        setBlock(x, y, null);
        S.falling.push({ t: 'TNT', x: x + .5, y: -y - .5, vx: migSpeed(2 * Math.random() - 1), vy: migSpeed(-5), tnt: true, fuse: 0 });
    }
    function tickFalling() {
        for (let i = S.falling.length - 1; i >= 0; i--) {
            const e = S.falling[i];
            if (simFar(e.x)) continue;
            if (e.tnt) { e.fuse++; if (e.fuse >= 200) { S.falling.splice(i, 1); explode(e.x | 0, -e.y | 0, 6, PLAYER_ID); continue; } }
            e.vy = Math.min(migSpeed(14), Math.max(migSpeed(-30), e.vy + .5));
            e.vx = Math.min(migSpeed(50), Math.max(migSpeed(-50), e.vx * migDamp(.98)));
            if (collision(e.x + (-14 + e.vx / migSpeed(1)) / 30, e.y - .4333, 1 / 30, .8667, 1 / 6, true, false)) { e.x = Math.round(e.x - .5) + .5; e.vx = Math.abs(e.vx) / 2; }
            if (collision(e.x + (14 + e.vx / migSpeed(1)) / 30, e.y - .4333, 1 / 30, .8667, 1 / 6, true, false)) { e.x = Math.round(e.x - .5) + .5; e.vx = -Math.abs(e.vx) / 2; }
            let landed = false;
            if (collision(e.x + (-5 + e.vx / migSpeed(1)) / 30, e.y + (-15 + e.vy / migSpeed(1)) / 30, 1 / 3, 1 / 30, 1 / 6, true, false)) { e.vy = 0; e.vx *= .5; e.y = Math.ceil(2 * e.y) / 2; }
            if (collision(e.x + (-5 + e.vx / migSpeed(1)) / 30, e.y + (15 + e.vy / migSpeed(1)) / 30, 1 / 30, 1 / 30, 1 / 6, true, false) || collision(e.x + (5 + e.vx / migSpeed(1)) / 30, e.y + (15 + e.vy / migSpeed(1)) / 30, 1 / 30, 1 / 30, 1 / 6, true, false)) { landed = true; e.vy = 0; e.vx *= .8; e.y = Math.ceil(2 * e.y) / 2; }
            e.y += e.vy / 30; e.x += e.vx / 30;
            if (e.y >= 1) { S.falling.splice(i, 1); continue; }
            if (!e.tnt && Math.round(e.vx) === 0 && landed) {
                const bx = Math.floor(e.x), by = Math.floor(-e.y);
                const here = fg(bx, by);
                if (here === 'air' || bd(here, 'replaceable') == 1) { setBlock(bx, by, e.t, e.s); if (e.t === 'anvil') sndAt('anvilsound', bx + .5, -(by + .5), { vol: .5 }); else blockSnd(e.t, 'place', bx, by); }
                else if (W().gamemode != 1) addDrop(e.t, e.x, e.y, 1);
                S.falling.splice(i, 1);
            }
        }
    }

    // ------------------------------------------------------------------ 💧 agua, lava y ácido que corren (blocks/Block_Water.js, Block_Lava.js, Block_Acid.js)
    // Cada bloque de líquido se revisa cada 12 ticks del juego a 25 fps (= 24 pasos aquí). Los niveles son [izquierda, derecha]:
    // 10,10 = fuente (lleno), 9,9 = chorro que cae, menos = la orilla que va bajando. El agua corre de lado hasta el nivel 3 y la
    // lava y el ácido hasta el 5 (por eso llegan menos lejos). Si se les quita lo que las alimenta, se secan. El agua que toca lava
    // fuente la vuelve obsidiana y la que toca lava que corre (o ácido) la vuelve piedra (cobblestone). Dos fuentes de agua con un
    // hueco en medio hacen una fuente nueva. En el Nether el agua se evapora. El ácido además quema lo que tiene "acidBurn".
    // (No incluido: que la lava prenda fuego a lo de alrededor.)
    const LIQ_MIN = { wr: 3, la: 5, ad: 5 };
    const LIQ_EVERY = Math.floor(12 * FPS / 25);
    const isLiq = (t) => t === 'wr' || t === 'la' || t === 'ad';
    function lvOf(x, y) {                                           // Game.getWater
        const v = mbwom.water && mbwom.water[key(x, y)];
        if (Array.isArray(v)) return v;
        return bd(fg(x, y), 'liquid') == 1 ? [10, 10] : [0, 0];
    }
    const fullLiq = (x, y) => { const v = lvOf(x, y); return v[0] == 10 && v[1] == 10; };
    function setLiq(x, y, L, lv) {
        if (x < 0 || y < 0) return;
        mbwom.setBlockState(x, y, { type: L, water: (lv[0] == 10 && lv[1] == 10) ? undefined : [lv[0], lv[1]] });
        if (typeof window.renderBlock === 'function') window.renderBlock(x, y);
        S.liqFresh.add(x + ',' + y);
        S.sandCheck.set(x + ',' + (y + 1), S.tick + 2); S.sandCheck.set((x - 1) + ',' + y, S.tick + 2); S.sandCheck.set((x + 1) + ',' + y, S.tick + 2);
    }
    function liqLevel(x, y, lv) {                                   // solo cambia el nivel (el dibujo de la orilla)
        if (!mbwom.water) mbwom.water = {};
        if (lv[0] == 10 && lv[1] == 10) delete mbwom.water[key(x, y)]; else mbwom.water[key(x, y)] = [lv[0], lv[1]];
        if (typeof window.renderBlock === 'function') window.renderBlock(x, y);
        netMark(x, y);
    }
    function liqGone(x, y) { if (mbwom.water) delete mbwom.water[key(x, y)]; setBlock(x, y, null); }
    function liqStep(x, y, L) {                                     // ifWater(): devuelve false si el bloque se secó
        const lv = lvOf(x, y).slice(), M = LIQ_MIN[L];
        const below = fg(x, y - 1);
        if (below === L && mbwom.water && Array.isArray(mbwom.water[key(x, y - 1)])) { const b = mbwom.water[key(x, y - 1)]; if (b[0] < 9 || b[1] < 9) liqLevel(x, y - 1, [9, 9]); }
        const eats = (n) => n === 'air' || bd(n, 'waterWalkThroughBlock') == 1 || (L === 'ad' && bd(n, 'acidBurn') == 1);
        if (y - 1 >= 0 && eats(below)) {                             // cae
            if (below !== 'air') mineBlock(x, y - 1, true);
            setLiq(x, y - 1, L, [9, 9]);
            return true;
        }
        if (!(lv[0] == 10 && lv[1] == 10)) {
            if (!(lv[0] == 9 && lv[1] == 9)) {
                if (lv[0] > lv[1]) { const n = isLiq(fg(x - 1, y)) ? lvOf(x - 1, y)[1] : -1; if (Math.min(n, 9) != Math.min(lv[0], 9)) { liqGone(x, y); return false; } }
                else if (lv[0] < lv[1]) { const n = isLiq(fg(x + 1, y)) ? lvOf(x + 1, y)[0] : -1; if (Math.min(n, 9) != Math.min(lv[1], 9)) { liqGone(x, y); return false; } }
                else { liqGone(x, y); return false; }
            } else if (fg(x, y + 1) !== L) { liqGone(x, y); return false; }
        } else if (L === 'wr') {                                      // dos fuentes con un hueco en medio: fuente nueva
            [-1, 1].forEach(function (s1) {
                const n = fg(x + s1, y);
                if ((n === 'air' || (n === 'wr' && !fullLiq(x + s1, y))) && fg(x + 2 * s1, y) === 'wr' && fullLiq(x + 2 * s1, y)) setLiq(x + s1, y, 'wr', [10, 10]);
            });
        }
        if (bd(fg(x, y - 1), 'liquid') != 1) {                        // corre a los lados
            const l0 = Math.min(lv[0], 9), l1 = Math.min(lv[1], 9);
            const nl = fg(x - 1, y);
            if ((eats(nl) || (nl === L && Math.min(lvOf(x - 1, y)[0], 9) < l0 - 1)) && M <= lv[0] - 1 && lv[0] <= lv[1] && x - 1 >= 0) {
                if (nl !== 'air') { if (L === 'wr') mineBlock(x - 1, y, true); else setBlock(x - 1, y, null); }
                setLiq(x - 1, y, L, [Math.floor(l0 - 1), Math.floor(l0)]);
            }
            const nr = fg(x + 1, y);
            if ((eats(nr) || (nr === L && Math.min(lvOf(x + 1, y)[1], 9) < l1 - 1)) && M <= lv[1] - 1 && lv[0] >= lv[1]) {
                if (nr !== 'air') { if (L === 'wr') mineBlock(x + 1, y, true); else setBlock(x + 1, y, null); }
                setLiq(x + 1, y, L, [Math.floor(l1), Math.floor(l1 - 1)]);
            }
        }
        return true;
    }
    function waterTouch(x, y) {                                     // el agua apaga la lava / el ácido que toca
        [[-1, 0], [1, 0], [0, 1], [0, -1]].forEach(function (o) {
            const X = x + o[0], Y = y + o[1], n = fg(X, Y);
            if (n !== 'la' && n !== 'ad') return;
            const ob = n === 'la' && fullLiq(X, Y);
            if (S.tick - (S.lastSizzle || -99) > 15) { S.lastSizzle = S.tick; sndAt('sizzle', X + .5, -(Y + .5)); }   // (si la lava sigue cayendo, no a cada rato)
            if (mbwom.water) delete mbwom.water[key(X, Y)];
            setBlock(X, Y, ob ? 'ob' : 'cs');
        });
        // columnas de burbujas: magma abajo = jala hacia abajo, arena de almas = empuja hacia arriba
        if (fullLiq(x, y) && mbwom.states) {
            const b = fg(x, y - 1), sb = st(x, y - 1), k = key(x, y);
            const was = mbwom.states[k];
            if (b === 'magma' || (b === 'wr' && sb == -1)) mbwom.states[k] = -1;
            else if (b === 'ssd' || (b === 'wr' && sb == 1)) mbwom.states[k] = 1;
            else if (mbwom.states[k] == 1 || mbwom.states[k] == -1) delete mbwom.states[k];
            if (was !== mbwom.states[k]) netMark(x, y);
        }
    }
    function tickLiquids() {
        if (S.tick % LIQ_EVERY !== 0) return;
        if (mpFollow()) return;
        const w = W(), sc = mbwom.scene; if (!sc) return;
        // alrededor del Player (en multijugador, el anfitrión también alrededor de cada jugador que está en esta dimensión)
        const centers = [Math.floor(w.worldX)];
        if (S.mp && window.mbwMpPlay) { const R = window.mbwMpPlay.remotes || {}, cs = mbwom.currentScene || 1; Object.keys(R).forEach(function (k) { if (R[k].s === cs && isFinite(R[k].tx)) centers.push(Math.floor(R[k].tx)); }); }
        const cols = new Set();
        centers.forEach(function (px) { for (let x = Math.max(0, px - 48), x1 = Math.min(sc.length - 1, px + 48); x <= x1; x++) cols.add(x); });
        const nether = (mbwom.currentScene || 1) == 2;
        S.liqFresh = new Set();
        const list = [];
        Array.from(cols).sort(function (a, b) { return a - b; }).forEach(function (x) { const col = sc[x]; if (!col) return; for (let y = 0; y < col.length; y++) { const t = col[y]; if (t === 'wr' || t === 'la' || t === 'ad') list.push(x, y); } });
        for (let i = 0; i < list.length; i += 2) {
            const x = list[i], y = list[i + 1], L = fg(x, y);
            if (!isLiq(L) || S.liqFresh.has(x + ',' + y)) continue;
            if (L === 'wr' && nether) { liqGone(x, y); continue; }
            if (liqStep(x, y, L) && L === 'wr') waterTouch(x, y);
            // el agua que corre suena de vez en cuando (Block_Water: 1 entre 1000 por paso, y no dos seguidos)
            if (L === 'wr' && fg(x, y) === 'wr' && !fullLiq(x, y) && Math.random() < .001 * LIQ_EVERY && S.tick - (S.lastWaterSnd || -99) > 10) {
                S.lastWaterSnd = S.tick; sndAt('water' + ((Math.random() * 6 | 0) + 1), x + .5, -(y + .5), { vol: .2, vary: 1, rate: .9 });
            }
        }
    }
    function gameRuleOn(name) { const v = gameRule(name); return v === undefined || v === null || v === true || v === 1 || v === '1' || v === 'true'; }

    // ------------------------------------------------------------------ explosión (Game.explode)
    function explode(b, a, c, byId, fromNet) {
        const w = W();
        sndAt('boom', b + .5, -(a + .5));
        // 🎮 los demás también la sienten (cada quien se quita su vida; los mobs los lastima el anfitrión)
        if (S.mp && !fromNet) mpSend({ tipo: 'juego_boom', x: b, y: a, c: c, s: mbwom.currentScene || 1 });
        if (!mpFollow()) for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id];
            if (!m || !(m.health > 0) || m.dead > 0) continue;
            if (Math.abs(m.x - (b + .5)) < c && Math.abs(-m.y - (a + .5)) < c) hurtMob(id, 4 * Math.max(0, c - Math.hypot(m.x - (b + .5), -m.y - (a + .5))) | 0, 'explosion', byId);
        }
        if (Math.abs(w.worldX - (b + .5)) < c && Math.abs(-w.worldY - (a + .5)) < c) ouch(1, Math.max(0, 4 * (c - Math.hypot(w.worldX - (b + .5), -w.worldY - (a + .5)) | 0)), 'explosion');
        if (fg(b, a + 1) === 'wr' || fg(b, a - 1) === 'wr' || fg(b + 1, a) === 'wr' || fg(b - 1, a) === 'wr') return;
        const strong = ['b', 'br', 'stairbr', 'halfbr', 'ob', 'stairob', 'halfob', 'portalstone', 'pf', 'bdob'];
        const r = Math.round(c / 2);
        for (let T = (b - r) | 0; T < (b + r + 1 | 0); T++) for (let B = (a - r) | 0; B < (a + r + 1 | 0); B++) {
            const t = fg(T, B);
            if (t === 'air') continue;
            const inside = (b === T && a === B) || ((T - b) * (T - b) + (B - a) * (B - a) <= c * c && (4 * Math.random() | 0) !== 0);
            if (!inside) continue;
            if (t === 'TNT') { igniteTNT(T, B); continue; }
            if (strong.indexOf(t) >= 0 || bd(t, 'liquid') == 1) continue;
            setBlock(T, B, null);
        }
        flashMsg('💥');
    }

    function netBoom(b, a, c, by) {
        const w = W();
        sndAt('boom', b + .5, -(a + .5));
        if (!mpFollow()) for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id];
            if (!m || !(m.health > 0) || m.dead > 0) continue;
            if (Math.abs(m.x - (b + .5)) < c && Math.abs(-m.y - (a + .5)) < c) hurtMob(id, 4 * Math.max(0, c - Math.hypot(m.x - (b + .5), -m.y - (a + .5))) | 0, 'explosion', by);
        }
        if (Math.abs(w.worldX - (b + .5)) < c && Math.abs(-w.worldY - (a + .5)) < c) ouch(1, Math.max(0, 4 * (c - Math.hypot(w.worldX - (b + .5), -w.worldY - (a + .5)) | 0)), 'explosion');
    }

    // ------------------------------------------------------------------ Player
    function newPlayer() {
        return {
            falling: false, wasFalling: false, wasFallingSpeed: 0, wasFallingAndNotFalling: 0, suffocate: 0,
            rightable: true, leftable: true, rightSprinting: 0, leftSprinting: 0, jumpTimer: 0, sneaking: false,
            inWater: false, airTimer: 30, startUnderwaterTimer: 0, distanceX: 0, xScale: 1, hurt: 0, keysX: false
        };
    }
    // 🛡 cuánto protege lo que traes puesto, de 0 a 20 (10 iconos). Sale de cómo el juego quita el daño (ouch): cada pieza
    // quita 25 % × (1 − B) del daño, con B según el material (cuero .68, oro .52, hierro .38, diamante .26, dragón .2, en promedio).
    // Las piezas rotas o que no protegen (gorro de fiesta, lentes...) no cuentan.
    const ARMOR_B = [['Leather', .68], ['Gold', .52], ['Iron', .38], ['Diamond', .26], ['Dragon', .2]];
    function armorPoints(w) {
        let f = 0;
        const A = (w && w.armors) || [];
        for (let p = 0; p < A.length && p < 4; p++) {
            const ar = A[p]; if (!ar || !ar[0] || ar[0] === 'air') continue;
            const id = String(ar[0]), life = bd(id, 'life');
            if (life == null || (Number(ar[1]) || 0) > life) continue;
            for (let k = 0; k < ARMOR_B.length; k++) if (id.indexOf(ARMOR_B[k][0]) === 0) { f += .25 * (1 - ARMOR_B[k][1]); break; }
        }
        return Math.min(20, Math.round(f * 20));
    }
    window.mbwPlay.armorPoints = function () { return armorPoints(W()); };
    function sneakOrUse() { return S.p.sneaking || S.useTimer > -1; }
    // 🛡 Game.damageArmor: se gasta (con "irrompible" no; con Unbreaking menos) y si llega a su vida, se rompe
    function damageArmor(p, a) {
        const w = W(), ar = w.armors[p];
        if (w.gamemode == 1 || !ar || !ar[0] || ar[0] === 'air') return;
        const ex = ar[2] || {}, life = bd(String(ar[0]), 'life');
        if (ex.unbreakable != null || life == null) return;
        const P = ex.unbreaking1 != null ? 2 / 3 : ex.unbreaking2 != null ? 1 / 2 : ex.unbreaking3 != null ? 1 / 3 : ex.unbreaking4 != null ? 1 / 4 : 1;
        if (P < 1 && Math.random() >= P) return;
        ar[1] = (Number(ar[1]) || 0) + Math.round(a);
        if (Number(ar[1]) >= Number(life)) { w.armors[p] = ['air', 0, {}]; flashMsg('💥 ' + tr('play_armor_broke', 'Your armor broke!')); }
        hud.dirty = true;
        try { if (typeof window.playerInvRefresh === 'function' && document.getElementById('inventory-modal') && document.getElementById('inventory-modal').style.display === 'block') window.playerInvRefresh(); } catch (e) { /* nada */ }
    }
    function ouch(b, a, c) {
        const w = W();
        if (w.dead > 0 || w.gamemode == 1 || w.gamemode == 3) return;
        const hbOk = S.hitBy && Date.now() - S.hitBy.t < 300, keep = c === 'attack' || c === 'arrow';
        S.lastHurt = { c: c, mob: hbOk ? S.hitBy.m : (keep ? (S.lastHurt && S.lastHurt.mob) : null), nm: hbOk ? S.hitBy.nm || null : (keep ? (S.lastHurt && S.lastHurt.nm) : null) }; S.hitBy = null;
        if (effLv('fireresistance') && (c === 'fire' || c === 'lava' || c === 'burning')) return;   // (poción de resistencia al fuego)
        if (['anvil', 'fall', 'lava', 'acid', 'explosion', 'fire', 'lightning', 'attack', 'arrow', 'cactus'].indexOf(c) >= 0) {
            let d = 1;
            for (let p = 0; p < w.armors.length; p++) {
                const ar = w.armors[p];
                if (!ar || !ar[0] || ar[0] === 'air') continue;
                const id = String(ar[0]);
                let B = 1;
                if (c === 'anvil' && p === 0) {
                    damageArmor(p, Math.ceil(a / 2));
                    if (!w.armors[p] || w.armors[p][0] === 'air') continue;
                    a *= id.substr(0, 7) === 'Leather' ? .8 : id.substr(0, 4) === 'Gold' ? .6 : id.substr(0, 4) === 'Iron' ? .4 : id.substr(0, 7) === 'Diamond' ? .3 : id.substr(0, 6) === 'Dragon' ? .2 : 1;
                    continue;
                }
                const life = bd(id, 'life');
                const ex = ar[2] || {}, k = ex.protection1 != null ? .02 : ex.protection2 != null ? .035 : ex.protection3 != null ? .05 : ex.protection4 != null ? .065 : 0;
                if (life != null && (Number(ar[1]) || 0) <= life) {
                    B = id.substr(0, 7) === 'Leather' ? .72 - Math.random() * (.08 + 4 * k) : id.substr(0, 4) === 'Gold' ? .6 - Math.random() * (.16 + 4 * k) : id.substr(0, 4) === 'Iron' ? .48 - Math.random() * (.2 + 4 * k) : id.substr(0, 7) === 'Diamond' ? .4 - Math.random() * (.28 + 4 * k) : id.substr(0, 6) === 'Dragon' ? .36 - Math.random() * (.32 + 4 * k) : 1;
                    if (id.substr(0, 6) === 'Dragon' && (c === 'fire' || c === 'lightning' || c === 'lava')) B *= Math.pow(Math.random(), 3);
                }
                damageArmor(p, a * (1 - B) * .75);                           // la armadura se gasta (Game.damageArmor)
                d -= .25 * (1 - B);
            }
            a *= Math.max(0, d);
        }
        if (a > 0 && c !== 'void') { const rl = effLv('resistance'); if (rl) a *= Math.max(0, 1 - .2 * rl); }   // 🛡 Resistencia: −20 % por nivel
        if (a > 0 && w.mbweAbs > 0) {                                     // 💛 primero se gastan los corazones dorados
            const t = Math.min(w.mbweAbs, Math.ceil(a)); w.mbweAbs -= t; a = Math.ceil(a) - t; hud.dirty = true;
            if (a <= 0) { S.p.hurt = 10; snd(Math.random() < .5 ? 'ouch1' : 'ouch2', { vary: .3 }); return; }
        }
        if (a !== 0) { w.health -= Math.ceil(a); if (a > 0) { S.p.hurt = 10; buzz(Math.min(120, 35 + 10 * Math.ceil(a))); snd(Math.random() < .5 ? 'ouch1' : 'ouch2', { vary: .3 }); } hud.dirty = true; }
    }
    const key2 = (n) => !!S.keys[n];
    // ⚙ Opciones del Modo Jugar (menú de pausa > Options; se recuerdan en este navegador). scripts/play-menu.js las cambia.
    const OPT_KEY = 'mbw_play_opts';
    const OPT_DEF = { autoJump: true, res: 'default', particles: 'all', anims: true, effects: true, transitions: true, coords: false, loupe: true, oldStyle: false, fps: 50, glint: true, clouds: true, bgMove: true,
        shadows: 'soft', lighting: 'smooth', lightQ: 'high', liqAnim: true, fireAnim: true, fastLeaves: false, rain: 'many', bubbles: true, fpsShow: false };   // (oldStyle: minar como en el celular, en PC · fps: cuántas veces por segundo se dibuja)
    const OPTS = (function () { let o = {}; try { o = JSON.parse(localStorage.getItem(OPT_KEY) || '{}') || {}; } catch (e) { o = {}; } return Object.assign({}, OPT_DEF, o); })();
    window.mbwPlayOpts = OPTS;                                         // (main.js las lee: nubes, brillo, fondo que se mueve)
    const RES = { default: null, '4:3': { w: 20, h: 15 }, '16:9': { w: 27, h: 15 } };   // cuántos bloques se ven (ancho x alto)
    // ⛏ "Old Style" (PC): el clic izquierdo rompe O construye según el botón ⛏ / 🧱 (o la tecla R), como en el celular
    function oldStyle() { return OPTS.oldStyle === true && !document.body.classList.contains('is-touch'); }
    function applyOpts() {
        document.body.classList.toggle('play-no-trans', OPTS.transitions === false);
        document.body.classList.toggle('mbw-oldstyle', oldStyle());
        document.body.classList.toggle('mbw-no-glint', S.playing && OPTS.glint === false);     // (✨ también en los objetos del inventario)
        document.body.classList.toggle('mbw-fps-on', S.playing && OPTS.fpsShow === true);
        try { hud.dirty = true; } catch (e) { /* (todavía no hay HUD) */ }
        if (S.playing) {
            const A = window.mbwAspect, r = RES[OPTS.res] || null;
            if (A && A.startView) { const d = r || A.defaults || { w: 18, h: 14 }; A.startView(d.w, d.h); }
            if (typeof window.setAnimationsEnabled === 'function' && S.old) window.setAnimationsEnabled(OPTS.anims !== false ? S.old.anims !== false : false);
            camSnap();
        }
    }
    function setOpt(k, v) {
        if (!(k in OPT_DEF)) return;
        OPTS[k] = v; try { localStorage.setItem(OPT_KEY, JSON.stringify(OPTS)); } catch (e) { /* nada */ }
        applyOpts();
        if (!S.playing) return;
        if (k === 'fastLeaves') { try { if (typeof initializeWorldCache === 'function') initializeWorldCache(); } catch (e) { /* nada */ } }   // (🍃 las hojas se vuelven a dibujar)
        if ((k === 'shadows' || k === 'lighting' || k === 'lightQ') && window.mbwDarkness && window.mbwDarkness.invalidate) window.mbwDarkness.invalidate();
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    // 🦘 salto automático de 1 bloque: caminando contra un escalón de 1 bloque (con lugar arriba), salta solo
    function autoJumpNow(bx, by) {
        const P = S.p;
        // (recién caído de algo alto: se espera a estar bien parado unos pasos; si no, al aterrizar saltaba solo)
        if (P.falling || Math.abs(W().ySpeed || 0) > .5) { P.ajGround = 0; return false; }
        P.ajGround = (P.ajGround || 0) + 1;
        if (!OPTS.autoJump || P.sneaking || key2('down') || P.ajGround < 4) return false;   // (agachado: nunca)
        const dir = key2('right') ? 1 : key2('left') ? -1 : 0;
        if (!dir) return false;
        const w = W(), fx = Math.floor(w.worldX + dir * .9);              // (el bloque que está a 0.9 cuadros adelante)
        if (fx === bx) return false;
        const fy = Math.floor(-w.worldY + .1);                            // (la fila de los pies: parado, el Player se hunde 1/15 en el piso)
        const solid = function (x, y) { const t = fg(x, y); return t !== 'air' && bd(t, 'walkThroughBlockHit') != 1 && bd(t, 'liquid') == null; };
        if (solid(bx, fy)) return false;                                  // (los pies todavía metidos en el piso: no está parado arriba)
        const t = fg(fx, fy);
        if (bd(t, 'halfBlock') == 1 || bd(t, 'stairBlock') == 1) return false;   // (losas y escaleras: no)
        return solid(fx, fy) && !solid(fx, fy + 1) && !solid(fx, fy + 2) && !solid(bx, fy + 2);
    }
    function doPlayerLogic() {
        const w = W(), P = S.p;
        P.blockX = Math.floor(w.worldX);
        P.blockY = Math.floor(-w.worldY);
        const bx = P.blockX, by = P.blockY;
        P.standingOn1 = fg(w.worldX + .3, by);
        P.standingOn2 = fg(w.worldX - .3, by);
        const cantMove = w.dead > 0;
        if (w.gamemode == 3) {                                  // espectador: vuela atravesando todo
            P.keysX = false;
            if (!cantMove) {
                if (key2('left')) { w.xSpeed -= migAcc(1, .94); P.xScale = 1; P.keysX = true; }
                if (key2('right')) { w.xSpeed += migAcc(1, .94); P.xScale = -1; P.keysX = true; }
                if (key2('up')) w.ySpeed += migAcc(1, .94);
                if (key2('down')) w.ySpeed -= migAcc(1, .94);
            }
            w.xSpeed *= migDamp(.94); w.ySpeed *= migDamp(.94);
            w.worldX += w.xSpeed / 30; w.worldY -= w.ySpeed / 30;
            return;
        }
        P.blockAtFeet = fg(bx, by); P.blockAtLegs = fg(bx, by + 1); P.blockAtHead = fg(bx, by + 2);
        P.sneaking = !(!key2('down') || w.fly || cantMove);
        let b = w.worldX, a = w.worldY;
        if (!collision(b - .3, a + 1 / 30, .6, 0, .1, false)) {
            const c0 = -modulus(-w.worldY, 1);
            if (fg(bx, by) === 'st' && -.5 < c0 && !w.fly) {
                if (P.sneaking && S.tick % 16 === 0) w.worldY += .6; else if (Math.abs(.5 + c0) > 1 / 15) w.worldY -= .5 + c0;
                P.falling = false;
            } else if (!P.wasFalling && w.ySpeed <= 0 && (bd(fg(bx, by), 'stairBlock') == 1 || bd(fg(bx, by - 1), 'stairBlock') == 1) && !w.fly) {
                w.worldY += .5; P.falling = false;
            } else P.falling = true;
        }
        if (!P.falling) { if (P.wasFalling) P.wasFallingSpeed = -w.ySpeed; w.ySpeed = 0; }
        let c = true;
        if (P.wasFalling && !P.falling) {
            if (P.wasFallingAndNotFalling <= 0) {                     // 🔊 al caer al suelo: el sonido del bloque (o el del bloque de slime)
                const lx = Math.floor(w.worldX), ly = Math.floor(-w.worldY);    // (dónde quedó ya en el suelo)
                let g = fg(lx, ly), gy = ly;
                if (g === 'air' || bd(g, 'walkThroughBlock') == 1) { g = fg(lx, ly - 1); gy = ly - 1; }
                if (g === 'slimeb') snd('slimeblockland'); else blockSnd(g, 'step', lx, gy);
            }
            P.wasFallingAndNotFalling = 3;
            if (P.blockAtFeet.substr(0, 3) === 'bed') P.wasFallingSpeed *= .6;
            else if (P.blockAtFeet === 'slimeb' && !P.sneaking) {
                if (P.wasFallingSpeed > migSpeed(6)) { w.ySpeed = .78 * Math.max(0, P.wasFallingSpeed - migSpeed(5)); P.wasFallingSpeed = 0; w.worldY -= w.ySpeed / 2 / 30; snd('slimeblockjump'); }
                else w.ySpeed = 0;
            }
            if (P.wasFallingSpeed > migSpeed(23)) {                // daño por caída
                P.wasFallingSpeed -= migSpeed(14);
                let bb = 0, big = false, dmg = 0;
                while (P.wasFallingSpeed >= 0) { bb += 2; if (bb > 10) big = true; ++dmg; P.wasFallingSpeed -= Math.max(migSpeed(11 - bb), migSpeed(1)); }
                if (dmg > 0) ouch(1 + (big ? 1 : 0), dmg, 'fall');
            }
        } else P.wasFallingAndNotFalling--;
        if (w.gamemode == 1 && w.fly) { w.ySpeed *= migDamp(.2); P.falling = false; }
        // atrapado dentro de un bloque: se ahoga y lo empuja hacia afuera
        if (bd(P.blockAtLegs, 'walkThroughBlockHit') == null && P.blockAtLegs.substr(-3, 2) !== 'dr' && P.blockAtLegs !== 'lp') {
            if (P.suffocate === 0) { P.suffocate = 15; ouch(1, 1, 'suffocate'); }
            P.suffocate--;
            if (bd(fg(bx - 1, by + 1), 'walkThroughBlockHit') != null) w.worldX -= .5;
            else if (bd(fg(bx + 1, by + 1), 'walkThroughBlockHit') != null) w.worldX += .5;
            else if (bd(fg(bx, by + 2), 'walkThroughBlockHit') != null) w.worldY -= .5;
            else if (bd(fg(bx, by), 'walkThroughBlockHit') != null) w.worldY += .5;
            else if (bd(fg(bx, by - 1), 'walkThroughBlockHit') != null) w.worldY += .5;
        } else P.suffocate = 0;
        swimCheck(w, P, bx, by);
        const dS = S.swimming ? .6 : 0;                            // (encantamiento Depth Strider: no incluido; 🏊 Let's Swimm nada más rápido)
        [1, 2].forEach(function (o) {                             // corriente del agua
            const k = key(bx, by + o);
            if (mbwom.water && mbwom.water[k] && !w.fly) {
                const wa = getWater(bx, by + o);
                if (wa[0] > wa[1]) w.xSpeed -= migAcc(1 - dS, .55); else if (wa[0] < wa[1]) w.xSpeed += migAcc(1 - dS, .55);
                const s = mbwom.states ? mbwom.states[k] : undefined;
                if (s == 1) w.ySpeed += migAcc(3, .42); else if (s == -1 && P.falling) w.ySpeed -= migAcc(2, .42);
            }
        });
        b = w.worldX; a = w.worldY;
        let f = b + 2 / 3, l = b - 2 / 3;
        if (P.rightSprinting > 0 && bd(fg(Math.floor(b) + 1, Math.floor(-a) + 1), 'stairBlock') != 1) f += Math.floor(-w.xSpeed / 2) / 30;
        if (P.leftSprinting > 0 && bd(fg(Math.floor(b) - 1, Math.floor(-a) + 1), 'stairBlock') != 1) l += Math.floor(-w.xSpeed / 2) / 30;
        if (collision(f, a - 1.8333, 0, 1.1667, .1333)) { P.rightable = false; P.rightSprinting = 0; if (w.xSpeed < 0) w.xSpeed = 0; }
        if (collision(l, a - 1.8333, 0, 1.1667, .1333)) { P.leftable = false; P.leftSprinting = 0; if (w.xSpeed > 0) w.xSpeed = 0; }
        if (collision(b - 1 / 6, a - 2, 1 / 3, 0, .1333, false)) { c = false; if (w.ySpeed > 0) { w.ySpeed = -Math.abs(w.ySpeed / 2); w.worldY -= w.ySpeed / 30; } }
        if (!w.fly) {
            if (fg(bx, by + 1) === 'web' || fg(bx, by + 2) === 'web') { P.rightSprinting = P.leftSprinting = 0; w.xSpeed *= migDamp(.2); w.ySpeed *= migDamp(.2); }
            if (fg(bx, by) === 'ssd' || fg(bx, by) === 'slimeb') w.xSpeed *= migDamp(.5);
            if (fg(bx, by + 1) === 'wr' || fg(bx, by + 2) === 'wr') { P.rightSprinting = P.leftSprinting = 0; w.xSpeed *= migDamp(.7 + .3 * dS); w.ySpeed *= migDamp(.7 + .3 * dS); }
        }
        // mover (en pasitos, chocando)
        if (Math.abs(w.xSpeed) < migSpeed(.25)) w.xSpeed = 0;
        if (Math.abs(w.ySpeed) < migSpeed(.2)) {
            w.ySpeed = 0; b = w.worldX; a = w.worldY;
            if (!collision(b, a - 1 / 30, 0, 0, 1 / 30, false) && collision(b, a + 2 / 30, 0, 0, 1 / 30, false)) w.worldY += 1 / 30;
        } else {
            w.worldY -= w.ySpeed / 30;
            b = w.worldX; a = w.worldY;
            let dd = 0;
            for (dd = 0; dd <= Math.floor(Math.abs(w.ySpeed / 2)) && collision(b - (9 + w.xSpeed) / 30, a + (w.ySpeed / Math.abs(w.ySpeed / 2) * dd - 4) / 30, .6, 0, 1 / 30, false);) ++dd;
            w.worldY += w.ySpeed / Math.abs(w.ySpeed / 2) * dd / 30;
            a = w.worldY;
        }
        for (let s = 0; s < 5; s++) {
            if (sneakOrUse() && !P.falling && !w.fly) {               // agachado no se cae de las orillas
                if (w.xSpeed > 0) { if (!collision(b - .3, w.worldY, .5333, .6667, 1 / 6)) { w.xSpeed = 0; break; } }
                else if (w.xSpeed < 0 && !collision(b - .2333, w.worldY, .5333, .6667, 1 / 6)) { w.xSpeed = 0; break; }
            }
            w.worldX -= w.xSpeed / 5 / 30;
            b = w.worldX;
            for (let ff = 9; ff > 0 && collision(b - .3, a - .1333, .6, 1 / 30, .1, false) && !collision(b - .3, a - 1.8333, .6, 1 / 30, .1, false); ff--) { w.worldY -= 1 / 15; w.ySpeed = 0; a = w.worldY; }
        }
        // agua: aire y ahogarse
        const head2 = fg(bx, by + 2);
        if (head2 === 'sw' || head2 === 'wr' && (!(mbwom.water && mbwom.water[key(bx, by + 2)]) || getWater(bx, by + 2)[0] >= 9 || getWater(bx, by + 2)[1] >= 9)) {
            P.startUnderwaterTimer = 5;
            P.airTimer -= modOn('swim') ? 2 : 1;                       // (🏊 Let's Swimm: el aire se acaba el doble de rápido)
            if (effLv('waterbreathing')) { P.airTimer = 60; w.air = 11; }        // (poción de respirar bajo el agua)
            if (P.airTimer <= 0) { P.airTimer = 60; if (!(w.air > 0)) ouch(1, 1, 'water'); else w.air--; hud.dirty = true; }
            P.inWater = true;
        } else {
            if (w.air !== 11) hud.dirty = true;
            w.air = 11; P.airTimer = 30;
            if (P.startUnderwaterTimer <= 0) P.inWater = false; else P.startUnderwaterTimer--;
        }
        // 🔊 con la cabeza bajo el agua suena "underwater" (sin parar) y al salir, "splash"
        if (P.inWater && !P.uwSnd) { P.uwSnd = true; if (SFX()) SFX().loop('underwater', 'underwater', .8); }
        else if (!P.inWater && P.uwSnd) { P.uwSnd = false; if (SFX()) SFX().loop('underwater', null); snd('splash'); }
        if (P.falling) {
            w.xSpeed *= bd(fg(bx, by + 1), 'liquid') != null ? migDamp(.55) : migDamp(.6);
            w.ySpeed -= migAcc(2, .94);
        } else if (fg(bx, by) === 'ice' || fg(bx, by) === 'fice') w.xSpeed *= migDamp(.9);
        else w.xSpeed *= migDamp(.7);
        if (bd(fg(bx, by + 1), 'climbable') == 1 && !w.fly) {
            w.ySpeed *= migDamp(.75);
            if ((fg(bx, by + 1) === 'ladder' || fg(bx, by + 1) === 'rp') && P.sneaking && Math.abs(w.ySpeed) < 5) w.ySpeed = 0;
        }
        if (S.tick % (FPS / 25 * 15) === 0) {                     // daño por bloques (cada 0.6 s)
            if ((P.blockAtFeet === 'ct' || P.blockAtLegs === 'ct' || P.blockAtHead === 'ct') && !P.sneaking) ouch(1, 1, 'cactus');
            if (P.blockAtFeet === 'la' && P.falling || P.blockAtLegs === 'la' || P.blockAtHead === 'la') ouch(1, 5, 'lava');
            else if (P.blockAtFeet === 'ad' && P.falling || P.blockAtLegs === 'ad' || P.blockAtHead === 'ad') ouch(1, 5, 'acid');
            else if (P.blockAtFeet === 'magma' && !P.sneaking) ouch(1, 2, 'lava');
            if (P.blockAtFeet === 'fire' || P.blockAtLegs === 'fire' || P.blockAtHead === 'fire') ouch(1, 1, 'fire');   // 🔥 el bloque de fuego quema
        }
        P.keysX = false;
        if (!cantMove) {                                           // caminar y correr
            const ek = Math.max(.2, 1 + .2 * effLv('speed') - .15 * effLv('slowness'));      // (pociones de velocidad / lentitud)
            const sp = 2.2 * ek, spr = sp + 2.2 * ek;
            if (key2('right')) {
                if (P.rightable) {
                    P.xScale = -1;
                    w.xSpeed -= sneakOrUse() ? migAcc(.5, .7) : P.rightSprinting !== 0 ? migAcc(spr, .7) : migAcc(sp, .7);
                    P.keysX = true;
                }
            } else P.rightSprinting = 0;
            if (key2('left')) {
                if (P.leftable) {
                    P.xScale = 1;
                    w.xSpeed += sneakOrUse() ? migAcc(.5, .7) : P.leftSprinting !== 0 ? migAcc(spr, .7) : migAcc(sp, .7);
                    P.keysX = true;
                }
            } else P.leftSprinting = 0;
            // saltar / trepar
            P.jumpTimer--;
            if (key2('up') || autoJumpNow(bx, by)) {
                let jb = 0;
                const climbLow = bd(fg(bx, by), 'climbable') == 1 && bd(fg(bx, by + 1), 'climbable') != 1 && bd(fg(bx, by + 2), 'climbable') != 1 && bd(fg(bx, by + 3), 'climbable') != 1;
                const climbHere = bd(fg(bx, by + 1), 'climbable') == 1 && bd(fg(bx, by + 2), 'walkThroughBlockHit') == 1;
                if (climbLow || climbHere) {
                    if (c) {
                        if (w.fly) { w.ySpeed = migSpeed(7); w.worldY -= .1167; }
                        else {
                            jb = bd(fg(bx, by + 1), 'liquidCollision') == 1 ? 4.4 : 3;
                            if (w.ySpeed < 10) w.ySpeed += migAcc(jb, .7);
                            if (!P.falling) w.worldY -= jb / 2 / 30;
                        }
                    }
                } else if (P.jumpTimer <= 0) {
                    P.jumpTimer = (fg(bx, by) === 'st' && fg(bx, by + 1) !== 'st') ? Math.floor(12 * FPS / 25) : Math.floor(6 * FPS / 25);
                    if (c) {
                        if (fg(bx, by).substr(0, 3) === 'bed' && !P.falling) jb = 17;
                        else if (fg(bx, by) === 'web' || fg(bx, by + 1) === 'web') jb = 2;
                        else if (!P.falling) jb = 15 + 3 * effLv('jumpboost');    // (poción de salto)
                    }
                    if (jb > 0 && jb > w.ySpeed) { w.ySpeed = migSpeed(jb); w.worldY -= jb / 2 / 30; }
                } else if (w.fly && c && !P.falling) { w.ySpeed = migSpeed(7); w.worldY -= .1167; }
            }
            if (w.gamemode == 1 && w.fly && key2('down')) w.ySpeed -= migAcc(30, .7);
            // 🦘 (mod Double Jump) en el aire, volver a presionar saltar = otro salto (uno solo hasta tocar el suelo)
            const upNow = !!key2('up');
            if (!P.falling) P.djUsed = false;
            else if (upNow && !P.upPrev && !P.djUsed && c && !w.fly && w.gamemode != 3 && modOn('doublejump') && bd(fg(bx, by + 1), 'liquidCollision') != 1 && bd(fg(bx, by), 'climbable') != 1 && fg(bx, by) !== 'web') {
                P.djUsed = true;
                const dj = 15 + 3 * effLv('jumpboost');                 // (igual de alto que el primer salto)
                w.ySpeed = migSpeed(dj); w.worldY -= dj / 2 / 30;
                for (let i = 0; i < 7; i++) addPart({ x: w.worldX + (Math.random() - .5) * .7, y: -w.worldY + Math.random() * .2, vx: (Math.random() - .5) * .04, vy: -.005, life: 18, size: .13, col: 'rgba(255,255,255,.85)', glow: false });
                snd('pop', { vary: .3 });
            }
            P.upPrev = upNow;
        }
        // 🔊 pasos: cada cuadro que se camina suena el bloque de abajo (Game: distanceX > 1 -> blockSound)
        if (!w.fly && w.gamemode != 3 && !(w.dead > 0)) {
            P.distanceX += Math.abs(w.xSpeed) / 30;
            if (P.distanceX > 1) { P.distanceX = 0; if (!P.falling) blockSnd(fg(bx, by), 'step', bx, by, .6); }
        }
        P.wasFalling = P.falling;
        P.falling = false;
        P.rightable = P.leftable = true;
        if (sneakOrUse()) P.rightSprinting = P.leftSprinting = 0;
        if (P.leftSprinting > 0) P.leftSprinting++;
        if (P.rightSprinting > 0) P.rightSprinting++;
        if (P.leftSprinting >= 15 * FPS) P.leftSprinting = 0;
        if (P.rightSprinting >= 15 * FPS) P.rightSprinting = 0;
        if (w.food <= 300 || thirstLow()) P.leftSprinting = P.rightSprinting = 0;
    }

    // 🍗 ¿se puede comer? (Game.canEatFood: con hambre (≤ 900), o si cura y falta vida, o si tiene efectos)
    function canEat(id) {
        const f = bd(id, 'food'), w = W(); if (!f) return false;
        if (THIRST_OF[id] && thirstOn() && thirstVal() < 1000) return true;   // 🥤 (mod Thirst) con sed, lo que se bebe sí se toma
        return w.food <= 900 || (f.health != null && w.health < 20) || f.effects != null;
    }
    // ✨ efectos en el Player (Game.addEffect / manageEffects): regeneración, hambre, veneno
    function addEffect(type, duration, level) {
        const w = W(); if (!w.effects || typeof w.effects !== 'object') w.effects = {};
        w.effects[type] = { duration: duration, level: level || 1, potency: 1 };
        if (type === 'absorption') { w.mbweAbs = 4 * (level || 1); hud.dirty = true; }   // 💛 corazones dorados de más (se gastan primero)
        // vida al instante (pociones de curación / daño): como Game.manageEffects "heartsexponential", perLevel 2 / −3
        if (type === 'instanthealth' || type === 'instantdamage') {
            const per = type === 'instanthealth' ? 2 : -3, amt = per * 2 * Math.pow(2, Math.min(15, Math.max(0, (level || 1) - 1)));
            const nv = Math.floor(Math.min(20, w.health + amt));
            if (nv < Math.min(20, w.health)) ouch(1, w.health - nv, 'potion'); else w.health = nv;
            delete w.effects[type]; hud.dirty = true;
        }
    }
    // nivel de un efecto que tengo puesto (0 = no lo tengo)
    function effLv(type) { const E = W().effects; const e = E && E[type]; return (e && e.duration > 0) ? (e.level || 1) : 0; }
    window.mbwPlay.effect = effLv;
    // 🧪 el dibujo de cada efecto (assets/UI)
    const EFFECT_ICONS = { speed: 1987, slowness: 1989, poison: 1991, regeneration: 1993, strength: 1995, weakness: 1997, fireresistance: 1999, waterbreathing: 2001, jumpboost: 2003, invisibility: 2005, nightvision: 2007 };
    const EFFECT_NAMES = { speed: 'Speed', slowness: 'Slowness', jumpboost: 'Jump Boost', fireresistance: 'Fire Resistance', waterbreathing: 'Water Breathing', nightvision: 'Night Vision', invisibility: 'Invisibility', strength: 'Strength', weakness: 'Weakness', poison: 'Poison', regeneration: 'Regeneration', hunger: 'Hunger', wither: 'Wither', absorption: 'Absorption', resistance: 'Resistance' };
    // 🧪 tomar una poción (Game.useItem con "potion"): sus efectos y queda la botella vacía
    function potionOf(it) { const ex = it && it[3] && typeof it[3] === 'object' ? it[3] : {}; return { type: String(ex.type || 'empty'), splash: String(ex.category || '').toLowerCase() === 'splash', custom: Array.isArray(ex.effects) ? ex.effects : null }; }
    function potionEffects(po) {
        if (po.custom) return po.custom.map(function (e) { return [String(e.type), Number(e.duration) || 0, Number(e.level) || 1]; });
        const P = (D.potions || {})[po.type]; return P ? P.e : [];
    }
    function drinkable(it) { if (!it || it[0] !== 'potion') return false; const po = potionOf(it); return po.type !== 'empty'; }
    function applyPotion(po, who) {
        potionEffects(po).forEach(function (e) {
            if (who === PLAYER_ID) addEffect(e[0], e[1], e[2]);
            else {                                                     // a un mob: curación / daño al instante y veneno
                const m = mbwom.mobs[who]; if (!m) return;
                const und = m.type === 'zombie' || m.type === 'skeleton' || m.type === 'zombiepigman';
                if (e[0] === 'instanthealth' || e[0] === 'instantdamage') {
                    const per = (e[0] === 'instanthealth' ? 2 : -3) * (und ? -1 : 1), amt = per * 2 * Math.pow(2, Math.max(0, e[2] - 1));
                    if (amt < 0) hurtMob(who, -amt, 'potion', PLAYER_ID); else m.health = Math.min(maxHealth(m), (Number(m.health) || 0) + amt);
                } else if (e[0] === 'poison' && !und) hurtMob(who, Math.min(Math.max(0, (Number(m.health) || 0) - 1), 2 * e[2]), 'potion', PLAYER_ID);
                else if (e[0] === 'weakness' && isZVill(m) && villOn()) { if (mpFollow()) mpSend({ tipo: 'juego_vill', op: 'weak', id: who, s: mbwom.currentScene || 1 }); else m.mbweZV.wk = Date.now() + VWEAK_MS; }   // 🧟‍♂️ (para curarlo)
            }
        });
    }
    // 💥 poción arrojadiza: se rompe un poco adelante y le pega a todo lo que está cerca (también a ti si estás cerca)
    function splashPotion(it) {
        const w = W(), po = potionOf(it), mw = mouseWorld();
        const dx = mw.x - w.worldX, dy = mw.y - (-w.worldY + 1.5), d = Math.max(.01, Math.hypot(dx, dy)), r = Math.min(4, d);
        const px = w.worldX + dx / d * r, py = -w.worldY + 1.5 + dy / d * r;
        if (Math.hypot(px - w.worldX, py - (-w.worldY + 1)) < 2.5) applyPotion(po, PLAYER_ID);
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (m && Math.hypot(m.x - px, -m.y + .5 - py) < 2.5) applyPotion(po, id); }
        const P = (D.potions || {})[po.type], c = P && P.c ? 'rgb(' + P.c.map(function (v) { return Math.round(Math.min(1, v) * 255); }).join(',') + ')' : '#7fb2ff';
        for (let i = 0; i < 18; i++) addPart({ x: px + (Math.random() - .5) * .4, y: py, vx: (Math.random() - .5) * .14, vy: Math.random() * .12, g: .008, life: 30, size: .1, col: c });
        snd('glass' + ((Math.random() * 3 | 0) + 1));
        if (w.gamemode != 1) reduceSelected(1);
        hud.dirty = true;
    }
    function tickEffects() {
        const w = W(), E = w.effects;
        if (w.mbweAbs > 0 && !(E && E.absorption && E.absorption.duration > 0)) { w.mbweAbs = 0; hud.dirty = true; }   // 💛 se acabó la absorción
        if (!E || typeof E !== 'object') return;
        Object.keys(E).forEach(function (k) {
            const e = E[k]; if (!e || typeof e !== 'object') { delete E[k]; return; }
            if (S.tick % FPS === 0) { if (!(e.duration > 0)) { delete E[k]; return; } e.duration--; }
            const lv = e.level || 1;
            if (k === 'hunger') { if (w.food > 20 && S.tick % FPS === 0) w.food -= Math.floor(6.25 * lv); }
            else if (k === 'wither') { if (S.tick % Math.max(1, Math.floor(2 * FPS / Math.pow(2, lv - 1))) === 0) ouch(1, 1, 'wither'); }   // 💀 (este sí mata)
            else if (k === 'poison') { if (S.tick % Math.max(1, Math.floor(2 * FPS / Math.pow(2, lv))) === 0 && w.health > 1) ouch(1, 1, 'poison'); }
            else if (k === 'regeneration') { if (S.tick % Math.max(1, Math.floor(2.5 * FPS / Math.pow(2, lv))) === 0) { if (w.health < 20) w.health += 1; if (w.food < 1000) w.food += 50; hud.dirty = true; } }
        });
    }

    // hambre, curarse, vacío (Game.onCertainInterval)
    function intervals() {
        const w = W(), P = S.p, t = S.tick;
        if (!(w.dead > 0)) tickEffects();
        // 🎨→⛏ al pasar de creativo a supervivencia (o aventura): vida y hambre completas
        const gmNow = Number(w.gamemode) || 0;
        if (S.lastGm === 1 && (gmNow === 0 || gmNow === 2) && !(w.dead > 0)) { w.health = 20; w.food = 1000; w.mbweThirst = 1000; hud.dirty = true; }
        S.lastGm = gmNow;
        if (t % (300 * FPS / 25 | 0) === 0) { if (w.food / 100 < 1 && w.health > 5 && w.difficulty !== 'peaceful') ouch(1, 1, 'hunger'); }
        const dry = thirstOn() && thirstVal() < 100;                    // 🥤 (mod Thirst) muerto de sed: no se cura solo
        if (t % (156 * FPS / 25 | 0) === (45 * FPS / 25 | 0)) { w.food -= 3; if (w.food / 100 >= 6 && w.food / 100 <= 9 && !dry) w.health += 1; hud.dirty = true; }
        if (t % (63 * FPS / 25 | 0) === (33 * FPS / 25 | 0)) { if ((w.food / 100 > 9 && !dry) || w.difficulty === 'peaceful') { w.health += 1; hud.dirty = true; } }
        if (t % (27 * FPS / 25 | 0) === (FPS / 25 | 0)) {
            if (P.blockY < -5) ouch(1, 4, 'void');
            if (w.gamemode == 1 && P.blockY < -40 && !(w.dead > 0)) w.dead = 1;
            if (P.keysX) w.food -= 3;
            if (P.leftSprinting > 0 || P.rightSprinting > 0) w.food -= 5;
            tickFurnaces();
            tickBrewing();
        }
        if (w.food < 0) w.food = 0;
        if (w.health > 20 || w.gamemode == 1) w.health = 20;
        if (w.food > 1000 || w.gamemode == 1) w.food = 1000;
        w.health = Math.floor(w.health); w.food = Math.floor(w.food);
    }
    // 🔥 Hornos (Game.onCertainInterval → world.toSmelt): cada ~1 segundo. Si hay algo para fundir y combustible, el combustible se
    // gasta (carbón = 80 vueltas, madera = 15...), y cada 10 vueltas con fuego sale 1 objeto (≈ 10 s). La cubeta de lava deja la
    // cubeta vacía. Si la salida está llena (64) o es otra cosa, se detiene. Meter TNT al horno... explota.
    function tickFurnaces() {
        if (mpFollow()) return;
        const T = mbwom.toSmelt;
        if (!T || typeof T !== 'object') return;
        const nil = () => ['air', 0, 0, {}];
        const emptyIt = (v) => !Array.isArray(v) || !v[0] || v[0] === 'air' || v[0] === 'na' || !(Number(v[1]) >= 1);
        let changed = false;
        Object.keys(T).forEach(function (k) {
            const l = T[k];
            if (!l || typeof l !== 'object') { delete T[k]; return; }
            const m = /^blockX(-?\d+)Y(-?\d+)$/.exec(k); if (!m) return;
            const bx = +m[1], by = +m[2];
            if (fg(bx, by) !== 'oven') return;
            ['input', 'fuel', 'output'].forEach(function (q) { if (!Array.isArray(l[q])) l[q] = nil(); else if (l[q][1] === '') l[q][1] = 1; });
            if (l.fuelTimer == null) l.fuelTimer = 0;
            if (l.smeltTimer == null) l.smeltTimer = 0;
            const before = JSON.stringify(l);
            const inId = String(l.input[0]);
            // ¿lo de arriba se puede fundir y cabe en la salida? Si no (una espada, tierra...), el combustible NO se prende ni se gasta
            const into = bd(inId, 'smeltsInto');
            const out = l.output;
            const same = () => Array.isArray(into) ? (out[0] === into[0] && out[3] && out[3].type === into[1]) : out[0] === into;
            const canSmelt = into != null && !emptyIt(l.input) && Number(out[1]) < 64 && (emptyIt(out) || same());
            if (l.fuelTimer == 0 && !emptyIt(l.fuel) && canSmelt) {
                const fv = fuelOf(l.fuel[0]);                           // (🔥 con el mod More Fuel, también lo que es solo de madera)
                if (fv) {
                    l.fuelTimerTotal = fv; l.fuelTimer = fv;
                    if (l.fuel[1] == 1) { if (l.fuel[0] === 'lbk') l.fuel = ['bk', 1, 0, {}]; else l.fuel = nil(); }
                    else l.fuel[1]--;
                }
            }
            if (l.fuelTimer > 0) {
                l.fuelTimer--;
                if (canSmelt) {
                    l.smeltTimer += 1;
                    if (l.smeltTimer >= 10) {
                        l.smeltTimer = 0;
                        l.input[1]--;
                        if (inId === 'TNT') { if (l.input[1] <= 0) l.input = nil(); explode(bx, by, 5, PLAYER_ID); changed = true; return; }
                        if (emptyIt(out)) l.output = Array.isArray(into) ? [into[0], 0, 0, { type: into[1] }] : [into, 0, 0, {}];
                        l.output[1] = (Number(l.output[1]) || 0) + 1;
                        if (l.output[0] === 'ii' && nearMe(bx + .5, -by, 10)) ach(8);
                        if (l.input[1] <= 0) l.input = nil();
                    }
                }
            } else l.smeltTimer = 0;
            if (emptyIt(l.input)) l.input = nil();
            if (emptyIt(l.fuel)) l.fuel = nil();
            if (emptyIt(l.output)) l.output = nil();
            if (JSON.stringify(l) !== before) { changed = true; netMark(bx, by); }
        });
        if (changed && typeof window.playerInvFurnaceTick === 'function') window.playerInvFurnaceTick();
    }
    function deathCheck() {
        const w = W();
        if (!(w.health <= 0 || (w.dead | 0) !== 0)) { if (deathUi.el && deathUi.el.style.display === 'flex') deathUi.hide(); return; }   // (revivió por otro lado: /heal, el anfitrión...)
        w.dead = (w.dead | 0) + 1;
        if (w.dead === 1) {
            S.deathPos = { x: Number(w.worldX), y: Number(w.worldY), s: mbwom.currentScene || 1, v: (S.lastHurt && S.lastHurt.c) === 'void' };   // ↩ para /back
            const by = (S.mp && S.lastPvp && Date.now() - S.lastPvp.t < 5000) ? S.lastPvp.name : '';
            const drec = deathSave(lockMeUid(), myNameNet(), S.deathPos);   // 💀 (se guarda en el mundo: se ve en el editor y /back sirve aunque recargues)
            if (S.mp) mpSend({ tipo: 'juego_muerte', autor: myNameNet(), por: by, uid: lockMeUid(), dr: drec });
            flashMsg(by ? tr('mpplay_killed_by', '💀 {name} defeated you').replace('{name}', by) : tr('play_dead', '💀 You died'));
            S.dropped = false; S.respawnReq = false;
            deathUi.show(by ? tr('mpplay_killed_by', '💀 {name} defeated you').replace('{name}', by).replace('💀 ', '') : deathText(), Math.floor(Number(w.experience) || 0));
            for (let i = 0; i < 18; i++) addPart({ x: w.worldX + (Math.random() - .5) * .8, y: -w.worldY + Math.random() * 1.8, vx: (Math.random() - .5) * .06, vy: Math.random() * .05, life: 30, size: .12, col: Math.random() < .5 ? '#d8d8d8' : '#9a9a9a' });   // 💨
        }
        if (w.dead === 30 && !S.dropped) { S.dropped = true; dropAll(); }
        if (w.dead <= 30 || !S.respawnReq) return;                       // ☠ pantalla de muerte: espera a "Respawn"
        if (!S.dropped) { S.dropped = true; dropAll(); }
        S.respawnReq = false; deathUi.hide();
        w.xSpeed = 0; w.ySpeed = 0; w.health = 20; w.food = 1000; w.mbweThirst = 1000; w.dead = 0;
        if ((mbwom.currentScene || 1) !== 1 && dimReady(1)) { stopSpect(true); changeDim(1, 'respawn'); }    // (como el juego: se revive en el Overworld)
        const sp = spawnPoint();
        w.worldX = sp.x; w.worldY = sp.y;
        S.p = newPlayer();
        hud.dirty = true;
        camSnap();
        if (S.deathPos) say('[INFO] 💡 ' + tr('play_back_tip', 'Type /back to go back to where you died.'));
    }
    function dropAll() {
        const w = W();
        if (gameRule('keepinventory') != true) {                      // suelta todo (como el juego)
            const list = inv();
            for (let i = 0; i < 45; i++) if (!isEmpty(list[i])) { addDrop(list[i][0], w.worldX, w.worldY, list[i][1], list[i][2], list[i][3]); list[i] = empty(); }
            for (let i = 0; i < 4; i++) { const ar = w.armors[i]; if (ar && ar[0] && ar[0] !== 'air') addDrop(ar[0], w.worldX, w.worldY, 1, ar[1], ar[2]); w.armors[i] = ['air', 0, {}]; }
            dropXP(w.worldX, w.worldY - .5, Math.floor(.5 * (Number(w.experience) || 0)), 0, true);   // la mitad de la experiencia
            w.experience = 0;
        }
    }
    // ☠ por qué morí (lo último que me dolió)
    function deathText() {
        const h = S.lastHurt || {}, c = h.c || '', mob = h.nm ? String(h.nm) : h.mob ? (D.mobs[h.mob] && D.mobs[h.mob].name) || h.mob : '';   // (🤖 un NPC: su nombre)
        const T = {
            attack: mob ? tr('death_slain_by', 'You were slain by {mob}') : tr('death_slain', 'You were slain'),
            arrow: mob ? tr('death_shot_by', 'You were shot by {mob}') : tr('death_shot', 'You were shot'),
            fall: tr('death_fall', 'You fell from a high place'), lava: tr('death_lava', 'You tried to swim in lava'), acid: tr('death_acid', 'You fell into acid'),
            fire: tr('death_fire', 'You went up in flames'), burning: tr('death_fire', 'You went up in flames'), water: tr('death_drown', 'You drowned'),
            explosion: tr('death_boom', 'You blew up'), hunger: tr('death_starve', 'You starved to death'), thirst: tr('death_thirst', 'You died of thirst'), cactus: tr('death_cactus', 'You were pricked to death'),
            suffocate: tr('death_suffocate', 'You suffocated in a wall'), void: tr('death_void', 'You fell out of the world'), poison: tr('death_poison', 'You were poisoned'),
            lightning: tr('death_lightning', 'You were struck by lightning'), wither: tr('death_wither', 'You withered away'), anvil: tr('death_anvil', 'You were squashed by a falling anvil')
        };
        return (T[c] || tr('death_generic', 'You died')).replace('{mob}', mob);
    }
    const deathUi = {
        el: null,
        show: function (why, score) {
            if (!document.getElementById('mbw-play-hud')) return;
            if (!this.el) {
                const el = this.el = document.createElement('div');
                el.className = 'ph-death';
                el.innerHTML = '<div class="ph-death-in"><h2></h2><div class="ph-death-why"></div><div class="ph-death-score"></div><div class="ph-death-back"></div><button type="button" class="ph-death-re"></button><button type="button" class="ph-death-quit"></button></div>';
                el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
                el.querySelector('.ph-death-re').addEventListener('click', function (e) { e.stopPropagation(); S.respawnReq = true; this.disabled = true; });
                el.querySelector('.ph-death-quit').addEventListener('click', function (e) { e.stopPropagation(); if (window.mbwPlayMenu && window.mbwPlayMenu.open) window.mbwPlayMenu.open(); });
                document.getElementById('mbw-play-hud').appendChild(el);
            }
            const el = this.el;
            el.querySelector('h2').textContent = tr('death_title', 'You died!');
            el.querySelector('.ph-death-why').textContent = why || '';
            el.querySelector('.ph-death-score').innerHTML = '';
            const sc = document.createElement('span'); sc.textContent = tr('death_score', 'Score') + ': '; const b = document.createElement('b'); b.textContent = String(score || 0);
            el.querySelector('.ph-death-score').appendChild(sc); el.querySelector('.ph-death-score').appendChild(b);
            const re = el.querySelector('.ph-death-re'); re.textContent = tr('death_respawn', 'Respawn'); re.disabled = true;
            el.querySelector('.ph-death-quit').textContent = tr('death_menu', 'Menu');
            el.querySelector('.ph-death-back').textContent = '💡 ' + tr('death_back_tip', 'After you respawn, type /back to come back here.');
            setTimeout(function () { re.disabled = false; }, 900);           // (un ratito, para no darle sin querer)
            el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
            el.style.display = 'flex';
        },
        hide: function () { if (this.el) { this.el.style.display = 'none'; this.el.classList.remove('show'); } }
    };
    window.mbwPlay.respawn = function () { S.respawnReq = true; };
    function spawnPoint() {
        return spGet() || ((S.scene || 1) === (mbwom.currentScene || 1) ? { x: S.start.x, y: S.start.y } : safeSpot(dimWidth() / 2, -120));
    }
    // 🏠 el spawn / /home del mundo. En el archivo del juego va como [x, y] (World.js saveItem("spawnPoint" + escena, [x, y]))
    function spGet() {
        const s = mbwom.spawnPoint;
        if (Array.isArray(s) && s.length >= 2 && isFinite(Number(s[0])) && isFinite(Number(s[1]))) return { x: Number(s[0]), y: Number(s[1]) };
        if (s && typeof s === 'object' && isFinite(Number(s.x)) && isFinite(Number(s.y))) return { x: Number(s.x), y: Number(s.y) };
        return null;
    }
    function spSet(x, y) {
        mbwom.spawnPoint = [Number(x), Number(y)];
        mbwom.world['spawnPoint' + (mbwom.currentScene || S.scene || 1)] = mbwom.spawnPoint;
    }
    window.mbwPlay.spawnGet = spGet;
    window.mbwPlay.bgBase = function () { const sp = spGet() || S.start; return sp && isFinite(Number(sp.y)) ? -Number(sp.y) : null; };   // 🏔 (main.js) a qué altura está "el suelo" para el fondo

    // ------------------------------------------------------------------ mobs (Entity_Mob.run)
    function mobBounds(id) {
        if (id === PLAYER_ID) { const w = W(); return { l: w.worldX - .4, r: w.worldX + .4, t: w.worldY - 1.9, b: w.worldY }; }
        if (isRemoteId(id)) return plBounds(id);
        const m = mbwom.mobs[id]; if (!m) return null;
        if (isWither(m)) return { l: m.x - .85, r: m.x + .85, t: m.y - 3.4, b: m.y };   // 💀 (grandote)
        if (isGolem(m)) return { l: m.x - .7, r: m.x + .7, t: m.y - 3.8, b: m.y };     // 🛡 (el doble de alto)
        const a = D.mobs[m.type]; const cb = (a && a.collisionBounds) || { x: -.4, y: -1.8, w: .8, h: 1.8 };
        let k = (m.babyTimer > 0) ? .7 : 1;
        if ((m.type === 'slime' || m.type === 'magmacube') && m.size > 0) k *= m.size / 2 + .5;
        return { l: m.x + cb.x * k, r: m.x + (cb.x + cb.w) * k, t: m.y + cb.y * k, b: m.y + (cb.y + cb.h) * k };
    }
    function cbounds(m) {
        if (isGolem(m)) return { left: -.6, right: .6, top: -3.7, bottom: 0, width: 1.2, height: 3.7 };   // 🛡
        const a = D.mobs[m.type]; const cb = (a && a.collisionBounds) || { x: -.4, y: -1.8, w: .8, h: 1.8 };
        let k = (m.babyTimer > 0) ? .7 : 1;
        if ((m.type === 'slime' || m.type === 'magmacube') && m.size > 0) k *= m.size / 2 + .5;
        return { left: cb.x * k, right: (cb.x + cb.w) * k, top: cb.y * k, bottom: (cb.y + cb.h) * k, width: cb.w * k, height: cb.h * k };
    }
    const intersects = (A, B) => !(B.r <= A.l || B.l >= A.r || B.t >= A.b || B.b <= A.t);
    function tmpOf(id) {
        let d = S.tmp.get(id);
        if (!d) { d = { keys: { left: false, right: false, up: false }, leftable: true, rightable: true, wasFallingAndNotFalling: 0, following: false, isFrightened: false, followPoint: { x: 0, y: 0 }, followMin: .5, followMax: 12, hurt: 0 }; S.tmp.set(id, d); }
        return d;
    }
    function alignment(m) { if (m.aggro != null) return m.aggro; const a = D.mobs[m.type] || {}; return a.hostile ? 'hostile' : a.neutral ? 'neutral' : 'passive'; }
    // (Entity_Mob.mobIsAggro) hostil, enojado, el pollo cuando se quema, o el lobo / gólem de nieve persiguiendo a su presa
    function isAggro(m) {
        const a = D.mobs[m.type] || {};
        if (alignment(m) === 'hostile' || m.aggressiveness > 0) return true;
        if (a.hostileOnFire == 1 && m.__id && tmpOf(m.__id).onFire > 0) return true;
        const t = m.target != null && !isPl(m.target) ? mbwom.mobs[m.target] : null;
        return !!(a.randomlyHostileTowards && t && a.randomlyHostileTowards[t.type]);
    }
    // (Entity_Mob.mobCalculateTarget) a quién persigue / mira cada mob:
    //  • los hostiles persiguen al Player (si no está en creativo / espectador); los neutrales solo si les pegan (y su grupo con ellos)
    //  • los pacíficos que se asustan (cerdo, vaca, oveja, pollo, conejo) corren sin rumbo un rato después de que les pegan
    //  • el lobo a veces caza ovejas y pollos; el gólem de nieve ataca a los monstruos que tiene cerca
    //  • los animales siguen al Player si tiene en la mano su comida (trigo, zanahoria, semillas...)
    //  • el lobo domesticado sigue a su dueño y se teletransporta a su lado si se queda lejos (si no está sentado)
    function calcTarget(id, m, a, d) {
        const w = W();
        m.__id = id;
        if (alignment(m) === 'passive' && !isAggro(m) && (a.doFrightenedRunning != 1 || Math.random() < 1 / (30 * FPS))) { m.target = null; m.focus = null; }
        if (m.target === PLAYER_ID) { if (w.dead > 0) { m.target = null; m.aggressiveness = 0; } }
        else if (isRemoteId(m.target)) { if (!remoteOf(m.target)) { m.target = null; m.aggressiveness = 0; if (m.focus === m.target) m.focus = null; } }
        else if (m.target != null && (!mbwom.mobs[m.target] || mbwom.mobs[m.target].dead > 0)) { m.target = null; m.aggressiveness = 0; }
        if (m.tamed && isPl(m.target)) { m.target = null; m.aggressiveness = 0; }
        if (isRemoteId(m.focus) && !remoteOf(m.focus)) m.focus = null;
        if (w.gamemode == 3) { if (m.target === PLAYER_ID) { m.target = null; m.aggressiveness = 0; } if (m.focus === PLAYER_ID) m.focus = null; }
        if (a.randomlyHostileTowards && !(a.tameable && m.tamed)) {
            if (m.target == null) {
                if (Math.random() < (a.randomlyHostileChance || 0)) {
                    let best = '', bd2 = 1e3;
                    for (const k in mbwom.mobs) { const o = mbwom.mobs[k]; if (!o || k === id || !a.randomlyHostileTowards[o.type] || o.dead > 0) continue; const dd = Math.pow(o.x - m.x, 2) + Math.pow(o.y - m.y, 2); if (dd < bd2) { bd2 = dd; best = k; } }
                    if (best && bd2 < 64) m.target = best;
                }
            } else if (m.target !== PLAYER_ID && Math.random() < (a.randomlyForgetHostility || 0) && mbwom.mobs[m.target] && a.randomlyHostileTowards[mbwom.mobs[m.target].type]) m.target = null;
        }
        d.isFrightened = a.doFrightenedRunning == 1 && m.target != null;
        d.followMin = .5; d.followMax = 12; d.following = false; d.teleportWhenAway = 0;
        let near = true, busy = false;
        if (isAggro(m)) {
            if (m.target == null) {
                if (!mpAuth()) { if (w.gamemode != 1 && w.gamemode != 3) m.focus = m.target = PLAYER_ID; }
                else { const np = nearestPl(m); if (np) m.focus = m.target = np; }             // 🎮 el jugador más cercano
            } else {
                // 🎮 si persigue a un jugador y otro le queda mucho más cerca, a veces se cambia (si no está enojado con el primero)
                if (mpAuth() && isPl(m.target) && !(m.aggressiveness > 0) && Math.random() < 1 / FPS) {
                    const np = nearestPl(m), a1 = plPos(m.target), a2 = np && plPos(np);
                    if (np && np !== m.target && a1 && a2 && Math.hypot(a2.x - m.x, a2.y - m.y) + 3 < Math.hypot(a1.x - m.x, a1.y - m.y)) m.target = np;
                }
                m.focus = m.target;
            }
        } else {
            if ((m.breedTimer > 0 || m.babyTimer > 0) && breedFocus(id, m)) busy = true;             // 🐣 busca pareja / sigue a sus papás
            else if (a.followItems && a.followItems[selType()] && w.gamemode != 3 && Math.pow(w.worldX - m.x, 2) + Math.pow(w.worldY - m.y, 2) < 49) { m.focus = PLAYER_ID; busy = true; }
            else if (a.followItems && mpAuth()) {                         // 🎮 también siguen a otro jugador con su comida en la mano
                const R = window.mbwMpPlay.remotes;
                for (const k in R) { const r = remoteOf(RP + k); if (r && r.it && a.followItems[r.it] && Math.pow(r.tx - m.x, 2) + Math.pow(r.ty - m.y, 2) < 49) { m.focus = RP + k; busy = true; break; } }
            }
        }
        if (!busy) {
            if (a.tameable == 1 && m.tamed) { if (m.target == null) { m.focus = PLAYER_ID; near = false; d.followMin = 4; d.followMax = 20; if (!m.sitting) d.teleportWhenAway = 20; } }
            else if (alignment(m) !== 'hostile' && !(m.aggressiveness > 0) && !isAggro(m)) m.focus = null;
        }
        if (isPl(m.focus)) {
            const fp = plPos(m.focus);
            if (fp) { d.followPoint.x = fp.x; d.followPoint.y = fp.y - .95; d.following = true; }
        } else if (m.focus != null && mbwom.mobs[m.focus]) {
            const ob = mobBounds(m.focus);
            d.followPoint.x = (ob.l + ob.r) / 2; d.followPoint.y = (ob.t + ob.b) / 2; d.following = true;
        }
        if (d.teleportWhenAway > 0 && m.focus === PLAYER_ID && Math.hypot(w.worldX - m.x, w.worldY - m.y) > d.teleportWhenAway) { m.x = w.worldX; m.y = w.worldY; m.speedX = 0; m.speedY = 0; }
    }
    // El enderman se teletransporta a veces solo, y cuando le pegan (1 de cada 3): a un lugar libre cerca (aproximado)
    function teleportMob(m) {
        for (let n = 0; n < 24; n++) {
            const x = Math.floor(m.x + (Math.random() * 32 - 16)), y0 = Math.floor(-m.y) + Math.floor(Math.random() * 16 - 8);
            for (let y = y0; y > y0 - 8 && y > 0; y--) {
                if (bd(fg(x, y - 1), 'walkThroughBlock') != 1 && bd(fg(x, y - 1), 'liquid') == null && fg(x, y) === 'air' && fg(x, y + 1) === 'air' && fg(x, y + 2) === 'air') { sndAt('tp1', m.x, m.y); m.x = x + .5; m.y = -y; m.speedX = m.speedY = 0; sndAt('tp2', m.x, m.y); return true; }
            }
        }
        return false;
    }
    function maxHealth(m) { if (isWither(m)) return WTH_HP; if (isGolem(m)) return GOLEM_HP; const a = D.mobs[m.type] || {}; if ((m.type === 'slime' || m.type === 'magmacube') && m.size > 0) return Math.pow(2, m.size) * (a.health || 4) / 2; return a.health || 10; }
    // ✨ partículas: un mob lastimado (unas chispitas rojas) y comiendo (migajas del color de la comida)
    function hurtParts(id, m, amount) {
        if (OPTS.particles === 'none') return;
        const b = mobBounds(id); if (!b) return;
        const n = Math.min(10, 3 + Math.ceil(amount));
        for (let i = 0; i < n; i++) addPart({ x: b.l + Math.random() * (b.r - b.l), y: -(b.t + Math.random() * (b.b - b.t)), vx: (Math.random() - .5) * .07, vy: Math.random() * .06, g: .006, life: 16, size: .08, col: Math.random() < .6 ? '#c81e1e' : '#ff5a5a' });
    }
    const crumbCol = {};
    function eatParts(id) {
        if (OPTS.particles === 'none') return;
        let cols = crumbCol[id];
        if (!cols) {
            cols = ['#b5793b', '#8a5a2b'];
            try {                                                       // (los colores de su dibujo)
                const im = iconFor(id, {}), cv = document.createElement('canvas'); cv.width = cv.height = 8;
                const c = cv.getContext('2d'); c.drawImage(im, 0, 0, 8, 8); const d = c.getImageData(0, 0, 8, 8).data, L = [];
                for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) L.push('rgb(' + d[i] + ',' + d[i + 1] + ',' + d[i + 2] + ')');
                if (L.length > 3) cols = L;
            } catch (e) { /* nada */ }
            crumbCol[id] = cols;
        }
        const w = W(), dir = S.p && S.p.xScale < 0 ? -1 : 1;
        for (let i = 0; i < 3; i++) addPart({ x: w.worldX + dir * .35 + (Math.random() - .5) * .2, y: -w.worldY + 1.45, vx: dir * Math.random() * .04, vy: Math.random() * .05, g: .006, life: 18, size: .07, col: cols[Math.random() * cols.length | 0] });
    }
    function hurtMob(id, amount, cause, by) {
        const m = mbwom.mobs[id]; if (!m || m.dead > 0) return;
        if (isWither(m) && !witherCanHurt(m, cause, by, id)) return;
        if (isGolem(m) && (cause === 'fall' || cause === 'water' || cause === 'cactus')) return;   // 🛡 (no le hace nada caer ni ahogarse)
        if (villOn() && by) golemHurtHook(id, m, by);                    // 🛡 le pegaron a él o a un aldeano: se enoja     // 💀 (apareciendo, sus propias calaveras, fuego, flechas con armadura)
        if (isNpc(m) && isPl(by)) tmpOf(id).npcHitBy = { who: by, at: Date.now() };   // 🤖 le pegó un jugador: se defiende
        if (by === PLAYER_ID && cause === 'attack') amount = Math.max(.5, amount + 3 * effLv('strength') - 4 * effLv('weakness'));   // (pociones de fuerza / debilidad)
        const a = D.mobs[m.type] || {};
        if (!isFinite(Number(m.health))) m.health = maxHealth(m);
        if (m.type === 'cow' && m.variant === 'cowctus' && cause === 'cactus') return;
        m.health = Math.round(m.health - amount);
        if (amount > 0) { mobSnd(m, 'hurt'); hurtParts(id, m, amount); }
        if (by) m.lastDamageID = by;
        if (cause === 'lava' || cause === 'fire') tmpOf(id).onFire = 8 * FPS;     // (si muere quemándose suelta la carne cocida)
        if ((cause === 'attack' || cause === 'projectile') && by && by !== id) {
            m.target = by;
            if (a.groupAttack && isPl(by)) {
                for (const k in mbwom.mobs) { const o = mbwom.mobs[k]; if (o && o.type === m.type && !o.tamed && Math.abs(o.x - m.x) < 15 && Math.abs(o.y - m.y) < 9) { o.target = by; if (alignment(o) !== 'passive') o.aggressiveness = Math.random() * FPS * 50 + 100 * FPS; } }
            }
            if (alignment(m) !== 'passive') m.aggressiveness = Math.random() * FPS * 50 + 100 * FPS;
        }
        const d = tmpOf(id); d.hurt = 10;
        if (a.teleports && m.health > 0 && Math.random() < (a.teleportOnDamageChance || 0)) teleportMob(m);
        if (Math.random() < 1 / 3) d.keys.up = true;
    }
    // Lo que suelta un mob al morir (Entity_Mob.killMob, tal cual): sus drops (con "botín" del encantamiento Looting, si murió
    // quemándose suelta la carne cocida, la oveja suelta lana de su color si no estaba trasquilada, los bebés no sueltan...),
    // lo que traía en las manos / su armadura / la silla, y experiencia si lo mató el Player (o su lobo).
    const KILL_ACH = { pig: 12, cow: 13, sheep: 14, zombie: 15, skeleton: 16, spider: 17, nethereye: 18, blaze: 19, enderman: 20, creeper: 21, enderdragon: 36, slime: 37, magmacube: 38, zombiepigman: 41 };
    function killMob(id, m) {
        const a = D.mobs[m.type] || {};
        if (isNpc(m)) npcDied(id, m);                                   // 🤖 suelta todo y vuelve después
        if (isGolem(m) && !mpFollow()) golemLoot(m);                    // 🛡 hierro y amapolas
        if (isVill(m) && villOn() && m.lastDamageID && mbwom.mobs[m.lastDamageID] && mbwom.mobs[m.lastDamageID].type === 'zombie') zvMake(m);   // 🧟‍♂️ (mod Villagers)
        const d = tmpOf(id);
        m.dead = 1;
        // 🏆 logro de matar (al que lo mató; si fue otro jugador, se le manda a él)
        let ka = KILL_ACH[m.type];
        if (m.type === 'cow' && m.variant) ka = 13;
        if (m.type === 'chicken' && d.onFire > 0) ka = 22;
        if (ka != null) { if (m.lastDamageID === PLAYER_ID) ach(ka); else if (mpAuth() && isRemoteId(m.lastDamageID)) mpSend({ tipo: 'juego_logro_dar', a: m.lastDamageID.slice(RP.length), i: ka }); else { const K = m.lastDamageID && mbwom.mobs[m.lastDamageID]; if (isNpc(K) && npcRoster()[K.mbweNPC.id]) npcAch(npcRoster()[K.mbweNPC.id], ka); } }
        // 🎮 si lo mató otro jugador, la experiencia le sale a ÉL, en su pantalla (lo que suelta cae al suelo y lo ven todos)
        const lootTo = (mpAuth() && isRemoteId(m.lastDamageID)) ? m.lastDamageID.slice(RP.length) : null;
        if (lootTo) S.lootTo = [];
        try { killMobLoot(id, m, a, d, !!lootTo); } finally {
            if (lootTo) { const l = S.lootTo; S.lootTo = null; if (l.length) mpSend({ tipo: 'juego_botin', a: lootTo, l: l }); }
        }
    }
    function killMobLoot(id, m, a, d, remoteKill) {
        mobSnd(m, 'death');
        if (m.type === 'enderdragon' && SFX()) SFX().music('enderdragondeath');
        if (gameRuleOn('domobloot')) {
            const ex = selExtra();
            const loot = ex.looting3 != null ? 1 : ex.looting2 != null ? 2 / 3 : ex.looting1 != null ? 1 / 3 : 0;
            let list = [];
            if (m.defaultDrops !== false && m.defaultDrops !== 0) list = list.concat(a.drops || []);
            if (Array.isArray(m.drops)) list = list.concat(m.drops);
            const rnd = { 0: Math.random() };
            const onFire = d.onFire > 0;
            const cmp = { '==': (x, y) => x == y, '!=': (x, y) => x != y, '>=': (x, y) => parseFloat(x) >= y, '>': (x, y) => parseFloat(x) > y, '<=': (x, y) => parseFloat(x) <= y, '<': (x, y) => parseFloat(x) < y };
            for (let k = list.length - 1; k >= 0; k--) {
                const n = list[k];
                if (!n || !n.type) continue;
                if (n.onFire === true && !onFire) continue;
                if (n.onFire === false && onFire) continue;
                if (n.properties && typeof n.properties === 'object') {
                    let bad = false;
                    for (const q in n.properties) { const pr = n.properties[q]; if (Array.isArray(pr) && cmp[pr[0]] && !cmp[pr[0]](m[q] === undefined ? (pr[1] === false ? false : m[q]) : m[q], pr[1])) { bad = true; break; } }
                    if (bad) continue;
                }
                if ((n.isBaby == true) !== (m.babyTimer > 0)) continue;
                if (n.isVariant != null && (m.variant != n.isVariant || (('' === m.variant || m.variant == null) && n.isVariant === 'normal'))) continue;
                if (n.isDimension != null && (mbwom.currentScene || 1) != n.isDimension) continue;
                if (n.isSheared != null && !!m.sheared !== !!n.isSheared) continue;
                if (n.rare) {
                    const rn = n.rare.randomNum || 0; if (rnd[rn] == null) rnd[rn] = Math.random();
                    const v = rnd[rn] * (1 - (n.rare.lootingBonusChances || 0) * loot);
                    if (v < n.rare.lowerBound || v >= n.rare.upperBound) continue;
                }
                let q = n.quantity | 0;
                if (n.randomBonus != null) q += Math.random() * (n.randomBonus + 1) | 0;
                if (n.lootBonus != null) q += (.6 * Math.random() + .4) * loot * (n.lootBonus + 1) | 0;
                const xe = n.extras ? JSON.parse(JSON.stringify(n.extras)) : {};
                if (n.setColor && m.color != null) xe.type = m.color;
                if (q > 0) addDrop(n.type, m.x, m.y - .5, q, n.damage || 0, xe);
            }
            const it = (v) => Array.isArray(v) && v[0] && v[0] !== 'air' && Number(v[1]) > 0;
            const hand = Array.isArray(m.handItems) ? m.handItems : [], hch = Array.isArray(m.handDropChances) ? m.handDropChances : [];
            for (let i = 0; i < 2; i++) if (it(hand[i]) && Math.random() < (Number(hch[i]) || 0) + .01 * loot) addDrop(hand[i][0] === 'wd1' ? 'wd' : hand[i][0], m.x, m.y - .5, hand[i][1], hand[i][2], hand[i][3]);
            const arm = Array.isArray(m.armor) ? m.armor : [], ach = Array.isArray(m.armorDropChances) ? m.armorDropChances : [];
            for (let i = 0; i < 4; i++) if (it(arm[i]) && Math.random() < (Number(ach[i]) || 0) + .01 * loot) addDrop(arm[i][0], m.x, m.y - .5, arm[i][1], arm[i][2], arm[i][3]);
            if (it(m.saddleItem)) addDrop(m.saddleItem[0], m.x, m.y - .5, m.saddleItem[1], m.saddleItem[2], m.saddleItem[3]);
        }
        const byPlayer = m.lastDamageID === PLAYER_ID || remoteKill || (m.lastDamageID && mbwom.mobs[m.lastDamageID] && mbwom.mobs[m.lastDamageID].type === 'wolf' && mbwom.mobs[m.lastDamageID].tamed);
        if (byPlayer) dropXP(m.x, m.y - .5, a.xp || 0);
        if ((m.type === 'slime' || m.type === 'magmacube') && m.size > 1) {   // los slimes grandes se parten en chicos (y sueltan experiencia)
            dropXP(m.x, m.y - .5, Math.pow(2, m.size - 1) | 0);
            const keep = S.lootTo; S.lootTo = null;             // (los slimes chicos sí salen en el mundo de todos)
            for (let i = 0; i < 2; i++) spawnMob(m.type, m.x + (i ? .3 : -.3), m.y, { size: m.size - 1 });
            S.lootTo = keep;
        }
    }

    // ------------------------------------------------------------------ ✨ experiencia (Game.dropXP / world.experience)
    // 100 de experiencia = 1 nivel. Las bolitas caen, se juntan hacia el Player cuando está cerca y al tocarlo se suman.
    // Al morir se suelta la mitad (en una bolita) y se pierde el resto (si la regla keepInventory está apagada).
    // (Cómo se mueven las bolitas no viene en el código decompilado: es aproximado.)
    function dropXP(x, y, v, extra, one) {
        v = Math.max(0, v + Math.random() * (extra || 0));
        if (!v) return;
        if (S.lootTo) { S.lootTo.push(['x', x, y, v]); return; }
        const n = one ? 1 : Math.max(1, Math.log(v) / Math.log(2.5)) | 0;
        const each = Math.floor(v / n);
        for (let i = 0; i < n; i++) {
            const val = i === n - 1 ? v : each; v -= each;
            S.orbs.push({ x: x, y: y, vx: migSpeed(6 * Math.random() - 3), vy: migSpeed(6 * Math.random() - 3), v: val, age: 0 });
        }
    }
    function tickOrbs() {
        const w = W();
        for (let i = S.orbs.length - 1; i >= 0; i--) {
            const o = S.orbs[i];
            if (simFar(o.x)) continue;
            o.age++;
            const dx = w.worldX - o.x, dy = (w.worldY - .9) - o.y, dist = Math.hypot(dx, dy);
            const alive = !(w.dead > 0) && w.gamemode != 3;
            if (alive && o.age > 15 && dist < 6) { const f = (1 - dist / 6) * .9 + .2; o.vx += dx / dist * f; o.vy += dy / dist * f; o.vx *= .88; o.vy *= .88; }
            else { o.vy = Math.min(migSpeed(14), o.vy + .4); o.vx *= .9; }
            const nx = o.x + o.vx / 30, ny = o.y + o.vy / 30;
            if (dist < 6 && alive) { o.x = nx; o.y = ny; }
            else {
                if (!collision(nx - .1, o.y - .2, .2, 0, .1, true, true)) o.x = nx; else o.vx = 0;
                if (collision(o.x - .1, ny, .2, 0, .1, true, true)) o.vy = 0; else o.y = ny;
            }
            if (o.age > 300 * FPS || o.y > 10) { S.orbs.splice(i, 1); continue; }
            if (alive && o.age > 15 && dist < .9) {
                const xp0 = Number(w.experience) || 0;
                w.experience = Math.max(0, Math.min(1e6, Math.floor(xp0 + o.v)));
                // 🔊 Entity_XP: "levelup" cada 500 de experiencia; si no, uno de los 5 "orb"
                sndAt(Math.floor(xp0 / 500) !== Math.floor(w.experience / 500) ? 'levelup' : 'orb' + ((Math.random() * 5 | 0) + 1), o.x, o.y);
                S.orbs.splice(i, 1); hud.dirty = true; S.xpT = 8;
                buzz(8);
            }
        }
    }

    function spawnMob(type, x, y, extra) {
        let n = 1, id;
        do id = 'play_mob' + (n++) + '_' + S.tick; while (mbwom.mobs[id]);
        const m = Object.assign({ type: type, x: x, y: y, speedX: 0, speedY: 0, direction: 0, falling: true, health: 0 }, extra || {});
        m.health = maxHealth(m);
        mbwom.mobs[id] = m;
        // 🎮 invitado: el mob lo crea el anfitrión (este de aquí dura un instante, para que el que lo pidió pueda ajustarlo, y se quita)
        if (mpFollow()) setTimeout(function () { const mm = mbwom.mobs[id]; if (!mm) return; delete mbwom.mobs[id]; S.tmp.delete(id); mpSend({ tipo: 'juego_mob_nuevo', m: JSON.parse(JSON.stringify(mm)) }); }, 0);
        return id;
    }
    function shootArrow(m, target) {
        const t = Math.atan2(target.y - Math.abs(target.x - m.x) / 5 - (m.y - 1.5), target.x - m.x) + (2 * Math.random() - 1) / 20;
        sndAt('bowsfx', m.x, m.y - 1.5);
        S.arrows.push({ x: m.x, y: m.y - 1.5, vx: migSpeed(20 * Math.cos(t)), vy: migSpeed(20 * Math.sin(t)), by: m, age: 0 });
    }
    function tickArrows() {
        const w = W();
        for (let i = S.arrows.length - 1; i >= 0; i--) {
            const r = S.arrows[i];
            if (simFar(r.x)) continue;
            r.age++;
            r.vy += .25; r.vx *= .995;
            r.x += r.vx / 30; r.y += r.vy / 30;
            if (r.age > 400 || collision(r.x, r.y, 0, 0, .1, true, true)) { S.arrows.splice(i, 1); continue; }
            if (r.ghost) continue;                                     // 🎮 (invitado: la flecha es del anfitrión, solo se ve)
            const dmg = Math.max(1, Math.round(Math.hypot(r.vx, r.vy) / 4));
            const pb = mobBounds(PLAYER_ID);
            if (r.x > pb.l && r.x < pb.r && r.y > pb.t && r.y < pb.b) { S.hitBy = { m: 'skeleton', t: Date.now() }; ouch(1, dmg, 'arrow'); S.arrows.splice(i, 1); continue; }
            if (mpAuth()) {
                const R = window.mbwMpPlay.remotes; let hit = null;
                for (const k in R) { const b = plBounds(RP + k); if (b && r.x > b.l && r.x < b.r && r.y > b.t && r.y < b.b) { hit = RP + k; break; } }
                if (hit) { hitRemote(hit, dmg, 'arrow'); S.arrows.splice(i, 1); }
            }
        }
    }
    // ---------------------------------------------------------------- 🏹 lo que lanza el Player (Entity_Projectile del juego)
    //  · arco / shuriken de hueso / lanza: se mantiene el clic derecho para tensar y al soltar sale (más fuerza mientras más se tensa)
    //  · bola de nieve: sale al hacer clic. Las flechas y shurikens que caen en un bloque se quedan clavados y se pueden recoger.
    //  · huevo (a veces sale un pollito), huevo de fuego (prende fuego donde cae) y perla de ender (te lleva a donde cae): también se tensan
    const SHOT = { bow: 'arrow', bshur: 'shuriken', spear: 'spear', snowb: 'snowball', egg: 'egg', fireegg: 'fireegg', ep: 'pearl' };
    const SHOT_ITEM = { arrow: 'arrow', shuriken: 'bshur', spear: 'spear', snowball: 'snowb', egg: 'egg', fireegg: 'fireegg', pearl: 'ep' };
    const SHOT_BREAKS = { snowball: 1, egg: 1, fireegg: 1, pearl: 1 };    // (estos no se quedan clavados: se rompen al caer)
    function invFind(id) { const L = inv(); for (let i = 0; i < 45; i++) { const it = L[i]; if (!isEmpty(it) && it[0] === id && Number(it[1]) > 0) return i; } return -1; }
    function invTake(i) { const L = inv(), it = L[i]; if (isEmpty(it)) return; it[1] -= 1; if (it[1] <= 0) L[i] = empty(); hud.dirty = true; }
    function aimFrom(mw) { const w = W(); return Math.atan2(-mw.y - (w.worldY - 1.5), mw.x - w.worldX); }
    function canDraw(id) { return id !== 'bow' || W().gamemode == 1 || invFind('arrow') >= 0; }
    // soltar: p = cuánto se tensó (0..1)
    function fireShot(kind, ang, p) {
        const w = W(), ex = selExtra();
        let sp;
        if (kind === 'snowball') sp = migSpeed(20);
        else sp = migSpeed(17 * Math.max(0, Math.min(1, p)) + 6);
        const o = { kind: kind, x: w.worldX + Math.cos(ang) * sp / 30 * 3, y: w.worldY - 1.5 + Math.sin(ang) * sp / 30 * 3, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, rot: ang, age: 0, cd: (.4 * FPS) | 0, hurtCd: 0 };
        if (kind === 'snowball') { o.x = w.worldX + 20 * Math.cos(ang) / 30; o.y = w.worldY - 1.5 + 20 * Math.sin(ang) / 30; }
        if (kind === 'arrow') {
            if (w.gamemode != 1) { ach(33); if (ex.infinity == null) { const i = invFind('arrow'); if (i < 0) return false; invTake(i); } else o.inf = true; } else o.inf = true;
            o.power = ex.power3 != null ? 3 : ex.power2 != null ? 2 : ex.power1 != null ? 1 : 0;
            o.punch = ex.punch2 != null ? 2 : ex.punch1 != null ? 1 : 0;
            if (ex.flame1 != null || ex.flame != null) o.flame = true;
            damageTool(); snd('bowsfx');
        } else { if (w.gamemode == 1) o.inf = true; reduceSelected(1); snd(kind === 'shuriken' ? 'shurikenthrow' : 'throwsfx'); }
        S.shots.push(o);
        // 🎮 los demás lo ven volar (solo se dibuja allá: el daño lo manda quien lo tiró)
        mpSend({ tipo: 'juego_tiro', k: kind, x: o.x, y: o.y, vx: o.vx, vy: o.vy, s: mbwom.currentScene || 1 });
        return true;
    }
    // lo que tiró otro jugador: solo para verlo
    function ghostShot(d) {
        if (!d || !SHOT_ITEM[d.k] || Number(d.s) !== (mbwom.currentScene || 1)) return;
        const n = (v) => { v = Number(v); return isFinite(v) ? v : 0; };
        S.shots.push({ kind: String(d.k), x: n(d.x), y: n(d.y), vx: n(d.vx), vy: n(d.vy), rot: Math.atan2(n(d.vy), n(d.vx)), age: 0, cd: 0, hurtCd: 0, ghost: true, inf: true });
    }
    // 🥚 🔥 🟣 al caer (o pegarle a un mob): x, y = donde cayó; bx, by = el bloque de aire de antes (para el pollito, el fuego o llegar)
    function shotImpact(o, mobId) {
        if (o.ghost) return;
        const w = W();
        const px = o.x - o.vx / 30, py = o.y - o.vy / 30;               // (el punto de antes de chocar)
        if (o.kind === 'egg') {
            for (let i = 0; i < 6; i++) addPart({ x: o.x + (Math.random() - .5) * .3, y: -o.y + (Math.random() - .5) * .3, vx: (Math.random() - .5) * .06, vy: Math.random() * .05, g: .006, life: 16, size: .08, col: '#f3ead2' });
            if ((Math.random() * 8 | 0) === 0) {
                const n = (Math.random() * 32 | 0) === 0 ? 4 : 1;
                for (let k = 0; k < n; k++) newMobAny({ type: 'chicken', x: px, y: py + .5, babyTimer: 1200 * FPS });
            }
        } else if (o.kind === 'fireegg') {
            sndAt('firethrow', o.x, o.y);
            const bx = Math.floor(px), by = Math.floor(-py);
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx === 0 && dy === 0) || Math.random() < .5) { if (canFireExistAt(bx + dx, by + dy)) putFire(bx + dx, by + dy); }
            if (mobId && !mpFollow()) { tmpOf(mobId).onFire = 8 * FPS; hurtMob(mobId, 2, 'fire', PLAYER_ID); }
        } else if (o.kind === 'pearl') {
            // 🟣 llego a donde cayó (un poquito antes del bloque, para no quedar adentro) y me duele un poco
            let tx = px, ty = py;
            const b = mobBounds(PLAYER_ID), hh = b.b - b.t;
            for (let k = 0; k < 12 && collision(tx - .3, ty - hh, .6, hh - .05, .1); k++) { tx -= o.vx / 30 / 3; ty -= o.vy / 30 / 3 + .05; }
            w.worldX = tx; w.worldY = ty; w.xSpeed = 0; w.ySpeed = 0; w.riding = '';
            if (S.p) { S.p.falling = S.p.wasFalling = false; S.p.wasFallingSpeed = 0; }
            camSnap();
            for (let i = 0; i < 14; i++) addPart({ x: tx + (Math.random() - .5) * .8, y: -ty + 1 + (Math.random() - .5) * 1.6, vx: (Math.random() - .5) * .05, vy: (Math.random() - .5) * .05, life: 22, size: .1, col: '#b04ad8', glow: true });
            sndAt('Portal' + ((Math.random() * 5 | 0) + 1), tx, ty);
            if (w.gamemode != 1) ouch(1, 2, 'fall');
            ach(34);
        }
    }
    function newMobAny(m) { const ex = Object.assign({}, m); delete ex.type; delete ex.x; delete ex.y; return spawnMob(m.type, m.x, m.y, ex); }
    function shotDmg(o) { return o.kind === 'arrow' ? 3 + 3 * (o.power || 0) : (o.kind === 'snowball' || o.kind === 'egg' || o.kind === 'pearl' || o.kind === 'fireegg') ? 0 : 3; }
    function shotHitMob(o, id) {
        const m = mbwom.mobs[id]; if (!m) return;
        let dmg = shotDmg(o);
        if (o.kind === 'snowball') dmg = (m.type === 'snowgolem') ? 0 : (Math.random() < 1 / 3 || m.type === 'blaze' || m.type === 'enderman') ? 1 : 0;
        const kx = (o.vx > 0 ? 1 : -1) * (5 + 5 * (o.punch || 0)), ky = migSpeed(3 + 5 * (o.punch || 0));
        if (mpFollow()) { mpSend({ tipo: 'juego_pega', id: id, dmg: dmg, kx: kx, ky: ky, loot: 0 }); if (dmg > 0) mobSnd(m, 'hurt'); }
        else {
            if (o.kind === 'snowball' && m.type === 'snowgolem') m.health = Math.min((Number(m.health) || 0) + 1, 20);
            else if (dmg > 0) hurtMob(id, dmg, 'projectile', PLAYER_ID);
            m.speedX = (Number(m.speedX) || 0) + kx;
            m.speedY = ky;
            if (o.flame) tmpOf(id).onFire = 8 * FPS;
        }
        if (o.kind === 'snowball') splashSnow(o.x, o.y);
    }
    function splashSnow(x, y) { for (let i = 0; i < 8; i++) addPart({ x: x + (Math.random() - .5) * .4, y: -y + (Math.random() - .5) * .4, vx: (Math.random() - .5) * .08, vy: Math.random() * .06, g: .006, life: 18, size: .09, col: '#f4f8ff' }); }
    function tickShots() {
        const w = W(), list = S.shots;
        for (let i = list.length - 1; i >= 0; i--) {
            const o = list[i];
            if (simFar(o.x)) continue;
            if (++o.age > 60 * FPS) { list.splice(i, 1); continue; }
            if (o.cd > 0) o.cd--;
            if (o.stuck) {                                              // clavada: se puede recoger
                if (o.inf || o.ghost || w.gamemode == 3 || o.cd > 0) continue;
                const pb = mobBounds(PLAYER_ID);
                if (pb && o.x > pb.l - .33 && o.x < pb.r + .33 && o.y > pb.t - .33 && o.y < pb.b + .33) {
                    if (addToInventory(SHOT_ITEM[o.kind], 1, 0, {}) === 0) { pickSnd(); list.splice(i, 1); }
                }
                continue;
            }
            if (o.kind === 'shuriken') o.rot += (o.vx > 0 ? 1 : -1) * (Math.abs(o.vx) + Math.abs(o.vy)) / 10;
            else o.rot = Math.atan2(o.vy, o.vx);
            o.x += o.vx / 30; o.y += o.vy / 30;
            if (o.hurtCd > 0) o.hurtCd--;
            else if (!o.ghost) {
                let hit = null;
                for (const k in mbwom.mobs) {
                    const m = mbwom.mobs[k]; if (!m || m.dead > 0) continue;
                    const b = mobBounds(k);
                    if (b && o.x > b.l && o.x < b.r && o.y > b.t && o.y < b.b) { hit = k; break; }
                }
                if (hit) {
                    shotHitMob(o, hit);
                    if (SHOT_BREAKS[o.kind]) { shotImpact(o, hit); list.splice(i, 1); continue; }
                    // la lanza a veces sigue; lo demás se queda en el mob (se va)
                    if (o.kind === 'spear' && Math.random() >= 1 / 3) { o.hurtCd = 5; o.vx *= .3; o.vy = 0; }
                    else { list.splice(i, 1); continue; }
                }
            }
            const bx = Math.floor(o.x), by = Math.floor(-o.y), here = fg(bx, by);
            if (!o.ghost) { const ck = crystalAt(o.x, o.y); if (ck) { breakCrystal(ck); list.splice(i, 1); continue; } }   // 💎 una flecha rompe el cristal
            if (collision(o.x, o.y, 0, 0, .1, true, true)) {
                if (o.kind === 'snowball') { splashSnow(o.x, o.y); list.splice(i, 1); continue; }
                if (SHOT_BREAKS[o.kind] || o.ghost) { shotImpact(o, null); list.splice(i, 1); continue; }
                o.vx = o.vy = 0; o.stuck = true; o.cd = 0;
                sndAt('Trrrr', o.x, o.y);
                continue;
            }
            if (here === 'la') { if (SHOT_BREAKS[o.kind]) { list.splice(i, 1); continue; } o.flame = true; }
            else if (here === 'ad') { list.splice(i, 1); continue; }
            else if (here === 'wr') o.flame = false;
            o.vy += .25; o.vx *= .995;
        }
    }
    function drawShots(c2) {
        S.shots.forEach(function (o) {
            const p = toScreen(o.x, o.y), s = tileSize * (o.kind === 'snowball' ? .4 : o.kind === 'spear' ? 1.1 : .7);
            const img = iconFor(SHOT_ITEM[o.kind], {});
            c2.save(); c2.translate(p.x, p.y);
            // los dibujos del arco y la lanza apuntan en diagonal (↗): se giran 45° menos
            c2.rotate(o.rot + (o.kind === 'arrow' || o.kind === 'spear' ? Math.PI / 4 : 0));
            try { c2.drawImage(img, -s / 2, -s / 2, s, s); } catch (e) { /* nada */ }
            if (o.flame) { c2.fillStyle = 'rgba(255,140,0,.45)'; c2.fillRect(-s / 4, -s / 4, s / 2, s / 2); }
            c2.restore();
        });
        // 🏹 tensando: el arco (o lo que se va a lanzar) en la mano, apuntando al mouse; la flecha se va jalando hacia atrás
        if (S.draw) {
            const w = W(), k = Math.min(1, S.draw.t / drawFull(S.draw.id)), ang = aimFrom(mouseWorld());
            const b = (k * 10 + 27) / 30 * .85;                                   // (Game.useItemAnimation: bowDrawbackX / Y)
            const hp = toScreen(w.worldX + Math.cos(ang) * b, w.worldY - 1.5 + Math.sin(ang) * b), s = tileSize * .8;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(hp.x, hp.y); c2.rotate(ang + Math.PI / 4);
            try {
                c2.drawImage(iconFor(S.draw.id, selExtra()), -s / 2, -s / 2, s, s);
                if (S.draw.id === 'bow') { const back = tileSize * .32 * k; c2.translate(-back * Math.SQRT1_2, back * Math.SQRT1_2); c2.drawImage(iconFor('arrow', {}), -s / 2, -s / 2, s, s); }
            } catch (e) { /* nada */ }
            c2.restore();
        }
        // tensando el arco: una barrita sobre el Player
        if (S.draw && S.draw.t > 2) {
            const w = W(), p = toScreen(w.worldX, w.worldY - 2.2), k = Math.min(1, S.draw.t / drawFull(S.draw.id)), bw = tileSize * .9;
            c2.fillStyle = 'rgba(0,0,0,.55)'; c2.fillRect(p.x - bw / 2 - 1, p.y - 1, bw + 2, 5);
            c2.fillStyle = k >= 1 ? '#7dff6a' : '#ffd23f'; c2.fillRect(p.x - bw / 2, p.y, bw * k, 3);
        }
    }
    const drawFull = (id) => (bd(id, 'timerToUse') || 80) | 0;          // (el juego cuenta cuadros de verdad: 80 = 1.6 s a 50 por segundo)
    // (cada paso, desde mineAndPlace) tensar y soltar
    function tickDraw(right, rightFresh, mw) {
        const id = selType();
        if (S.draw && (S.draw.id !== id || S.draw.slot !== selIndex() || modalOpen() || W().dead > 0)) S.draw = null;
        if (S.draw && !right) {                                         // soltó: sale disparado
            const d = S.draw; S.draw = null;
            fireShot(SHOT[d.id], aimFrom(mw), Math.min(1, d.t / drawFull(d.id)));
            S.swing = 15; S.placeDelay = 0;
            return true;
        }
        if (S.draw) { S.draw.t++; return true; }
        return false;
    }
    function startDraw(rightFresh) {
        const id = selType();
        if (!SHOT[id]) return false;
        if (id === 'snowb') { if (rightFresh) { fireShot('snowball', aimFrom(mouseWorld()), 1); S.swing = 15; } return true; }
        if (!rightFresh) return true;
        if (!canDraw(id)) return true;
        S.draw = { id: id, slot: selIndex(), t: 0 };
        return true;
    }
    // ---------------------------------------------------------------- 🐉 EL ENDER DRAGON (World.js mobData.enderdragon)
    //  · vuela de un lugar a otro (a veces cerca de ti), rompe los bloques que toca (en el End), te pega si lo tocas y a veces
    //    escupe una ráfaga de bolas de fuego. Los cristales del End (world.enderCrystals) lo curan: rómpelos primero (con un golpe o una flecha).
    //  · arriba sale su barra de vida. Al morir sube brillando, suelta escamas de dragón y experiencia; si es el del End ("official"):
    //    logro "Slay the ender dragon" y aparece el portal de salida (con su cofre: diamantes y el huevo del dragón).
    const DRG_HP = 333;
    function endCrystals() { const o = mbwom.world && mbwom.world.enderCrystals; return ((mbwom.currentScene || 1) === 3 && o && typeof o === 'object') ? o : null; }
    function colTop(x) { const col = mbwom.scene && mbwom.scene[x]; if (!col) return 0; let t = col.length; while (t > 0 && !col[t - 1]) t--; return t; }
    function dragonTick(id, c, a, d) {
        const w = W();
        c.x = Number(c.x) || 0; c.y = Number(c.y) || 0;
        if (!isFinite(Number(c.health))) c.health = DRG_HP;
        if (c.dead > 0) { dragonDying(id, c); return; }
        if (c.health <= 0) {
            c.dead = 1; c.speedX = c.speedY = 0;
            mobSnd(c, 'death'); if (SFX()) SFX().music('enderdragondeath');
            return;
        }
        c.flyBob = ((Number(c.flyBob) || 0) + 1) % 100000;
        // 💎 el cristal más cercano (a menos de 30) lo va curando
        const C = endCrystals(); d.beam = null;
        if (C) { let best = 30; Object.keys(C).forEach(function (k) { const q = C[k]; if (!Array.isArray(q)) return; const dd = Math.hypot(c.x - q[0] - .5, c.y + q[1] + .5); if (dd <= best) { best = dd; d.beam = k; } }); }
        if (d.beam && c.flyBob % ((80 / 25 * FPS) | 0) === 0) c.health = Math.min(c.health + 1, DRG_HP);
        if (mpFollow()) return;
        // 🧱 rompe lo que toca (en el End)
        const f = Math.floor(c.x), g = Math.floor(-c.y);
        if ((mbwom.currentScene || 1) === 3 && c.flyBob % 3 === 0) {
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
                const t = fg(f + dx, g + dy);
                if (t && t !== 'air' && bd(t, 'dragonDontBreak') != 1 && bd(t, 'liquid') != 1 && t !== 'br' && t !== 'b') { setBlock(f + dx, g + dy, null); if (Math.random() < .5) addPart({ x: f + dx + .5, y: g + dy + .5, vx: (Math.random() - .5) * .1, vy: (Math.random() - .5) * .1, life: 18, size: .14, col: 'rgba(255,255,255,.6)' }); }
            }
        }
        // 🎯 a dónde va (como el juego: llega cerca o, de vez en cuando, cambia)
        if (c.spotX == null || (Math.abs(c.spotX - c.x) < 5 && Math.abs(c.spotY - c.y) < 5) || Math.random() < 1 / (100 * FPS / 25)) {
            if ((mbwom.currentScene || 1) !== 3 || Math.random() < 1 / 3) { c.spotX = w.worldX + 50 * Math.random() - 25; c.spotY = w.worldY + 30 * Math.random() - 20 - 2; }
            else { const sx = Math.random() * Math.max(30, dimWidth() / 3 - 30) + 15; c.spotX = sx; c.spotY = -(colTop(Math.floor(sx)) + 8 + 14 * Math.random()); }
            c.spotY = Math.min(c.spotY, -(colTop(Math.floor(c.spotX)) + 4));   // (siempre por arriba del suelo)
        }
        const dx = c.spotX - c.x, dy = c.spotY - c.y, dd = Math.max(.01, Math.hypot(dx, dy));
        c.speedX = (Number(c.speedX) || 0) * .985 + dx / dd * .006;
        c.speedY = (Number(c.speedY) || 0) * .985 + dy / dd * .006;
        const vm = Math.hypot(c.speedX, c.speedY), VMAX = .2;
        if (vm > VMAX) { c.speedX *= VMAX / vm; c.speedY *= VMAX / vm; }
        c.x += c.speedX; c.y += c.speedY + Math.sin(c.flyBob / 9) * .015;
        if (Math.abs(c.speedX) > .01) c.direction = c.speedX > 0 ? 1 : 0;
        if (c.y < -400) c.y = -400;
        // 🔥 ráfaga de bolas de fuego hacia el Player
        if (!(c.fbN > 0) && Math.random() < 1 / (200 * FPS / 25) && w.gamemode != 3 && Math.hypot(w.worldX - c.x, w.worldY - c.y) < 40) c.fbN = 5 + (Math.random() * 5 | 0);
        if (c.fbN > 0 && c.flyBob % 6 === 0) { c.fbN--; shootFireball(id, { x: c.x + (c.direction === 1 ? 2.5 : -2.5), y: c.y + 2 }, w.worldX, w.worldY - 1, false); }
        // 💥 si me toca: me pega y me empuja
        if (!(c.attackCooldown > 0)) {
            if (w.gamemode != 1 && w.gamemode != 3 && !(w.dead > 0) && intersects(mobBounds(id), mobBounds(PLAYER_ID))) {
                c.attackCooldown = 40; S.hitBy = { m: 'enderdragon', t: Date.now() };
                ouch(1, 5, 'attack'); w.xSpeed = (w.worldX > c.x ? 1 : -1) * migSpeed(14); w.ySpeed = migSpeed(8);
            }
        } else c.attackCooldown--;
        if (mpAuth()) { const R = window.mbwMpPlay.remotes; for (const k in R) { const b = plBounds(RP + k); if (b && !(c['hitR' + k] > 0) && intersects(mobBounds(id), b)) { c['hitR' + k] = 40; hitRemote(RP + k, 5, 'attack'); } if (c['hitR' + k] > 0) c['hitR' + k]--; } }
    }
    function dragonDying(id, c) {
        c.dead++;
        const T = 600;
        if (c.dead < T) {
            c.y -= c.dead < 300 ? .06 : c.dead < 340 ? .035 : c.dead < 360 ? .012 : 0;
            if (Math.random() < .5) addPart({ x: c.x + (Math.random() - .5) * 6, y: -c.y + (Math.random() - .5) * 4, vx: (Math.random() - .5) * .2, vy: (Math.random() - .5) * .2, life: 26, size: .18, col: Math.random() < .5 ? '#ffe6ff' : '#d58cff', glow: true });
            if (c.dead % 10 === 0 && !mpFollow()) { addDrop('dscl', c.x + 20 * Math.random() - 10, c.y - 1 + 2 * Math.random(), 1); dropXP(c.x, c.y, 20, 0, true); }
            return;
        }
        // ☠ se acabó
        if (!mpFollow()) {
            if (c.official) {
                const by = c.lastDamageID;
                if (by === PLAYER_ID || nearMe(c.x, c.y, 80)) ach(36);
                if (mpAuth() && isRemoteId(by)) mpSend({ tipo: 'juego_logro_dar', a: by.slice(RP.length), i: 36 });
                exitPortal();
                flashMsg('🐉 ' + tr('play_dragon_dead', 'The Ender Dragon was defeated!'));
                say('[INFO] 🐉 ' + tr('play_dragon_dead', 'The Ender Dragon was defeated!'));
                if (typeof window.celebrate === 'function') { try { window.celebrate(); } catch (e) { /* nada */ } }
            } else for (let i = 0; i < 15; i++) { addDrop('dscl', c.x + 6 * Math.random() - 3, c.y - 1 + 2 * Math.random(), 1); }
        }
        delete mbwom.mobs[id]; S.tmp.delete(id);
        S.boss = null;
    }
    // 🌀 el portal de regreso (World.js: 7 marcos con ojo junto a donde estás y el cofre con 16 diamantes y el huevo del dragón)
    function exitPortal() {
        const w = W(); if (W().defeatedEnder && mbwom.world.mbweExitPortal) return;
        const left = w.worldX <= dimWidth() / 6, step = left ? 1 : -1;
        const c0 = Math.round(w.worldX + 10 * step); let cx = c0, tries = 30;
        while (tries-- > 0 && !(mbwom.scene[cx] && fg(cx, colTop(cx) - 1) === 'es')) cx += step;
        if (tries < 0) cx = c0;                                          // (sin piedra del End cerca: junto a ti)
        const dy = colTop(cx);
        for (let m = 0; m < 7; m++) { const x = cx + m * step; setBlock(x, dy, 'pf', 2); for (let k = 1; k <= 3; k++) setBlock(x, dy + k, null); }
        const chx = cx + 7 * step;
        setBlock(chx, dy, 'chest');
        let ch = mbwom.chests; if (!ch || typeof ch !== 'object') { ch = {}; mbwom.chests = ch; mbwom.world['chests' + (mbwom.currentScene || 1)] = ch; }
        const L = []; for (let i = 0; i < 27; i++) L.push(empty());
        L[11] = ['dm', 8, 0, {}]; L[13] = ['degg', 1, 0, {}]; L[15] = ['dm', 8, 0, {}];
        ch[key(chx, dy)] = L;
        w.defeatedEnder = true; mbwom.world.mbweExitPortal = [cx, dy];
    }
    // 💎 cristales del End: se dibujan sobre su pilar; con un golpe o una flecha explotan
    function crystalAt(gx, gy) { const C = endCrystals(); if (!C) return null; for (const k in C) { const q = C[k]; if (Array.isArray(q) && Math.abs(q[0] + .5 - gx) < .8 && Math.abs(-(q[1] + .5) - gy) < .9) return k; } return null; }
    function breakCrystal(k) {
        const C = endCrystals(); if (!C || !C[k]) return false;
        const q = C[k]; delete C[k];
        explode(q[0] + .5, q[1] + .5, 3, PLAYER_ID);
        return true;
    }
    function drawDragonExtras(c2) {
        const C = endCrystals();
        if (C) Object.keys(C).forEach(function (k) {
            const q = C[k]; if (!Array.isArray(q)) return;
            const p = toScreen(q[0] + .5, -(q[1] + .5)), r = tileSize * (.42 + .06 * Math.sin(S.tick / 8)), a2 = S.tick / 20;
            c2.save(); c2.translate(p.x, p.y); c2.rotate(a2);
            c2.fillStyle = 'rgba(230,120,255,.35)'; c2.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
            c2.rotate(-a2 * 2); c2.strokeStyle = '#f7d7ff'; c2.lineWidth = 2; c2.strokeRect(-r, -r, r * 2, r * 2);
            c2.fillStyle = '#c04df0'; c2.fillRect(-r / 2, -r / 2, r, r);
            c2.restore();
        });
        // el rayo del cristal que lo está curando
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (!m || m.type !== 'enderdragon') continue;
            const d = S.tmp.get(id); if (!d || !d.beam || !C || !C[d.beam]) continue;
            const q = C[d.beam], a = toScreen(q[0] + .5, -(q[1] + .5)), b = toScreen(m.x, m.y);
            c2.save(); c2.strokeStyle = 'rgba(255,170,255,.8)'; c2.lineWidth = Math.max(2, tileSize / 10); c2.setLineDash([tileSize / 4, tileSize / 6]); c2.lineDashOffset = -S.tick;
            c2.beginPath(); c2.moveTo(a.x, a.y); c2.lineTo(b.x, b.y); c2.stroke(); c2.restore();
        }
    }
    // la barra de vida del jefe (arriba al centro), si hay un dragón cerca
    function bossUpdate() {
        const w = W(); let best = null, bd2 = 120;
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (!m || (m.type !== 'enderdragon' && !isWither(m)) || m.dead > 0) continue; const dd = Math.hypot(m.x - w.worldX, m.y - w.worldY); if (dd < bd2) { bd2 = dd; best = m; } }
        const root = document.getElementById('mbw-play-hud'); if (!root) return;
        let el = root.querySelector('.ph-boss');
        if (!best) { if (el) el.style.display = 'none'; return; }
        if (!el) { el = document.createElement('div'); el.className = 'ph-boss'; el.innerHTML = '<div class="ph-boss-n"></div><div class="ph-boss-bar"><div class="ph-boss-fill"></div></div>'; root.appendChild(el); }
        el.style.display = 'block';
        const wi = isWither(best); el.classList.toggle('wither', wi); el.classList.toggle('armor', wi && witherArmored(best));
        const n = wi ? tr('mob_wither', 'Wither') : tr('mob_enderdragon', 'Ender Dragon'); const ne = el.querySelector('.ph-boss-n'); if (ne.textContent !== n) ne.textContent = n;
        el.querySelector('.ph-boss-fill').style.width = Math.max(0, Math.min(100, (Number(best.health) || 0) / (wi ? WTH_HP : DRG_HP) * 100)) + '%';
    }
    function mobTick(id, c) {
        let a = D.mobs[c.type];
        if (!a && typeof window.mbwFixMobType === 'function' && window.mbwFixMobType(c)) a = D.mobs[c.type];   // 🐮 (cowctus, mooshroom, perro... guardados con el nombre de la casilla)
        if (!a) { if (c.dead > 0 || !(Number(c.health) > 0)) { delete mbwom.mobs[id]; S.tmp.delete(id); } return; }   // (un mob desconocido que "muere" no se queda congelado)
        const w = W(), d = tmpOf(id);
        if (c.type === 'enderdragon') { dragonTick(id, c, a, d); return; }   // 🐉
        if (isWither(c) || (c.type === 'spawnskin' && String(c.skin) === WTH_SKIN && !c.mbweNPC && witherOn() && witherMake(c))) { witherTick(id, c, d); return; }   // 💀
        if (c.dead > 0) { c.dead++; c.speedX = 0; if (c.dead > 40) { delete mbwom.mobs[id]; S.tmp.delete(id); } return; }
        if (!isFinite(Number(c.health))) c.health = maxHealth(c);
        if (c.health <= 0) { killMob(id, c); return; }
        if (c.breedTimer || c.babyTimer > 0) breedTick(id, c);            // 🐣 criar / crecer
        // 🔊 de vez en cuando su sonido (Entity_Mob: 1 entre idleSoundFrequency por paso; si persigue al Player, el de "aggroIdle")
        if (SFX()) { const si = SFX().mobInfo(c.type); if (si && si.sounds.idle && Math.random() * (si.freq || 200) <= 1) mobSnd(c, si.sounds.aggroIdle && c.target === PLAYER_ID ? 'aggro' : 'idle'); }
        c.x = Number(c.x) || 0; c.y = Number(c.y) || 0;
        if (!isFinite(c.speedX)) c.speedX = 0; if (!isFinite(c.speedY)) c.speedY = 0;
        const f = Math.floor(c.x), g = Math.floor(-c.y);
        if (!(c.hitCooldown > 0)) {
            c.hitCooldown = 40;
            if (a.burnsInLava == 1 && (fg(f, g) === 'la' || fg(f, g + 1) === 'la')) hurtMob(id, 5, 'lava');
            else if (a.burnsInAcid == 1 && (fg(f, g) === 'ad' || fg(f, g + 1) === 'ad')) hurtMob(id, 5, 'acid');
            else if (fg(f, g) === 'magma' && bd(fg(f, g + 1), 'waterCollision') != 1) hurtMob(id, 2, 'lava');
            else if (a.burnsInLava == 1 && (fg(f, g) === 'fire' || fg(f, g + 1) === 'fire')) hurtMob(id, 1, 'fire');     // 🔥 el bloque de fuego también quema
            else if (!(c.type === 'wolf' && c.tamed) && !(c.type === 'cow' && c.variant === 'cowctus') && a.cactusDamage !== false && a.cactusDamage !== 0 && (fg(f, g) === 'ct' || fg(f, g + 1) === 'ct')) hurtMob(id, 1, 'cactus');
        } else c.hitCooldown--;
        if (!d.far || (S.tick + (d.salt || (d.salt = 1 + (Math.random() * 3 | 0)))) % 4 === 0) calcTarget(id, c, a, d);   // ⚡ lejos (más de 24 bloques): piensa 1 de cada 4 pasos
        if (isNpc(c)) { if (npcOn()) npcMobHook(id, c, d); }               // 🤖 (mod NPCs) a dónde va
        else if (isGolem(c)) { if (villOn()) golemHook(id, c, d); }      // 🛡 (mod Villagers) el gólem de hierro
        else if ((c.type === 'spawnskin' || c.type === 'zombie') && villOn()) villMobHook(id, c, d);   // 🧑‍🌾 (mod Villagers) a dónde va el aldeano / tras quién va el zombie
        if (a.teleports && Math.random() < (a.teleportRandomChance || 0)) teleportMob(c);
        const K = d.keys, fr = d.isFrightened, hops = a.hops == 1;
        const flying = a.special && a.special.indexOf('specialGravityFunction') >= 0;
        if (a.aiType !== 'custom') {
            if (!hops || !c.falling) {
                if (Math.random() < (a.percentageChanceToDoMovement || 0) * (fr ? 3 : 1)) {
                    if (Math.random() < (a.percentageChanceToStopMoving || 0) * (fr ? .5 : 1)) { if (hops) K.up = false; K.left = false; K.right = false; }
                    const p = Math.random(), pd = (a.percentageChanceToChangeDirection || 0) * (fr ? 4 : 1);
                    if (p < pd) { if (hops) K.up = true; K.left = true; K.right = false; }
                    else if (p < 2 * pd) { if (hops) K.up = true; K.left = false; K.right = true; }
                    if (Math.random() < (a.percentageChanceToJump || 0) * (fr ? 3 : 1)) K.up = true; else if (!hops) K.up = false;
                }
                if (a.jumpAttack == 1 && d.following && Math.abs(c.x - d.followPoint.x) < 3 && d.followMax >= 3 && Math.random() < 2 / FPS) K.up = true;
                if (d.following && !fr) {
                    if (Math.abs(c.y - d.followPoint.y) < d.followMax / 2) {
                        if (Math.abs(c.x - d.followPoint.x) <= d.followMax) {
                            if (Math.abs(c.x - d.followPoint.x) >= d.followMin && Math.random() < (a.percentageChanceToUpdatePursuit != null ? a.percentageChanceToUpdatePursuit : .2)) {
                                if (c.x - d.followPoint.x > 0) { if (hops) K.up = true; K.left = true; K.right = false; }
                                else { if (hops) K.up = true; K.right = true; K.left = false; }
                            }
                        } else if (c.aggressiveness > 0) c.aggressiveness--;
                        if (a.followVertically == 1) {
                            if (c.y - d.followPoint.y < -d.followMax / 2 && c.y - d.followPoint.y > 0) K.up = true;
                            else if (c.y - d.followPoint.y > -d.followMax / 2 && c.y - d.followPoint.y < 0) K.up = false;
                        }
                    } else if (c.aggressiveness > 0) c.aggressiveness--;
                }
            } else if (hops) K.up = false;
            if (S.vHold && S.vHold[id] > Date.now()) { K.left = false; K.right = false; K.up = false; d.following = false; }   // 🧑‍🌾 (alguien está tradeando con él: se queda quieto)
            if (c.babyTimer > 0) c.babyTimer = Math.max(0, c.babyTimer - 1);
            if (a.ignoreCliffs != 1 && !flying) {                  // no tirarse por un barranco
                const p = (K.right ? .5 : 0) + (K.left ? -.5 : 0);
                if (p !== 0 && !collision(c.x + p, c.y, 0, 3, .5, true, true, true)) { if (p > 0) K.right = false; else K.left = false; if (hops) K.up = true; }
            }
            [1, 2].forEach(function (o) {                           // corriente del agua
                const k = key(f, g + o);
                if (mbwom.water && mbwom.water[k]) {
                    const wa = getWater(f, g + o);
                    if (wa[0] > wa[1]) c.speedX += migAcc(1, .7); else if (wa[0] < wa[1]) c.speedX -= migAcc(1, .7);
                    const s = mbwom.states ? mbwom.states[k] : undefined;
                    if (s == 1) c.speedY += migAcc(3, .6); else if (s == -1 && c.falling) c.speedY -= migAcc(2, .6);
                }
            });
            if (bd(fg(f, g + 1), 'walkThroughBlockHit') == null) {
                if (bd(fg(f - 1, g + 1), 'walkThroughBlockHit') == 1) c.speedX -= migAcc(1, .7);
                else if (bd(fg(f + 1, g + 1), 'walkThroughBlockHit') == 1) c.speedX += migAcc(1, .7);
                else c.falling = true;
            }
            if (a.ignoreWeb != 1 && (fg(f, g + 1) === 'web' || fg(f, g + 2) === 'web')) { c.speedX *= migDamp(.2); c.speedY *= migDamp(.2); }
            if (fg(f, g) === 'ssd' || fg(f, g) === 'slimeb') c.speedX *= migDamp(.5);
            const cb = cbounds(c);
            if (collision(c.x + .7 * cb.left, c.y - 1 / 3, .7 * cb.width, 0, .1333, false) && !collision(c.x + .7 * cb.left, c.y - 1.5, .7 * cb.width, 0, .1333, false)) c.y -= .5;
            c.wasFalling = c.falling == true;
            let p = c.falling = true;
            d.rightable = true; d.leftable = true;
            let t = false, wv = false, C = c.x, v = c.y;
            const r = Math.max(1, Math.ceil(Math.sqrt(c.speedX * c.speedX + c.speedY * c.speedY))) | 0;
            for (let B = 0; B < r; B++) {
                if (!wv) C = c.x + c.speedX * (B + 1) / r / 30;
                if (!t) {
                    v = c.y - c.speedY * (B + 1) / r / 30;
                    if (collision(C + .7 * cb.left, v + 1 / 30, .7 * cb.width, 0, .1333, false)) { t = true; c.falling = false; if (c.wasFalling) c.wasFallingSpeed = -c.speedY; c.speedY = 0; }
                    if (collision(C + .7 * cb.left, v + cb.top, .7 * cb.width, 0, .1333, false)) { p = false; if (c.speedY > 0) { t = true; c.speedY = -Math.abs(c.speedY / 2); } }
                }
                if (!wv) {
                    if (collision(C + cb.left, v + cb.top, 0, Math.max(0, cb.height - .6), .1333)) {
                        d.leftable = false;
                        if (a.climbsWalls == 1) { if (Math.random() < 1 / 60) K.up = !K.up; }
                        else { if (Math.random() <= .1) { K.up = true; K.left = true; } if (Math.random() <= .1) { K.up = false; K.left = false; } }
                        if (c.speedX < 0) { wv = true; c.speedX = 0; }
                    }
                    if (collision(C + cb.right, v + cb.top, 0, Math.max(0, cb.height - .6), .1333)) {
                        d.rightable = false;
                        if (a.climbsWalls == 1) { if (Math.random() < 1 / 60) K.up = !K.up; }
                        else { if (Math.random() <= .1) { K.up = true; K.right = true; } if (Math.random() <= .1) { K.up = false; K.right = false; } }
                        if (c.speedX > 0) { wv = true; c.speedX = 0; }
                    }
                }
            }
            if (d.following && !fr && Math.abs(c.x - d.followPoint.x) >= d.followMin && Math.abs(C - d.followPoint.x) < d.followMin) { K.left = false; K.right = false; }
            c.x = C; c.y = v;
            if (c.wasFalling && !c.falling) {                         // aterrizó: daño por caída
                d.wasFallingAndNotFalling = 6;
                if (fg(Math.floor(c.x), Math.floor(-(c.y + 1))).substr(0, 3) === 'bed') c.wasFallingSpeed *= migDamp(.6);
                else if (fg(Math.floor(c.x), Math.floor(-(c.y + 1))) === 'slimeb') { if (c.wasFallingSpeed > migSpeed(6)) { c.speedY = .78 * Math.max(0, c.wasFallingSpeed - migSpeed(5)); c.wasFallingSpeed = 0; c.y -= c.speedY / 2 / 30; } else c.speedY = 0; }
                if (a.takesFallDamage !== false && a.takesFallDamage !== 0 && c.wasFallingSpeed > migSpeed(23) && !flying) {
                    c.wasFallingSpeed -= migSpeed(14);
                    let B = 0, dm = 0;
                    while (c.wasFallingSpeed >= 0) { B += 2; ++dm; c.wasFallingSpeed -= migSpeed(Math.max(11 - B, 1)); }
                    if (dm > 0) hurtMob(id, dm, 'fall');
                }
                if (c.speedY <= 0) c.y = .5 * Math.round(c.y / .5) + 1 / 6;
            } else d.wasFallingAndNotFalling--;
            if (!flying && collisionWithLiquid(c.x + .7 * cb.left, c.y - cb.top, .7 * cb.width, cb.height, .5)) K.up = true;   // nada hacia arriba
            const headB = fg(f, Math.floor(g + .8 * cb.height));
            if (bd(headB, 'liquidCollision') == 1 && a.special.indexOf('specialFunction') < 0 || bd(headB, 'liquidCollision') == 1 && c.type !== 'squid') {
                c.airTimer = (c.airTimer == null ? 60 : c.airTimer) - 1; c.startUnderwaterTimer = 5;
                if (c.airTimer <= 0) { c.airTimer = 60; if (!(c.air > 0)) hurtMob(id, 1, 'drown'); else c.air--; }
            } else { c.air = 11; c.airTimer = 60; }
            if (flying) {                                               // voladores / nadadores: versión simple
                c.speedY *= migDamp(.9); c.speedX *= migDamp(.9);
                if (Math.random() < .03) c.speedY += migSpeed(4 * Math.random() - 2);
                if (d.following && !fr && c.type !== 'bat' && c.type !== 'squid') { c.speedX += Math.sign(d.followPoint.x - c.x) * .05; c.speedY += Math.sign(c.y - d.followPoint.y - 2) * .04; }
                if (c.type === 'squid' && bd(fg(f, g + 1), 'liquid') == null) c.speedY -= migAcc(2, .97);
            } else if (c.falling) {
                c.speedX *= bd(fg(f, g + 1), 'liquidCollision') == 1 ? migDamp(.55) : migDamp(.65);
                c.speedY -= migAcc(a.fallSpeed != null ? a.fallSpeed : 2, .97);
            } else if (fg(f, g) === 'ice' || fg(f, g) === 'fice') c.speedX *= migDamp(.9);
            else c.speedX *= migDamp(.7);
            if (bd(fg(f, g + 1), 'climbable') == 1) c.speedY *= migDamp(.6);
            if (a.float == 1) { const mx = migSpeed(a.floatMaxSpeed != null ? a.floatMaxSpeed : 3); c.speedY = Math.max(-mx, Math.min(mx, c.speedY)); }
            let ws = (isNpc(c) ? 2.1 : isGolem(c) ? (d.gtg ? 1.25 : .8) : a.walkSpeed) || 1;   // (🛡 el gólem camina despacio)                // (🤖 los NPCs caminan como un jugador)
            if (c.type === 'slime' || c.type === 'magmacube') ws = .6 * (c.size || 1) + .3;
            let mv = ws;
            if (fr) mv += ws * ((a.sprintMultiplier || 1) - 1);
            if (c.babyTimer > 0) mv *= 1.2;
            if (K.left && d.leftable) { if (!hops || c.falling) c.speedX -= migAcc(mv, .97); c.direction = 0; }
            if (K.right && d.rightable) { if (!hops || c.falling) c.speedX += migAcc(mv, .97); c.direction = 1; }
            // ataques
            if (a.attackExplode == 1) {
                if (c.target != null) {
                    if (!(c.fuse > 0)) { const tb = isPl(c.target) ? mobBounds(c.target) : null; if (tb && intersects(mobBounds(id), tb)) { c.fuse = 1; sndAt('fuse', c.x, c.y); } }
                    else {
                        const tp = isPl(c.target) ? (plPos(c.target) || c) : (mbwom.mobs[c.target] || c);
                        if (Math.pow(tp.x - c.x, 2) + Math.pow(tp.y - c.y, 2) >= 25) { if (c.fuse > 0) c.fuse--; }
                        else if (c.fuse < (a.fuseLength || 140)) c.fuse++;
                        else { explode(c.x, -c.y, c.charged ? 8 : 4, id); c.health = 0; delete mbwom.mobs[id]; S.tmp.delete(id); return; }
                    }
                } else if (c.fuse > 0) c.fuse--;
            } else if (!(c.attackCooldown > 0)) mobAttack(id, c, a);
            else c.attackCooldown--;
            if (a.climbsWalls == 1) {
                if (c.falling && collision(c.x + cb.left - 1 / 6, c.y + cb.top, 0, Math.max(0, cb.height + .3), .2) || collision(c.x + cb.right + 1 / 6, c.y + cb.top, 0, Math.max(0, cb.height + .3), .2)) { c.speedY *= migDamp(.7); if (K.up) c.speedY += migAcc(3, .97); }
                else if (Math.random() < .05) K.up = false;
            }
            if (K.up && !flying) {
                let B = 0;
                if (a.float == 1) { if (p) B = (a.floatJump != null ? a.floatJump : 2); c.speedY += migAcc(B, .97); c.y -= B / 2 / 30; }
                else if (bd(fg(f, g), 'climbable') == 1 && bd(fg(f, g + 1), 'climbable') != 1 && bd(fg(f, g + 2), 'climbable') != 1 && bd(fg(f, g + 3), 'climbable') != 1 || bd(fg(f, g + 1), 'climbable') == 1 && bd(fg(f, g + 2), 'walkThroughBlockHit') == 1) {
                    if (p) { B = 3 * (a.jumpSpeedMultiplier != null ? a.jumpSpeedMultiplier : 1); c.speedY += migAcc(B, .7); if (!c.falling) c.y -= B / 2 / 30; }
                } else if (p) {
                    if (fg(f, g).substr(0, 3) === 'bed' && !c.falling) B = 17;
                    else if (a.ignoreWeb != 1 && (fg(f, g) === 'web' || fg(f, g + 1) === 'web')) B = 2;
                    else if (!c.falling) B = 15;
                    if (B > 0) {
                        B *= a.jumpSpeedMultiplier != null ? a.jumpSpeedMultiplier : 1;
                        if (c.type === 'slime' || c.type === 'magmacube') B *= .2 * (c.size || 1) + .6;
                        if (B > c.speedY) { c.speedY = migSpeed(B); c.y -= B / 2 / 30; }
                    }
                }
            }
        }
        if (d.hurt > 0) d.hurt--;
        if (d.onFire > 0) {
            // 🔥 quemándose (al salir de la lava o del fuego): 1 de daño por segundo; el agua lo apaga. Los que no se queman (blaze, ghast...) no
            if (fg(f, g) === 'wr' || fg(f, g + 1) === 'wr' || a.burnsInLava != 1) d.onFire = 0;
            else { d.onFire--; if (d.onFire % FPS === 0 && fg(f, g) !== 'la' && fg(f, g + 1) !== 'la') hurtMob(id, 1, 'burning'); }   // ('burning' no vuelve a prender el fuego)
        }
        if (c.y > 10) { delete mbwom.mobs[id]; S.tmp.delete(id); }     // cayó al vacío
    }
    function mobAttack(id, c, a) {
        const w = W();
        if (!isAggro(c) || (c.tamed && c.sitting)) return;
        const toPlayer = (c.target == null && w.gamemode != 1 || c.target === PLAYER_ID) && w.gamemode != 3;
        let did = false, tx = 0, ty = -1e4;
        if (isRemoteId(c.target)) {                                    // 🎮 persigue a otro jugador
            const rb = plBounds(c.target);
            if (rb) {
                if (a.attackContact == 1 && intersects(mobBounds(id), rb) && (c.type !== 'slime' || (c.size || 1) > 1)) {
                    c.attackCooldown = a.attackFrequency || 26;
                    hitRemote(c.target, Math.max(1, c.attackDamage != null ? c.attackDamage : a.attackDamage != null ? a.attackDamage : 2), 'attack', isNpc(c) ? (c.mbweNPC.n || 'Player') : null);
                    if (isNpc(c)) { tmpOf(id).swing = 10; c.attackCooldown = Math.round(FPS * npcDiff().cd); }
                }
                const rp = plPos(c.target); did = true; tx = rp.x; ty = rp.y;
            }
        } else if (toPlayer) {
            if (a.attackContact == 1 && intersects(mobBounds(id), mobBounds(PLAYER_ID)) && (c.type !== 'slime' || (c.size || 1) > 1)) {
                c.attackCooldown = a.attackFrequency || 26;
                S.hitBy = { m: c.type, t: Date.now(), nm: isNpc(c) ? (c.mbweNPC.n || 'Player') : null };
                if (isNpc(c)) { tmpOf(id).swing = 10; c.attackCooldown = Math.round(FPS * npcDiff().cd); }
                ouch(1, Math.max(1, c.attackDamage != null ? c.attackDamage : a.attackDamage != null ? a.attackDamage : 2), 'attack');
            }
            did = true; tx = w.worldX; ty = w.worldY;
        } else if (c.target != null && mbwom.mobs[c.target]) {
            if (a.attackContact == 1 && intersects(mobBounds(id), mobBounds(c.target))) { c.attackCooldown = a.attackFrequency || 26; hurtMob(c.target, a.attackDamage != null ? a.attackDamage : 2, 'attack', id); }
            did = true; tx = mbwom.mobs[c.target].x; ty = mbwom.mobs[c.target].y;
        }
        const dist = Math.hypot(tx - c.x, ty - c.y);
        if (a.attackBow == 1) { if (did && dist < 10) { shootArrow(c, { x: tx, y: ty - 1 }); c.attackCooldown = a.attackFrequency || 40; } else c.attackCooldown = -30; }
        // 🔥 ghast (una bola grande que explota) y blaze (tres bolitas que queman) — Entity_Mob: attackCharge / attackTripleCharge
        if (c.type === 'ghast') { if (did && dist < 28 && dist > 3) { shootFireball(id, c, tx, ty - 1, true); c.attackCooldown = a.attackFrequency || 180; } else c.attackCooldown = -30; }
        else if (c.type === 'blaze') {
            if (did && dist < 16) {
                c.burst = (c.burst > 0 ? c.burst : 3) - 1;
                shootFireball(id, c, tx, ty - 1, false);
                c.attackCooldown = c.burst > 0 ? 15 : (a.attackFrequency || 400) / 2 * (Math.random() + .5);
            } else c.attackCooldown = -30;
        }
    }
    // ---------------------------------------------------------------- 🔥 bolas de fuego (Entity_Projectile "fireball")
    //  · la del ghast vuela derecho y explota al chocar; si el Player le pega (clic) se regresa: si le pega al ghast que la tiró,
    //    le quita 20 y sale el logro "Slay a ghast by its fireball".
    //  · las del blaze son chiquitas: queman (al Player o al mob) y prenden fuego donde caen.
    function shootFireball(id, m, tx, ty, big) {
        const t = Math.atan2(ty - m.y, tx - m.x) + (big ? 5 : 15) * (Math.random() - .5) / 180 * Math.PI, sp = migSpeed(9);
        const off = big ? 3 : 1;
        S.fballs.push({ x: m.x + off * Math.cos(t), y: m.y - (big ? 2 : 1) + off * Math.sin(t), vx: sp * Math.cos(t), vy: sp * Math.sin(t), by: id, big: big, age: 0, ret: null });
        sndAt('firethrow', m.x, m.y);
    }
    function deflectFireball(mw) {
        const w = W(), gx = mw.x, gy = -mw.y;
        for (let i = 0; i < S.fballs.length; i++) {
            const f = S.fballs[i];
            if (Math.hypot(f.x - gx, f.y - gy) > 1.3 || Math.hypot(f.x - w.worldX, f.y - (w.worldY - 1)) > REACH + 1) continue;
            const ang = Math.atan2(gy - (w.worldY - 1.5), gx - w.worldX), sp = Math.max(migSpeed(9), Math.hypot(f.vx, f.vy));
            const back = Math.atan2(-f.vy, -f.vx);                       // (más o menos hacia donde vino, ajustado a donde se apuntó)
            const a2 = back + Math.max(-.6, Math.min(.6, Math.atan2(Math.sin(ang - back), Math.cos(ang - back))));
            f.vx = Math.cos(a2) * sp; f.vy = Math.sin(a2) * sp; f.ret = PLAYER_ID; f.age = 0;
            snd('Trrrr');
            return true;
        }
        return false;
    }
    function fireballHit(f, mobId) {
        if (f.big) {
            if (f.ret === PLAYER_ID && mobId && mobId === f.by && mbwom.mobs[f.by] && mbwom.mobs[f.by].type === 'ghast') { ach(42); hurtMob(f.by, 20, 'projectile', PLAYER_ID); }
            explode(f.x, -f.y, 2, f.ret === PLAYER_ID ? PLAYER_ID : f.by);
        } else {
            const bx = Math.floor(f.x - f.vx / 30), by = Math.floor(-(f.y - f.vy / 30));
            if (canFireExistAt(bx, by)) putFire(bx, by);
            if (mobId && mbwom.mobs[mobId]) { tmpOf(mobId).onFire = 5 * FPS; hurtMob(mobId, 5, 'fire', f.ret === PLAYER_ID ? PLAYER_ID : f.by); }
        }
    }
    function tickFireballs() {
        if (!S.fballs.length) return;
        const w = W();
        for (let i = S.fballs.length - 1; i >= 0; i--) {
            const f = S.fballs[i];
            if (++f.age > 12 * FPS) { S.fballs.splice(i, 1); continue; }
            f.x += f.vx / 30; f.y += f.vy / 30;
            if (f.ghost) continue;                                       // (la del anfitrión: aquí solo se ve)
            if (f.wk) { if (Math.random() < .5) addPart({ x: f.x + (Math.random() - .5) * .3, y: -f.y + (Math.random() - .5) * .3, vx: 0, vy: .01, life: 14, size: .1, col: f.wk === 2 ? '#7fc8ff' : 'rgba(30,30,30,.8)' }); }
            else if (Math.random() < .5) addPart({ x: f.x + (Math.random() - .5) * .3, y: -f.y + (Math.random() - .5) * .3, vx: 0, vy: .01, life: 12, size: f.big ? .14 : .08, col: Math.random() < .5 ? '#ff9a1f' : '#ffd84a', glow: true });
            // al Player (y a los otros jugadores, desde el anfitrión)
            if (f.ret !== PLAYER_ID && w.gamemode != 3 && !(w.dead > 0)) {
                const pb = mobBounds(PLAYER_ID);
                if (f.x > pb.l - .2 && f.x < pb.r + .2 && f.y > pb.t && f.y < pb.b) {
                    if (f.wk) { if (w.gamemode != 1) { S.hitBy = { m: 'spawnskin', t: Date.now(), nm: tr('mob_wither', 'Wither') }; ouch(1, 8, 'explosion'); addEffect('wither', 10, 2); } skullHit(f, null); S.fballs.splice(i, 1); continue; }   // 💀
                    if (w.gamemode != 1) { ouch(1, f.big ? 6 : 5, f.big ? 'explosion' : 'fire'); }
                    if (f.big) explode(f.x, -f.y, 2, f.by); else fireballHit(f, null);
                    S.fballs.splice(i, 1); continue;
                }
                if (mpAuth()) {
                    const R = window.mbwMpPlay.remotes; let hit = null;
                    for (const k in R) { const b = plBounds(RP + k); if (b && f.x > b.l && f.x < b.r && f.y > b.t && f.y < b.b) { hit = RP + k; break; } }
                    if (hit) { if (f.wk) { hitRemote(hit, 8, 'wskull', tr('mob_wither', 'Wither')); skullHit(f, null); S.fballs.splice(i, 1); continue; } hitRemote(hit, f.big ? 6 : 5, f.big ? 'explosion' : 'fire'); if (f.big) explode(f.x, -f.y, 2, f.by); S.fballs.splice(i, 1); continue; }
                }
            }
            // a los mobs (no al que la tiró, salvo que se la regresaron)
            let mh = null;
            for (const k in mbwom.mobs) {
                if (k === f.by && f.ret !== PLAYER_ID) continue;
                const m = mbwom.mobs[k]; if (!m || m.dead > 0) continue;
                const b = mobBounds(k);
                if (b && f.x > b.l && f.x < b.r && f.y > b.t && f.y < b.b) { mh = k; break; }
            }
            if (mh) { if (f.wk) skullHit(f, mh); else fireballHit(f, mh); S.fballs.splice(i, 1); continue; }
            if (collision(f.x, f.y, 0, 0, .1, true, true) || bd(fg(Math.floor(f.x), Math.floor(-f.y)), 'liquid') == 1) { if (f.wk) skullHit(f, null); else if (fg(Math.floor(f.x), Math.floor(-f.y)) !== 'wr') fireballHit(f, null); S.fballs.splice(i, 1); continue; }
        }
    }
    function drawFireballs(c2) {
        S.fballs.forEach(function (f) {
            if (f.wk) { drawSkull(c2, f); return; }                       // 💀
            const p = toScreen(f.x, f.y), r = tileSize * (f.big ? .5 : .22);
            const g = c2.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            g.addColorStop(0, '#fff6c0'); g.addColorStop(.45, '#ffb21f'); g.addColorStop(1, 'rgba(220,60,0,0)');
            c2.fillStyle = g; c2.beginPath(); c2.arc(p.x, p.y, r, 0, Math.PI * 2); c2.fill();
        });
    }

    // ------------------------------------------------------------------ picar y poner (Game.mineAndPlaceCode)
    function mouseWorld() {
        const cv = document.getElementById('canvas');
        const r = cv.getBoundingClientRect();
        let cx = S.mouse.x, cy = S.mouse.y;
        if (window.mbwAspect && window.mbwAspect.active && window.mbwAspect.mapClient) { const u = window.mbwAspect.mapClient(cx, cy); cx = u.x; cy = u.y; }
        const px = (cx - r.left) * (cv.width / r.width), py = cv.height - (cy - r.top) * (cv.height / r.height);
        return { x: camera.x + px / tileSize, y: camera.y + py / tileSize };   // y hacia ARRIBA (como el editor)
    }
    window.mbwPlay.mouseWorld = function () { return mouseWorld(); };   // (lo usan las pruebas)
    function blockDist(bx, by) { const w = W(); return Math.hypot(Math.floor(w.worldX) - bx, Math.floor(-w.worldY) - (by - 1)); }
    function mobUnderMouse(mw) {
        const w = W();
        if (typeof window.findMobAt !== 'function') return null;
        const hit = window.findMobAt(mw.x, mw.y);
        if (!hit || !mbwom.mobs[hit.key] || mbwom.mobs[hit.key].dead > 0) return null;
        const m = hit.mob;
        if (Math.hypot(m.x - w.worldX, m.y - w.worldY) > (m.type === 'enderdragon' ? 12 : 3.5)) return null;   // (el dragón es enorme)
        return hit.key;
    }
    function miningTime(t) {
        const mi = bd(t, 'mining');
        const tool = selType();
        let f = null;
        if (mi && bd(tool, 'tool') == 1 && mi[tool] != null) f = mi[tool];
        else if (mi && mi.None != null) f = mi.None;
        if (f == null) return -1;                                   // no se puede picar
        if (S.p.inWater) f *= 2;
        return (Math.max(1, Math.floor(f)) / 25 * FPS) | 0;
    }
    // 🛏🚪 bloques de 2 partes: al quitar una, la otra también se quita (sin soltar nada; la que se rompió ya suelta 1)
    const DOOR_PART = /^(dr|bdr|idr)([1-4])$/;
    function removePartner(x, y, t, s1) {
        let px = null, py = null, ok = null;
        if (t === 'bed1') { px = x + 1; py = y; ok = /^bed[12]$/; }
        else if (t === 'bed2') { px = x - 1; py = y; ok = /^bed[12]$/; }
        else if (DOOR_PART.test(t)) { const n = +t.slice(-1), fam = t.slice(0, -1); px = x; py = (n === 1 || n === 3) ? y + 1 : y - 1; ok = new RegExp('^' + fam + '[1-4]$'); }
        else if (/^s?piston[12]$/.test(t)) {
            const v = DIRV[Number(s1) || 1] || DIRV[1], head = t.slice(-1) === '1';
            px = head ? x + v[0] : x - v[0]; py = head ? y + v[1] : y - v[1]; ok = head ? /^s?piston2$/ : /^s?piston1$/;
        }
        if (px == null || py < 0 || !ok.test(fg(px, py))) return;
        setBlock(px, py, null);
    }
    // 🌱 Hierba alta (Game.mineBlock "lgr"): con tijeras o toque de seda suelta la hierba; si no, cada semilla tiene su probabilidad
    //    (fortuna sube un poco cada una): trigo 1 de 5, remolacha 1 de 30, calabaza 1 de 70, sandía 1 de 90
    function heldEnch() { const it = selItem(); return (it && it[3] && typeof it[3] === 'object') ? it[3] : {}; }
    function fortuneLv() { const e = heldEnch(); for (let n = 3; n >= 1; n--) if (e['fortune' + n] != null) return n; return 0; }
    function grassDrops(x, y, tool) {
        const B = fortuneLv(), px = x + .5, py = -(y + .5);
        if (tool === 'Shear' || heldEnch().silkTouch != null) { addDrop('lgr', px, py, 1, 0, {}); return; }
        const r = (n) => Math.random() * n | 0;
        if (r(5 + r(B + 1)) >= 4) addDrop('seed', px, py, 1, 0, {});
        if (r(30 + 2 * r(B + 1)) >= 29) addDrop('bseed', px, py, 1, 0, {});
        if (r(70 + 3 * r(B + 1)) >= 69) addDrop('pseed', px, py, 1, 0, {});
        if (r(90 + 3 * r(B + 1)) >= 89) addDrop('wseed', px, py, 1, 0, {});
    }
    window.mbwPlay.grassDrops = grassDrops;
    function mineBlock(x, y, byCmd) {
        const w = W();
        const t = fg(x, y);
        if (t === 'air' || (t === 'br' && w.gamemode != 1)) return;
        if (LOCKABLE[t]) { const lk = lockAt(x, y); if (lk) { if (lockMine(lk) && w.gamemode != 1) addDrop('sign', x + .5, -(y + .5), 1, 0, {}); lockSet(x, y, null); } }   // 🔒 se rompió: el cartel sale (si era tuyo)
        const s1 = st(x, y);
        const chestItems = (t === 'chest' && mbwom.chests && Array.isArray(mbwom.chests[key(x, y)])) ? mbwom.chests[key(x, y)] : null;
        const cropN = CROPS[t] ? cropStage(x, y) : 0;
        const below0 = fg(x, y - 1), nd0 = S.drops.length;             // (🌱 mod Replant)
        const brewData = (t === 'brew' && mbwom.toBrew && mbwom.toBrew[key(x, y)]) ? JSON.parse(JSON.stringify(mbwom.toBrew[key(x, y)])) : null;
        if (!byCmd) blockSnd(t, 'break', x, y);
        if (!byCmd) { if (t === 'wd1' || t === 'wd') ach(0); else if (t === 'ob') ach(27); else if (t === 'gd') ach(28); else if (t === 'dmore') ach(29); }
        setBlock(x, y, null);
        removePartner(x, y, t, s1);                                    // 🛏🚪 la otra mitad (cama, puerta, pistón) se va sin soltar nada, como Game.requestRemove
        // 🧊 el hielo (y el hielo escarchado y la caña de azúcar del agua) deja agua al romperlo, como Game.mineBlock (en el Nether se evapora)
        if (!byCmd && (t === 'ice' || t === 'fice' || t === 'sw')) { if ((mbwom.currentScene || 1) == 2) sndAt('sizzle', x + .5, -(y + .5)); else setLiq(x, y, 'wr', [10, 10]); }
        if (w.gamemode == 1) return;
        if (!byCmd) damageTool();
        const dw = bd(t, 'dropsWith');
        const tool = selType();
        if (dw && !dw[tool]) return;                               // hace falta la herramienta correcta para que suelte algo
        if (t === 'lgr') { grassDrops(x, y, tool); return; }        // 🌱 la hierba alta suelta semillas (Game.mineBlock)
        // 🪟 el vidrio suelta 1 o 2 pedazos (Glass Shard; con fortuna hasta 4), como Game.mineBlock. Con toque de seda, el vidrio.
        if ((t === 'gs' || t === 'bdgs') && heldEnch().silkTouch == null) { addDrop('gss', x + .5, -y - .5, Math.min(4, (2 * Math.random() | 0) + 1 + (Math.random() * fortuneLv() | 0)) | 0, 0, {}); return; }
        let drop = bd(t, 'dropDifferent');
        if (drop === 'na') drop = null; else if (drop == null) drop = t;
        if (t === 'lv' || t.substr(0, 2) === 'lv') {                // hojas: a veces un brote; 🍎 las que tienen fruta sueltan su fruta
            const fruit = { lv1: 'ap', lv2: 'or', lv3: 'gap', lv4: 'lemon' }[t];
            if (fruit) addDrop(fruit, x + .5, -y - .5, 1, 0, {});
            drop = Math.random() < 1 / 12 ? 'sl' : null;
        }
        if (Array.isArray(drop)) drop = drop[0];
        let ex = (typeof s1 === 'string' && s1 && (t === 'cloth' || t === 'carpet' || t === 'bdcloth' || t === 'bed' || t === 'bed1' || t === 'bed2')) ? { type: s1 } : {};
        if (drop === 'bed' && !ex.type) ex = { type: 'red' };            // (camas viejas sin color: rojas, como World.migrateItems)
        if (drop) addDrop(drop, x + .5, -y - .5, 1, 0, ex);
        if (chestItems) chestItems.forEach(function (it) { if (!isEmpty(it)) addDrop(it[0], x + .5, -y - .5, it[1], it[2], it[3]); });
        if (CROPS[t]) cropDrops(t, cropN, x, y);                       // 🌾 el cultivo grande suelta su cosecha
        if (CROPS[t] && cropN === 7 && !byCmd) replantStart(x, y, t, below0, nd0);   // 🌱 (mod Replant) se vuelve a plantar sola
        if (brewData) [brewData.input, brewData.fuel].concat(brewData.output || []).forEach(function (it) { if (!isEmpty(it)) addDrop(it[0], x + .5, -y - .5, it[1], it[2], it[3]); });
        if (brewData && mbwom.toBrew) delete mbwom.toBrew[key(x, y)];
    }
    const WALLY = { lant: 1, th: 1, ortorch: 1, rstorch: 1, button: 1, lever: 1 };
    function placeBlock(mw) {
        const w = W();
        const bx = Math.floor(mw.x), by = Math.floor(mw.y);
        const it = selItem();
        if (!it) { if (modOn('thirst')) sipWater(bx, by); return false; }   // 🥤 (mod Thirst) un sorbo de agua con la mano vacía
        const zr = zoneItemSize(it);                                    // 🛡 bloque de My Zone: se pone en su capa aparte (nunca una barrera de verdad)
        if (zr) return modOn('myzone') ? placeZone(bx, by, zr) : false;
        let id = String(it[0]);
        // el inventario del editor guarda algunos bloques con su variante ("lant_1", "th_2"...): se pone el bloque normal con esa variante
        let varS1;
        if (bd(id, 'placeable') != 1) { const mv = /^(.+)_([0-9]+)$/.exec(id); if (mv && bd(mv[1], 'placeable') == 1) { id = mv[1]; varS1 = Number(mv[2]); } }
        const here = fg(bx, by);
        // usar un objeto
        if (here === 'TNT' && id === 'fas') { igniteTNT(bx, by); damageTool(); return true; }
        if (id === 'mbk') { if (S.useTimer < 0) S.useTimer = ((bd(id, 'timerToUse') || 50) / 25 * FPS) | 0; return false; }   // 🥛 leche
        if (id === 'potion' && drinkable(it)) {                        // 🧪 pociones: arrojadiza = se lanza; normal = se toma (como comer)
            if (potionOf(it).splash) { splashPotion(it); S.zoneAt = S.tick; return true; }   // (tirar una poción no es "poner un bloque")
            if (S.useTimer < 0) S.useTimer = ((bd(id, 'timerToUse') || 50) / 25 * FPS) | 0;
            return false;
        }
        const food = bd(id, 'food');
        if (food && bd(id, 'placeable') != 1) { if (canEat(id) && S.useTimer < 0) S.useTimer = ((bd(id, 'timerToUse') || 50) / 25 * FPS) | 0; return false; }
        // 🥔🥕 la papa y la zanahoria también se plantan: solo si apuntas a un hueco encima de tierra arada; si no, se comen (como en el juego)
        if (food && S.useTimer < 0) {
            const po = bd(id, 'placeOn'), below = fg(bx, by - 1);
            const plant = blockDist(bx, by) <= REACH && (here === 'air' || bd(here, 'replaceable') != null) && Array.isArray(po) && po[0] && typeof po[0] === 'object' && !!po[0][below];
            if (!plant) { if (canEat(id)) S.useTimer = ((bd(id, 'timerToUse') || 50) / 25 * FPS) | 0; return false; }
        } else if (food && S.useTimer >= 0) return false;
        if (id === 'megg' && it[3] && it[3].type) { if (blockDist(bx, by) <= REACH) { spawnMob(String(it[3].type), bx + .5, -by - .01); reduceSelected(1); return true; } return false; }
        // 🪣 cubetas: la vacía recoge una fuente de agua / lava / ácido; la llena la pone
        const BUCKET = { wbk: 'wr', lbk: 'la', abk: 'ad' }, FILL = { wr: 'wbk', la: 'lbk', ad: 'abk' };
        if ((id === 'bk' || BUCKET[id] || bd(id, 'placeable') == 1) && zoneDeny(bx, by)) return false;   // 🛡 (mod My Zone)
        if (id === 'bk' || BUCKET[id]) {
            if (!S.rightFresh || blockDist(bx, by) > REACH) return false;    // (una vez por clic, como el juego: waitTillRightMouseIsUp)
            if (id === 'bk') {
                if (!(FILL[here] && fullLiq(bx, by))) return false;
                liqGone(bx, by);
                if (w.gamemode != 1) { reduceSelected(1); const left = addToInventory(FILL[here], 1, 0, {}); if (left > 0) addDrop(FILL[here], w.worldX, w.worldY - 1, left); }
                return true;
            }
            if (!(here === 'air' || bd(here, 'replaceable') == 1 || (isLiq(here) && !fullLiq(bx, by)))) return false;
            if (here !== 'air' && !isLiq(here)) mineBlock(bx, by, true);
            if ((mbwom.currentScene || 1) == 2 && id === 'wbk') { flashMsg('💨'); sndAt('sizzle', bx + .5, -(by + .5)); }
            else setLiq(bx, by, BUCKET[id], [10, 10]);
            if (w.gamemode != 1) { inv()[selIndex()] = ['bk', 1, 0, {}]; hud.dirty = true; }
            return true;
        }
        if (bd(id, 'placeable') != 1) return false;
        if (blockDist(bx, by) > REACH) return false;
        if (!(here === 'air' || bd(here, 'liquid') != null || bd(here, 'replaceable') != null)) return false;
        if (here === id) return false;
        // tiene que estar al lado de algo (o delante de un fondo)
        const nb = [fg(bx + 1, by), fg(bx - 1, by), fg(bx, by + 1), fg(bx, by - 1)];
        if (!nb.some((n) => n !== 'air' && bd(n, 'liquid') == null) && bd(here, 'backdrop') == null) return false;
        const po = bd(id, 'placeOn');
        if (po && Array.isArray(po)) {
            const below = fg(bx, by - 1);
            const okBelow = po[0] && typeof po[0] === 'object' && (po[0].SOLID ? bd(below, 'walkThroughBlock') != 1 : po[0][below]);
            const okAbove = po[2] && typeof po[2] === 'object' && (po[2].SOLID ? bd(fg(bx, by + 1), 'walkThroughBlock') != 1 : po[2][fg(bx, by + 1)]);
            const okSide = po[1] && typeof po[1] === 'object' && (po[1].SOLID ? (bd(fg(bx - 1, by), 'walkThroughBlock') != 1 || bd(fg(bx + 1, by), 'walkThroughBlock') != 1) : (po[1][fg(bx - 1, by)] || po[1][fg(bx + 1, by)]));
            if (!okBelow && !okAbove && !okSide) return false;
        }
        // no ponerlo encima del Player o de un mob
        if (!(bd(id, 'walkThroughBlockHit') && !bd(id, 'actuallyHasCollisionThough'))) {
            const P = S.p, pxL = Math.floor(w.worldX - (10 + (sneakOrUse() ? 4 : 0)) / 30), pxR = Math.floor(w.worldX + (10 + (sneakOrUse() ? 4 : 0)) / 30);
            if ((bx === pxL || bx === pxR) && (by === P.blockY + 1 || by === P.blockY + 2)) return false;
            for (const k in mbwom.mobs) { const b2 = mobBounds(k); if (b2 && bx + 1 > b2.l && bx < b2.r && -by > b2.t && -by - 1 < b2.b) return false; }
        }
        let s1 = varS1;
        if (it[3] && typeof it[3].type === 'string') s1 = it[3].type;   // color de la lana, de la cama, etc.
        // antorchas, coral lantern, palanca, botón: se pegan al piso (1) o a la pared de la izquierda (2) / derecha (3), como Game.placeBlock
        if (WALLY[id]) {
            const solid = function (x, y) { const t = fg(x, y); return t !== 'air' && bd(t, 'walkThroughBlock') == null; };
            const px = Math.floor(w.worldX), order = px === bx ? [[0, -1, 1], [-1, 0, 2], [1, 0, 3]] : px < bx ? [[1, 0, 3], [0, -1, 1], [-1, 0, 2]] : [[-1, 0, 2], [0, -1, 1], [1, 0, 3]];
            const o = order.find(function (q) { return solid(bx + q[0], by + q[1]); });
            if (!o) return false;
            s1 = o[2];
        }
        // 🧱 losas: pegada ABAJO de un bloque = mitad de arriba (2); encima de un bloque = mitad de abajo (1).
        //    🪜 escaleras: miran al jugador (el escalón bajo hacia donde está) y, pegadas a un techo o muy arriba de él, al revés.
        if (bd(id, 'halfBlock') == 1 || bd(id, 'stairBlock') == 1) {
            const sol = function (x, y) { const t = fg(x, y); return t !== 'air' && bd(t, 'walkThroughBlock') == null && bd(t, 'liquid') == null; };
            const below = sol(bx, by - 1), above = sol(bx, by + 1);
            if (bd(id, 'halfBlock') == 1) s1 = (!below && (above || mw.y - by > .5)) ? 2 : 1;   // (de lado, sin nada arriba ni abajo: la mitad donde tocaste)
            else {
                const px = Number(w.worldX), eye = -Number(w.worldY) + 1.6;                  // (los ojos del jugador)
                const rightOfMe = bx + .5 >= px;                                             // (a mi derecha: el escalón sube hacia la derecha)
                const upside = !below && (above || by + .5 > eye);                           // (pegada a un techo, o de lado más arriba de mis ojos: al revés)
                s1 = rightOfMe ? (upside ? 3 : 1) : (upside ? 4 : 2);
            }
        }
        // 🛏 cama: 2 bloques (bed1 aquí, bed2 a la derecha), los dos con el color; 🚪 puertas: 2 bloques (abajo y arriba). Como Game.placeBlock
        if (id === 'bed') {
            const r = fg(bx + 1, by);
            if (r !== 'air' && bd(r, 'replaceable') == null && bd(r, 'liquid') == null) return false;
            const col = typeof s1 === 'string' && s1 ? s1 : 'white';
            setBlock(bx, by, 'bed1', col); setBlock(bx + 1, by, 'bed2', col);
            blockSnd('bed1', 'place', bx, by); reduceSelected(1);
            return true;
        }
        const DOORS = { dr: ['dr1', 'dr2'], bbdr: ['bdr1', 'bdr2'], idr: ['idr3', 'idr4'] };
        if (DOORS[id]) {
            const up = fg(bx, by + 1);
            if (fg(bx, by - 1) === 'air' || !(up === 'air' || bd(up, 'replaceable') != null)) return false;
            const side = Math.floor(w.worldX) > bx ? 1 : 2;
            setBlock(bx, by, DOORS[id][0], side); setBlock(bx, by + 1, DOORS[id][1], side);
            blockSnd(DOORS[id][0], 'place', bx, by); reduceSelected(1);
            return true;
        }
        setBlock(bx, by, id, s1);
        blockSnd(id, 'place', bx, by);
        reduceSelected(1);
        return true;
    }
    // 🚪 Puertas y trampillas de madera (Block_Door.toggle / Block_TrapDoor.useEvent) y 🎵 bloque musical (Block_Note.useEvent2):
    // la puerta tiene 2 partes (1 = abajo, 2 = arriba abiertas; 3 = abajo, 4 = arriba cerradas). Las de hierro no se abren a mano.
    // 🚪 abrir / cerrar una puerta (las dos partes). Con la mano: madera y abedul; con redstone (placas, palancas…): también la de hierro
    function doorToggle(x, y) {
        const m = /^(dr|bdr|idr)([1-4])$/.exec(fg(x, y)); if (!m) return false;
        const b = m[1], n = +m[2];
        const low = (n === 1 || n === 3) ? y : y - 1;
        const open = n === 1 || n === 2;
        const s0 = st(x, low), s1 = st(x, low + 1);
        setBlock(x, low, b + (open ? '3' : '1'), s0); setBlock(x, low + 1, b + (open ? '4' : '2'), s1);
        sndAt(open ? 'doorclose' : 'dooropen', x + .5, -(y + .5));
        return true;
    }
    function useBlock(x, y) {
        const t = fg(x, y);
        if (t === 'bed1' || t === 'bed2') return useBed(x, y, t);          // 🛏 dormir
        // 🎂 pastel (y pastel de cactus): una rebanada (+1 muslito); son 7 rebanadas (maxState 7); la de cactus pica un poco
        if (t === 'cake' || t === 'ccake') {
            const w = W();
            if (w.food >= 1000 && w.gamemode != 1) return true;               // (lleno: no come)
            const n = (Number(st(x, y)) || 0) + 1;
            w.food = Math.min(1000, (Number(w.food) || 0) + 100);
            if (t === 'ccake') ouch(1, 1, 'cactus');
            snd('eat' + ((Math.random() * 4 | 0) + 1));
            if (n >= 7) setBlock(x, y, null); else setBlock(x, y, t, n);
            hud.dirty = true;
            return true;
        }
        if (/^(dr|bdr)([1-4])$/.test(t)) return doorToggle(x, y);         // (la de hierro solo con redstone, como en el juego)
        // 🚧 puerta de cerca (de madera o del Nether): abrir (se puede pasar) / cerrar. Abierta = states true (Game: 1 == states)
        if (t === 'fncg' || t === 'nfncg') {
            const open = st(x, y) == 1;
            const ns = { type: t }; if (!open) ns.states1 = true;
            mbwom.setBlockState(x, y, ns);
            if (typeof window.renderBlock === 'function') window.renderBlock(x, y);
            sndAt(open ? 'doorclose' : 'dooropen', x + .5, -(y + .5));
            return true;
        }
        // 🔘 botón: da señal 1 segundo
        if (t === 'button') { S.btn = S.btn || new Map(); S.btn.set(x + ',' + y, S.tick + 2 * FPS); sndAt('on', x + .5, -(y + .5)); return true; }   // (2 segundos)
        // 🕹 palanca: prender / apagar (states2 = 1 encendida)
        if (t === 'lever') {
            const cur = mbwom.getBlockState(x, y), on = Number(cur.states2) === 1;
            const ns = { type: 'lever', states1: cur.states1 != null ? cur.states1 : 1 }; if (!on) ns.states2 = 1;
            mbwom.setBlockState(x, y, ns);
            if (typeof window.renderBlock === 'function') window.renderBlock(x, y);
            sndAt(on ? 'off' : 'on', x + .5, -(y + .5));
            return true;
        }
        if (t === 'td1' || t === 'td2') {
            const s0 = st(x, y);
            setBlock(x, y, t === 'td2' ? 'td1' : 'td2', s0);
            sndAt(t === 'td2' ? 'dooropen' : 'doorclose', x + .5, -(y + .5));
            return true;
        }
        if (t === 'note') {
            if (!mbwom.states) mbwom.states = {};
            let v = (parseInt(mbwom.states[key(x, y)], 10) || 0) + 1; if (v > 25) v = 1;
            mbwom.states[key(x, y)] = v; netMark(x, y);
            playNote(x, y);
            return true;
        }
        return false;
    }
    function playNote(x, y) {
        const X = SFX(); if (!X) return;
        const v = Math.max(1, Math.min(25, parseInt(st(x, y), 10) || 1));
        const k = X.blockKind(fg(x, y - 1));                     // lo que hay abajo decide el instrumento
        const name = k === 'stone' ? 'kick' : k === 'wood' ? 'bass' + v : k === 'mush' ? 'snare' : 'piano' + v;
        sndAt(name, x + .5, -(y + .5));
    }
    window.mbwPlay.useBlock = function (x, y) { return useBlock(x, y); };
    window.mbwPlay.hurtMob = function (id, n) { hurtMob(id, n, 'attack', PLAYER_ID); };     // (lo usan las pruebas)
    window.mbwPlay.spawnMob = function (t, x, y, ex) { return spawnMob(t, x, y, ex); };     // (lo usan las pruebas)
    window.mbwPlay.explode = function (x, y, r) { explode(x, y, r || 3, PLAYER_ID); };
    window.mbwPlay.runCommand = function (t) { runCommand(t); };                              // (lo usan las pruebas)
    window.mbwPlay.addDrop = function (id, x, y, n) { addDrop(id, x, y, n || 1, 0, {}); };
    window.mbwPlay.dropItem = function (id, n, dmg, extras) { const w = W(); addDrop(id, w.worldX, w.worldY - 1, n || 1, dmg || 0, extras || {}); };   // (lo que no cabe al cerrar el crafteo)                  // (lo usan las pruebas)
    window.mbwPlay.openBox = function (x, y) { return openBox(x, y); };                                       // (lo usan las pruebas)
    // 🎮 ¿hay otro jugador bajo el mouse (y a la mano: 3.5 bloques)?
    function playerUnderMouse(mw) {
        if (!S.mp || !window.mbwMpPlay) return null;
        const w = W(), R = window.mbwMpPlay.remotes, gy = -mw.y;
        let best = null, bdist = Infinity;
        for (const k in R) {
            const r = remoteOf(RP + k); if (!r) continue;
            const b = plBounds(RP + k);
            if (mw.x < b.l - .15 || mw.x > b.r + .15 || gy < b.t - .1 || gy > b.b + .1) continue;
            const dd = Math.hypot(r.tx - w.worldX, r.ty - w.worldY);
            if (dd <= 3.5 && dd < bdist) { bdist = dd; best = k; }
        }
        return best;
    }
    // 🎮 pegarle a otro jugador: el golpe (con la fuerza de lo que tengo en la mano, como a un mob) y un empujón le llegan a él
    const PVP_COOLDOWN = 1500;                                           // ⏱ entre un golpe y otro a un jugador (ms)
    function attackPlayer(peerId) {
        const w = W(), r = window.mbwMpPlay.remotes[peerId]; if (!r) return;
        hbMark('r' + peerId);                                           // ❤ (mod Health Bars: se ve su vida 3 s)
        if (Date.now() - (S.pvpAt || 0) < PVP_COOLDOWN) return;
        S.pvpAt = Date.now();
        let b = 0, kb = 0, dmg;
        const hs = bd(selType(), 'hitStrength');
        if (hs == null) { if (w.ySpeed < -1) { ++b; kb += 3; } dmg = Math.max(1, 1 + b); }
        else { if (w.ySpeed < -1) { b += Math.floor((hs + b) * ((20 * Math.random() | 0) + 30) / 100); kb += 3; } dmg = Math.max(1, hs + b | 0); damageTool(); }
        const sprint = (S.p.leftSprinting !== 0 || S.p.rightSprinting !== 0);
        mpSend({ tipo: 'juego_pvp', a: peerId, dmg: dmg, kx: (r.tx > w.worldX ? 1 : -1) * (5 + (sprint ? 8 : 0) + kb), autor: myNameNet() });
    }
    const myNameNet = () => { try { return localStorage.getItem('mbw_username') || 'Player'; } catch (e) { return 'Player'; } };
    function attackMob(mid) {
        const w = W(), m = mbwom.mobs[mid];
        if (!m) return;
        hbMark('m' + mid);                                              // ❤ (mod Health Bars: se ve su vida 3 s)
        if (mpFollow()) {                                               // 🎮 el mob es del anfitrión: le mando el golpe
            let b = 0, kb = 0, dmg;
            const hs = bd(selType(), 'hitStrength');
            if (hs == null) { if (w.ySpeed < -1) { ++b; kb += 5; } dmg = Math.max(1, 1 + b); }
            else { if (w.ySpeed < -1) { b += Math.floor((hs + b) * ((20 * Math.random() | 0) + 30) / 100); kb += 5; } dmg = Math.max(1, hs + b | 0); damageTool(); }
            const sprint = (S.p.leftSprinting !== 0 || S.p.rightSprinting !== 0);
            const ex = selExtra();
            mpSend({ tipo: 'juego_pega', id: mid, dmg: dmg, kx: (m.x > w.worldX ? 1 : -1) * (7 + (sprint ? 15 : 0) + kb), ky: migSpeed(4 + (sprint ? 4 : 0) + kb / 4), loot: ex.looting3 != null ? 3 : ex.looting2 != null ? 2 : ex.looting1 != null ? 1 : 0 });
            mobSnd(m, 'hurt');
            return;
        }
        let b = 0, kb = 0;
        const hs = bd(selType(), 'hitStrength');
        if (hs == null) {
            if (w.ySpeed < -1) { ++b; kb += 5; }
            hurtMob(mid, Math.max(1, 1 + b), 'attack', PLAYER_ID);
        } else {
            if (w.ySpeed < -1) { b += Math.floor((hs + b) * ((20 * Math.random() | 0) + 30) / 100); kb += 5; }
            hurtMob(mid, Math.max(1, hs + b | 0), 'attack', PLAYER_ID);
            damageTool();
        }
        if (isGolem(m)) return;                                          // 🛡 (el gólem de hierro no sale volando)
        const sprint = (S.p.leftSprinting !== 0 || S.p.rightSprinting !== 0);
        m.speedX = (Number(m.speedX) || 0) + (m.x > w.worldX ? 1 : -1) * (7 + (sprint ? 15 : 0) + kb);
        const cb = cbounds(m);
        if (collision(m.x + .7 * cb.left, m.y + 1, .7 * cb.width, 0, 4, false)) { m.speedY = (Number(m.speedY) || 0) + migSpeed(4 + (sprint ? 4 : 0) + kb / 4); m.y -= 1 / 3; }
    }
    function mineAndPlace() {
        const w = W();
        if (w.dead > 0 || w.gamemode == 3) { S.mine = null; return; }
        S.placeDelay++;
        if (w.gamemode == 1 && selType().substr(-5) !== 'Sword') S.placeDelay += 6;
        if (S.useTimer > -1) {                                    // comiendo
            if (!(S.mouse.right || S.mouse.rightEdge) || (bd(selType(), 'food') == null && !drinkable(selItem()) && selType() !== 'mbk')) S.useTimer = -1;
            else if (selType() === 'mbk') { if (--S.useTimer === 0) { drinkMilk(); S.useTimer = -1; } }
            else if (--S.useTimer === 0 && selType() === 'potion') {     // 🧪 se terminó de tomar la poción
                const po = potionOf(selItem());
                snd('drink' + ((Math.random() * 2 | 0) + 1));
                applyPotion(po, PLAYER_ID);
                thirstAdd(po.type === 'water' ? 300 : 150);                 // 🥤 (mod Thirst)
                if (w.gamemode != 1) { reduceSelected(1); if (addToInventory('potion', 1, 0, { type: 'empty' }) > 0) addDrop('potion', w.worldX, w.worldY, 1, 0, { type: 'empty' }); }
                S.useTimer = -1; hud.dirty = true;
            }
            else if (S.useTimer === 0) {
                const fd = bd(selType(), 'food');
                // 🔊 al terminar: "drink" para lo que se bebe, si no uno de los 4 "eat"
                if (bd(selType(), 'drink') != null || selType() === 'potion') snd('drink' + ((Math.random() * 2 | 0) + 1)); else snd('eat' + ((Math.random() * 4 | 0) + 1));
                const ate = selType(), GA = goldenFx(selItem());
                thirstAdd(THIRST_OF[ate] || 0);                              // 🥤 (mod Thirst)
                ach(25);
                if (GA) { w.food = Math.min(1000, w.food + GA.food); GA.fx.forEach(function (e) { addEffect(e[0], e[1], e[2]); }); }   // 🍎 (mod Annoying Orangen't)
                else {
                    if (fd && fd.hunger != null) w.food = Math.min(1000, w.food + fd.hunger);
                    if (fd && fd.health != null) w.health = Math.min(20, w.health + fd.health);
                    // efectos (como el juego: la manzana dorada regenera, la carne cruda da hambre, la papa venenosa envenena...)
                    if (fd && fd.effects) Object.keys(fd.effects).forEach(function (k) { const e = fd.effects[k]; if (e.chance == null || Math.random() < 1 / e.chance) addEffect(k, e.duration == null ? 10 : e.duration, 1); });
                }
                reduceSelected(1); S.useTimer = -1; hud.dirty = true;
                // las sopas y el helado dejan el plato; los jugos, la botella vacía (Game.useUpItem)
                if (w.gamemode != 1) {
                    if (ate === 'rabbitsoup' || ate === 'beetsoup' || ate === 'soup' || ate === 'icec') addDrop('bowl', w.worldX, w.worldY, 1, 0, {});
                    else if (ate === 'lade' || ate === 'orade' || ate === 'apade') addDrop('potion', w.worldX, w.worldY, 1, 0, { type: 'empty' });
                }
            } else if (S.useTimer % 20 === 0) snd('eat' + ((Math.random() * 2 | 0) + 1), { vol: .3 });   // (mientras come: mordiditas suaves)
            if (S.useTimer > 0 && S.useTimer % 6 === 0 && selType() !== 'potion' && selType() !== 'mbk') eatParts(selType());   // 🍖 migajitas
            return;
        }
        const mw = mouseWorld();
        // un clic rapidísimo (se suelta antes del siguiente paso) cuenta igual una vez
        const right = S.mouse.right || S.mouse.rightEdge, left = S.mouse.left || S.mouse.leftEdge, rightFresh = S.mouse.rightEdge, leftFresh = S.mouse.leftEdge;
        S.mouse.rightEdge = false; S.mouse.leftEdge = false;
        if (S.mobPlace) { if (rightFresh) mobPlaceStop(); else if (leftFresh) mobPlaceAt(mw); S.mine = null; return; }   // 🐷 (anfitrión) poniendo mobs del Mob Browser
        if (S.bpPlace) { if (leftFresh || rightFresh) { if (document.body.classList.contains('is-touch')) { S.bpPlace.o = bpOrigin(mw); hud.dirty = true; } else bpPlaceAt(mw); } S.mine = null; return; }   // (📱 tocar = mover el plano; ✓ = ponerlo)   // 🏗 (mod Build This) eligiendo dónde va el plano
        if (tickDraw(right, rightFresh, mw)) { S.mine = null; return; }    // 🏹 tensando / soltando el arco
        if (right) {
            if (selType() === 'cbook') { if (rightFresh) useCommandBook(); S.mine = null; return; }
            // 🧪 Bottle o' Enchanting (como el juego, Game.js): clic derecho = suelta 10 niveles de experiencia un poco adelante (hacia
            //    donde apuntas); fuera de creativo se gasta y te queda la botella vacía
            if (selType() === 'boe') { if (rightFresh) useXpBottle(); S.mine = null; return; }      // (una vez por clic)
            const bx = Math.floor(mw.x), by = Math.floor(mw.y);
            if (rightFresh && BOX[fg(bx, by)] && blockDist(bx, by) <= REACH + 1) { openBox(bx, by); return; }   // clic derecho en un cofre / horno: se abre
            if (rightFresh && !S.ride) { const v = vehicleUnderMouse(mw); if (v && Math.hypot(vPos(v.kind, v.d).x - W().worldX, vPos(v.kind, v.d).y - W().worldY) < 4 && mount(v.kind, v.id)) { S.mine = null; return; } }   // 🛶🚃 subirse
            if (rightFresh && selType() !== 'bl') { const bk = balloonAt(mw.x, -mw.y, 'string'); if (bk && grabBalloon(bk)) { S.mine = null; return; } }   // 🎈 agarrar un globo
            if (rightFresh && useOnMob(mw)) { S.mine = null; S.swing = 15; return; }                   // 🐄 criar / ordeñar
            if (rightFresh && useItemLife(mw, bx, by)) { S.mine = null; S.swing = 15; return; }        // 🔥 mechero, 🎣 caña, azadón, harina de hueso, balsa, vagoneta
            if (rightFresh && !S.p.sneaking && blockDist(bx, by) <= REACH + 1 && useBlock(bx, by)) { S.mine = null; S.swing = 15; return; }   // puertas, trampillas, bloque musical, camas
            if (SHOT[selType()]) { startDraw(rightFresh); S.mine = null; return; }      // 🏹 arco, ❄ bola de nieve, shuriken de hueso, lanza
            if (S.placeDelay >= 6 && bpBuildTry(mw)) { S.placeDelay = 0; S.swing = 15; S.mine = null; return; }   // 🏗 (mod Build This) construir el plano
            S.rightFresh = rightFresh;
            if (S.placeDelay >= 6 && placeBlock(mw)) { S.placeDelay = 0; S.swing = 15; if (S.zoneAt !== S.tick) ach(1); const px2 = Math.floor(mw.x), py2 = Math.floor(mw.y); golemCheck(px2, py2); witherCheck(px2, py2); ironGolemCheck(px2, py2); if (CROPS[fg(px2, py2)] && !cropStage(px2, py2)) setCrop(px2, py2, 1); }
            S.rightFresh = false;
            S.mine = null;
            return;
        }
        if (!left) { S.mine = null; return; }
        if (leftFresh) { const v = vehicleUnderMouse(mw); if (v && (!S.ride || S.ride.id !== v.id)) { breakVehicle(v); S.mine = null; S.swing = 15; return; } }   // 🛶🚃 romper
        if (S.placeDelay < 6) return;
        if (leftFresh) { const bk = balloonAt(mw.x, -mw.y, 'body'); if (bk && popBalloon(bk)) { S.swing = 15; S.placeDelay = 0; S.mine = null; return; } }   // 🎈 ¡pop!
        if (leftFresh) { const ck = crystalAt(mw.x, -mw.y); if (ck && blockDist(Math.floor(mw.x), Math.floor(mw.y)) <= REACH + 1 && breakCrystal(ck)) { S.swing = 15; S.placeDelay = 0; S.mine = null; return; } }   // 💎
        if (leftFresh && deflectFireball(mw)) { S.swing = 15; S.placeDelay = 0; S.mine = null; return; }   // 🔥 regresarle la bola de fuego al ghast
        const mid = mobUnderMouse(mw);
        if (mid) { attackMob(mid); buzz(15); S.swing = 15; S.placeDelay = 0; S.mine = null; return; }
        const pid = playerUnderMouse(mw);                              // 🎮 otro jugador
        if (pid) { attackPlayer(pid); buzz(15); S.swing = 15; S.placeDelay = 0; S.mine = null; return; }
        // ⛏🎯 (app de Android + herramienta: el bloque más cercano hacia donde apunta el dedo)
        const sm = smartOn() ? smartTarget(w, mw) : null;
        S.smart = sm;
        if (sm) { mineTick(w, sm.x, sm.y); return; }
        if (smartOn()) { S.mine = null; return; }                           // (no hay nada que picar en esa dirección)
        mineTick(w, Math.floor(mw.x), Math.floor(mw.y));
    }
    // ⛏ picar el bloque (bx, by) un paso (sirve para el dedo / mouse y para el trazo de abajo). true = se rompió
    function mineTick(w, bx, by) {
        if (heldZone() && zoneTable()[zoneKey(bx, by)]) { S.mine = null; if (S.mouse.leftEdge || S.rightFresh || !S.zoneRmAt || S.tick - S.zoneRmAt > FPS) { S.zoneRmAt = S.tick; removeZoneAt(bx, by); } return false; }   // 🛡 quitar mi zona
        const t = fg(bx, by);
        const lk = LOCKABLE[t] ? lockAt(bx, by) : null;
        if (lk && !lockMine(lk) && !lockBoss()) {                    // 🔒 no se puede romper lo que protegió otro
            if (!S.lockWarnAt || S.tick - S.lockWarnAt > 90) { S.lockWarnAt = S.tick; lockDenied(t, lk); }
            S.mine = null; return false;
        }
        if (t === 'air' || bd(t, 'liquid') == 1 || (t === 'br' && w.gamemode != 1) || blockDist(bx, by) > REACH + 1) { S.mine = null; return false; }
        if (zoneDeny(bx, by)) { S.mine = null; return false; }        // 🛡 la zona de otro jugador (mod My Zone)
        if (!S.mine || S.mine.x !== bx || S.mine.y !== by || S.mine.t !== t) {
            const n = w.gamemode == 1 ? 0 : miningTime(t);
            if (n < 0) { S.mine = null; return false; }
            S.mine = { x: bx, y: by, t: t, left: n, total: Math.max(1, n) };
            if (t === 'note' && n > 0) playNote(bx, by);                // (al pegarle suena la nota, sin cambiarla)
        }
        if (S.mine.left > 0 && (S.mine.total - S.mine.left) % 26 === 0) blockSnd(t, 'mine', bx, by);   // 🔊 picando: cada medio segundo
        if (S.mine.left <= 0) { const t0 = S.mine.t; mineBlock(bx, by); treecapStart(bx, by, t0); buzz(22); S.mine = null; S.placeDelay = w.gamemode == 1 ? 0 : 6; return true; }
        if (S.mine.left % 13 === 0) buzz(6);                         // (picando: golpecitos suaves)
        S.mine.left--;
        return false;
    }

    // ------------------------------------------------------------------ ⛏🎯 cursor inteligente (solo en la app de Android, con herramientas)
    //   Como en Terraria: con pico, pala, hacha o espada, aunque el dedo apunte más lejos, se pica el bloque MÁS CERCANO
    //   en esa dirección (en línea recta desde el Player hacia el dedo). Así se hacen túneles rectos o en curva moviendo el dedo.
    const SMART_TOOL = /(Pickaxe|Axe|Shovel|Sword)$/;
    // 📱 al cambiar lo que tienes en la mano: herramienta (pico, hacha, pala, espada, azada, tijeras) = modo MINAR;
    //    un bloque (también losas y escaleras) = modo CONSTRUIR. Lo demás no cambia el modo. (Se puede seguir cambiando a mano.)
    const MINE_TOOL = /(Pickaxe|Axe|Shovel|Sword|Hoe)$/;
    function autoTouchMode() {
        const id = selType(), sig = selIndex() + ':' + id;
        if (sig === S.selSig) return;
        S.selSig = sig;
        hud.dirty = true;                                              // (🍊 Annoying Orangen't: lo que llena la comida de la mano)
        if ((!document.body.classList.contains('is-touch') && !oldStyle()) || !id) return;
        let m = null;
        if (MINE_TOOL.test(id) || id === 'Shear') m = 'mine';
        else if (bd(id, 'placeable') == 1 && id !== 'air') m = 'place';
        if (m && m !== S.touchMode) { S.touchMode = m; hud.dirty = true; }
    }
    // ⛏🎯 el cursor inteligente: en la app con herramienta y, en PC con "Old Style", siempre que minas (⛏) con el clic izquierdo:
    //    se rompe el bloque MÁS CERCANO hacia donde apunta el mouse (como en el celular), no el que está justo bajo el cursor
    function smartOn() {
        if (S.touchMode === 'place') return false;
        if (oldStyle() && S.mouse.left) return true;
        return document.documentElement.classList.contains('is-app') && S.touchHeld === true && SMART_TOOL.test(selType());
    }
    function smartTarget(w, mw) {
        const px = Number(w.worldX), py = -Number(w.worldY) + 1.2;            // (desde el pecho del Player)
        const dx = mw.x - px, dy = mw.y - py, len = Math.hypot(dx, dy);
        if (len < 0.01) return null;
        const ux = dx / len, uy = dy / len, max = Math.min(len, REACH + 1.5);
        let lx = null, ly = null;
        for (let d = 0.3; d <= max; d += 0.08) {
            const bx = Math.floor(px + ux * d), by = Math.floor(py + uy * d);
            if (bx === lx && by === ly) continue; lx = bx; ly = by;
            if (blockDist(bx, by) > REACH + 1) break;
            const t = fg(bx, by);
            if (t === 'air' || bd(t, 'liquid') == 1) continue;
            if (bd(t, 'walkThroughBlockHit') == 1 && bd(t, 'solid') != 1 && d < max - 0.6) continue;   // (pasto, flores, antorchas: solo si es justo donde apuntas)
            if (t === 'br' && w.gamemode != 1) return null;
            if (w.gamemode != 1 && miningTime(t) < 0) return null;
            return { x: bx, y: by };
        }
        return null;
    }
    window.mbwPlay.smartTarget = function () { return S.smart ? { x: S.smart.x, y: S.smart.y } : null; };   // (pruebas)


    // ------------------------------------------------------------------ Command Book (Game.interpretCommand)
    // Los mismos comandos del juego y con las mismas coordenadas: x hacia la derecha, y hacia ARRIBA (número de bloque), "~" = desde el Player.
    // (Los data_tags {…} no se usan aquí; lightning, spawnskin, enchant y seed solo avisan.)
    function ident(name) {
        const I = (window.MB_GAME && window.MB_GAME.identifiers) || {};
        name = String(name || '').toLowerCase();
        if (I[name]) return I[name][0];
        if (D.blocks[name]) return name;                              // (también se acepta el id interno)
        return null;
    }
    const MOB_ALIAS = { bunny: 'rabbit', dog: 'wolf', cowctus: 'cow', mooshroom: 'cow', netherwalker: 'nethereye', octopus: 'squid', pigman: 'zombiepigman' };
    function coord(v, axis) {
        const w = W();
        if (v == null) return NaN;
        v = String(v);
        if (v[0] === '~') { const r = v.slice(1); const n = r === '' ? 0 : parseFloat(r); if (isNaN(n)) return NaN; return axis === 'y' ? n - w.worldY : n + w.worldX; }
        const n = parseFloat(v); return (String(n) === v || /^-?\d+(\.\d+)?$/.test(v)) ? n : NaN;
    }
    // Lo que dicen los comandos va al chat (abajo a la izquierda, como en el juego): cada línea se ve 10 segundos;
    // con el chat abierto se ven las últimas.
    const cmdLog = [];
    function say(t) { cmdLog.push({ t: String(t), at: performance.now() }); if (cmdLog.length > 60) cmdLog.shift(); chat.dirty = true; }
    window.mbwPlay.chatLog = function () { return cmdLog.map(function (l) { return l.t; }); };
    // ¿el mundo tiene los comandos activados? (casilla "Commands" de World Settings; en el juego, sin eso ni el chat ni los Command Books hacen nada)
    function cheatsOn() {
        const cb = document.getElementById('cheats');
        if (cb) return !!cb.checked;
        const c = W().cheats; return c === true || c === 1;
    }
    // 🌀 cambiar de dimensión jugando (1 = Overworld, 2 = Nether, 3 = End); devuelve true si se pudo
    function changeDimension(n) { return changeDim(n, 'cmd'); }
    const DIM_KEYS = { overworld: 1, o: 1, '1': 1, nether: 2, n: 2, '2': 2, end: 3, e: 3, '3': 3, the_end: 3 };
    function dimName(n) { return [null, tr('dim_overworld', 'Overworld'), tr('dim_nether', 'Nether'), tr('dim_end', 'End')][n] || '?'; }
    // ¿esa dimensión existe en este mundo? (el juego la genera la primera vez que se entra; aquí no se puede generar)
    function dimReady(n) { const c = mbwom.world && mbwom.world['scene' + n]; return Array.isArray(c) && c.some(function (col) { return col && col.length; }); }
    function dimWidth() { const n = Number(W().worldWidth); return n > 0 ? n : ((mbwom.scene || []).length || 1000); }
    // dónde puede pararse el Player en la columna x (fila de los pies y): libre los pies y la cabeza, algo firme abajo, sin lava / ácido / fuego
    function standable(x, y) {
        const hard = function (yy) { const t = fg(x, yy); return t !== 'air' && bd(t, 'walkThroughBlock') != 1; };
        const bad = function (yy) { const t = fg(x, yy); return t === 'la' || t === 'ad' || t === 'fire'; };
        return y >= 1 && !hard(y) && !hard(y + 1) && !bad(y) && !bad(y + 1) && hard(y - 1);
    }
    function safeSpot(x, y) {
        const bx = Math.floor(x), by = Math.floor(-y);
        for (let d = 0; d <= 90; d++) {
            if (standable(bx, by - d)) return { x: bx + .5, y: -(by - d) };
            if (d && standable(bx, by + d)) return { x: bx + .5, y: -(by + d) };
        }
        const col = mbwom.scene[bx] || []; let top = col.length; while (top > 0 && !col[top - 1]) top--;
        return { x: bx + .5, y: -Math.max(top, 1) };
    }
    // Game.usePortal: kind 1 = portal del Nether, 2 = portal del End
    function usePortal(kind) {
        const sc = mbwom.currentScene || 1;
        if (kind === 2) changeDim(sc === 3 ? 1 : 3, 'portal');
        else { changeDim(sc === 2 ? 1 : 2, 'portal'); if ((mbwom.currentScene || 1) === 2) ach(31); }
    }
    function changeDim(n, why) {
        n = Number(n);
        const from = mbwom.currentScene || 1;
        if (!(n >= 1 && n <= 3) || !S.playing) return false;
        if (from === n) return true;
        if (!dimReady(n)) { const m = tr('play_dim_missing', 'The {dim} is not generated in this world (open it once in the game first).').replace('{dim}', dimName(n)); flashMsg(m); say('[INFO] ' + m); return false; }
        const w = W();
        closeModals(); S.openBoxAt = null; S.openBoxAt2 = null; S.mine = null; S.useTimer = -1;
        if (from === 1) w.portalCoords = [Number(w.worldX), Number(w.worldY)];        // (para volver del Nether a donde estaba)
        // lo que estaba suelto en esta dimensión se queda aquí (al volver sigue)
        S.dimStash = S.dimStash || {};
        S.dimStash[from] = { drops: S.drops, orbs: S.orbs, falling: S.falling, arrows: S.arrows }; S.shots = []; S.fballs = []; S.eyes = []; S.draw = null;
        syncScene();
        snapDim(n);                                                        // 📸 primera vez en esta dimensión: su foto (todavía sin cambios)
        mbwom.loadScene(n); mbwom.currentScene = n; w.scene = n;
        if (typeof mbwom.mobs !== 'object' || !mbwom.mobs) { mbwom.mobs = {}; w['mobs' + n] = mbwom.mobs; }
        const st = S.dimStash[n] || {}; delete S.dimStash[n];
        S.drops = st.drops || []; S.orbs = st.orbs || []; S.falling = st.falling || []; S.arrows = st.arrows || [];
        S.tmp = new Map(); S.liqFresh = new Set(); S.sandCheck = new Map(); S.leafQ = new Map(); S.parts = []; S.wetWas = {}; S.spawnT = new Map(); S.spawnOn = new Set(); S.rsOn = new Map(); S.rsReady = false;
        // a dónde llega (Game.usePortal): Overworld = donde se entró al portal (o el spawn); Nether = mitad del mundo, y 30; End = un sexto, y 53
        const wd = dimWidth();
        let to;
        if (n === 1) { const pc = w.portalCoords; to = (from === 2 && Array.isArray(pc) && isFinite(Number(pc[0])) && isFinite(Number(pc[1]))) ? { x: Number(pc[0]), y: Number(pc[1]) } : (spGet() || { x: wd / 2, y: -120 }); }
        else if (n === 2) to = { x: wd / 2, y: -30 };
        else to = { x: wd / 6, y: -53 };
        to = safeSpot(to.x, to.y);
        w.worldX = to.x; w.worldY = to.y; w.xSpeed = 0; w.ySpeed = 0; w.riding = '';
        if (S.p) { S.p.falling = S.p.wasFalling = false; S.p.wasFallingSpeed = 0; S.p.wasFallingAndNotFalling = 0; S.p.suffocate = 0; S.p.jumpTimer = 0; }
        S.portalLock = true;                                           // (llega parado en el portal: hay que salir antes de volver a usarlo)
        try { if (typeof initializeWorldCache === 'function') initializeWorldCache(); } catch (e) { /* nada */ }
        try { if (typeof window.syncDimensionIcon === 'function') window.syncDimensionIcon(); } catch (e) { /* nada */ }
        try { const X = SFX(); if (X) { X.stopLoops(); X.stopMusic(); } } catch (e) { /* nada */ }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        hud.dirty = true; camSnap();
        if (why === 'portal') sndAt('Portal' + ((Math.random() * 5 | 0) + 1));
        flashMsg('🌀 ' + dimName(n));
        if (S.mp) mpSend({ tipo: 'juego_sys', autor: myNameNet(), k: 'dim', n: n });
        return true;
    }
    window.mbwPlayChangeDim = function (n) { return changeDim(n, 'cmd'); };
    // 👁 /spectate
    function findRemote(name) {
        const R = (S.mp && window.mbwMpPlay) ? window.mbwMpPlay.remotes : {};
        const want = String(name || '').replace(/^@/, '').toLowerCase();
        const k = Object.keys(R || {}).find(function (q) { return String(R[q].name || '').toLowerCase() === want; });
        return k ? { id: k, r: R[k] } : null;
    }
    function spectFollow() {
        const R = window.mbwMpPlay && window.mbwMpPlay.remotes, r = R && R[S.spect];
        if (!S.mp || !r || Date.now() - r.t > 5000) { stopSpect(); return; }
        if (key2('down')) { stopSpect(); return; }                        // (Shift: dejar de seguir)
        if (r.s !== (mbwom.currentScene || 1) && !changeDim(r.s, 'spect')) { stopSpect(); return; }
        const w = W(); w.worldX = Number(r.tx); w.worldY = Number(r.ty); w.xSpeed = 0; w.ySpeed = 0;
    }
    function stopSpect(silent) {
        if (!S.spect) return;
        const n = S.spectName || ''; S.spect = null; S.spectName = '';
        if (!silent) say('[INFO] ' + tr('play_spect_stop', 'You stopped spectating {name}.').replace('{name}', n));
        hud.dirty = true;
    }
    window.mbwPlay.spectating = function () { return S.spect ? S.spectName : ''; };
    window.mbwPlay.changeDim = changeDim;
    window.mbwPlay.usePortal = usePortal;
    // ↩ /back: al lugar donde moriste (si caíste al vacío, al suelo más cercano de ahí)
    //   Se espera 3 segundos antes de ir. Solo 1 vez cada hora (en una partida), menos el anfitrión (y Crystal).
    const TP_WAIT = 3000, BACK_EVERY = 60 * 60 * 1000, BACK_KEY = 'mbw_back_at';
    function backFree() { return !S.mp || roomHost() || isAdminMe(); }
    function doBack() {
        const w = W(), b = S.deathPos;
        if (!b) { say('[INFO] ' + tr('play_back_none', 'You have not died yet: /back takes you to the place where you died.')); return; }
        if (w.dead > 0) { say('[INFO] ' + tr('play_back_dead', 'Respawn first, then type /back.')); return; }
        if (S.backWait) { say('[INFO] ' + tr('play_back_already', 'Wait, you are already going back...')); return; }
        let last = 0; try { last = Number(localStorage.getItem(BACK_KEY)) || 0; } catch (e) { /* nada */ }
        if (!backFree() && Date.now() - last < BACK_EVERY) {
            const m = Math.ceil((BACK_EVERY - (Date.now() - last)) / 60000);
            say('[INFO] ' + tr('play_back_cool', 'You can only use /back once every hour. Try again in {n} min.').replace('{n}', m)); return;
        }
        say('[INFO] ' + tr('play_back_wait', 'Teleporting you back to where you died in 3 seconds...'));
        S.backWait = setTimeout(function () {
            S.backWait = 0;
            if (!S.playing || W().dead > 0) return;
            if (!backFree()) { try { localStorage.setItem(BACK_KEY, String(Date.now())); } catch (e) { /* nada */ } }
            backNow(b);
        }, TP_WAIT);
    }
    function backNow(b) {
        const w = W();
        if (b.s !== (mbwom.currentScene || 1) && !changeDim(b.s, 'cmd')) { say('[INFO] ' + tr('play_back_dim', 'You cannot go back to that dimension right now.')); return; }
        let x = b.x, y = b.y;
        if (b.v || -y < 1) { const p = safeSpot(x, -2); x = p.x; y = p.y; }
        w.worldX = x; w.worldY = y; w.xSpeed = 0; w.ySpeed = 0; w.riding = '';
        if (S.p) { S.p.falling = S.p.wasFalling = false; S.p.wasFallingSpeed = 0; S.p.wasFallingAndNotFalling = 0; S.p.suffocate = 0; S.p.jumpTimer = 0; }
        S.mine = null; stopSpect(true); camSnap(); hud.dirty = true;
        say('[INFO] ' + tr('play_back_done', 'Back where you died (x:{x}, y:{y}).').replace('{x}', Math.floor(x)).replace('{y}', Math.floor(-y)));
    }
    // 👑 (anfitrión / Crystal) usar un comando sobre otro jugador: se le manda y él lo hace en su partida (scripts/mp-play.js → net.cmd)
    const OTHERS = { tp: 1, heal: 1, kill: 1, give: 1, clear: 1, gamemode: 2 };
    function targets(tag) {
        const want = String(tag || '').replace(/^@/, '').toLowerCase();
        const R = (S.mp && window.mbwMpPlay) ? window.mbwMpPlay.remotes || {} : {};
        const live = Object.keys(R).filter(function (k) { return R[k] && R[k].name; });
        if (want === 'me' || want === 's' || want === String(myNameNet()).toLowerCase()) return [{ me: true, name: myNameNet() }];
        const f = findRemote(want); if (f) return [{ id: f.id, name: f.r.name, r: f.r }];
        if (want === 'a' || want === 'all' || want === 'everyone') return [{ me: true, name: myNameNet() }].concat(live.map(function (k) { return { id: k, name: R[k].name, r: R[k] }; }));
        return null;
    }
    // ⏱ "Teletransportándote con @Ana..." y a los 3 segundos se va (a donde esté Ana EN ESE MOMENTO)
    function tpToPlayerSoon(name, cmd, s) {
        say('[INFO] ' + tr('play_tp_wait', 'Teleporting you to @{name}... in 3 seconds!').replace('{name}', name));
        clearTimeout(S.tpWait);
        S.tpWait = setTimeout(function () {
            S.tpWait = 0;
            if (!S.playing || W().dead > 0) return;
            const f = findRemote(name);
            if (f) { cmd = '/tp ' + Number(f.r.tx) + ' ' + (-Number(f.r.ty)); s = Number(f.r.s) || 1; }
            if (s && s !== (mbwom.currentScene || 1) && !changeDim(s, 'cmd')) return;
            runCommand(cmd, { forced: true }); hud.dirty = true;
        }, TP_WAIT);
    }
    function onOthers(c, d, boss) {
        const at = OTHERS[d[0]]; if (!at || !S.mp) return false;
        const raw = c.split(/\s+/), tag = raw[at];
        if (!tag || tag[0] !== '@') return false;
        if (d[0] === 'tp' && raw.length === 2) return false;                 // (/tp @Ana solo: ir YO a donde está Ana)
        const T = targets(tag);
        if (!T) { say('[INFO] ' + tr('mpplay_tp_noone', 'There is no player called "{name}" in this game.').replace('{name}', tag.slice(1))); return true; }
        if (!boss && T.some(function (t) { return !t.me; })) { say('[INFO] ' + tr('play_cmd_others_host', 'Only the host can use commands on other players.')); return true; }
        const w = W(), sc = mbwom.currentScene || 1;
        let cmd = '', s = 0, dn = '';
        if (d[0] === 'tp') {
            if (d[2] === 'dimension' || d[2] === 'dim') cmd = '/tp dimension ' + (d[3] || '');
            else if (raw[2] && raw[2][0] === '@') {
                const D2 = targets(raw[2]);
                if (!D2 || D2.length !== 1) { say('[INFO] ' + tr('mpplay_tp_noone', 'There is no player called "{name}" in this game.').replace('{name}', raw[2].slice(1))); return true; }
                const t = D2[0];
                if (t.me) { cmd = '/tp ' + Number(w.worldX) + ' ' + (-Number(w.worldY)); s = sc; }
                else { cmd = '/tp ' + Number(t.r.tx) + ' ' + (-Number(t.r.ty)); s = Number(t.r.s) || 1; }
                dn = t.name;                                                  // (⏱ con otro jugador: aviso y 3 segundos de espera)
            } else {
                if (raw[2] == null || raw[3] == null) { say('[INFO] tp @player x y  ·  tp @player @player'); return true; }
                if (/~/.test(raw[2] + raw[3])) cmd = '/tp ' + raw[2] + ' ' + raw[3];   // (~ = desde donde está ese jugador)
                else {
                    const x = parseFloat(raw[2]), y = parseFloat(raw[3]);
                    if (isNaN(x) || isNaN(y)) { say('[INFO] Invalid location.'); return true; }
                    cmd = '/tp ' + x + ' ' + y; s = sc;                         // (en MI dimensión)
                }
            }
        } else if (d[0] === 'gamemode') cmd = '/gamemode ' + (raw[1] || '');
        else cmd = '/' + d[0] + (raw.length > 2 ? ' ' + raw.slice(2).join(' ') : '');
        T.forEach(function (t) {
            if (t.me) {
                if (dn) { if (dn !== myNameNet()) tpToPlayerSoon(dn, cmd, s); return; }
                if (s && s !== (mbwom.currentScene || 1) && !changeDim(s, 'cmd')) return;
                runCommand(cmd, { forced: true });
            } else mpSend({ tipo: 'juego_cmd', a: t.id, c: cmd, s: s, dn: dn, uid: myUidNet(), autor: myNameNet() });
        });
        const others = T.filter(function (t) { return !t.me; }).map(function (t) { return t.name; });
        // (con nombres: "Teleporting Ana to Crystal" en vez de "/tp 120 -40 → Ana")
        if (others.length && d[0] === 'tp' && dn) say('[INFO] 👑 ' + tr('play_tp_sent_player', 'Teleporting {names} to {target}... in 3 seconds!').replace('{names}', others.join(', ')).replace('{target}', dn));
        else if (others.length && d[0] === 'tp' && /^\/tp -?[\d.]+ -?[\d.]+$/.test(cmd)) say('[INFO] 👑 ' + tr('play_tp_sent_xy', 'Teleported {names} to {x}, {y}').replace('{names}', others.join(', ')).replace('{x}', cmd.split(' ')[1]).replace('{y}', cmd.split(' ')[2]));
        else if (others.length && d[0] === 'give' && ident(raw[2])) say('[INFO] 👑 ' + tr('play_give_sent', 'Gave {n} "{item}" to {names}').replace('{n}', String(parseInt(raw[3], 10) >= 1 ? parseInt(raw[3], 10) : 1)).replace('{item}', String(raw[2])).replace('{names}', others.join(', ')));
        else if (others.length) say('[INFO] 👑 ' + tr('play_cmd_sent', '{cmd} → {names}').replace('{cmd}', cmd).replace('{names}', others.join(', ')));
        return true;
    }
    function runCommand(raw, opt) {
        opt = opt || {};
        const w = W();
        let c = String(raw || '').trim();
        if (c[0] === '/' || c[0] === '\\') c = c.slice(1);
        const d = c.toLowerCase().split(/\s+/).filter(Boolean);
        if (!d.length) return;
        if (d[0] === 'cls') { cmdLog.length = 0; chat.dirty = true; return; }
        // 🛡 /kick /ban /unban /banlist /mute /unmute: solo el anfitrión del servidor (scripts/mp-mod.js); no dependen de "Commands" del mundo
        if (window.MP_MOD_CMDS && window.MP_MOD_CMDS.indexOf(d[0]) >= 0 && typeof window.mpModCommand === 'function') { say('[INFO] ' + window.mpModCommand(d[0], c.split(/\s+/).slice(1).join(' '))); return; }
        // ↩ /back: todos lo pueden usar siempre (aunque no tengan permiso para comandos): volver a donde moriste
        if (d[0] === 'back') { doBack(); return; }
        // 👑 el anfitrión y Crystal: sin restricciones (también lo que el anfitrión manda hacer a otro jugador: opt.forced)
        const boss = !!opt.forced || roomHost() || isAdminMe();
        // 🎮 en una partida, por defecto SOLO el anfitrión puede usar comandos (él lo puede permitir en su menú de pausa)
        // 📕 un libro de comandos funciona para TODOS (aunque no tengan permiso de usar comandos): lo decide quien lo hizo
        if (!boss && !opt.book && S.mp && !(window.mbwMpPlay && (mpHost() ? window.mbwMpPlay.allowCmds() : window.mbwMpPlay.guestCmds))) {   /* (también el invitado que empezó la partida) */ say('[INFO] ' + tr('mpplay_cmds_host', 'Only the host can use commands in this game.')); return; }
        // (el anfitrión de una partida siempre puede usar comandos, aunque el mundo los tenga apagados)
        if (!boss && !opt.book && !cheatsOn()) { say('[INFO] ' + tr('play_cheats_off', 'Commands are disabled in this world. Turn on "Commands" in World Settings (the game would not run them either).')); return; }
        const fb = gameRule('sendcommandfeedback') !== false;
        // (en una partida, lo que dice un comando también les sale a los demás, como en el juego: "[Ana: ...]")
        const info = (t) => { if (!fb) return; say('[INFO] ' + t); if (S.mp) mpSend({ tipo: 'juego_sys', autor: myNameNet(), k: 'cmd', t: String(t).slice(0, 200) }); };
        // 👑 comandos sobre OTRO jugador: /tp @Ana x y · /tp @Ana @me · /tp @a @me · /heal @Ana · /kill @Ana · /gamemode creative @Ana · /give @Ana item · /clear @Ana
        if (!opt.forced && onOthers(c, d, boss)) return;
        switch (d[0]) {
            case 'spectate': {
                // 👁 /spectate @jugador: tu cámara sigue a otro jugador (te pone en modo espectador). /spectate solo: dejar de seguir. Shift también.
                if (!d[1]) { if (S.spect) stopSpect(); else say('[INFO] spectate @player'); return; }
                const f = findRemote(c.split(/\s+/)[1]);
                if (!f) { say('[INFO] ' + (S.mp ? tr('mpplay_tp_noone', 'There is no player called "{name}" in this game.').replace('{name}', String(d[1]).replace(/^@/, '')) : tr('play_spect_solo', 'There are no other players here: /spectate works in a multiplayer game.'))); return; }
                if (f.r.s !== (mbwom.currentScene || 1) && !changeDim(f.r.s, 'spect')) return;
                if (w.gamemode != 3) { w.gamemode = 3; w.fly = true; document.body.classList.add('play-survival'); }
                S.spect = f.id; S.spectName = f.r.name;
                w.worldX = f.r.tx; w.worldY = f.r.ty; w.xSpeed = 0; w.ySpeed = 0; camSnap(); hud.dirty = true;
                info(tr('play_spect_now', 'Now spectating {name}. Press Shift (or /spectate) to stop.').replace('{name}', f.r.name)); return;
            }
            case 'tp': {
                // 🌀 /tp dimension overworld|nether|end
                if (d[1] === 'dimension' || d[1] === 'dim') {
                    const n = DIM_KEYS[d[2] || ''];
                    if (!n) { say('[INFO] tp dimension overworld|nether|end'); return; }
                    if ((mbwom.currentScene || 1) === n) { say('[INFO] ' + tr('play_dim_here', 'You are already in the {dim}.').replace('{dim}', dimName(n))); return; }
                    if (changeDim(n, 'cmd')) info('WHOOSH! ' + tr('play_dim_went', 'You are in the {dim} now.').replace('{dim}', dimName(n)));
                    return;
                }
                // 🎮 /tp @nombre: ir a donde está otro jugador de la partida
                if (d[1] && d[1][0] === '@') {
                    const want = c.split(/\s+/)[1].slice(1).toLowerCase();
                    const R = (S.mp && window.mbwMpPlay) ? window.mbwMpPlay.remotes : {};
                    const k = Object.keys(R || {}).find(function (q) { return String(R[q].name || '').toLowerCase() === want; });
                    if (!k) {
                        // 👻 (solo el anfitrión, que es el que ve los fantasmas) ir a donde se quedó un jugador desconectado
                        const G = (!S.mp || roomHost() || isAdminMe()) ? (w.mbweOffline || {}) : {};
                        const gk = Object.keys(G).find(function (q) { return G[q] && String(G[q].n || '').toLowerCase() === want && isFinite(Number(G[q].x)) && isFinite(Number(G[q].y)); });
                        if (!gk) { say('[INFO] ' + tr('mpplay_tp_noone', 'There is no player called "{name}" in this game.').replace('{name}', want)); return; }
                        const gh = G[gk], gs = Number(gh.s) || 1;
                        if (gs !== (mbwom.currentScene || 1) && !changeDim(gs, 'cmd')) { say('[INFO] ' + tr('mpplay_tp_dim', '{name} is in another dimension.').replace('{name}', gh.n)); return; }
                        w.worldX = Number(gh.x); w.worldY = Number(gh.y); w.xSpeed = 0; w.ySpeed = 0; w.riding = '';
                        if (S.p) { S.p.falling = S.p.wasFalling = false; S.p.wasFallingSpeed = 0; S.p.wasFallingAndNotFalling = 0; S.p.suffocate = 0; S.p.jumpTimer = 0; }
                        S.mine = null; camSnap(); hud.dirty = true;
                        say('[INFO] 👻 ' + tr('play_tp_ghost', 'Teleported to where {name} was when they left.').replace('{name}', gh.n));
                        return;
                    }
                    const r = R[k];
                    if (r.s !== (mbwom.currentScene || 1)) { if (!changeDimension(r.s)) { say('[INFO] ' + tr('mpplay_tp_dim', '{name} is in another dimension.').replace('{name}', r.name)); return; } }
                    d[1] = String(r.tx); d[2] = String(-r.ty);
                }
                const x = coord(d[1], 'x'), y = coord(d[2], 'y');
                if (isNaN(x) || isNaN(y) || x < -100 || x > 1e4 || y < -100 || y > 1e3) { say('[INFO] Invalid location.'); return; }
                w.worldX = x; w.worldY = -y; w.xSpeed = 0; w.ySpeed = 0; w.riding = '';
                if (S.p) { S.p.falling = S.p.wasFalling = false; S.p.wasFallingSpeed = 0; S.p.wasFallingAndNotFalling = 0; S.p.suffocate = 0; S.p.jumpTimer = 0; }
                S.mine = null;
                camSnap();
                info('WHOOSH! Teleported to x:' + Math.floor(100 * x) / 100 + ', y:' + Math.floor(100 * y) / 100); return;
            }
            case 'give': {
                const id = ident(d[1]); if (!id) { say('[INFO] "' + (d[1] || '') + '" is not a proper item ID.'); return; }
                let q = d[2] != null ? parseInt(d[2], 10) : 1; if (!(q >= 1 && q < 1e4)) q = 1;
                let dm = null; if (d[3] != null && bd(id, 'tool') == 1) { const n = parseInt(d[3], 10); dm = n < 0 ? (bd(id, 'life') - Math.abs(n)) | 0 : n; }
                addDrop(id, w.worldX, w.worldY, q, dm || 0, {}); if (S.drops.length) S.drops[S.drops.length - 1].age = 30;
                info('Gave ' + q + ' "' + d[1] + '".'); return;
            }
            case 'clear': {
                // 🧹 /clear solo: quita TODOS los objetos tirados en TODO el mundo (las 3 dimensiones, para todos los jugadores)
                if (!d[1]) { const n0 = clearDrops(false); info(n0 ? 'Removed ' + n0 + ' dropped item' + (n0 === 1 ? '' : 's') + ' from the whole world.' : 'There were no dropped items in the world.'); return; }
                const list = inv(); let n = 0;
                if (d[1] === 'inventory') { for (let i = 0; i < 45; i++) if (!isEmpty(list[i])) { n += list[i][1]; list[i] = empty(); } hud.dirty = true; info(n ? 'Cleared ' + n + ' item' + (n === 1 ? '' : 's') + '.' : 'No items were found.'); return; }
                if (d[1]) {
                    const id = ident(d[1]); if (!id) { say('[INFO] "' + d[1] + '" is not a proper item ID.'); return; }
                    let max = d[2] != null && parseInt(d[2], 10) >= 0 ? parseInt(d[2], 10) : Infinity;
                    for (let i = 0; i < 45 && n < max; i++) if (!isEmpty(list[i]) && list[i][0] === id) { const m = Math.min(list[i][1], max - n); list[i][1] -= m; n += m; if (list[i][1] <= 0) list[i] = empty(); }
                } else { for (let i = 0; i < 45; i++) if (!isEmpty(list[i])) { n += list[i][1]; list[i] = empty(); } }
                hud.dirty = true; info(n ? 'Cleared ' + n + ' item' + (n === 1 ? '' : 's') + '.' : 'No items were found.'); return;
            }
            case 'setblock': {
                if (d.length < 4) { say('[INFO] setblock block_type [~]x [~]y [replace|keep|destroy]'); return; }
                let id = d[1] === 'air' ? 'air' : ident(d[1]);
                if (!id || (id !== 'air' && bd(id, 'placeable') != 1)) { say('[INFO] "' + d[1] + '" is not a placeable block.'); return; }
                const x = Math.floor(coord(d[2], 'x')), y = Math.floor(coord(d[3], 'y'));
                if (isNaN(x) || isNaN(y)) { say('[INFO] Invalid location.'); return; }
                const mode = d[4] || 'replace';
                if (['keep', 'replace', 'destroy'].indexOf(mode) < 0) { say('[INFO] Expected [replace|keep|destroy].'); return; }
                if (mode === 'keep' && fg(x, y) !== 'air') { info('0 blocks set.'); return; }
                let st1; if (id === 'dtg') { id = 'dt'; st1 = 1; }
                if (mode === 'destroy') mineBlock(x, y, true);
                setBlock(x, y, id === 'air' ? null : id, st1);
                info('1 block set.'); return;
            }
            case 'fill': {
                if (d.length < 6) { say('[INFO] fill block_type [~]x [~]y width height'); return; }
                let id = d[1] === 'air' ? 'air' : ident(d[1]);
                if (!id || (id !== 'air' && bd(id, 'placeable') != 1)) { say('[INFO] "' + d[1] + '" is not a placeable block.'); return; }
                const x = Math.floor(coord(d[2], 'x')), y = Math.floor(coord(d[3], 'y')), ww = Math.floor(+d[4]), hh = Math.floor(+d[5]);
                if ([x, y, ww, hh].some(isNaN)) { say('[INFO] X2 and Y2 should be numeric.'); return; }
                if ((ww + 1) * (hh + 1) > 1e4) { say('[INFO] You may not involve more than a 10000-block region.'); return; }
                const mode = d[6] || 'replace', only = mode === 'replace' && d[7] ? ident(d[7]) : null;
                let st1; if (id === 'dtg') { id = 'dt'; st1 = 1; }
                let n = 0;
                for (let X = x; X < x + ww; X++) for (let Y = y; Y < y + hh; Y++) {
                    if (Y < 0) continue;
                    const edge = X === x || X === x + ww - 1 || Y === y || Y === y + hh - 1;
                    const here = fg(X, Y);
                    if (mode === 'keep' && here !== 'air') continue;
                    if (only && here !== only) continue;
                    if ((mode === 'hollow' || mode === 'hallow') && !edge) { setBlock(X, Y, null); continue; }
                    if (mode === 'outline' && !edge) continue;
                    if (mode === 'destroy') mineBlock(X, Y, true);
                    setBlock(X, Y, id === 'air' ? null : id, st1); n++;
                }
                info(n + ' block' + (n === 1 ? '' : 's') + ' filled.'); return;
            }
            case 'clone': {
                if (d.length < 7) { say('[INFO] clone [~]x1 [~]y1 width height [~]xDest [~]yDest'); return; }
                const x1 = Math.floor(coord(d[1], 'x')), y1 = Math.floor(coord(d[2], 'y')), ww = Math.floor(+d[3]), hh = Math.floor(+d[4]), x2 = Math.floor(coord(d[5], 'x')), y2 = Math.floor(coord(d[6], 'y'));
                if ([x1, y1, ww, hh, x2, y2].some(isNaN) || ww < 0 || hh < 0) { say('[INFO] Invalid coordinates.'); return; }
                if (ww * hh > 1e4) { say('[INFO] You may not involve more than a 10000-block region.'); return; }
                const filt = d[7] || 'replace', move = d[8] === 'move', mask = d[9] ? (d[9] === 'air' ? 'air' : ident(d[9])) : null;
                const copy = [];
                for (let X = x1; X < x1 + ww; X++) for (let Y = y1; Y < y1 + hh; Y++) {
                    if (Y < 0) continue;
                    const t = fg(X, Y);
                    if (filt === 'filtered' && t !== mask) continue;
                    if (filt === 'masked' && t === 'air') continue;
                    copy.push({ dx: X - x1, dy: Y - y1, s: JSON.parse(JSON.stringify(mbwom.getBlockState(X, Y))) });
                }
                if (move) copy.forEach(function (c2) { setBlock(x1 + c2.dx, y1 + c2.dy, null); });
                copy.forEach(function (c2) { const X = x2 + c2.dx, Y = y2 + c2.dy; if (Y < 0) return; mbwom.setBlockState(X, Y, c2.s); if (typeof window.renderBlock === 'function') window.renderBlock(X, Y); S.sandCheck.set(X + ',' + Y, S.tick + 2); });
                info(copy.length + ' block' + (copy.length === 1 ? '' : 's') + ' cloned'); return;
            }
            case 'summon': {
                if ((d[1] === 'villager' || d[1] === 'zombie_villager') && villOn()) {   // 🧑‍🌾 (mod Villagers)
                    let q = 1; if (d[2] != null) { q = parseInt(d[2], 10); if (!(q >= 1 && q <= 20)) { say('[INFO] Quantity must a number from 1-20.'); return; } }
                    let x = w.worldX, y = w.worldY;
                    if (d.length >= 5) { const a = coord(d[3], 'x'), b = coord(d[4], 'y'); if (isNaN(a) || isNaN(b)) { say('[INFO] Invalid location.'); return; } x = a; y = -b; }
                    for (let i = 0; i < q; i++) { if (d[1] === 'villager') spawnMob('spawnskin', x, y, { skin: VSKIN.none, aggro: 'passive', mbweVillager: vNew('none') }); else spawnMob('zombie', x, y, { mbweZV: { v: vNew('none'), skin: VSKIN.none } }); }
                    info('Summoned ' + q + ' ' + d[1] + (q === 1 ? '' : 's') + '.'); return;
                }
                const t0 = d[1] || ''; const t = MOB_ALIAS[t0] || t0;
                if (!D.mobs[t] || t === 'player') { say('[INFO] "' + t0 + '" is not a mob.'); return; }
                let q = 1; if (d[2] != null) { q = parseInt(d[2], 10); if (!(q >= 1 && q <= 20)) { say('[INFO] Quantity must a number from 1-20.'); return; } }
                let x = w.worldX, y = w.worldY;
                if (d.length >= 5) { const a = coord(d[3], 'x'), b = coord(d[4], 'y'); if (isNaN(a) || isNaN(b)) { say('[INFO] Invalid location.'); return; } x = a; y = -b; }
                for (let i = 0; i < q; i++) { const id = spawnMob(t, x, y, (t0 === 'cowctus' || t0 === 'mooshroom') ? { variant: t0 } : null); if (t === 'slime' || t === 'magmacube') { mbwom.mobs[id].size = 1 + (3 * Math.random() | 0); mbwom.mobs[id].health = maxHealth(mbwom.mobs[id]); } }
                info('Summoned ' + q + ' ' + t0 + (q === 1 ? '' : 's') + '.'); return;
            }
            case 'kill': w.dead = 1; info('O_O'); return;
            case 'heal': w.health = 20; w.food = 1000; w.mbweThirst = 1000; hud.dirty = true; info('Health and hunger restored.'); return;   // (❤ y 🍗 completas)
            case 'gamemode': {
                const v = d[1]; const g = (v === 'survival' || v === 's' || v === '0') ? 0 : (v === 'creative' || v === 'c' || v === '1') ? 1 : (v === 'adventure' || v === 'a' || v === '2') ? 2 : (v === 'spectator' || v === 'sp' || v === '3') ? 3 : -1;
                if (g < 0) { say('[INFO] gamemode survival|creative|adventure|spectator'); return; }
                w.gamemode = g; if (g === 3) w.fly = true; else if (g !== 1) w.fly = false;
                if (g !== 3) stopSpect(true);
                document.body.classList.toggle('play-survival', g != 1); hud.dirty = true;
                info('You are now in ' + ['survival', 'creative', 'adventure', 'spectator'][g] + ' mode.'); return;
            }
            case 'gamerule': {
                const rules = ['keepinventory', 'mobgriefing', 'dodaylightcycle', 'dofiretick', 'passivemobs', 'domobloot', 'sendcommandfeedback'];
                if (d.length !== 3 || rules.indexOf(d[1]) < 0) { say('[INFO] Unknown game rule.'); return; }
                if (!w.gameRules || typeof w.gameRules !== 'object') w.gameRules = {};
                w.gameRules[d[1]] = d[2] === 'true' || d[2] === '1';
                info(d[1] + ' = ' + w.gameRules[d[1]]); return;
            }
            case 'home': {
                const sp = spawnPoint();
                if (d[1] === 'set') {
                    if (d.length === 2) { spSet(w.worldX, w.worldY); info('Your home position has been set to your current position.'); return; }
                    const x = coord(d[2], 'x'), y = coord(d[3], 'y'); if (isNaN(x) || isNaN(y)) { say('[INFO] home <get|set [~]x [~]y>'); return; }
                    spSet(x, -y); info('Your home position has been set to x=' + Math.floor(100 * x) / 100 + ', y=' + Math.floor(100 * y) / 100 + '.'); return;
                }
                if (d[1] === 'get') { say('[INFO] Your current home position: x=' + Math.floor(sp.x * 100) / 100 + ', y=' + Math.floor(-sp.y * 100) / 100 + '.'); return; }
                w.worldX = sp.x; w.worldY = sp.y; w.xSpeed = 0; w.ySpeed = 0; camSnap(); info('Welcome home!'); return;
            }
            case 'explode': {
                const n = parseFloat(d[1]); if (!(n >= 1 && n <= 10)) { say('[INFO] Explosion size must be a number from 1 to 10.'); return; }
                if (d.length >= 4) { const x = coord(d[2], 'x'), y = coord(d[3], 'y'); if (isNaN(x) || isNaN(y)) { say('[INFO] X and Y should be numbers.'); return; } explode(Math.floor(x), Math.floor(y), n, PLAYER_ID); }
                else explode(Math.floor(w.worldX), Math.floor(-w.worldY), n, PLAYER_ID);
                return;
            }
            case 'say': { const m = String(raw).replace(/^[\/\\]?\s*say\s*/i, ''); say('[SAY] ' + m); if (S.mp) mpSend({ tipo: 'juego_sys', autor: myNameNet(), k: 'say', t: m.slice(0, 200) }); return; }
            case 'time': if (d[1] === 'set' && d[2] != null) { const v = d[2] === 'day' ? 0 : d[2] === 'night' ? 50 : Math.floor(+d[2] % 100); if (!isNaN(v)) { w.tim = v; info('Time set to ' + v + '.'); return; } } if (d[1] === 'get') { say('[INFO] The time is ' + (w.tim | 0) + '.'); return; } say('[INFO] time <get|set <t|day|night>>'); return;
            case 'weather': { const v = d[1] === 'set' ? d[2] : d[1]; const n = (v === 'clear' || v === '0') ? 0 : (v === 'rain' || v === '1') ? 1 : (v === 'thunder' || v === '2') ? 2 : -1; if (n < 0) { say('[INFO] weather <get|set <clear|rain|thunder>>'); return; } w.raining = n; if (typeof setWeatherEffect === 'function') { try { setWeatherEffect(['clear', 'rain', 'thunder'][n]); } catch (e) { /* nada */ } } info('Weather set to ' + ['clear', 'rain', 'thunder'][n] + '.'); return; }
            case 'difficulty': { if (['peaceful', 'easy', 'normal', 'hard'].indexOf(d[1]) < 0) { say('[INFO] difficulty peaceful|easy|normal|hard'); return; } w.difficulty = d[1]; info('Difficulty set to ' + d[1] + '.'); return; }
            case 'xp': { let v = d[1] === 'add' ? d[2] : d[1]; if (v == null) { say('[INFO] xp [add] value[L]'); return; } v = /l$/.test(v) ? 100 * parseFloat(v) : parseFloat(v); if (isNaN(v)) { say('[INFO] xp [add] value[L]'); return; } w.experience = Math.max(0, Math.min(1e6, Math.floor((d[1] === 'add' ? (w.experience || 0) : 0) + v))); info('experience set to ' + w.experience + '.'); return; }
            case 'help': say('[INFO] tp give clear setblock fill clone summon kill heal gamemode gamerule home explode say time weather difficulty xp back'); if (S.mp && boss) say('[INFO] ' + tr('play_cmd_others_help', 'On other players: /tp @name x y · /tp @name @me · /tp @a @me · /heal @name · /kill @name · /gamemode creative @name · /give @name item · /clear @name')); return;
            default: say('[INFO] Command not recognised: ' + d[0]);
        }
    }
    function useCommandBook() {
        const it = selItem();
        if (!it || it[0] !== 'cbook') return false;
        const ex = it[3] || {};
        if (typeof ex.command !== 'string' || !ex.command.trim()) { say('[INFO] This Command Book has no command.'); return true; }
        try { runCommand(ex.command, { book: true }); } catch (e) { say('[INFO] Error: ' + e.message); }
        if (ex.uses != null && W().gamemode != 1) {
            if (ex.uses > 0) ex.uses -= 1;
            if (ex.uses === 0) inv()[selIndex()] = empty();
            hud.dirty = true;
        }
        return true;
    }
    function useXpBottle() {
        const w = W();
        if (w.gamemode != 1) { reduceSelected(1); addDrop('potion', w.worldX, w.worldY, 1, 0, { type: 'empty' }); }
        const ang = aimFrom(mouseWorld());
        dropXP(w.worldX + 60 * Math.cos(ang) / 30, w.worldY - 1 + 60 * Math.sin(ang) / 30, 1000);
        snd('throwsfx'); S.swing = 15; hud.dirty = true;
    }
    window.mbwPlayCommand = runCommand;
    window.mbwPlay.useCommandBook = useCommandBook;

    // ------------------------------------------------------------------ cofres y hornos (abrir)
    const BOX = { chest: 1, oven: 1, dispense: 1, dropper: 1, enchant: 1, craft: 1, brew: 1, anvil: 1, echest: 1, cauldron: 1, cmp: 1 };   // (caldero y compostador: solo para protegerlos 🔒)
    // el aviso de abajo: "Doble clic para abrir el cofre" (en el celular, "Toca dos veces..."), según el bloque bajo el cursor
    function boxLabel(t) {
        const touch = document.body.classList.contains('is-touch');
        if (t === 'cauldron' || t === 'cmp') return (touch ? tr('play_dbl_tap_lock', 'Double-tap to protect {what}') : tr('play_dbl_click_lock', 'Double-click to protect {what}')).replace('{what}', lockWhat(t));
        const what = t === 'craft' ? tr('play_box_craft', 'the crafting table') : t === 'brew' ? tr('play_box_brew', 'the brewing stand') : t === 'anvil' ? tr('play_box_anvil', 'the anvil') : t === 'echest' ? tr('play_box_echest', 'the ender chest') : t === 'enchant' ? tr('play_box_enchant', 'the enchantment table') : t === 'oven' ? tr('play_box_furnace', 'the furnace') : t === 'dispense' ? tr('play_box_dispenser', 'the dispenser') : t === 'dropper' ? tr('play_box_dropper', 'the dropper') : tr('play_box_chest', 'the chest');
        return (touch ? tr('play_dbl_tap_open', 'Double-tap to open {what}') : tr('play_dbl_click_open', 'Double-click to open {what}')).replace('{what}', what);
    }
    function openBox(x, y) {
        const t = fg(x, y);
        let ok = false;
        const lk = lockAt(x, y);
        if (lk && !lockMine(lk) && !lockBoss()) { lockDenied(t, lk); return false; }   // 🔒 protegido por otro jugador
        if (t === 'cauldron' || t === 'cmp') return lockPop(x, y, t);
        const px = t === 'chest' ? chestPartner(x, y) : null;          // 📦 (mod Double Chests) el cofre de al lado
        if (px != null) { const lk2 = lockAt(px, y); if (lk2 && !lockMine(lk2) && !lockBoss()) { lockDenied(t, lk2); return false; } }
        S.openBoxAt2 = null;
        if (t === 'chest' && typeof window.openChestEditor === 'function') { ok = window.openChestEditor(x, y, px); if (ok && px != null) S.openBoxAt2 = { x: px, y: y }; }
        else if (t === 'oven' && typeof window.openFurnaceEditor === 'function') ok = window.openFurnaceEditor(x, y);
        else if ((t === 'dispense' || t === 'dropper') && typeof window.openDispenserEditor === 'function') ok = window.openDispenserEditor(x, y);
        else if (t === 'enchant') ok = typeof window.openEnchantTable === 'function' ? window.openEnchantTable(x, y) : openEnchant(x, y);   // ✨ (como el juego: dentro del inventario)
        else if (t === 'craft' && typeof window.openCraftingTable === 'function') ok = window.openCraftingTable(x, y);   // 🛠 mesa de crafteo: 3×3
        else if (t === 'brew' && typeof window.openBrewingStand === 'function') ok = window.openBrewingStand(x, y);   // 🧪 soporte de pociones
        else if (t === 'anvil' && typeof window.openAnvil === 'function') ok = window.openAnvil(x, y);                 // ⚒ yunque
        else if (t === 'echest' && typeof window.openEnderChest === 'function') { ok = window.openEnderChest(x, y); if (ok) sndAt('chestopen', x + .5, -(y + .5)); }   // 🟪 cofre de ender
        if (ok) {
            S.keys = {}; S.mouse.left = S.mouse.right = false; S.mine = null; S.openBoxAt = { x: x, y: y };
            // el último clic (o toque) del doble clic cae sobre la ventana que se acaba de abrir: ese no cuenta (si no, tomaba un objeto)
            const until = performance.now() + 450;
            const eat = function (e) { if (performance.now() > until) { off(); return; } e.stopImmediatePropagation(); e.preventDefault(); };
            const names = ['pointerup', 'mouseup', 'click', 'dblclick', 'touchend', 'contextmenu'];
            const off = function () { names.forEach(function (n) { window.removeEventListener(n, eat, true); }); };
            names.forEach(function (n) { window.addEventListener(n, eat, true); });
            setTimeout(off, 500);
            if (LOCKABLE[t]) lockBtnShow(x, y, t); else lockBtnHide();
        }
        return ok;
    }

    // ------------------------------------------------------------------ 🔒 COFRES PROTEGIDOS (solo jugando)
    //  Al abrir un cofre, horno, mesa de crafteo, compostador, mesa de encantamientos, yunque, dispensador, soltador o caldero sale
    //  el botón 🔒 Protect. Hace falta tener un cartel (Sign) en el inventario: en supervivencia se gasta (y vuelve al quitarlo).
    //  Protegido: encima del bloque sale un cartelito "[PRIVATE]" con el nombre del dueño (no es un bloque: no se edita, no
    //  estorba para abrirlo). Solo su dueño lo abre, lo rompe o le quita el cartel; el anfitrión (y Crystal) también lo abren.
    //  Se guarda en el mundo (mbweLocks: "dimensión|x|y" → { u: uid, n: nombre, t: bloque }) y en multijugador lo ven todos.
    const LOCKABLE = { chest: 1, oven: 1, craft: 1, cmp: 1, enchant: 1, anvil: 1, dispense: 1, dropper: 1, cauldron: 1 };
    function lockWhat(t) {
        const N = { chest: ['lock_n_chest', 'the chest'], oven: ['play_box_furnace', 'the furnace'], craft: ['play_box_craft', 'the crafting table'], cmp: ['lock_n_cmp', 'the composter'],
            enchant: ['play_box_enchant', 'the enchantment table'], anvil: ['play_box_anvil', 'the anvil'], dispense: ['lock_n_dispense', 'the dispenser'], dropper: ['lock_n_dropper', 'the dropper'], cauldron: ['lock_n_cauldron', 'the cauldron'] };
        const n = N[t] || N.chest;
        return tr(n[0], n[1]);
    }
    const lockKey = (x, y, s) => (s || mbwom.currentScene || 1) + '|' + x + '|' + y;
    function lockTable() { const w = W(); if (!w.mbweLocks || typeof w.mbweLocks !== 'object') w.mbweLocks = {}; return w.mbweLocks; }
    function lockAt(x, y) {
        if (!modOn('privchest')) return null;                         // 🧩 (mod Privated Chest)
        const L = W() && W().mbweLocks;
        if (!L) return null;
        const k = lockKey(x, y), v = L[k];
        if (!v) return null;
        const t = fg(x, y);
        if (!LOCKABLE[t] || (v.t && v.t !== t)) { delete L[k]; return null; }     // (el bloque ya no está: se olvida)
        return v;
    }
    const lockMeUid = () => myUidNet() || 'local';
    function lockMine(v) { return !!v && (v.u === lockMeUid() || (isAdminUid(v.u) && isAdminMe())); }
    function lockBoss() { return !S.mp || roomHost() || isAdminMe(); }             // (👑 el anfitrión abre todo)
    function lockDenied(t, v) {
        const m = tr('lock_denied', '{what} is protected by {name}. Only its owner can use it.').replace('{what}', lockWhat(t)).replace('{name}', String(v.n || 'Player'));
        flashMsg('🔒 ' + m.charAt(0).toUpperCase() + m.slice(1));
        snd('click');
    }
    function lockSet(x, y, v, s, net) {
        const L = lockTable(), k = lockKey(x, y, s);
        if (v) L[k] = { u: String(v.u || ''), n: String(v.n || 'Player').slice(0, 24), t: String(v.t || '') }; else delete L[k];
        if (net !== false && S.mp) mpSend({ tipo: 'juego_candado', s: s || mbwom.currentScene || 1, x: x, y: y, v: v ? L[k] : null });
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        lockUiRefresh();
    }
    function signCount() { let n = 0; inv().forEach(function (it) { if (!isEmpty(it) && it[0] === 'sign') n += Number(it[1]) || 0; }); return n; }
    function takeSign() {
        const L = inv();
        for (let i = 0; i < 45; i++) { const it = L[i]; if (!isEmpty(it) && it[0] === 'sign') { it[1] -= 1; if (it[1] <= 0) L[i] = empty(); hud.dirty = true; return true; } }
        return false;
    }
    function giveSign(x, y) { const left = addToInventory('sign', 1, 0, {}); if (left > 0) addDrop('sign', x + .5, -(y + .5), left, 0, {}); }
    function invRedraw() { if (typeof window.playerInvRefresh === 'function') { try { window.playerInvRefresh(); } catch (e) { /* nada */ } } }
    function lockToggle(x, y) {
        const t = fg(x, y);
        if (!LOCKABLE[t]) return false;
        const v = lockAt(x, y);
        if (v) {
            if (!lockMine(v)) { flashMsg('🔒 ' + tr('lock_only_owner', 'Only {name} can remove this protection.').replace('{name}', String(v.n || 'Player'))); return false; }
            lockSet(x, y, null);
            if (W().gamemode != 1) giveSign(x, y);
            invRedraw();
            flashMsg('🔓 ' + tr('lock_removed', 'Protection removed. The sign is back in your inventory.'));
            snd('click');
            return true;
        }
        if (signCount() < 1) { flashMsg('🪧 ' + tr('lock_need_sign', 'You need a sign in your inventory to protect {what}.').replace('{what}', lockWhat(t))); lockUiRefresh(true); return false; }
        if (W().gamemode != 1) takeSign();
        lockSet(x, y, { u: lockMeUid(), n: myNameNet(), t: t });
        invRedraw();
        flashMsg('🔒 ' + tr('lock_done', '{what} is now protected: only you can use it.').replace('{what}', lockWhat(t)).replace(/^./, (c) => c.toUpperCase()));
        snd('click');
        return true;
    }
    // el botón (en la ventana del cofre / horno / mesa...) y la ventanita del caldero y el compostador
    let lockOpen = null;                                             // { x, y, t } lo que está abierto
    function lockBtnLabel(btn, needSign) {
        const o = lockOpen; if (!o || !btn) return;
        const v = lockAt(o.x, o.y);
        btn.classList.toggle('is-locked', !!v);
        btn.classList.toggle('is-other', !!v && !lockMine(v));
        btn.disabled = !!v && !lockMine(v);
        if (v && lockMine(v)) { btn.textContent = '🔓 ' + tr('lock_remove', 'Remove protection'); btn.title = tr('lock_remove_tip', 'Take the [PRIVATE] sign off: anyone will be able to use it again.'); }
        else if (v) { btn.textContent = '🔒 ' + tr('lock_by', 'Protected by {name}').replace('{name}', String(v.n || 'Player')); btn.title = ''; }
        else { btn.textContent = '🔒 ' + tr('lock_protect', 'Protect'); btn.title = tr('lock_need_sign_tip', 'Needs a sign in your inventory. Only you will be able to use it.'); }
        btn.classList.toggle('need-sign', !!needSign);
    }
    function lockBtnShow(x, y, t) {
        if (!modOn('privchest')) { lockBtnHide(); return; }
        lockOpen = { x: x, y: y, t: t };
        const host = document.getElementById('pinv-float') || document.querySelector('#inventory-modal .inv-search-container');   // (🔒 botón flotante, junto a la papelera)
        if (!host) return;
        let b = document.getElementById('pl-lock-btn');
        if (!b) {
            b = document.createElement('button'); b.type = 'button'; b.id = 'pl-lock-btn'; b.className = 'pl-lock-btn';
            b.addEventListener('click', function (e) { e.stopPropagation(); if (lockOpen) lockToggle(lockOpen.x, lockOpen.y); });
        }
        const cb = document.getElementById('pinv-creative-btn');
        if (b.parentNode !== host) host.insertBefore(b, cb && cb.parentNode === host ? cb : host.firstChild);
        b.hidden = false;
        lockBtnLabel(b);
        if (typeof window.playerInvPlaceFloat === 'function') window.playerInvPlaceFloat();
    }
    function lockBtnHide() { const b = document.getElementById('pl-lock-btn'); if (b) b.hidden = true; if (!document.getElementById('pl-lock-pop')) lockOpen = null; }
    function lockPop(x, y, t) {
        lockPopClose();
        if (!modOn('privchest')) return false;
        lockOpen = { x: x, y: y, t: t };
        const d = document.createElement('div'); d.id = 'pl-lock-pop'; d.className = 'pl-lock-pop';
        const h = document.createElement('div'); h.className = 'pl-lock-pop-t'; h.textContent = lockWhat(t).replace(/^./, (c) => c.toUpperCase()) + ' (X: ' + x + ', Y: ' + y + ')';
        const x0 = document.createElement('button'); x0.type = 'button'; x0.className = 'pl-lock-pop-x'; x0.textContent = '✕'; x0.onclick = lockPopClose;
        h.appendChild(x0);
        const b = document.createElement('button'); b.type = 'button'; b.id = 'pl-lock-pop-btn'; b.className = 'pl-lock-btn';
        b.addEventListener('click', function (e) { e.stopPropagation(); if (lockOpen) lockToggle(lockOpen.x, lockOpen.y); });
        const n = document.createElement('div'); n.className = 'pl-lock-pop-n'; n.textContent = tr('lock_need_sign_tip', 'Needs a sign in your inventory. Only you will be able to use it.');
        d.appendChild(h); d.appendChild(b); d.appendChild(n);
        document.body.appendChild(d);
        lockBtnLabel(b);
        S.lockPopT = setInterval(function () {                       // (se cierra solo al alejarte o si el bloque ya no está)
            if (!S.playing || !lockOpen || fg(lockOpen.x, lockOpen.y) !== lockOpen.t || blockDist(lockOpen.x, lockOpen.y) > REACH + 2) lockPopClose();
        }, 300);
        return true;
    }
    function lockPopClose() {
        const d = document.getElementById('pl-lock-pop'); if (d) d.remove();
        if (S.lockPopT) { clearInterval(S.lockPopT); S.lockPopT = null; }
        const b = document.getElementById('pl-lock-btn'); if (!b || b.hidden) lockOpen = null;
    }
    function lockUiRefresh(needSign) {
        const b = document.getElementById('pl-lock-btn'); if (b && !b.hidden) lockBtnLabel(b, needSign);
        const p = document.getElementById('pl-lock-pop-btn'); if (p) lockBtnLabel(p, needSign);
    }
    (function () {                                                   // (al cerrar la ventana del cofre, el botón se esconde)
        const prev = window.playerInvClosed;
        if (typeof prev === 'function' && !prev.__lock) { const f = function () { lockBtnHide(); return prev.apply(this, arguments); }; f.__lock = true; window.playerInvClosed = f; }
    })();
    // 🪧 el cartelito [PRIVATE] encima de cada bloque protegido de esta dimensión
    function drawLocks(c2) {
        const L = W() && W().mbweLocks;
        if (!L) return;
        const sc = String(mbwom.currentScene || 1) + '|', ts = tileSize;
        const fs = Math.max(7, Math.round(ts * .27));
        for (const k in L) {
            if (k.indexOf(sc) !== 0) continue;
            const p0 = k.split('|'), x = Number(p0[1]), y = Number(p0[2]);
            const v = lockAt(x, y); if (!v) continue;
            const p = toScreen(x, -y - 1);
            if (p.x < -ts * 2 || p.x > canvas.width + ts * 2 || p.y < -ts * 2 || p.y > canvas.height + ts) continue;
            const name = String(v.n || 'Player').slice(0, 14);
            c2.font = 'bold ' + fs + 'px Pixeltype, monospace';
            const tw = Math.max(c2.measureText('[PRIVATE]').width, c2.measureText(name).width);
            const bw = Math.max(ts * 1.1, tw + fs * .9), bh = fs * 2.35;
            const bx = Math.round(p.x + ts / 2 - bw / 2), by = Math.round(p.y - bh - ts * .12);
            c2.fillStyle = '#5a3e1b'; c2.fillRect(Math.round(p.x + ts / 2 - ts * .05), by + bh, Math.max(2, Math.round(ts * .1)), Math.round(ts * .2));   // (el palito)
            c2.fillStyle = '#4a3216'; c2.fillRect(bx - 1, by - 1, Math.round(bw) + 2, Math.round(bh) + 2);
            c2.fillStyle = '#b48a4f'; c2.fillRect(bx, by, Math.round(bw), Math.round(bh));
            c2.fillStyle = '#c99d5e'; c2.fillRect(bx, by, Math.round(bw), Math.max(1, Math.round(fs * .18)));
            c2.textAlign = 'center'; c2.textBaseline = 'middle';
            c2.fillStyle = '#1a1206';
            c2.fillText('[PRIVATE]', bx + bw / 2, by + bh * .3);
            c2.fillText(name, bx + bw / 2, by + bh * .72);
        }
        c2.textAlign = 'start'; c2.textBaseline = 'alphabetic';
    }
    window.mbwPlay.locks = { at: function (x, y) { return lockAt(x, y); }, toggle: lockToggle, table: function () { return lockTable(); } };
    window.mbwPlay.mineTick = function (w, x, y) { return mineTick(w, x, y); };   // (lo usan las pruebas)
    function findBox() {                                             // el cofre / horno bajo el mouse (si está al alcance) o el más cercano
        const w = W();
        if (S.mouse.inside) { const mw = mouseWorld(); const bx = Math.floor(mw.x), by = Math.floor(mw.y); if (BOX[fg(bx, by)] && blockDist(bx, by) <= REACH + 1) return { x: bx, y: by, t: fg(bx, by) }; }
        const px = Math.floor(w.worldX), py = Math.floor(-w.worldY);
        let best = null, bdst = Infinity;
        for (let x = px - REACH; x <= px + REACH; x++) for (let y = py - REACH; y <= py + REACH + 2; y++) {
            const t = fg(x, y); if (!BOX[t]) continue;
            const dd = blockDist(x, y); if (dd <= REACH + 1 && dd < bdst) { bdst = dd; best = { x: x, y: y, t: t }; }
        }
        return best;
    }
    function modalOpen() {
        if (S.paused) return true;                                   // ⏸ con el menú de pausa abierto no se mueve el Player
        // (solo cuenta si de verdad se ve: una ventana abierta pero escondida dejaba al Player congelado)
        const shown = function (el) { return !!(el && el.getClientRects().length && getComputedStyle(el).display !== 'none'); };
        const m = document.getElementById('inventory-modal');
        if (m && m.style.display === 'block' && shown(m)) return true;
        if (S.ench) return true;
        if (S.zshop || S.scanPick || S.vWin || S.shop || bpBrowsing()) return true;
        if (document.body.classList.contains('mbw-mob-browse')) { mobBrowseClosed(); if (document.body.classList.contains('mbw-mob-browse')) return true; }   // 🐷 el Mob Browser
        const cb = document.getElementById('command-book-modal');
        return !!(cb && cb.style.display && cb.style.display !== 'none' && shown(cb));
    }

    // ✨ MESA DE ENCANTAMIENTOS ("enchant"), como el juego (Inventory.arrange / buyEnchant y Game.enchant):
    //   · eliges un objeto de tu inventario que se pueda encantar (herramienta, arma, armadura, arco, caña, libro o poción)
    //   · salen 3 opciones con palabras al azar y su costo en niveles; más libreros (Bookshelf) cerca = opciones más caras y mejores
    //   · al pagar (100 de experiencia por nivel; en creativo no cuesta) el juego reparte encantamientos al azar que quepan en esos niveles
    //   · libro → libro encantado · poción → Bottle o' Enchanting (10 niveles)
    const ENCH_WORDS = 'wind earth mind time energy evolve twist rise spark sense focus ether war shadow freeze zanz notch jeb ghostid jawn igp mcman dekdev adee weasel'.split(' ');
    const ENCH_BOOK_TYPES = ['Caps', 'Shirts', 'Pants', 'Shoes', 'Swords', 'Axes', 'Pickaxes', 'Shovels', 'Shears', 'FishingRods', 'Bows'];
    function enchTypeOf(id) { if (id === 'book') return 'Random'; return (D.enchItems || {})[id] || null; }
    function hasEnch(it) { const ex = it && it[3]; return !!(ex && typeof ex === 'object' && (isEgap(it) || Object.keys(ex).some(function (k) { return ex[k] === 'enchant'; }))); }
    function enchantable(it) { if (!it || isEmpty(it)) return false; if (it[0] === 'potion') return true; return !!enchTypeOf(it[0]) && !hasEnch(it); }
    function bookshelvesNear(x, y) { let n = 0; for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy <= 2; dy++) if (fg(x + dx, y + dy) === 'books') n++; return Math.min(15, n); }
    function enchArrange(books, potion) {
        let c = Math.floor(8 * Math.random()) + 1 + Math.floor(books / 2) + Math.floor(Math.random() * (books + 1));
        const d = Math.floor(Math.max(c / 3, 1)), f = Math.floor(2 * c / 3 + 1);
        c = Math.floor(Math.max(c, 2 * books));
        const words = function () { let t = ''; const n = Math.floor(2 * Math.random()) + 3; for (let i = 0; i < n; i++) t += ENCH_WORDS[Math.random() * ENCH_WORDS.length | 0] + ' '; return t.trim(); };
        if (potion) return [{ lvl: 10, text: words() }];
        return [{ lvl: d, text: words() }, { lvl: f, text: words() }, { lvl: c, text: words() }];
    }
    // Game.enchant: reparte encantamientos al azar que quepan en "lvl" niveles
    function enchRoll(type, lvl) {
        const T = D.enchTypes || {};
        if (type === 'Random') type = ENCH_BOOK_TYPES[Math.random() * ENCH_BOOK_TYPES.length | 0];
        const table = T[type]; if (!table) return {};
        const keys = Object.keys(table), got = {}, fam = {};
        let f = lvl;
        for (let g = 0; g < 16 && f >= 1; g++) {
            let k = 0, B = '';
            for (let M = 0; M < 6; M++) {
                const m = keys[Math.random() * keys.length | 0], cost = table[m], fm = m.slice(0, -1);
                const clash = (m === 'silkTouch' && fam.fortune != null) || (m.slice(0, 7) === 'fortune' && got.silkTouch != null) || (m.slice(0, 11) === 'frostWalker' && fam.depthStride != null) || (m.slice(0, 12) === 'depthStrider' && fam.frostWalke != null);
                if (cost <= f && cost > k && fam[fm] == null && !clash) { k = cost; B = m; }
            }
            if (!B) continue;                                          // (esta vuelta no tocó ninguno que cupiera: se intenta otra vez)
            got[B] = k; fam[B.slice(0, -1)] = k; f -= k;
        }
        return got;
    }
    function enchLabel(k) { try { if (typeof mbwEnchLabel === 'function') return mbwEnchLabel(k); } catch (e) { /* nada */ } return k; }
    function openEnchant(x, y) {
        closeModals();
        S.ench = { x: x, y: y, slot: -1, opts: [], books: bookshelvesNear(x, y) };
        let el = document.getElementById('play-enchant');
        if (!el) {
            el = document.createElement('div'); el.id = 'play-enchant'; el.className = 'pe-overlay';
            el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
            el.addEventListener('click', function (e) { e.stopPropagation(); });
            document.body.appendChild(el);
        }
        el.style.display = 'flex';
        drawEnchant();
        return true;
    }
    function closeEnchant() { S.ench = null; const el = document.getElementById('play-enchant'); if (el) el.style.display = 'none'; hud.dirty = true; }
    function drawEnchant() {
        const el = document.getElementById('play-enchant'); if (!el || !S.ench) return;
        const E = S.ench, w = W(), list = inv(), lv = Math.floor((Number(w.experience) || 0) / 100), crea = w.gamemode == 1;
        const mk = function (tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
        el.textContent = '';
        const box = mk('div', 'pe-box'); el.appendChild(box);
        const head = mk('div', 'pe-head'); head.appendChild(mk('span', 'pe-title', tr('play_enchant_title', 'Enchantment Table')));
        const x = mk('button', 'pe-x', '✕'); x.type = 'button'; x.addEventListener('click', closeEnchant); head.appendChild(x);
        box.appendChild(head);
        const body = mk('div', 'pe-body'); box.appendChild(body);
        // izquierda: el objeto elegido + niveles + libreros
        const left = mk('div', 'pe-left'); body.appendChild(left);
        const slot = mk('div', 'pe-slot');
        const it = E.slot >= 0 ? list[E.slot] : null;
        if (it && !isEmpty(it)) { const c = iconFor(it[0], it[3]); const cv = mk('canvas'); cv.width = 16; cv.height = 16; cv.getContext('2d').drawImage(c, 0, 0); slot.appendChild(cv); slot.title = itemDisplayName(it); }
        left.appendChild(slot);
        left.appendChild(mk('div', 'pe-info', tr('play_enchant_levels', 'Your levels: {n}').replace('{n}', crea ? '∞' : lv)));
        left.appendChild(mk('div', 'pe-info', '📚 ' + tr('play_enchant_books', 'Bookshelves: {n}').replace('{n}', E.books)));
        // derecha: las 3 opciones
        const right = mk('div', 'pe-opts'); body.appendChild(right);
        if (E.slot < 0) right.appendChild(mk('div', 'pe-hint', tr('play_enchant_pick', 'Pick an item from your inventory below.')));
        E.opts.forEach(function (o, i) {
            const can = crea || lv >= o.lvl;
            const b = mk('button', 'pe-opt' + (can ? '' : ' no')); b.type = 'button';
            b.appendChild(mk('span', 'pe-words', o.text));
            b.appendChild(mk('span', 'pe-lvl', String(o.lvl)));
            b.title = can ? tr('play_enchant_cost', 'Costs {n} levels').replace('{n}', o.lvl) : tr('play_enchant_need', 'You need {n} levels').replace('{n}', o.lvl);
            if (can) b.addEventListener('click', function () { buyEnchant(i); });
            else b.disabled = true;
            right.appendChild(b);
        });
        // abajo: los objetos del inventario que se pueden encantar
        const grid = mk('div', 'pe-inv'); box.appendChild(grid);
        let any = false;
        for (let i = 0; i < 45; i++) {
            const q = list[i]; if (!enchantable(q)) continue; any = true;
            const s2 = mk('button', 'pe-it' + (i === E.slot ? ' sel' : '')); s2.type = 'button';
            const cv = mk('canvas'); cv.width = 16; cv.height = 16; cv.getContext('2d').drawImage(iconFor(q[0], q[3]), 0, 0); s2.appendChild(cv);
            if ((q[1] | 0) > 1) s2.appendChild(mk('span', 'pe-n', String(q[1])));
            s2.title = itemDisplayName(q);
            s2.addEventListener('click', function () { E.slot = i; E.opts = enchArrange(E.books, q[0] === 'potion'); drawEnchant(); });
            grid.appendChild(s2);
        }
        if (!any) grid.appendChild(mk('div', 'pe-hint', tr('play_enchant_none', 'Nothing to enchant: tools, weapons, armor, bows, fishing rods, books or potions (without enchantments).')));
        if (E.done) { box.appendChild(mk('div', 'pe-done', E.done)); }
    }
    function buyEnchant(i) {
        const E = S.ench; if (!E || E.slot < 0) return;
        const w = W(), list = inv(), it = list[E.slot], o = E.opts[i];
        if (!it || !o || !enchantable(it)) return;
        const crea = w.gamemode == 1, lv = Math.floor((Number(w.experience) || 0) / 100);
        if (!crea && lv < o.lvl) return;
        // (de una pila de libros o pociones se encanta solo uno)
        let target = it;
        if ((it[1] | 0) > 1 && (it[0] === 'book' || it[0] === 'potion')) { it[1] = (it[1] | 0) - 1; target = [it[0], 1, it[2] || 0, {}]; }
        if (target[0] === 'potion') {
            if (!crea) w.experience = Math.floor(Math.max(0, (Number(w.experience) || 0) - 1000));
            target[0] = 'boe'; target[3] = {};
            E.done = '✨ ' + itemDisplayName(target);
        } else {
            const type = enchTypeOf(target[0]);
            if (target[0] === 'book') target[0] = 'ebook';
            if (!crea) w.experience = Math.floor(Math.max(0, (Number(w.experience) || 0) - 100 * o.lvl));
            const got = enchRoll(type, o.lvl);
            if (!target[3] || typeof target[3] !== 'object' || Array.isArray(target[3])) target[3] = {};
            Object.keys(got).forEach(function (k) { target[3][k] = 'enchant'; });
            ach(45);
            E.done = '✨ ' + Object.keys(got).map(enchLabel).join(', ');
        }
        if (target !== it && addToInventory(target[0], 1, target[2], target[3]) > 0) addDrop(target[0], w.worldX, w.worldY - .5, 1, target[2], target[3]);
        E.slot = -1; E.opts = [];
        sndAt('levelup');
        hud.dirty = true;
        try { if (typeof window.playerInvRefresh === 'function') window.playerInvRefresh(); } catch (e) { /* nada */ }
        drawEnchant();
    }
    window.mbwPlay.enchant = { open: openEnchant, close: closeEnchant, roll: enchRoll, arrange: enchArrange, state: function () { return S.ench; },
        // (la mesa nueva, dentro del inventario: scripts/player-inventory.js openEnchantTable)
        canEnchant: function (it) { return enchantable(it); }, typeOf: enchTypeOf, label: enchLabel, books: bookshelvesNear,
        ach: function (n) { ach(n); }, sound: function () { sndAt('levelup'); hud.dirty = true; } };

    // =====================================================================
    // 🌙 DÍA Y NOCHE · 🛏 CAMAS · 🌾 CULTIVOS · 🔥 MECHERO Y FUEGO · 🎣 PESCA · 🧪 SOPORTE DE POCIONES · 🐄 CRÍAS Y LECHE · 🛶 BALSAS · 🚃 VAGONETAS
    // Del código decompilado de Mine Blocks 2.0.0: Game.onCertainInterval (la hora sube 1 cada 12 s: 0 a 99, de 50 en adelante es de noche;
    // cultivos: cada 12 s, 1 de 10 sube de etapa hasta 7; soporte de pociones: recetas de Game.potionData, polvo de blaze = 20 usos),
    // Game.mineAndPlaceCode (dormir, mechero, ordeñar, criar, balsa, vagoneta), Entity_Mob.run (crías: 5 s juntos y sale la cría, que tarda
    // 20 minutos en crecer). APROXIMADO (no viene en el código decompilado): la pesca (Entity_Bobber), cómo se extiende el fuego y cómo
    // se mueven la balsa y la vagoneta.
    // =====================================================================
    const DAY_TICKS = (300 * FPS / 25) | 0;
    function tickTime() {
        if (mpGuest() || S.tick % DAY_TICKS !== 0 || gameRule('dodaylightcycle') === false) return;
        const w = W();
        w.tim = (Number(w.tim) || 0) + 1;
        if (w.tim >= 100) { w.tim = 0; w.day = (Number(w.day) || 0) + 1; }
    }
    // qué tan oscura es la noche (0 = de día); la usa scripts/darkness.js
    function nightAlpha() {
        if (!S.playing || (mbwom.currentScene || 1) !== 1) return 0;
        const t = Number(W().tim) || 0;
        const N = 0.88;                                                 // (🌙 noches mucho más oscuras: casi no se ve sin antorchas)
        let a = t < 42 ? 0 : t < 52 ? N * (t - 42) / 10 : t < 92 ? N : N * (100 - t) / 8;
        a += (Number(W().raining) || 0) * 0.06;
        return Math.max(0, Math.min(.92, a));
    }
    window.mbwPlay.nightAlpha = nightAlpha;
    window.mbwPlay.dayFrac = function () { return gameRule('dodaylightcycle') === false ? 0 : (S.tick % DAY_TICKS) / DAY_TICKS; };   // ☀️ (lo que va de la hora actual: main.js mueve el sol)
    window.mbwPlay.setTime = function (t) { W().tim = Math.max(0, Math.min(99, Math.floor(Number(t) || 0))); };

    // ---------------------------------------------------------------- 🛏 dormir
    function useBed(x, y, t) {
        const w = W();
        if ((mbwom.currentScene || 1) !== 1) { explode(x, y, 5, null); return true; }     // (en el Nether y el End la cama explota)
        if ((Number(w.tim) || 0) < 50) { flashMsg(tr('play_bed_day', 'You can only sleep at night!')); say('[INFO] ' + tr('play_bed_day', 'You can only sleep at night!')); return true; }
        if (S.sleep) return true;
        const hx = t === 'bed2' ? x - 1 : x;
        spSet(hx + 1, -(y + 1));                                       // la cama es tu nuevo lugar para aparecer
        S.sleep = { t: 0, x: hx + 1, y: y, back: { x: w.worldX, y: w.worldY } };
        w.worldX = hx + 1; w.worldY = -(y + .55);                       // 🛏 acostado en la cama
        w.xSpeed = 0; w.ySpeed = 0; S.keys = {};
        info2(tr('play_bed_spawn', 'Respawn point set.'));
        return true;
    }
    function info2(t) { flashMsg(t); }
    function tickSleep() {
        if (!S.sleep) return;
        S.keys = {};
        if (++S.sleep.t < 4 * FPS) return;
        const sl = S.sleep;
        S.sleep = null;
        const w = W();
        if (sl.back) { w.worldX = sl.back.x; w.worldY = sl.back.y; } else { w.worldX = sl.x; w.worldY = -(sl.y + 1); }   // (se levanta donde estaba parado)
        if (S.p) S.p.falling = true;
        S.wake = performance.now();                                    // ☀ la pantalla se aclara poco a poco
        if (mpGuest()) mpSend({ tipo: 'juego_tiempo', tim: 2 });
        w.tim = 2; w.day = (Number(w.day) || 0) + 1;
        flashMsg('☀ ' + tr('play_good_morning', 'Good morning!'));
        ach(26);
        hud.dirty = true;
    }

    // ---------------------------------------------------------------- 🌾 cultivos
    const CROPS = { seed: 1, carrot: 1, potato: 1, bseed: 1, wseed: 1, pseed: 1, nw: 1 };
    function cropStage(x, y) { const v = mbwom.wheat && mbwom.wheat[key(x, y)]; return Number(v) || 0; }
    function setCrop(x, y, n) {
        const s = mbwom.getBlockState(x, y); if (!s || !s.type) return;
        s.wheat = n; mbwom.setBlockState(x, y, s);
        if (typeof window.renderBlock === 'function') window.renderBlock(x, y);
    }
    window.mbwPlay.cropStage = cropStage;
    function tickCrops() {
        if (mpFollow() || S.tick % DAY_TICKS !== 7) return;
        const Wh = mbwom.wheat; if (!Wh || typeof Wh !== 'object') return;
        Object.keys(Wh).forEach(function (k) {
            const m = /^blockX(-?\d+)Y(-?\d+)$/.exec(k); if (!m) return;
            const x = +m[1], y = +m[2], t = fg(x, y);
            if (!CROPS[t]) { delete Wh[k]; return; }
            if (simFar(x + .5)) return;
            if ((10 * Math.random() | 0) !== 1) return;
            const n = Number(Wh[k]) || 0;
            if (n < 7) { setCrop(x, y, n + 1); if (n + 1 === 7 && nearMe(x + .5, -y, 24)) ach(23); return; }
            if ((t === 'wseed' || t === 'pseed') && Math.random() < 1 / 3) growFruit(x, y, t === 'wseed' ? 'mel' : 'pk');
        });
    }
    // el tallo de sandía / calabaza ya grande: pone la fruta al lado (en tierra o tierra arada)
    function growFruit(x, y, fruit) {
        const s = Number(st(x, y)) || 0;
        if ((s === 1 && fg(x + 1, y) === fruit) || (s === -1 && fg(x - 1, y) === fruit)) return;
        const soil = (xx) => { const b = fg(xx, y - 1); return b === 'dt' || b === 'farm'; };
        let p = fg(x - 1, y) !== 'air' ? 1 : fg(x + 1, y) !== 'air' ? -1 : (Math.random() < .5 ? 1 : -1);
        if (fg(x + p, y) !== 'air' || !soil(x + p)) { p = -p; if (fg(x + p, y) !== 'air' || !soil(x + p)) return; }
        const cur = mbwom.getBlockState(x, y); cur.states1 = p; mbwom.setBlockState(x, y, cur);
        setBlock(x + p, y, fruit);
    }
    // lo que suelta un cultivo grande (además de su semilla). B = suerte (fortuna): no incluida
    function cropDrops(t, n, x, y) {
        const X = x + .5, Y = -y - .5, B = 0, r3 = () => (3 * Math.random() + (Math.random() * (B + 1) | 0)) | 0;
        if (t === 'seed') { if (n === 7) { addDrop('wheat', X, Y, 1, 0, {}); if (r3() >= 2) addDrop('seed', X, Y, 1, 0, {}); if (r3() >= 2) addDrop('seed', X, Y, 1, 0, {}); } return; }
        const ripe = n === 7 || (n === 6 && r3() >= 2);
        if (!ripe) return;
        if (t === 'carrot') addDrop('carrot', X, Y, 1, 0, {});
        else if (t === 'potato') { if (Math.random() < .2) addDrop('ppotato', X, Y, 1, 0, {}); addDrop('potato', X, Y, r3() + 1, 0, {}); }
        else if (t === 'nw') addDrop('nw', X, Y, r3() + 1, 0, {});
        else if (t === 'bseed') addDrop('beet', X, Y, (4 * Math.random() | 0) + 1, 0, {});
    }
    // 🦴 harina de hueso (Game.useBonemeal): retoño → árbol, hongo → hongo gigante, cultivo → listo para cosechar,
    // pasto o arena → plantas alrededor (flores, pasto alto, cactus...), agua → algas en el fondo
    const airUp = (x, y, n) => { for (let i = 1; i <= n; i++) if (fg(x, y + i) !== 'air') return false; return true; };
    function useBonemeal(x, y) {
        const t = fg(x, y);
        if (t === 'sl') {
            if (fg(x, y - 1) !== 'dt' || !airUp(x, y, 7)) return false;
            growTree(x, y, false); growParts(x, y);
            return true;
        }
        if (t === 'ms1' || t === 'ms2') {
            const b = fg(x, y - 1);
            if ((b !== 'dt' && b !== 'myc') || !airUp(x, y, 5)) return false;
            giantMushroom(x, y, t === 'ms1' ? 1 : 2); growParts(x, y);
            return true;
        }
        if (CROPS[t] && t !== 'nw') { if (cropStage(x, y) === 7) return false; setCrop(x, y, 7); ach(23); growParts(x, y); return true; }
        const grass = (X, Y) => fg(X, Y) === 'dt' && Number(st(X, Y)) === 1;
        if (grass(x, y) || t === 'sd') {
            const r = (n) => (Math.random() * n | 0) === 0;
            for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) {
                const X = x + dx, Y = y + dy;
                if (fg(X, Y + 1) !== 'air' || r(3)) continue;
                if (grass(X, Y)) {
                    setBlock(X, Y + 1, r(30) ? 'sl' : r(30) ? 'sc' : r(5) ? 'fw1' : r(5) ? 'fw2' : r(5) ? 'shrub' : r(15) ? 'ms1' : r(15) ? 'ms2' : 'lgr');
                } else if (fg(X, Y) === 'sd') {
                    const L = fg(X - 1, Y + 1), R = fg(X + 1, Y + 1);
                    if (r(5)) { if (L === 'air' && R === 'air') setBlock(X, Y + 1, 'ct'); }
                    else if (L !== 'ct' && R !== 'ct') setBlock(X, Y + 1, r(3) ? 'shrub' : 'ds');
                }
            }
            growParts(x, y + 1);
            return true;
        }
        if (t === 'wr' && fullLiq(x, y)) {
            for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) {
                const X = x + dx, Y = y + dy, g = fg(X, Y);
                if ((g !== 'sd' && g !== 'dt') || fg(X, Y + 1) !== 'wr' || !fullLiq(X, Y + 1)) continue;
                if (bd(fg(X - 1, Y), 'waterWalkThroughBlock') == 1 || bd(fg(X + 1, Y), 'waterWalkThroughBlock') == 1 || Math.random() < 1 / 3) continue;
                setBlock(X, Y + 1, 'sw');
            }
            growParts(x, y);
            return true;
        }
        return false;
    }
    // 🌳 Game.makeTree: tronco de 5 (o 6) y copa de hojas (a veces con manzanas, naranjas o limones; el dorado, manzanas doradas)
    function growTree(x, y, gold) {
        setBlock(x, y, 'wd1');
        ach(10);
        const f = Math.random() * 23 | 0;
        const fruit = gold ? 'lv3' : f < 13 ? 'lv' : f < 16 ? 'lv1' : f < 20 ? 'lv2' : 'lv4';
        const put = (X, Y, t) => { const h = fg(X, Y); if (h === 'air' || h === 'sl' || h === 'gasd' || h.substr(0, 2) === 'lv') setBlock(X, Y, t); };
        for (let i = 0; i <= 4; i++) put(x, y + i, 'wd1');
        const big = (Math.random() * 2 | 0) === 0;
        if (big) put(x, y + 5, 'wd1');
        const L = big ? [[-2, 3], [0, 3], [-2, 4], [0, 4], [-3, 4], [1, 4], [-4, 5], [-3, 5], [-2, 5], [0, 5], [1, 5], [2, 5], [-1, 6], [-2, 6], [-3, 6], [-4, 6], [0, 6], [1, 6], [2, 6], [-1, 7], [-2, 7], [-3, 7], [0, 7], [1, 7], [-1, 8], [-2, 8], [0, 8]]
            : [[-2, 3], [0, 3], [-2, 4], [0, 4], [-3, 4], [1, 4], [-2, 5], [-3, 5], [-1, 5], [0, 5], [1, 5], [-1, 6], [0, 6], [-2, 6]];
        L.forEach(function (q) { const X = x + 1 + q[0], Y = y + q[1]; if (fg(X, Y) === 'air') put(X, Y, (Math.random() * 4 | 0) === 1 ? fruit : 'lv'); });
    }
    // 🍄 Game.makeGiantMushroom
    function giantMushroom(x, y, kind) {
        const c = kind === 1 ? [['msb4', 0, 0], ['msb4', 0, 1], ['msb4', 0, 2], ['msb4', 0, 3], ['msb4', 0, 4], ['msb3', 0, 5], ['msb3', 1, 5], ['msb3', 2, 5], ['msb3', 3, 5], ['msb3', -1, 5], ['msb3', -2, 5], ['msb3', -3, 5]]
            : [['msb2', 0, 0], ['msb2', 0, 1], ['msb2', 0, 2], ['msb2', 0, 3], ['msb2', 0, 4], ['msb1', 0, 5], ['msb1', 1, 5], ['msb1', 2, 5], ['msb1', -1, 5], ['msb1', -2, 5], ['msb1', -3, 4], ['msb1', 3, 4], ['msb1', -3, 3], ['msb1', 3, 3], ['msb1', -3, 2], ['msb1', 3, 2]];
        setBlock(x, y, kind === 1 ? 'msb4' : 'msb2');
        c.forEach(function (q) { const X = x + q[1], Y = y + q[2] - 1; if (fg(X, Y) === 'air') setBlock(X, Y, q[0]); });
    }
    // 🌱 los retoños crecen solos (Game: cada ~6 s, 1 entre 70 cada uno; sobre tierra, con 7 de aire arriba). Solo cerca de los jugadores.
    function tickSaplings() {
        if (mpFollow() || S.tick % ((156 / 25 * FPS) | 0) !== ((45 / 25 * FPS) | 0)) return;
        const xs = (S.simX && S.simX.length) ? S.simX : [W().worldX];
        const seen = new Set();
        xs.forEach(function (px) {
            for (let x = Math.floor(px) - 48; x <= Math.floor(px) + 48; x++) {
                if (seen.has(x)) continue; seen.add(x);
                const col = mbwom.scene && mbwom.scene[x]; if (!col) continue;
                for (let y = 1; y < col.length; y++) {
                    const t = fg(x, y);
                    if (t !== 'sl' && t !== 'gasd') continue;
                    if ((Math.random() * 70 | 0) !== 1 || !airUp(x, y, 7)) continue;
                    const b = fg(x, y - 1);
                    if (t === 'sl' && b !== 'dt' && b !== 'cdt') continue;
                    if (t === 'gasd') { if (b === 'gb') setBlock(x, y - 1, 'gdt'); else if (b === 'gdt') setBlock(x, y - 1, 'dt'); else continue; }
                    growTree(x, y, t === 'gasd');
                }
            }
        });
    }
    function growParts(x, y) { for (let i = 0; i < 6; i++) addPart({ x: x + Math.random(), y: y + Math.random(), vy: .01, life: 30, size: .1, col: '#7dff6a', glow: true }); }
    // 🪓 azadón: la tierra (o el pasto) con aire arriba se vuelve tierra arada
    function useHoe(x, y) {
        const t = fg(x, y);
        if ((t !== 'dt' && t !== 'cdt') || fg(x, y + 1) !== 'air') return false;
        setBlock(x, y, 'farm');
        sndAt('crunch' + ((Math.random() * 3 | 0) + 1), x + .5, -(y + .5));
        damageTool();
        return true;
    }

    // ---------------------------------------------------------------- 🔥 mechero y fuego
    function canBeOnFire(x, y) { const t = fg(x, y); return t === 'n' || t === 'magma' || bd(t, 'flammable') == 1; }
    function canFireExistAt(x, y) { const t = fg(x, y); if (t !== 'air' && t !== 'fire') return false; return canBeOnFire(x - 1, y) || canBeOnFire(x + 1, y) || canBeOnFire(x, y - 1) || canBeOnFire(x, y + 1); }
    function putFire(x, y) { if (fg(x, y) !== 'air') return false; setBlock(x, y, 'fire'); S.fires.add(key(x, y)); sndAt('fire1', x + .5, -(y + .5)); return true; }
    function useFlint(mw, bx, by) {
        const mid = mobUnderMouse(mw);
        if (mid) { tmpOf(mid).onFire = 8 * FPS; damageTool(); return true; }
        if (blockDist(bx, by) > REACH + 1) return false;
        const P = (x, y) => fg(x, y) === 'portalstone';
        if (canFireExistAt(bx, by) || (fg(bx, by) === 'air' && P(bx, by - 1))) {
            // 🌀 marco de piedra del portal (2 de ancho): se prende el portal al Nether
            if (P(bx, by - 1) && P(bx + 1, by - 1) && P(bx + 2, by - 1) && P(bx + 2, by) && P(bx - 1, by - 1) && P(bx - 1, by) && fg(bx + 1, by) === 'air') { setBlock(bx, by, 'portal'); setBlock(bx + 1, by, 'portal'); damageTool(); ach(31); return true; }
            if (P(bx, by - 1) && P(bx - 1, by - 1) && P(bx - 2, by - 1) && P(bx - 2, by) && P(bx + 1, by - 1) && P(bx + 1, by) && fg(bx - 1, by) === 'air') { setBlock(bx, by, 'portal'); setBlock(bx - 1, by, 'portal'); damageTool(); ach(31); return true; }
            if (canFireExistAt(bx, by) && putFire(bx, by)) { damageTool(); return true; }
            return false;
        }
        if (canBeOnFire(bx, by)) {
            const w = W();
            if (canFireExistAt(bx, by + 1)) { if (putFire(bx, by + 1)) { damageTool(); return true; } return false; }
            const side = Math.floor(w.worldX) < bx ? -1 : 1;
            if (canFireExistAt(bx + side, by) && putFire(bx + side, by)) { damageTool(); return true; }
        }
        return false;
    }
    // cada medio segundo: el fuego sin nada que quemar se apaga; con "dofiretick" quema y se pasa a lo que arde junto a él
    function tickFire() {
        if (mpFollow()) return;
        if (S.tick % 100 === 11) {                                     // (los fuegos que ya había cerca)
            const w = W(), px = Math.floor(w.worldX), py = Math.floor(-w.worldY);
            for (let x = px - 16; x <= px + 16; x++) { const col = mbwom.scene[x]; if (!col) continue; for (let y = Math.max(0, py - 12); y <= py + 12; y++) if (col[y] === 'fire' || fg(x, y) === 'fire') S.fires.add(key(x, y)); }
        }
        if (S.tick % 25 !== 4 || !S.fires.size) return;
        const spread = gameRule('dofiretick') !== false;
        Array.from(S.fires).forEach(function (k) {
            const m = /^blockX(-?\d+)Y(-?\d+)$/.exec(k); if (!m) { S.fires.delete(k); return; }
            const x = +m[1], y = +m[2];
            if (fg(x, y) !== 'fire') { S.fires.delete(k); return; }
            if (simFar(x + .5)) return;
            if (!canFireExistAt(x, y) || fg(x, y + 1) === 'wr' || (W().raining && Math.random() < .2)) { setBlock(x, y, null); S.fires.delete(k); return; }
            if (!spread) return;
            const eternal = fg(x, y - 1) === 'n' || fg(x, y - 1) === 'magma';
            const N = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            if (Math.random() < .12) {                                    // quema algo de al lado (se vuelve fuego)
                const q = N[Math.random() * 4 | 0], X = x + q[0], Y = y + q[1];
                const t = fg(X, Y);
                if (t !== 'n' && t !== 'magma' && bd(t, 'flammable') == 1) {
                    if (t === 'TNT') { setBlock(X, Y, null); igniteTNT(X, Y); }
                    else { setBlock(X, Y, 'fire'); S.fires.add(key(X, Y)); }
                }
            }
            if (Math.random() < .08) {                                    // salta a un hueco cercano que tenga algo que arda
                const X = x + (Math.random() * 3 | 0) - 1, Y = y + (Math.random() * 3 | 0) - 1;
                if (fg(X, Y) === 'air' && canFireExistAt(X, Y)) { setBlock(X, Y, 'fire'); S.fires.add(key(X, Y)); }
            }
            if (!eternal && Math.random() < .03) { setBlock(x, y, null); S.fires.delete(k); }
        });
    }

    // ---------------------------------------------------------------- 🎣 pesca (aproximada)
    const FISH = [['rf', .6], ['salmon', .25], ['puff', .13], ['clown', .02]];
    function useRod(mw) {
        const w = W();
        if (S.bob) {                                                    // recoger
            const b = S.bob; S.bob = null;
            if (b.bite > 0) {
                let r = Math.random(), id = 'rf';
                for (let i = 0; i < FISH.length; i++) { if (r < FISH[i][1]) { id = FISH[i][0]; break; } r -= FISH[i][1]; }
                const left = addToInventory(id, 1, 0, {});
                if (left > 0) addDrop(id, w.worldX, w.worldY - 1, left, 0, {});
                dropXP(w.worldX, w.worldY - 1, 1, 5);
                sndAt('splash', b.x, b.y);
                flashMsg('🎣 ' + tr('play_fish_caught', 'You caught a fish!'));
                ach(39);
            }
            damageTool();
            return true;
        }
        const hx = w.worldX, hy = w.worldY - 1.4;
        const ang = Math.atan2(-mw.y - hy, mw.x - hx);
        const sp = .55 * Math.max(.4, Math.min(1, Math.hypot(mw.x - hx, -mw.y - hy) / 9));   // (cae más o menos donde se tocó)
        S.bob = { x: hx, y: hy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - .12, wet: false, wait: 0, bite: 0, age: 0 };
        snd('throwsfx');
        return true;
    }
    function tickBobber() {
        const b = S.bob; if (!b) return;
        const w = W();
        if (selType() !== 'fr' || w.dead > 0 || Math.hypot(b.x - w.worldX, b.y - w.worldY) > 28 || ++b.age > 120 * FPS) { S.bob = null; return; }
        const bx = Math.floor(b.x), by = Math.floor(-b.y);
        const wet = isWet(fg(bx, by));
        if (!b.wet) {
            if (wet) { b.wet = true; b.vx *= .2; b.vy = 0; splash(b.x, -b.y, 6); sndAt('splash', b.x, b.y); b.wait = (5 + Math.random() * 25) * FPS | 0; return; }
            if (b.stuck) return;
            b.vy += .015; b.vx *= .995;
            const nx = b.x + b.vx, ny = b.y + b.vy;
            const t = fg(Math.floor(nx), Math.floor(-ny));
            if (t !== 'air' && bd(t, 'walkThroughBlock') != 1 && !isWet(t)) { b.stuck = true; b.vx = b.vy = 0; return; }
            b.x = nx; b.y = ny;
            return;
        }
        // flotando: se queda en la superficie del agua
        let top = by; while (isWet(fg(bx, top + 1)) && top < by + 30) top++;
        const want = -(top + 1) + .15 + (b.bite > 0 ? .25 : 0);
        b.y += (want - b.y) * .2; b.x += b.vx; b.vx *= .9;
        if (!isWet(fg(Math.floor(b.x), top))) { b.wet = false; return; }
        if (b.bite > 0) { if (--b.bite === 0) b.wait = (5 + Math.random() * 25) * FPS | 0; return; }
        if (--b.wait <= 0) { b.bite = (1.2 * FPS) | 0; splash(b.x, -b.y, 10); sndAt('splash', b.x, b.y); buzz(30); }
    }
    function drawBobber(c2) {
        const b = S.bob; if (!b) return;
        const w = W(), h = toScreen(w.worldX + (S.p && S.p.dir < 0 ? -.35 : .35), w.worldY - 1.5), p = toScreen(b.x, b.y);
        c2.strokeStyle = 'rgba(230,230,230,.9)'; c2.lineWidth = 1;
        c2.beginPath(); c2.moveTo(h.x, h.y); c2.quadraticCurveTo((h.x + p.x) / 2, Math.max(h.y, p.y) + tileSize * .4, p.x, p.y); c2.stroke();
        const s = Math.max(3, tileSize * .22);
        c2.fillStyle = '#e8e8e8'; c2.fillRect(p.x - s / 2, p.y - s, s, s / 2);
        c2.fillStyle = '#d42a2a'; c2.fillRect(p.x - s / 2, p.y - s / 2, s, s / 2);
    }

    // ---------------------------------------------------------------- 🧪 soporte de pociones (Game.potionData: ingrediente → poción)
    const BREW = {"water": {"nw": "awkward", "se": "mundane", "bp": "mundane", "gt": "mundane", "rfoot": "mundane", "gmels": "mundane", "sugar": "mundane", "magmac": "mundane", "rsd": "mundane", "yellowdust": "thick", "fse": "weakness"}, "awkward": {"gcarrot": "nightvision", "magmac": "fireresistance", "rfoot": "leaping", "sugar": "swiftness", "puff": "waterbreathing", "gmels": "healing", "se": "poison", "gt": "regeneration", "bp": "strength"}, "nightvision": {"fse": "invisibility", "rsd": "nightvision+"}, "nightvision+": {"fse": "invisibility+"}, "invisibility": {"rsd": "invisibility+"}, "fireresistance": {"rsd": "fireresistance+"}, "leaping": {"fse": "slowness", "rsd": "leaping+", "yellowdust": "leaping2"}, "leaping+": {"fse": "slowness+"}, "slowness": {"rsd": "slowness+"}, "swiftness": {"fse": "slowness", "rsd": "swiftness+", "yellowdust": "swiftness2"}, "swiftness+": {"fse": "slowness+"}, "waterbreathing": {"rsd": "waterbreathing+"}, "healing": {"fse": "harming", "yellowdust": "healing2"}, "healing2": {"fse": "harming2"}, "harming": {"yellowdust": "harming2"}, "poison": {"fse": "harming", "rsd": "poison+", "yellowdust": "poison2"}, "poison2": {"fse": "harming2"}, "regeneration": {"rsd": "regeneration+", "yellowdust": "regeneration2"}, "strength": {"rsd": "strength+", "yellowdust": "strength2"}, "weakness": {"rsd": "weakness+"}};
    window.MB_BREW = BREW;
    function brewTarget(p, ing) {
        if (!Array.isArray(p) || p[0] !== 'potion' || !(Number(p[1]) >= 1)) return null;
        const ex = (p[3] && typeof p[3] === 'object') ? p[3] : {};
        const r = BREW[String(ex.type || 'empty')];
        if (r && r[ing]) return { type: r[ing] };
        if (ing === 'gp' && String(ex.category || '').toLowerCase() !== 'splash' && ex.type && ex.type !== 'empty') return { splash: true };
        return null;
    }
    // cada ~1 s (con los hornos): con polvo de blaze (20 usos) y un ingrediente que le sirva a alguna botella, en 20 vueltas sale la poción
    function tickBrewing() {
        if (mpFollow()) return;
        const T = mbwom.toBrew; if (!T || typeof T !== 'object') return;
        const nil = () => ['air', 0, 0, {}];
        const emptyIt = (v) => !Array.isArray(v) || !v[0] || v[0] === 'air' || !(Number(v[1]) >= 1);
        let changed = false;
        Object.keys(T).forEach(function (k) {
            const l = T[k]; if (!l || typeof l !== 'object') return;
            const m = /^blockX(-?\d+)Y(-?\d+)$/.exec(k); if (!m) return;
            const bx = +m[1], by = +m[2];
            if (fg(bx, by) !== 'brew') return;
            if (!Array.isArray(l.input)) l.input = nil();
            if (!Array.isArray(l.fuel)) l.fuel = nil();
            if (!Array.isArray(l.output)) l.output = [nil(), nil(), nil()];
            while (l.output.length < 3) l.output.push(nil());
            l.fuelUsed = Number(l.fuelUsed) || 0; l.brewTimer = Number(l.brewTimer) || 0;
            const before = JSON.stringify(l);
            if (l.fuelUsed <= 0 && l.fuel[0] === 'bp' && Number(l.fuel[1]) > 0) { l.fuelUsed = 20; l.fuel[1]--; if (l.fuel[1] <= 0) l.fuel = nil(); }
            const ing = emptyIt(l.input) ? null : String(l.input[0]);
            const ok = l.fuelUsed > 0 && ing && l.output.some(function (p) { return !!brewTarget(p, ing); });
            if (ok) {
                l.brewTimer++;
                if (l.brewTimer >= 20) {
                    l.brewTimer = 0;
                    l.output.forEach(function (p) {
                        const r = brewTarget(p, ing); if (!r) return;
                        p[3] = Object.assign({}, p[3] || {});
                        if (r.type) { p[3].type = r.type; delete p[3].effects; } else p[3].category = 'splash';
                    });
                    l.fuelUsed--;
                    l.input[1]--; if (l.input[1] <= 0) l.input = nil();
                    sndAt('drink1', bx + .5, -(by + .5), { vol: .4 });
                    if (nearMe(bx + .5, -by, 10)) ach(43);
                }
            } else l.brewTimer = 0;
            if (JSON.stringify(l) !== before) { changed = true; netMark(bx, by); }
        });
        if (changed && typeof window.playerInvFurnaceTick === 'function') window.playerInvFurnaceTick();
    }

    // ---------------------------------------------------------------- 🐄 criar animales, crías, ordeñar
    function canBreed(m) {
        const a = D.mobs[m.type] || {};
        if (!a.canBreed || (Number(m.breedTimer) || 0) !== 0 || Number(m.babyTimer) > 0) return false;
        if (a.tameable && (!m.tamed || Number(m.health) < maxHealth(m))) return false;
        return true;
    }
    function hearts(m, n) { for (let i = 0; i < n; i++) addPart({ x: m.x + (Math.random() - .5) * .8, y: -m.y + 1.2 + Math.random() * .5, vy: .015, life: 35, size: .16, col: '#ff4d7a', glow: true }); }
    // darle de comer a un mob (su comida de criar): se "enamora" 30 s; a una cría la hace crecer más rápido
    function feedMob(id, itemId) {
        const m = mbwom.mobs[id]; if (!m || m.dead > 0) return false;
        const a = D.mobs[m.type]; if (!a || !a.breedItems || !a.breedItems[itemId]) return false;
        if (Number(m.babyTimer) > 0) { m.babyTimer = Math.floor(m.babyTimer * .8); growParts(m.x - .5, -m.y); return true; }
        if (!canBreed(m)) return false;
        m.breedTimer = 30 * FPS; m.breedTarget = '';
        hearts(m, 5);
        return true;
    }
    window.mbwPlay.feedMob = feedMob;
    // (en mobTick) los relojes de criar y de crecer, y que salga la cría
    function breedTick(id, m) {
        if (Number(m.breedTimer) > 0) {
            m.breedTimer = Math.max(0, m.breedTimer - 1);
            if (Math.random() < 1 / FPS) hearts(m, 1);
            if (m.breedTimer <= 0) {
                m.breedTimer = 0;
                const o = m.breedTarget && mbwom.mobs[m.breedTarget];
                if (o && Math.pow(o.x - m.x, 2) + Math.pow(o.y - m.y, 2) < 6.25) {
                    const ex = { variant: m.variant, babyTimer: 1200 * FPS, parents: [id, m.breedTarget] };
                    if (m.type === 'wolf') { ex.tamed = true; ex.tamedBy = Math.random() < .5 ? m.tamedBy : o.tamedBy; }
                    if (m.type === 'sheep' || m.type === 'wolf') { const col = Math.random() < .5 ? m.color : o.color; if (col != null) ex.color = col; }
                    spawnMob(m.type, (m.x + o.x) / 2, (m.y + o.y) / 2, ex);
                    dropXP(m.x, m.y - 1, 3);
                    if (nearMe(m.x, m.y, 16)) ach(44);
                    hearts(m, 6);
                    m.breedTimer = o.breedTimer = -300 * FPS;
                } else if (o) o.breedTimer = 0;
            }
        } else if (Number(m.breedTimer) < 0) m.breedTimer = Math.min(0, m.breedTimer + 1);
        if (Number(m.babyTimer) > 0) m.babyTimer = Math.max(0, m.babyTimer - 1);
    }
    // (en calcTarget) el enamorado busca pareja (de su tipo, a menos de 5 bloques); la cría sigue a sus papás. true = ya sabe a quién ir
    function breedFocus(id, m) {
        if (Number(m.breedTimer) > 0) {
            const o = m.breedTarget && mbwom.mobs[m.breedTarget];
            if (!o || o.type !== m.type || !(o.breedTimer > 0) || o.variant !== m.variant || o.babyTimer > 0 || (o.breedTarget !== id && o.breedTarget)) {
                m.breedTarget = '';
                for (const k in mbwom.mobs) {
                    if (k === id) continue;
                    const p = mbwom.mobs[k];
                    if (!p || p.type !== m.type || !(p.breedTimer > 0) || p.variant !== m.variant || p.babyTimer > 0 || (p.breedTarget !== id && p.breedTarget)) continue;
                    if (Math.pow(p.x - m.x, 2) + Math.pow(p.y - m.y, 2) > 25) continue;
                    p.breedTimer = 5 * FPS; m.breedTimer = 5 * FPS; p.breedTarget = id; m.breedTarget = k;
                    break;
                }
            }
            if (m.breedTarget) { m.focus = m.breedTarget; return true; }
        }
        if (Number(m.babyTimer) > 0 && Array.isArray(m.parents)) {
            let best = null, bd2 = Infinity;
            m.parents.forEach(function (pid) { const p = mbwom.mobs[pid]; if (!p) return; const dd = Math.pow(p.x - m.x, 2) + Math.pow(p.y - m.y, 2); if (dd < bd2) { bd2 = dd; best = pid; } });
            if (best && bd2 > 9) { m.focus = best; return true; }
        }
        return false;
    }
    // clic derecho sobre un mob con algo en la mano: criar / ordeñar. true = se usó
    function useOnMob(mw) {
        const mid = mobUnderMouse(mw); if (!mid) return false;
        const m = mbwom.mobs[mid], id = selType(), w = W();
        if (villOn() && isGolem(m)) return golemUse(mid, m, id);         // 🛡 (mod Villagers) un lingote de hierro lo repara
        if (villOn() && villUse(mid, m, id)) return true;              // 🧑‍🌾 (mod Villagers) tradear / curar al aldeano zombie
        if (id === 'bk' && m.type === 'cow' && !(Number(m.babyTimer) > 0)) {          // 🥛 ordeñar
            if (w.gamemode != 1) { const it = selItem(); if (it[1] > 1) { it[1]--; const left = addToInventory('mbk', 1, 0, {}); if (left > 0) addDrop('mbk', w.worldX, w.worldY - 1, 1); } else inv()[selIndex()] = ['mbk', 1, 0, {}]; }
            sndAt('cow' + ((Math.random() * 4 | 0) + 1), m.x, m.y - 1);
            hud.dirty = true;
            return true;
        }
        if (id === 'bone' && m.type === 'wolf' && !m.tamed) {                         // 🐕 domesticar un lobo con huesos (1 de cada 3)
            reduceSelected(1);
            if ((3 * Math.random() | 0) === 0) { m.tamed = true; m.tamedBy = 'player'; m.target = null; m.aggressiveness = 0; hearts(m, 6); ach(11); if (mpFollow()) mpSend({ tipo: 'juego_domar', id: mid }); }
            else for (let i = 0; i < 4; i++) addPart({ x: m.x + (Math.random() - .5), y: -m.y + 1 + Math.random() * .5, vy: .02, life: 25, size: .1, col: '#777' });
            return true;
        }
        const a = D.mobs[m.type];
        if (a && a.breedItems && a.breedItems[id]) {
            if (mpFollow()) { if (!(Number(m.babyTimer) > 0) && !canBreed(m)) return false; mpSend({ tipo: 'juego_cria', id: mid, it: id }); hearts(m, 4); reduceSelected(1); return true; }
            if (feedMob(mid, id)) { reduceSelected(1); return true; }
        }
        return false;
    }

    // ---------------------------------------------------------------- 🛶 balsas y 🚃 vagonetas (aproximado)
    function vStore(kind, create) {
        const n = kind === 'cart' ? 'carts' : 'rafts';
        let o = mbwom[n];
        if (!o || typeof o !== 'object') { if (!create) return null; o = {}; mbwom[n] = o; mbwom.world[n + (mbwom.currentScene || 1)] = o; }
        return o;
    }
    function vPos(kind, d) { return kind === 'cart' ? { x: Number(d.x), y: Number(d.y) } : { x: Number(d[1]), y: Number(d[2]) }; }
    function vSet(kind, d, x, y) { if (kind === 'cart') { d.x = x; d.y = y; } else { d[1] = x; d[2] = y; } }
    function vehicleUnderMouse(mw) {
        let best = null;
        ['cart', 'raft'].forEach(function (kind) {
            const o = vStore(kind, false); if (!o) return;
            Object.keys(o).forEach(function (id) {
                const d = o[id]; if (!d || typeof d !== 'object') return;
                const p = vPos(kind, d), h = -p.y;
                if (Math.abs(mw.x - p.x) <= .75 && mw.y >= h - .1 && mw.y <= h + 1) best = { kind: kind, id: id, d: d };
            });
        });
        return best;
    }
    const isRail = (t) => typeof t === 'string' && t.slice(0, 4) === 'rail';
    function placeVehicle(id, bx, by) {
        const w = W();
        if (id === 'raft') {
            if (!isWet(fg(bx, by))) return false;
            let top = by; while (isWet(fg(bx, top + 1))) top++;
            const rid = 'raft' + (1e9 * Math.random() | 0);
            vStore('raft', true)[rid] = [rid, bx + .5, -(top + .85), 0, 0, null];
            reduceSelected(1);
            mount('raft', rid);
            return true;
        }
        if (id.slice(0, 4) === 'cart' && isRail(fg(bx, by))) {
            const cid = 'cart' + (1e9 * Math.random() | 0);
            const kind = { cart: '', cartchest: 'chest', cartoven: 'oven', cartTNT: 'TNT' }[id];
            vStore('cart', true)[cid] = { x: bx + .5, y: -by, onRail: 1, speedX: 0, speedY: 0, type: kind || '', id: cid, health: 3, tilt: 0, onActivator: false, riddenBy: null };
            reduceSelected(1);
            sndAt('stone', bx + .5, -by);
            return true;
        }
        return false;
    }
    function mount(kind, id) {
        const o = vStore(kind, false), d = o && o[id]; if (!d) return false;
        if (kind === 'cart' && d.type) return false;                       // (con cofre, horno o TNT no se puede subir)
        S.ride = { kind: kind, id: id, vs: 0 };
        W().riding = id;
        if (kind === 'cart') d.riddenBy = 'player'; else d[5] = 'player';
        return true;
    }
    function dismount() {
        const r = S.ride; S.ride = null;
        const w = W(); w.riding = '';
        if (!r) return;
        const o = vStore(r.kind, false), d = o && o[r.id];
        if (d) { if (r.kind === 'cart') d.riddenBy = null; else d[5] = null; const p = vPos(r.kind, d); w.worldX = p.x; w.worldY = p.y - 1; }
        w.xSpeed = 0; w.ySpeed = 0;
        if (S.p) S.p.wasFallingSpeed = 0;
    }
    function breakVehicle(v) {
        const o = vStore(v.kind, false); if (!o) return;
        const p = vPos(v.kind, v.d);
        if (S.ride && S.ride.id === v.id) dismount();
        delete o[v.id];
        if (W().gamemode != 1) {
            if (v.kind === 'raft') addDrop('raft', p.x, p.y - .5, 1);
            else addDrop(v.d.type ? 'cart' + v.d.type : 'cart', p.x, p.y - .5, 1);
        }
        sndAt('wood', p.x, p.y);
    }
    const vSolid = (x, y) => { const t = fg(x, y); return t !== 'air' && bd(t, 'walkThroughBlock') != 1 && bd(t, 'liquid') == null && !isRail(t); };
    function tickVehicles() {
        ['raft', 'cart'].forEach(function (kind) {
            const o = vStore(kind, false); if (!o) return;
            Object.keys(o).forEach(function (id) {
                const d = o[id]; if (!d || typeof d !== 'object') return;
                const p = vPos(kind, d);
                if (simFar(p.x)) return;
                const riding = !!(S.ride && S.ride.id === id);
                const inp = riding ? (key2('right') ? 1 : 0) - (key2('left') ? 1 : 0) : 0;
                let x = p.x, h = -p.y, vx = kind === 'cart' ? (Number(d.speedX) || 0) : (Number(d[4]) || 0), vs = kind === 'cart' ? (Number(d.speedY) || 0) : (Number(d[3]) || 0);
                const bx = Math.floor(x);
                if (kind === 'raft') {
                    const row = Math.floor(h - .3);
                    if (isWet(fg(bx, row)) || isWet(fg(bx, row + 1))) {
                        let top = row; while (isWet(fg(bx, top + 1)) && top < row + 20) top++;
                        h += ((top + .85) - h) * .2; vs = 0;
                        vx = vx * .96 + inp * .01; vx = Math.max(-.2, Math.min(.2, vx));
                    } else {
                        vs = Math.min(.6, vs + .02); h -= vs;
                        if (vSolid(bx, Math.floor(h))) { h = Math.floor(h) + 1; vs = 0; }
                        vx = vx * .6 + inp * .004;
                    }
                } else {
                    const ry = Math.floor(h + .05);
                    const t = fg(bx, ry);
                    if (isRail(t)) {
                        vs = 0; h = ry;
                        vx = vx * .996 + inp * .006;
                        if (t === 'railp') {
                            const sig = mbwom.hasSignal && mbwom.hasSignal[key(bx, ry)], on = Array.isArray(sig) ? Number(sig[0]) > 0 : !!sig;
                            if (on) { if (Math.abs(vx) < .02) vx = (vx >= 0 ? 1 : -1) * .05 * (inp || (vx >= 0 ? 1 : -1)); vx += (vx >= 0 ? 1 : -1) * .02; }
                            else vx *= .8;
                        }
                        if (t === 'raila' && riding && Math.abs(vx) > .01) { const sig = mbwom.hasSignal && mbwom.hasSignal[key(bx, ry)]; if (Array.isArray(sig) ? Number(sig[0]) > 0 : !!sig) dismount(); }
                        vx = Math.max(-.3, Math.min(.3, vx));
                        // siguiente cuadro: riel igual, un escalón arriba o uno abajo
                        const nx = x + vx, nbx = Math.floor(nx);
                        if (nbx !== bx) {
                            if (isRail(fg(nbx, ry))) { /* sigue */ }
                            else if (isRail(fg(nbx, ry + 1)) && !vSolid(bx, ry + 1)) h = ry + 1;
                            else if (isRail(fg(nbx, ry - 1))) h = ry - 1;
                            else if (vSolid(nbx, ry)) vx = -vx * .3;
                        }
                    } else {
                        vs = Math.min(.6, vs + .02); h -= vs;
                        if (vSolid(bx, Math.floor(h)) || isRail(fg(bx, Math.floor(h)))) { h = Math.floor(h) + (isRail(fg(bx, Math.floor(h))) ? 0 : 1); vs = 0; }
                        vx = vx * .85 + inp * .003;
                    }
                }
                // choque con un bloque sólido
                const nx = x + vx;
                if (vSolid(Math.floor(nx + (vx > 0 ? .5 : -.5)), Math.floor(h + .2)) && !(kind === 'cart' && isRail(fg(Math.floor(nx), Math.floor(h + .05))))) vx = 0;
                else x = nx;
                vSet(kind, d, x, -h);
                if (kind === 'cart') { d.speedX = vx; d.speedY = vs; d.onRail = isRail(fg(Math.floor(x), Math.floor(h + .05))) ? 1 : 0; }
                else { d[4] = vx; d[3] = vs; }
            });
        });
        // el que va subido se mueve con la balsa / vagoneta
        if (S.ride) {
            const o = vStore(S.ride.kind, false), d = o && o[S.ride.id];
            if (!d) { dismount(); return; }
            const w = W(), p = vPos(S.ride.kind, d);
            w.worldX = p.x; w.worldY = p.y - (S.ride.kind === 'cart' ? .35 : .25); w.xSpeed = 0; w.ySpeed = 0;
            if (S.p) { S.p.wasFallingSpeed = 0; S.p.falling = false; }
            if (key2('down')) dismount();                                      // (agacharse = bajarse)
        }
    }
    window.mbwPlay.life = { brewTick: function () { tickBrewing(); }, cropTick: function () { const t = S.tick; S.tick = DAY_TICKS * 3 + 7; tickCrops(); S.tick = t; }, fireTick: function () { const t = S.tick; S.tick = 29; tickFire(); S.tick = t; }, bob: function () { return S.bob; }, sleeping: function () { return !!S.sleep; }, fires: function () { return S.fires; }, shots: function () { return S.shots; }, fballs: function () { return S.fballs; }, drawing: function () { return S.draw; }, bonemeal: function (x, y) { return useBonemeal(x, y); }, saplingTick: function () { const t = S.tick, R = Math.random; S.tick = (45 / 25 * FPS) | 0; Math.random = function () { return 1 / 70 + 1e-6; }; try { tickSaplings(); } finally { Math.random = R; S.tick = t; } } };   // (lo usan las pruebas)
    // ⚒ se usó el yunque: suena, logro, y 12 % de que se gaste (3 golpes y se rompe)
    window.mbwPlay.anvilUsed = function (x, y) {
        sndAt('anvilsound', x + .5, -(y + .5));
        ach(40);
        if (fg(x, y) !== 'anvil' || W().gamemode == 1 || Math.random() >= .12) return '';
        const n = (Number(st(x, y)) || 1) + 1;
        if (n > 3) { setBlock(x, y, null); sndAt('anvilsound', x + .5, -(y + .5), { rate: .6 }); return 'broke'; }
        setBlock(x, y, 'anvil', n); return 'worn';
    };
    window.mbwPlay.onCrafted = function (id) { const M = { craft: 3, WoodenPickaxe: 4, StonePickaxe: 5, IronPickaxe: 6, oven: 7, th: 9, cake: 24, portalstone: 30 }; if (M[id] != null) ach(M[id]); };
    window.mbwPlay.ride = function () { return S.ride ? { kind: S.ride.kind, id: S.ride.id } : null; };
    window.mbwPlay.placeVehicle = placeVehicle;

    // ---------------------------------------------------------------- 🥛 tomar leche: quita los efectos y deja la cubeta
    function drinkMilk() {
        const w = W();
        w.effects = {};
        snd('drink' + ((Math.random() * 2 | 0) + 1));
        thirstAdd(THIRST_OF.mbk);                                         // 🥤 (mod Thirst)
        if (w.gamemode != 1) inv()[selIndex()] = ['bk', 1, 0, {}];
        hud.dirty = true;
    }

    // ---------------------------------------------------------------- todo lo de arriba, cada paso
    function tickLife() {
        tickTime();
        tickSleep();
        tickCrops();
        tickFire();
        tickBobber();
        tickVehicles();
    }
    // lo que se usa con clic derecho (una vez por clic). true = se usó
    function useItemLife(mw, bx, by) {
        const id = selType();
        if (id === 'fas') return useFlint(mw, bx, by);
        if (id === 'fr') return useRod(mw);
        if (id === 'eoe') return useEye(mw, bx, by);
        if (id === 'bl') return useBalloon(mw, bx, by);
        if (blockDist(bx, by) > REACH + 1) return false;
        if (/Hoe$/.test(id)) return useHoe(bx, by);
        if (id === 'bonem') { if (useBonemeal(bx, by)) { reduceSelected(1); return true; } return false; }
        if (id === 'raft' || id.slice(0, 4) === 'cart') return placeVehicle(id, bx, by);
        return false;
    }

    // ---------------------------------------------------------------- 🟢 OJO DE ENDER y el portal del End
    //  · en un marco del portal ("pf") vacío: el ojo se queda puesto (estado 2: el marco con el ojo verde).
    //    Cuando TODOS los marcos de la fila tienen ojo, el portal se abre (logro "Unlock the ender portal") y al pararse encima se va al End.
    //  · en otra parte (en el mundo normal): se avienta y vuela hacia el portal más cercano; luego cae (a veces se rompe).
    function pfRow(x, y) {                                            // los marcos seguidos de esa fila
        let a = x, b = x;
        while (fg(a - 1, y) === 'pf' && x - a < 30) a--;
        while (fg(b + 1, y) === 'pf' && b - x < 30) b++;
        const L = []; for (let i = a; i <= b; i++) L.push(i);
        return L;
    }
    // (una fila de 3 o más marcos: se abre cuando TODOS tienen ojo · 1 o 2 marcos sueltos con ojo, hechos en el editor: ya funcionan)
    function pfOpen(x, y) { if (fg(x, y) !== 'pf') return false; const L = pfRow(x, y); return L.every(function (i) { return Number(st(i, y)) === 2; }); }
    window.mbwPlay.pfOpen = pfOpen;
    function useEye(mw, bx, by) {
        const w = W();
        if (fg(bx, by) === 'pf' && blockDist(bx, by) <= REACH + 1) {
            if (Number(st(bx, by)) === 2) return false;
            setBlock(bx, by, 'pf', 2);
            if (w.gamemode != 1) reduceSelected(1);
            sndAt('Portal' + ((Math.random() * 5 | 0) + 1), bx + .5, -(by + .5));
            for (let i = 0; i < 8; i++) addPart({ x: bx + .5 + (Math.random() - .5) * .8, y: by + 1.1, vx: (Math.random() - .5) * .03, vy: .03, life: 20, size: .09, col: '#3fd27a', glow: true });
            if (pfRow(bx, by).length >= 3 && pfOpen(bx, by)) { ach(35); sndAt('portal', bx + .5, -(by + .5)); flashMsg('🟢 ' + tr('play_end_open', 'The End portal is open!')); }
            return true;
        }
        if ((mbwom.currentScene || 1) !== 1) return false;
        const t = nearestPf();
        const dir = t ? (t.x + .5 > w.worldX ? 1 : -1) : (Math.random() < .5 ? -1 : 1);
        S.eyes.push({ x: w.worldX, y: w.worldY - 1.6, dir: dir, age: 0, tx: t ? t.x + .5 : null });
        if (w.gamemode != 1) reduceSelected(1);
        snd('throwsfx');
        return true;
    }
    let pfCache = null;
    function nearestPf() {
        const w = W(), now = performance.now();
        if (!pfCache || now - pfCache.t > 15000) {
            const L = [];
            const sc = mbwom.scene || [];
            for (let x = 0; x < sc.length; x++) { const col = sc[x]; if (!col) continue; for (let y = 0; y < col.length; y++) if (col[y] === 'pf') { L.push({ x: x, y: y }); break; } }
            pfCache = { t: now, list: L };
        }
        let best = null, bd2 = Infinity;
        pfCache.list.forEach(function (q) { const d = Math.abs(q.x + .5 - w.worldX); if (d < bd2) { bd2 = d; best = q; } });
        return best;
    }
    function tickEyes() {
        for (let i = S.eyes.length - 1; i >= 0; i--) {
            const e = S.eyes[i];
            e.age++;
            if (e.age < 2.2 * FPS) {
                e.y -= .03 * (1 - e.age / (2.2 * FPS)) + .005;                // sube...
                const near = e.tx != null && Math.abs(e.tx - e.x) < 1.5;
                if (!near) e.x += e.dir * .09;                             // ...y vuela hacia el portal
                if (Math.random() < .6) addPart({ x: e.x + (Math.random() - .5) * .3, y: -e.y + (Math.random() - .5) * .3, vx: 0, vy: 0, life: 14, size: .07, col: '#a24fe0', glow: true });
            } else {                                                       // ...y cae: 4 de 5 veces se puede recoger
                S.eyes.splice(i, 1);
                if (Math.random() < .8) addDrop('eoe', e.x, e.y, 1, 0, {});
                else { sndAt('glass1', e.x, e.y); for (let k = 0; k < 10; k++) addPart({ x: e.x, y: -e.y, vx: (Math.random() - .5) * .08, vy: Math.random() * .06, life: 18, size: .07, col: '#3fd27a' }); }
            }
        }
    }
    function drawEyes(c2) {
        S.eyes.forEach(function (e) { const p = toScreen(e.x, e.y), s2 = tileSize * .55; try { c2.drawImage(iconFor('eoe', {}), p.x - s2 / 2, p.y - s2 / 2, s2, s2); } catch (er) { /* nada */ } });
    }

    // ---------------------------------------------------------------- 🎈 GLOBOS (Game: world.balloons)
    //  · en la mano: flota arriba del Player.
    //  · clic derecho en una cerca: se amarra ahí · en un mob: lo amarra y lo va levantando · en otra parte: se suelta y se va volando.
    //  · clic derecho en el hilo de un globo: lo vuelves a agarrar · clic izquierdo en el globo: ¡pop!
    const BAL_COLORS = { red: '#e33b3b', orange: '#f08a24', yellow: '#f5d327', lime: '#7fd13b', green: '#3c9a3c', lightblue: '#6cc3f0', cyan: '#2fb5b5', blue: '#3a5be0', purple: '#9b4fd8', magenta: '#d64fc2', pink: '#f5a2c4', white: '#f2f2f2', lightgray: '#bdbdbd', gray: '#6e6e6e', black: '#2a2a2a', brown: '#8b5a2b' };
    const balColor = (t) => BAL_COLORS[String(t || 'red').toLowerCase()] || BAL_COLORS.red;
    const FENCE = { fnc: 1, nfnc: 1, fncg: 1, nfncg: 1 };
    function bStore(create) {
        let o = mbwom.balloons;
        if (!o || typeof o !== 'object' || Array.isArray(o)) { if (!create) return null; o = {}; mbwom.balloons = o; mbwom.world['balloons' + (mbwom.currentScene || 1)] = o; }
        return o;
    }
    function balAnchor(b) {                                           // a dónde va amarrado el hilo (null = suelto)
        const a = b.attached; if (!a) return null;
        if (a.type === 'block') { if (!FENCE[fg(a.x, a.y)]) { b.attached = null; return null; } return { x: a.x + .5, y: -a.y - .9 }; }
        if (a.type === 'mob') { const m = mbwom.mobs[a.id]; if (!m || m.dead > 0) { b.attached = null; return null; } const mb = mobBounds(a.id); return mb ? { x: (mb.l + mb.r) / 2, y: mb.t + .1 } : null; }
        return null;
    }
    function useBalloon(mw, bx, by) {
        const w = W(), it = selItem(), ex = (it && it[3]) || {};
        const life = Math.max(1, (bd('bl', 'life') || 10) - (Number(it[2]) || 0));
        const b = { x: w.worldX + .3, y: w.worldY - 3.3, sx: w.worldX + .3, sy: w.worldY - 1, type: ex.type || 'red', life: life, attached: null, vx: 0, vy: 0, age: 0 };
        const hit = typeof window.findMobAt === 'function' ? window.findMobAt(mw.x, mw.y) : null;
        const mid = hit && mbwom.mobs[hit.key] && !(mbwom.mobs[hit.key].dead > 0) && Math.hypot(hit.mob.x - w.worldX, hit.mob.y - w.worldY) <= REACH + 1 ? hit.key : null;
        if (FENCE[fg(bx, by)] && blockDist(bx, by) <= REACH + 1) b.attached = { type: 'block', x: bx, y: by };
        else if (mid && mbwom.mobs[mid] && mbwom.mobs[mid].type !== 'enderdragon') b.attached = { type: 'mob', id: mid };
        const st0 = bStore(true);
        let n = 1, id; do id = 'balloon' + (n++); while (st0[id]);
        st0[id] = b;
        inv()[selIndex()] = empty(); hud.dirty = true;
        snd('throwsfx');
        return true;
    }
    function balloonAt(gx, gy, part) {                                // part: 'body' (el globo) o 'string' (la punta del hilo)
        const o = bStore(false); if (!o) return null;
        for (const k in o) {
            const b = o[k]; if (!b) continue;
            if (part === 'body' ? Math.hypot(b.x - gx, b.y + .1 - gy) < .65 : Math.abs(b.sx - gx) < 1 && Math.abs(b.sy - gy) < 1) return k;
        }
        return null;
    }
    function grabBalloon(k) {
        const o = bStore(false), b = o && o[k]; if (!b) return false;
        const ex = { type: b.type || 'red' };
        if (addToInventory('bl', 1, Math.max(0, (bd('bl', 'life') || 10) - (b.life || 10)), ex) > 0) return false;
        delete o[k]; pickSnd();
        return true;
    }
    function popBalloon(k) {
        const o = bStore(false), b = o && o[k]; if (!b) return false;
        delete o[k];
        sndAt('pop', b.x, b.y);
        for (let i = 0; i < 10; i++) addPart({ x: b.x + (Math.random() - .5) * .5, y: -b.y + (Math.random() - .5) * .5, vx: (Math.random() - .5) * .1, vy: (Math.random() - .5) * .1, life: 14, size: .09, col: balColor(b.type) });
        return true;
    }
    function tickBalloons() {
        const o = bStore(false); if (!o) return;
        const lift = {};
        for (const k in o) {
            const b = o[k]; if (!b || typeof b !== 'object') { delete o[k]; continue; }
            b.x = Number(b.x) || 0; b.y = Number(b.y) || 0; b.age = (b.age || 0) + 1;
            const an = balAnchor(b);
            if (an) {
                // amarrado: el globo se queda flotando 2.5 arriba de donde está amarrado (meciéndose)
                const tx = an.x + Math.sin((S.tick + k.length * 40) / 40) * .25, ty = an.y - 2.5;
                b.vx = (b.vx || 0) * .9 + (tx - b.x) * .02; b.vy = (b.vy || 0) * .9 + (ty - b.y) * .02;
                b.sx = an.x; b.sy = an.y;
                if (b.attached.type === 'mob') lift[b.attached.id] = (lift[b.attached.id] || 0) + 1;
            } else {
                // suelto: sube y se va (a los 40 s, o muy arriba, desaparece)
                b.vy = (b.vy || 0) * .98 - .002; b.vx = (b.vx || 0) * .98 + Math.sin(b.age / 50) * .0008;
                b.sx = b.x; b.sy = b.y + 2.4;
                if (b.age > 40 * FPS || b.y < -300) { delete o[k]; continue; }
            }
            b.x += b.vx; b.y += b.vy;
        }
        // 🐔 los mobs con globos suben (más globos, más rápido)
        if (!mpFollow()) Object.keys(lift).forEach(function (id) { const m = mbwom.mobs[id]; if (!m) return; const sp = migSpeed(Math.min(4, 1.2 * lift[id])); m.speedY = Math.max(Number(m.speedY) || 0, sp); m.y -= m.falling ? sp / 2 / 30 : .3; m.falling = true; });
    }
    function drawBalloons(c2) {
        const o = bStore(false), w = W();
        const one = function (x, y, sx, sy, col) {
            const p = toScreen(x, y), q = toScreen(sx, sy), r = tileSize * .5;
            c2.save();
            c2.strokeStyle = 'rgba(240,240,240,.85)'; c2.lineWidth = Math.max(1, tileSize / 24);
            c2.beginPath(); c2.moveTo(p.x, p.y + r * 1.1); c2.quadraticCurveTo((p.x + q.x) / 2 + r * .3, (p.y + q.y) / 2, q.x, q.y); c2.stroke();
            c2.fillStyle = col; c2.beginPath(); c2.ellipse(p.x, p.y, r * .85, r, 0, 0, Math.PI * 2); c2.fill();
            c2.beginPath(); c2.moveTo(p.x - r * .18, p.y + r * 1.12); c2.lineTo(p.x + r * .18, p.y + r * 1.12); c2.lineTo(p.x, p.y + r * .9); c2.fill();
            c2.fillStyle = 'rgba(255,255,255,.45)'; c2.beginPath(); c2.ellipse(p.x - r * .3, p.y - r * .35, r * .18, r * .28, -.5, 0, Math.PI * 2); c2.fill();
            c2.restore();
        };
        if (o) for (const k in o) { const b = o[k]; if (b) one(b.x, b.y, b.sx, b.sy, balColor(b.type)); }
        // el que tengo en la mano
        if (selType() === 'bl' && !(w.dead > 0)) { const it = selItem(), hx = w.worldX + (S.p && S.p.xScale < 0 ? -.35 : .35); one(hx + Math.sin(S.tick / 35) * .15, w.worldY - 3.4, hx, w.worldY - 1.1, balColor(it && it[3] && it[3].type)); }
    }

    // ---------------------------------------------------------------- ⛄ GÓLEM DE NIEVE: calabaza (o calabaza con luz) arriba de 2 bloques de nieve
    function golemCheck(x, y) {
        const t = fg(x, y);
        if ((t !== 'pk' && t !== 'jl') || fg(x, y - 1) !== 'snowblock' || fg(x, y - 2) !== 'snowblock') return false;
        [0, 1, 2].forEach(function (k) { setBlock(x, y - k, null); });
        const id = spawnMob('snowgolem', x + .5, -(y - 2));
        for (let i = 0; i < 16; i++) addPart({ x: x + .5 + (Math.random() - .5), y: y - 1 + (Math.random() - .5) * 2.4, vx: (Math.random() - .5) * .06, vy: Math.random() * .05, life: 22, size: .1, col: '#ffffff' });
        sndAt('snow1', x + .5, -(y - 1));
        return !!id;
    }

    // ================================================================== 🛡 IRON GOLEM (mod Villagers)
    //  Como el gólem de hierro de Minecraft (skin 20651, el doble de grande):
    //  · 🏗 Se arma con una T de 4 bloques de hierro y una calabaza (o calabaza con luz) arriba (la calabaza es lo último que pones).
    //    Uno hecho por un jugador NUNCA ataca a los jugadores.
    //  · 🏘 Las aldeas lo tienen solas: donde hay 3 o más aldeanos juntos y ningún gólem cerca, aparece uno (cada tanto).
    //  · ⚔ Ataca a los mobs hostiles que andan cerca (zombis, esqueletos, arañas, slimes... nunca a los creepers): 7 a 21 de daño
    //    y los avienta hacia arriba. Al jugador que le pega a él o a un aldeano lo persigue un rato (si es de la aldea).
    //  · 🌹 A veces le ofrece una amapola a un aldeano. Camina despacio, no lo empujan, no le hace nada caer ni el agua.
    //  · 🔧 Con 100 de vida; se le ven grietas cuando está lastimado. Clic derecho con un lingote de hierro: +25 de vida.
    //  · Al morir suelta de 3 a 5 lingotes de hierro y hasta 2 amapolas. Nunca desaparece solo.
    //  Datos: el mob { type: 'spawnskin', skin: '20651', mbweGolem: { pc: 1 si lo hizo un jugador, hx: dónde vive } }
    const GOLEM_SKIN = '20651', GOLEM_HP = 100;
    const isGolem = (m) => !!(m && m.type === 'spawnskin' && m.mbweGolem && typeof m.mbweGolem === 'object');
    const GOLEM_PREY = { zombie: 1, skeleton: 1, spider: 1, slime: 1, magmacube: 1, blaze: 1, nethereye: 1 };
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
                const q = mbwom.mobs[k]; if (!q || q.dead > 0 || !(GOLEM_PREY[q.type] || isZVill(q))) continue;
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
            if (k > 0) { S.hitBy = { m: 'spawnskin', t: Date.now(), nm: tr('mob_irongolem', 'Iron Golem') }; ouch(1, Math.round(base * k), 'attack'); w.ySpeed = migSpeed(12); }
        } else if (isRemoteId(tg)) hitRemote(tg, Math.round(base), 'attack', tr('mob_irongolem', 'Iron Golem'));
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
    function golemNet(d) {                                               // 🎮 (anfitrión) un invitado lo reparó
        if (!d || d.op !== 'fix' || mpFollow()) return;
        const m = mbwom.mobs[d.id]; if (isGolem(m)) m.health = Math.min(GOLEM_HP, (Number(m.health) || 0) + 25);
    }
    function golemLoot(m) {
        const n = 3 + (Math.random() * 3 | 0), p = Math.random() * 3 | 0;
        for (let i = 0; i < n; i++) addDrop('ii', m.x + (Math.random() - .5), m.y - 1, 1, 0, {});
        for (let i = 0; i < p; i++) addDrop('fw2', m.x + (Math.random() - .5), m.y - 1, 1, 0, {});
    }
    // 🖌 jugando: animado (camina, levanta los brazos al pegar), el doble de grande y con grietas cuando está lastimado
    function drawGolems(c2) {
        const frank = window.mbwPlay && window.mbwPlay.frank;
        const ts = tileSize, pw = ts * 16 / 11 * 2, ph = ts * 4;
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
    const witherOn = () => modOn('wither');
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

    // ================================================================== 🧩 MODS (4.1 - Mods Update)
    //  El anfitrión del mapa / servidor (o tú, si juegas solo) instala o quita mods en Pausa > Server settings > Mods (o Pausa > Mods).
    //  Se guardan en el mundo (mbweMods: { id: true }) y en multijugador valen para todos los jugadores.
    const MODS = [
        { id: 'treecap', icon: ['IronAxe'], name: ['mod_treecap', 'Tree Capitator'], desc: ['mod_treecap_d', 'Break one log and the whole trunk of the tree falls by itself, from the bottom up.'] },
        { id: 'privchest', icon: ['chest'], name: ['mod_privchest', 'Privated Chest'], desc: ['mod_privchest_d', 'Protect chests, furnaces, crafting tables and more with a sign: only you can open them.'] },
        { id: 'myzone', icon: ['b'], name: ['mod_myzone', 'My Zone'], desc: ['mod_myzone_d', 'A shop to buy protection blocks with XP levels (5x5, 10x10, 20x20). Nobody else can break or place blocks in your zone.'] },
        { id: 'orange', icon: ['or'], name: ['mod_orange', 'Annoying Orangen\'t'], desc: ['mod_orange_d', 'Your health and hunger bars show exactly how much the food in your hand restores. Golden apples work like in Minecraft, and you can craft the Enchanted Golden Apple (8 gold blocks + 1 apple).'] },
        { id: 'swim', icon: ['fi'], name: ['mod_swim', 'Let\'s Swimm'], desc: ['mod_swim_d', 'Swim lying face down and faster in the water. Your air runs out twice as fast.'] },
        { id: 'morefuel', icon: ['cl'], name: ['mod_morefuel', 'More Fuel'], desc: ['mod_morefuel_d', 'Everything made only of wood, sticks or bamboo burns in the furnace.'] },
        { id: 'dmgnum', icon: ['IronSword'], name: ['mod_dmgnum', 'Damage Numbers'], desc: ['mod_dmgnum_d', 'Every hit shows a floating number with the damage it did, over mobs and players.'] },
        { id: 'dblchest', icon: ['chest'], name: ['mod_dblchest', 'Double Chests'], desc: ['mod_dblchest_d', 'Two chests side by side become one large chest with 54 slots.'] },
        { id: 'thirst', icon: ['potion', { type: 'water' }], name: ['mod_thirst', 'Thirst'], desc: ['mod_thirst_d', 'A thirst bar: drink water bottles, juices, milk or soup, or click water with an empty hand. If it runs out you get hurt.'] },
        { id: 'replant', icon: ['seed'], name: ['mod_replant', 'Replant'], desc: ['mod_replant_d', 'When you harvest a ripe crop, a second later one of the seeds it dropped plants itself again.'] },
        { id: 'orescan', icon: ['compass'], name: ['mod_orescan', 'Ore Scanner'], desc: ['mod_orescan_d', 'Choose the ore you are looking for and the ones near you glow, even through walls and in the dark.'] },
        { id: 'buildthis', icon: ['craft'], name: ['mod_buildthis', 'Build This'], desc: ['mod_buildthis_d', 'Choose a structure in the Structures Browser and place it as a gray ghost blueprint. Stand inside it and right-click with the materials to build it block by block.'] },
        { id: 'healthbars', icon: ['potion', { type: 'healing' }], name: ['mod_healthbars', 'Health Bars'], desc: ['mod_healthbars_d', 'Point at a mob or a player to see their health (and a player\'s hunger). The ones you hit show it for 3 seconds. Without this mod, no bars are shown.'] },
        { id: 'npcs', icon: ['DiamondSword'], name: ['mod_npcs', 'NPCs'], desc: ['mod_npcs_d', 'Fake players that make the server feel alive: random names, skins, armor and items. They show up near online players, walk around, pick up items and come back after dying. They eat, chop, mine, use chests and furnaces, and earn achievements. Only the host can open their inventory.'] },
        { id: 'doublejump', icon: ['feather'], name: ['mod_doublejump', 'Double Jump'], desc: ['mod_doublejump_d', 'Jump again in the air: press jump a second time while you are jumping or falling. One extra jump each time before you land.'] },
        { id: 'shop', icon: ['gi'], name: ['mod_shop', 'Shop'], desc: ['mod_shop_d', 'Players put items from their inventory on sale and the price is another item: a trade! What buyers pay waits for the seller to collect it.'] },
        { id: 'villagers', icon: ['topaz'], name: ['mod_villagers', 'Villagers'], desc: ['mod_villagers_d', 'Villagers that get a job from a nearby job block and trade with you for topaz. They level up, have babies if there are beds, and zombies can infect them. Iron Golems protect the villages (or build one: 4 iron blocks in a T and a pumpkin).'] },
        { id: 'wither', icon: ['ssd'], name: ['mod_wither', 'Wither'], desc: ['mod_wither_d', 'The Wither boss from Minecraft. Build a T of 4 soul sand and put 3 mob heads on top: it charges up, explodes and flies after everything that is not undead, shooting wither skulls. Below half health it gets armor (arrows bounce off). Drops an Ender Gem and lots of experience.'] }
    ];
    const MOD_IDS = {}; MODS.forEach(function (m) { MOD_IDS[m.id] = 1; });
    function cleanMods(m) { const o = {}; if (m && typeof m === 'object') Object.keys(m).forEach(function (k) { if (MOD_IDS[k] && m[k]) o[k] = true; }); return o; }
    function modTable() {
        const w = W(); if (!w) return {};
        if (!w.mbweMods || typeof w.mbweMods !== 'object') {
            w.mbweMods = {};
            // (mundos de antes: si ya había cofres protegidos, el mod de cofres privados queda instalado)
            const L = w.mbweLocks; if (L && typeof L === 'object' && Object.keys(L).length) w.mbweMods.privchest = true;
        }
        return w.mbweMods;
    }
    function modOn(id) { return !!modTable()[id]; }
    function modBoss() { return !S.mp || roomHost() || isAdminMe(); }       // (👑 solo el anfitrión del mapa / servidor)
    function modsChanged() {
        hud.dirty = true;
        if (!modOn('privchest')) { lockBtnHide(); lockPopClose(); }
        if (!modOn('myzone')) zoneShopClose();
        if (!modOn('swim')) S.swimming = false;
        if (!modOn('orescan')) { S.scan = null; S.scanHits = null; scanPickClose(); }
        if (!modOn('replant')) S.replant = null;
        if (!modOn('villagers')) vWinClose();
        if (!modOn('shop') && S.shop) shopClose();
        if (!modOn('buildthis')) { bpPlaceCancel(); if (bpBrowsing() && typeof window.closeModal === 'function') window.closeModal('structures-modal'); }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    function setMod(id, on) {
        if (!MOD_IDS[id] || !modBoss()) return false;
        const T = modTable();
        if (on) T[id] = true; else delete T[id];
        if (S.mp) mpSend({ tipo: 'juego_mods', m: cleanMods(T) });
        modsChanged();
        const m = MODS.filter(function (q) { return q.id === id; })[0];
        if (m && S.mp) mpSend({ tipo: 'juego_sys', autor: myNameNet(), k: 'say', t: (on ? '🧩 ' + tr('mod_installed_msg', 'Mod installed: {name}') : '🧩 ' + tr('mod_removed_msg', 'Mod uninstalled: {name}')).replace('{name}', tr(m.name[0], m.name[1])) });
        return true;
    }

    // ------------------------------------------------------------------ 🪓 Tree Capitator
    //  Al romper un tronco, los troncos del mismo árbol que están arriba (y a los lados, en ramas) se rompen solos, de abajo hacia arriba.
    function treecapStart(x, y, t) {
        if (!modOn('treecap') || !LOGS[t]) return;
        const seen = {}, out = [], q = [[x, y]];
        seen[x + ',' + y] = 1;
        while (q.length && out.length < 160) {
            const p = q.shift();
            for (let dy = 0; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                const nx = p[0] + dx, ny = p[1] + dy, k = nx + ',' + ny;
                if (seen[k] || Math.abs(nx - x) > 6) continue;
                seen[k] = 1;
                if (fg(nx, ny) === t) { out.push([nx, ny]); q.push([nx, ny]); }
            }
        }
        if (!out.length) return;
        out.sort(function (a, b) { return a[1] - b[1] || Math.abs(a[0] - x) - Math.abs(b[0] - x); });
        S.treecap = { list: out, t: t, next: 0 };
    }
    function tickTreecap() {
        const T = S.treecap; if (!T) return;
        if (!modOn('treecap') || W().dead > 0) { S.treecap = null; return; }
        if (S.tick < T.next) return;
        T.next = S.tick + Math.max(1, Math.round(FPS / 12));         // (unos 12 troncos por segundo)
        while (T.list.length) {
            const p = T.list.shift();
            if (fg(p[0], p[1]) !== T.t || zoneBlocks(p[0], p[1])) continue;
            mineBlock(p[0], p[1]);
            break;
        }
        if (!T.list.length) S.treecap = null;
    }

    // ------------------------------------------------------------------ 🔥 More Fuel
    //  Lo que se craftea SOLO con madera, tablas, palos o bambú (o con otras cosas así) sirve de combustible.
    let MOREFUEL = null;
    function moreFuelTable() {
        if (MOREFUEL) return MOREFUEL;
        const R = Array.isArray(window.MB_RECIPES) ? window.MB_RECIPES : [];
        const val = {}, BASE = { wd: 10, wd1: 10, wp: 10, st: 5, bb: 5, bbb: 20 };
        Object.keys(BASE).forEach(function (k) { val[k] = Number(bd(k, 'fuel')) || BASE[k]; });
        for (let pass = 0, changed = true; changed && pass < 12; pass++) {
            changed = false;
            R.forEach(function (r) {
                if (!r || !Array.isArray(r.o) || !Array.isArray(r.i) || !r.i.length) return;
                if (['relative', 'absolute', 'contains', 'large box'].indexOf(r.t) < 0) return;
                const o = String(r.o[0]); if (val[o] != null) return;
                let sum = 0;
                for (let i = 0; i < r.i.length; i++) {
                    const e = r.i[i]; const a = val[e.ty] != null ? e.ty : (e.ty2 && val[e.ty2] != null ? e.ty2 : null);
                    if (!a) return;
                    sum += val[a];
                }
                val[o] = Math.max(5, Math.min(30, Math.round(sum / Math.max(1, Number(r.o[1]) || 1))));
                changed = true;
            });
        }
        MOREFUEL = val;
        return val;
    }
    function fuelOf(id) {
        id = String(id || '');
        const f = Number(bd(id, 'fuel')) || 0; if (f) return f;
        if (!modOn('morefuel')) return 0;
        return moreFuelTable()[id] || 0;
    }

    // ------------------------------------------------------------------ 🍊 Annoying Orangen't: cuánto llena la comida que traes en la mano
    function foodPreview() {
        if (!modOn('orange')) return null;
        if (goldenFx(selItem())) return { f: 4, h: 0 };                 // (🍎 manzanas doradas como Minecraft: 4 de hambre)
        const fd = bd(selType(), 'food'); if (!fd) return null;
        return { f: (Number(fd.hunger) || 0) / 50, h: Number(fd.health) || 0 };
    }
    // 🍎✨ (mod Annoying Orangen't) las manzanas doradas como en Minecraft:
    //   · Golden Apple: 4 de hambre, Regeneración II 5 s y Absorción I 2 min (2 corazones dorados de más).
    //   · Enchanted Golden Apple (8 bloques de oro + 1 manzana, brilla): Regeneración II 20 s, Absorción IV 2 min (8 corazones
    //     dorados), Resistencia I 5 min (−20 % de daño) y Resistencia al fuego 5 min.
    //   Es una golden apple con extras.type = "enchanted" (así en Mine Blocks sigue siendo una manzana dorada normal).
    const isEgap = (it) => !!(it && it[0] === 'gap' && it[3] && it[3].type === 'enchanted');
    window.mbwIsEgap = function (id, ex) { return id === 'gap' && !!ex && typeof ex === 'object' && ex.type === 'enchanted'; };
    function goldenFx(it) {
        if (!modOn('orange') || !it || it[0] !== 'gap') return null;
        return isEgap(it) ? { food: 200, fx: [['regeneration', 20, 2], ['absorption', 120, 4], ['resistance', 300, 1], ['fireresistance', 300, 1]] }
            : { food: 200, fx: [['regeneration', 5, 2], ['absorption', 120, 1]] };
    }
    // (la receta: solo con el mod puesto — scripts/play-craft.js se salta las recetas de mods apagados)
    (function () {
        const R = window.MB_RECIPES; if (!Array.isArray(R) || R.some(function (r) { return r && r.mbweId === 'egap'; })) return;
        const i = []; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) i.push({ x: x, y: y, ty: x === 1 && y === 1 ? 'ap' : 'gb' });
        R.push({ t: 'absolute', o: ['gap', 1, 0, { type: 'enchanted' }], i: i, mod: 'orange', mbweId: 'egap' });
    })();

    // ------------------------------------------------------------------ 🛡 My Zone
    //  Tienda (botón 🛡 arriba a la derecha): bloques de protección de 5x5, 10x10 y 20x20 por 1, 2 y 3 niveles de experiencia.
    //  Son la Barrera del juego ("b") con { zone: tamaño } y su nombre. Al ponerla NO se pone un bloque: queda en una capa aparte
    //  (mbweZones: "dimensión|x|y" → { u: dueño, n: nombre, r: tamaño }) que solo se ve con uno de esos bloques en la mano.
    //  Dentro de la zona, los demás no pueden romper ni poner bloques. Para quitarla: con el bloque en la mano, pícale al centro.
    const ZONE_COST = { 5: 1, 10: 2, 20: 3 };
    const zoneKey = (x, y, s) => (s || mbwom.currentScene || 1) + '|' + x + '|' + y;
    function zoneTable() { const w = W(); if (!w.mbweZones || typeof w.mbweZones !== 'object') w.mbweZones = {}; return w.mbweZones; }
    function zoneRect(x, y, r) { const h = Math.floor(r / 2); return { x0: x - h, x1: x - h + r - 1, y0: y - h, y1: y - h + r - 1 }; }
    function zonesHere() {
        const Z = W() && W().mbweZones; if (!Z) return [];
        const sc = String(mbwom.currentScene || 1) + '|', out = [];
        for (const k in Z) {
            if (k.indexOf(sc) !== 0 || !Z[k]) continue;
            const p = k.split('|'), x = Number(p[1]), y = Number(p[2]), r = Number(Z[k].r) || 5;
            out.push({ k: k, x: x, y: y, v: Z[k], rc: zoneRect(x, y, r) });
        }
        return out;
    }
    function zoneMine(v) { return !!v && (v.u === lockMeUid() || (isAdminUid(v.u) && isAdminMe())); }
    function zoneBlocks(x, y) {                                       // (la zona de OTRO que no me deja tocar ese bloque)
        if (!modOn('myzone') || (S.mp && (roomHost() || isAdminMe()))) return null;
        const L = zonesHere();
        for (let i = 0; i < L.length; i++) { const z = L[i], rc = z.rc; if (x >= rc.x0 && x <= rc.x1 && y >= rc.y0 && y <= rc.y1 && !zoneMine(z.v)) return z.v; }
        return null;
    }
    function zoneDeny(x, y) {
        const v = zoneBlocks(x, y); if (!v) return false;
        if (!S.zoneWarnAt || S.tick - S.zoneWarnAt > FPS * 1.5) { S.zoneWarnAt = S.tick; flashMsg('🛡 ' + tr('zone_denied', 'This area is protected by {name}.').replace('{name}', String(v.n || 'Player'))); snd('click'); }
        return true;
    }
    function zoneItemSize(it) { return (it && !isEmpty(it) && it[0] === 'b' && it[3] && ZONE_COST[Number(it[3].zone)]) ? Number(it[3].zone) : 0; }
    function zoneItem(r) { return ['b', 1, 0, { zone: r, nameChange: tr('zone_item', 'My Zone {n}x{n}').replace(/\{n\}/g, r) }]; }
    function heldZone() { return modOn('myzone') ? zoneItemSize(selItem()) : 0; }
    function zoneSet(k, v, net) {
        const Z = zoneTable();
        if (v) Z[k] = { u: String(v.u || ''), n: String(v.n || 'Player').slice(0, 24), r: Number(v.r) || 5 }; else delete Z[k];
        if (net !== false && S.mp) { const p = k.split('|'); mpSend({ tipo: 'juego_zona', s: Number(p[0]), x: Number(p[1]), y: Number(p[2]), v: v ? Z[k] : null }); }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    function placeZone(bx, by, r) {
        const w = W();
        if (blockDist(bx, by) > REACH) return false;
        const k = zoneKey(bx, by), Z = zoneTable();
        if (Z[k]) return false;
        const nr = zoneRect(bx, by, r);
        const clash = zonesHere().filter(function (z) { return !zoneMine(z.v) && !(z.rc.x1 < nr.x0 || z.rc.x0 > nr.x1 || z.rc.y1 < nr.y0 || z.rc.y0 > nr.y1); })[0];
        if (clash && !(S.mp && (roomHost() || isAdminMe()))) { flashMsg('🛡 ' + tr('zone_clash', 'It overlaps the zone of {name}.').replace('{name}', String(clash.v.n || 'Player'))); snd('click'); return false; }
        zoneSet(k, { u: lockMeUid(), n: myNameNet(), r: r });
        S.zoneAt = S.tick;                                              // (no cuenta como "poner un bloque")
        if (w.gamemode != 1) reduceSelected(1);
        flashMsg('🛡 ' + tr('zone_placed', 'Your {n}x{n} zone is ready: only you can build here.').replace(/\{n\}/g, r));
        snd('click'); hud.dirty = true;
        return true;
    }
    function removeZoneAt(bx, by) {                                   // (con un bloque de zona en la mano, picándole al centro)
        const k = zoneKey(bx, by), v = zoneTable()[k];
        if (!v) return false;
        if (!zoneMine(v) && !(S.mp && (roomHost() || isAdminMe()))) {
            if (!S.zoneWarnAt || S.tick - S.zoneWarnAt > FPS * 1.5) { S.zoneWarnAt = S.tick; flashMsg('🛡 ' + tr('zone_not_yours', 'This zone belongs to {name}.').replace('{name}', String(v.n || 'Player'))); }
            return true;
        }
        zoneSet(k, null);
        if (W().gamemode != 1) { const it = zoneItem(Number(v.r) || 5); const left = addToInventory(it[0], 1, 0, it[3]); if (left > 0) addDrop(it[0], bx + .5, -(by + .5), left, 0, it[3]); }
        flashMsg('🛡 ' + tr('zone_removed', 'Zone removed. The block is back in your inventory.'));
        snd('click'); hud.dirty = true;
        return true;
    }
    function drawZones(c2) {
        const r0 = heldZone(); if (!r0) return;
        const ts = tileSize, fs = Math.max(9, Math.round(ts * .34));
        c2.save();
        zonesHere().forEach(function (z) {
            const mine = zoneMine(z.v), rc = z.rc;
            const a = toScreen(rc.x0, -(rc.y1 + 1)), wpx = (rc.x1 - rc.x0 + 1) * ts, hpx = (rc.y1 - rc.y0 + 1) * ts;
            if (a.x > canvas.width || a.y > canvas.height || a.x + wpx < 0 || a.y + hpx < 0) return;
            c2.fillStyle = mine ? 'rgba(90,210,120,.16)' : 'rgba(235,70,60,.16)'; c2.fillRect(a.x, a.y, wpx, hpx);
            c2.strokeStyle = mine ? 'rgba(110,240,140,.9)' : 'rgba(255,90,80,.9)'; c2.lineWidth = Math.max(2, ts * .08); c2.strokeRect(a.x + 1, a.y + 1, wpx - 2, hpx - 2);
            const c = toScreen(z.x, -(z.y + 1)); c2.imageSmoothingEnabled = false; c2.drawImage(iconFor('b', {}), c.x, c.y, ts, ts);
            c2.font = 'bold ' + fs + 'px Pixeltype, monospace'; c2.textAlign = 'center'; c2.textBaseline = 'bottom';
            const label = String(z.v.n || 'Player') + ' · ' + (Number(z.v.r) || 5) + 'x' + (Number(z.v.r) || 5);
            const tw = c2.measureText(label).width;
            c2.fillStyle = 'rgba(0,0,0,.55)'; c2.fillRect(c.x + ts / 2 - tw / 2 - 4, c.y - fs - 6, tw + 8, fs + 4);
            c2.fillStyle = '#fff'; c2.fillText(label, c.x + ts / 2, c.y - 3);
        });
        // dónde quedaría la nueva zona (donde apuntas)
        if (S.mouse.inside) {
            const mw = mouseWorld(), bx = Math.floor(mw.x), by = Math.floor(mw.y), rc = zoneRect(bx, by, r0);
            const a = toScreen(rc.x0, -(rc.y1 + 1));
            c2.setLineDash([ts * .25, ts * .2]); c2.strokeStyle = blockDist(bx, by) <= REACH ? 'rgba(255,230,90,.95)' : 'rgba(200,200,200,.6)'; c2.lineWidth = Math.max(2, ts * .07);
            c2.strokeRect(a.x + 1, a.y + 1, r0 * ts - 2, r0 * ts - 2); c2.setLineDash([]);
        }
        c2.textAlign = 'start'; c2.textBaseline = 'alphabetic';
        c2.restore();
    }
    // la tienda
    function zoneShopOpen() {
        if (!S.playing || !modOn('myzone')) return false;
        closeModals();
        S.zshop = true;
        let el = document.getElementById('play-zone-shop');
        if (!el) {
            el = document.createElement('div'); el.id = 'play-zone-shop'; el.className = 'pe-overlay pz-overlay';
            el.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (e.target === el) zoneShopClose(); });
            el.addEventListener('click', function (e) { e.stopPropagation(); });
            document.body.appendChild(el);
        }
        el.style.display = 'flex';
        zoneShopDraw();
        return true;
    }
    function zoneShopClose() { S.zshop = false; const el = document.getElementById('play-zone-shop'); if (el) el.style.display = 'none'; hud.dirty = true; }
    function zoneShopDraw() {
        const el = document.getElementById('play-zone-shop'); if (!el || !S.zshop) return;
        const w = W(), lv = Math.floor((Number(w.experience) || 0) / 100), crea = w.gamemode == 1;
        const mk = function (tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
        el.textContent = '';
        const box = mk('div', 'pe-box pz-box'); el.appendChild(box);
        const head = mk('div', 'pe-head'); head.appendChild(mk('span', 'pe-title', '🛡 ' + tr('zone_shop', 'My Zone · Shop')));
        const x = mk('button', 'pe-x', '✕'); x.type = 'button'; x.addEventListener('click', zoneShopClose); head.appendChild(x);
        box.appendChild(head);
        box.appendChild(mk('p', 'pz-note', tr('zone_shop_note', 'Protection blocks: place one and nobody else can break or place blocks in that area. They are invisible unless you hold one. To take it back, hold one and break the center.')));
        box.appendChild(mk('div', 'pz-lv', tr('zone_your_lv', 'Your level: {n}').replace('{n}', crea ? '∞' : lv)));
        [5, 10, 20].forEach(function (r) {
            const row = mk('div', 'pz-row');
            const cv = mk('canvas', 'pz-ic'); cv.width = 16; cv.height = 16; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(iconFor('b', {}), 0, 0, 16, 16);
            row.appendChild(cv);
            const tx = mk('div', 'pz-tx'); tx.appendChild(mk('b', null, tr('zone_item', 'My Zone {n}x{n}').replace(/\{n\}/g, r))); tx.appendChild(mk('span', null, tr('zone_protects', 'Protects {n}x{n} blocks').replace(/\{n\}/g, r)));
            row.appendChild(tx);
            const cost = ZONE_COST[r], can = crea || lv >= cost;
            const b = mk('button', 'pz-buy' + (can ? '' : ' no'), tr('zone_buy', 'Buy · {n} XP lv').replace('{n}', cost)); b.type = 'button'; b.disabled = !can;
            b.addEventListener('click', function () { zoneBuy(r); });
            row.appendChild(b);
            box.appendChild(row);
        });
    }
    function zoneBuy(r) {
        const w = W(), cost = ZONE_COST[r]; if (!cost || !modOn('myzone')) return false;
        const lv = Math.floor((Number(w.experience) || 0) / 100);
        if (w.gamemode != 1) { if (lv < cost) { flashMsg(tr('zone_need_lv', 'You need {n} XP levels.').replace('{n}', cost)); return false; } w.experience = Math.max(0, (Number(w.experience) || 0) - cost * 100); }
        const it = zoneItem(r); const left = addToInventory(it[0], 1, 0, it[3]); if (left > 0) addDrop(it[0], w.worldX, w.worldY, left, 0, it[3]);
        snd('orb1'); hud.dirty = true; invRedraw();
        flashMsg('🛡 ' + tr('zone_bought', 'You bought a {n}x{n} zone block.').replace(/\{n\}/g, r));
        zoneShopDraw();
        return true;
    }

    // ------------------------------------------------------------------ 🏊 Let's Swimm
    const isWaterT = (t) => t === 'wr' || t === 'sw';
    function swimCheck(w, P, bx, by) {
        const was = !!S.swimming;
        S.swimming = modOn('swim') && w.gamemode != 3 && !w.fly && !(w.dead > 0) && isWaterT(fg(bx, by + 1)) && (P.keysX || Math.abs(Number(w.xSpeed) || 0) > migSpeed(1.5));
        if (was !== S.swimming) hud.dirty = true;
    }

    // ------------------------------------------------------------------ 💥 Damage Numbers
    //  Cada vez que a un mob o a un jugador (yo o los demás) le baja la vida, sale un número flotante con cuánto le quitaron.
    //  (Se mira la vida de todos en cada paso: así también se ven los golpes que da otro jugador o los que pasan en el anfitrión.)
    const DN = { hp: {}, list: [] };
    function dnReset() { DN.hp = {}; DN.list.length = 0; }
    function tickDmgNums() {
        if (!modOn('dmgnum')) { if (DN.list.length || Object.keys(DN.hp).length) dnReset(); return; }
        const w = W(), seen = {};
        const chk = function (k, hp, b) {
            if (!isFinite(hp)) return;
            seen[k] = 1;
            const p = DN.hp[k]; DN.hp[k] = { v: hp, t: S.tick };
            if (p && hp < p.v && S.tick - p.t >= 0 && S.tick - p.t <= 3 && b) {
                if (DN.list.length >= 60) DN.list.shift();
                DN.list.push({ x: (b.l + b.r) / 2 + (Math.random() - .5) * .35, y: b.t - .15, n: Math.round((p.v - hp) * 10) / 10, t: 0, vx: (Math.random() - .5) * .015 });
            }
        };
        const ms = mbwom.mobs || {};
        for (const id in ms) { const m = ms[id]; if (!m || !m.type || Math.abs(Number(m.x) - w.worldX) > 40) continue; chk('m' + id, Number(m.health), mobBounds(id)); }
        if (w.gamemode != 1 && w.gamemode != 3) chk('me', w.dead > 0 ? 0 : Number(w.health), plBounds(PLAYER_ID));
        if (S.mp && window.mbwMpPlay) { const R = window.mbwMpPlay.remotes || {}; for (const k in R) { const r = R[k]; if (!r || r.gm == 1 || r.gm == 3) continue; chk('r' + k, Number(r.hp), plBounds(RP + k)); } }
        for (const k in DN.hp) if (!seen[k]) delete DN.hp[k];
        const life = FPS * 1.1;
        for (let i = DN.list.length - 1; i >= 0; i--) { const d = DN.list[i]; d.t++; d.x += d.vx; d.y -= .028 * Math.max(.15, 1 - d.t / life); if (d.t > life) DN.list.splice(i, 1); }
    }
    function drawDmgNums(c2) {
        if (!DN.list.length) return;
        const life = FPS * 1.1;
        c2.save();
        c2.textAlign = 'center'; c2.textBaseline = 'bottom'; c2.lineJoin = 'round';
        DN.list.forEach(function (d) {
            const k = d.t / life, big = d.n >= 8, fs = Math.max(16, Math.round(tileSize * (big ? 1.05 : .85) * (k < .12 ? 1 + (.12 - k) * 4 : 1)));
            const p = toScreen(d.x, d.y), txt = '-' + d.n;
            c2.globalAlpha = k > .6 ? Math.max(0, (1 - k) / .4) : 1;
            c2.font = fs + 'px Pixeltype, monospace';
            c2.lineWidth = Math.max(3, fs / 5); c2.strokeStyle = 'rgba(40,0,0,.9)'; c2.strokeText(txt, p.x, p.y);
            c2.fillStyle = big ? '#ffd23a' : '#ff4a3a'; c2.fillText(txt, p.x, p.y);
        });
        c2.restore();
    }

    // ------------------------------------------------------------------ 🥤 Thirst
    //  Una barra de sed (0 a 1000, como el hambre) arriba de la del hambre. Baja con el tiempo y más si caminas o corres (y en el
    //  Nether). Se llena tomando agua (botella), jugos, leche, sopas, sandía... o picándole al agua con la mano vacía (un sorbo).
    //  Con poca sed no se puede correr; sin nada, te hace daño cada rato.
    const THIRST_OF = { lade: 400, orade: 400, apade: 400, mbk: 300, soup: 200, beetsoup: 200, rabbitsoup: 200, mels: 150, gmels: 150, icec: 120, or: 80, ap: 50, lemon: 60, ccane: 20 };
    const thirstOn = () => { const w = W(); return modOn('thirst') && w && w.gamemode != 1 && w.gamemode != 3; };
    function thirstVal() { const w = W(); if (!isFinite(Number(w.mbweThirst))) w.mbweThirst = 1000; return Number(w.mbweThirst); }
    function thirstAdd(n) { if (!thirstOn() || !(n > 0)) return; const w = W(); w.mbweThirst = Math.min(1000, thirstVal() + n); hud.dirty = true; }
    const thirstLow = () => thirstOn() && thirstVal() <= 300;
    function thirstFor(it) {                                          // (cuánto quita la sed lo que traes en la mano)
        if (!it || isEmpty(it)) return 0;
        const id = String(it[0]);
        if (id === 'potion') { const po = potionOf(it); return po.type === 'empty' ? 0 : po.type === 'water' ? 300 : 150; }
        return THIRST_OF[id] || 0;
    }
    function tickThirst() {
        const w = W(), P = S.p, t = S.tick;
        if (!modOn('thirst')) return;
        if (w.gamemode == 1 || w.gamemode == 3) { if (w.mbweThirst !== 1000) { w.mbweThirst = 1000; hud.dirty = true; } return; }
        if (w.dead > 0) return;
        let v = thirstVal(), was = Math.floor(v / 50);
        if (t % (156 * FPS / 25 | 0) === (60 * FPS / 25 | 0)) v -= ((mbwom.currentScene || 1) == 2 ? 7 : 4);
        if (t % (27 * FPS / 25 | 0) === (9 * FPS / 25 | 0)) { if (P.keysX) v -= 4; if (P.leftSprinting > 0 || P.rightSprinting > 0) v -= 6; }
        if (t % (300 * FPS / 25 | 0) === (150 * FPS / 25 | 0) && v < 100 && w.health > 1 && w.difficulty !== 'peaceful') ouch(1, 1, 'thirst');
        w.mbweThirst = Math.max(0, Math.min(1000, Math.floor(v)));
        if (Math.floor(w.mbweThirst / 50) !== was) hud.dirty = true;
        if (thirstLow() && P) P.leftSprinting = P.rightSprinting = 0;
    }
    // un sorbo directo del agua (con la mano vacía, picándole a un bloque de agua cerca)
    function sipWater(bx, by) {
        if (!thirstOn() || !S.rightFresh || !isWaterT(fg(bx, by)) || fg(bx, by) === 'sw' || blockDist(bx, by) > REACH) return false;
        if (thirstVal() >= 1000) return false;
        thirstAdd(60);
        snd('drink' + ((Math.random() * 2 | 0) + 1));
        for (let i = 0; i < 5; i++) addPart({ x: bx + Math.random(), y: by + 1, vx: (Math.random() - .5) * .04, vy: .04 + Math.random() * .04, g: .006, life: 16, size: .08, col: Math.random() < .5 ? '#5aa9ff' : '#9fd3ff' });
        S.swing = 15;
        return true;
    }

    // ------------------------------------------------------------------ 🌱 Replant
    //  Al cosechar un cultivo maduro (trigo, zanahoria, papa, betabel, verruga del Nether), un segundo después una de las semillas
    //  que soltó se vuelve a plantar sola en el mismo lugar (la toma del suelo: tienes una semilla menos para recoger).
    const REPLANT = { seed: 1, carrot: 1, potato: 1, bseed: 1, nw: 1 };
    function replantStart(x, y, t, below, nd0) {
        if (!modOn('replant') || !REPLANT[t]) return;
        const k = x + ',' + y;
        for (let i = nd0; i < S.drops.length; i++) { const d = S.drops[i]; if (d && d.id === t) { d.rp = k; d.pd = Math.max(PICKUP_DELAY, Math.round(FPS * 1.25)); } }   // (que no las recojas antes de tiempo)
        S.replant = S.replant || [];
        S.replant.push({ x: x, y: y, t: t, below: below, k: k, at: S.tick + FPS });
    }
    function tickReplant() {
        const L = S.replant; if (!L || !L.length) return;
        for (let i = L.length - 1; i >= 0; i--) {
            const R = L[i]; if (S.tick < R.at) continue;
            L.splice(i, 1);
            if (fg(R.x, R.y) !== 'air' || fg(R.x, R.y - 1) !== R.below) continue;   // (ya pusieron otra cosa o quitaron la tierra)
            const cx = R.x + .5, cy = -(R.y + .5);
            let j = S.drops.findIndex(function (d) { return d.rp === R.k && d.id === R.t; });
            if (j < 0) j = S.drops.findIndex(function (d) { return d.id === R.t && Math.abs(d.x - cx) < 2 && Math.abs(d.y - cy) < 2.5 && !(d.ex && Object.keys(d.ex).length); });
            if (j < 0) continue;                                          // (ya no hay semillas en el suelo)
            const d = S.drops[j];
            d.n = (d.n | 0) - 1;
            if (d.n <= 0) S.drops.splice(j, 1);
            if (S.mp && d.nid) mpSend({ tipo: 'juego_tomado', nid: d.nid, n: Math.max(0, d.n) });
            setBlock(R.x, R.y, R.t);
            setCrop(R.x, R.y, 1);
            blockSnd(R.t, 'place', R.x, R.y);
            growParts(R.x, R.y);
        }
    }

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

    // ------------------------------------------------------------------ 📦 Double Chests
    //  Dos cofres juntos (uno al lado del otro) se abren como UN cofre grande de 54 espacios: arriba el de la izquierda y abajo
    //  el de la derecha. Cada uno sigue guardando sus cosas (si rompes uno, suelta solo lo suyo). Con 3 o más en fila, se
    //  juntan de 2 en 2 empezando por la izquierda.
    function chestPartner(x, y) {
        if (!modOn('dblchest') || fg(x, y) !== 'chest') return null;
        let s = x; while (s > x - 64 && fg(s - 1, y) === 'chest') s--;
        const p = (x - s) % 2 === 0 ? x + 1 : x - 1;
        return fg(p, y) === 'chest' ? p : null;
    }

    // 💀 la última muerte de cada jugador se guarda en el mundo (mbweDeaths: { uid: { n: nombre, x, y (como las coordenadas
    //    de la pantalla), s: dimensión, t: cuándo, v: cayó al vacío } }). El editor la muestra (scripts/death-marks.js).
    function deathSave(uid, name, p) {
        const w = W(); if (!uid || !p) return null;
        if (!w.mbweDeaths || typeof w.mbweDeaths !== 'object') w.mbweDeaths = {};
        const r = { n: String(name || 'Player').slice(0, 40), x: Math.round(Number(p.x) * 100) / 100, y: Math.round(-Number(p.y) * 100) / 100, s: Number(p.s) || 1, t: Date.now(), v: p.v ? 1 : 0 };
        if (!isFinite(r.x) || !isFinite(r.y)) return null;
        w.mbweDeaths[String(uid)] = r;
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return r;
    }
    window.mbwPlay.deathNet = function (d) {                            // (otro jugador murió: se guarda también en mi copia del mundo)
        if (!d || !d.uid || !d.dr || typeof d.dr !== 'object') return;
        const w = W(); if (!w.mbweDeaths || typeof w.mbweDeaths !== 'object') w.mbweDeaths = {};
        const r = d.dr; if (!isFinite(Number(r.x)) || !isFinite(Number(r.y))) return;
        w.mbweDeaths[String(d.uid)] = { n: String(r.n || d.autor || 'Player').slice(0, 40), x: Number(r.x), y: Number(r.y), s: Number(r.s) || 1, t: Number(r.t) || Date.now(), v: r.v ? 1 : 0 };
    };

    // 🎯 (creativo) tecla C sobre un bloque: ese bloque (con su color/variante) va a la casilla seleccionada de la barra
    function pickBlock() {
        const w = W(); if (w.gamemode != 1) return false;
        const mw = mouseWorld(), bx = Math.floor(mw.x), by = Math.floor(mw.y), t = fg(bx, by);
        if (!t || t === 'air' || isWaterT(t) || t === 'lava' || bd(t, 'liquid') != null) return false;
        const dm = /^(dr|bdr|idr)[1-4]$/.exec(t);
        const id = (t === 'bed1' || t === 'bed2') ? 'bed' : dm ? ({ dr: 'dr', bdr: 'bbdr', idr: 'idr' })[dm[1]] : t;
        const s1 = st(bx, by), ex = (typeof s1 === 'string' && s1 && !/^\d+$/.test(s1)) ? { type: s1 } : {};
        inv()[selIndex()] = [id, 1, 0, ex];
        hud.dirty = true; invRedraw();
        snd('click');
        return true;
    }

    // 🧹 /clear: quitar todos los objetos tirados en todo el mundo (esta dimensión y las otras). fromNet = lo pidió otro jugador
    function clearDrops(fromNet) {
        let n = 0;
        S.drops.forEach(function (d) { n += Math.max(1, d.n | 0); }); S.drops = [];
        Object.keys(S.dimStash || {}).forEach(function (k) { const b = S.dimStash[k]; if (b && b.drops) { b.drops.forEach(function (d) { n += Math.max(1, d.n | 0); }); b.drops = []; } });
        if (S.mp && !fromNet) mpSend({ tipo: 'juego_clear' });
        return n;
    }
    window.mbwPlay.clearDrops = function (fromNet) { return S.playing ? clearDrops(!!fromNet) : 0; };

    // (lo de encima de la oscuridad: números de daño y el escáner de minerales)
    window.mbwPlay.overDark = function (c2) {
        if (!S.playing || !c2) return;
        try { drawScan(c2); } catch (e) { /* nada */ }
        try { drawDmgNums(c2); } catch (e) { /* nada */ }
    };

    // ------------------------------------------------------------------ 🧑‍🌾 Villagers (aldeanos)
    //  Son spawnskins (así el mundo sigue abriendo en Mine Blocks) con sus datos en mbweVillager:
    //    { p: profesión, lv: nivel 1-5, xp, t: [tradeos], job: [x, y] su bloque de trabajo, tr: ya tradeó (profesión fija),
    //      rsAt: cuándo se reabasteció, bt: cuándo puede volver a tener un bebé, bb: hasta cuándo es bebé, cured: { uid: 1 } }
    //  • El aldeano sin trabajo (skin 75842) toma un bloque de trabajo libre que tenga cerca y cambia de profesión (y de skin).
    //  • Tradeos con TOPAZ (en vez de esmeraldas), 5 niveles; cada nivel desbloquea 2 tradeos. Se agotan y se reabastecen
    //    trabajando en su bloque (de día, cada ~6 minutos como mucho). Si algo se agota mucho, sube de precio.
    //  • El tonto (68202) nunca trabaja.
    //  • 💕 Bebés (como Minecraft): si les tiras comida (pan, zanahorias, papas...) la recogen y la guardan. Dos aldeanos
    //    adultos juntos que tengan comida y una cama libre cerca (más camas que aldeanos) tienen un bebé (skin 62088), que
    //    crece en 20 minutos. Después de tener uno esperan 5 minutos.
    //  • Los zombies los persiguen; si un zombie mata a uno puede volverlo aldeano zombie. Se cura con una poción arrojadiza de
    //    debilidad + una manzana dorada: el que lo curó tiene descuento para siempre con ese aldeano.
    const VSKIN = { none: '75842', nitwit: '68202', fisher: '71366', fletcher: '71368', farmer: '73326', smith: '71334', librarian: '72815' };
    const VSKIN_BABY = '62088';
    const VPROF = {
        fisher: { job: 'cauldron', name: ['vill_fisher', 'Fisherman'] },
        fletcher: { job: 'craft', name: ['vill_fletcher', 'Fletcher'] },
        farmer: { job: 'cmp', name: ['vill_farmer', 'Farmer'] },
        cleric: { job: 'brew', name: ['vill_cleric', 'Cleric'] },
        librarian: { job: 'enchant', name: ['vill_librarian', 'Librarian'] },
        smith: { job: 'anvil', name: ['vill_smith', 'Blacksmith'] }
    };
    const VJOB = {}; Object.keys(VPROF).forEach(function (p) { VJOB[VPROF[p].job] = p; });
    const VLV_XP = [0, 10, 70, 150, 250];
    const VLV_NAME = [['vill_lv1', 'Novice'], ['vill_lv2', 'Apprentice'], ['vill_lv3', 'Journeyman'], ['vill_lv4', 'Expert'], ['vill_lv5', 'Master']];
    // "lo que pide[,lo que pide 2]>lo que da|usos|experiencia del aldeano|multiplicador de precio"  (un * = encantado al azar)
    const VTRADES = {
        fisher: [['fiber:20>topaz:1|16|2', 'cl:10>topaz:1|16|2', 'fi:6,topaz:1>cfi:6|16|1'], ['fi:15>topaz:1|16|10', 'topaz:3>fr:1|12|5'],
            ['salmon:13>topaz:1|16|20', 'salmon:6,topaz:1>csalmon:6|16|5'], ['clown:6>topaz:1|12|30', 'topaz:6>fr*:1|3|15|.2'], ['puff:4>topaz:1|12|30', 'topaz:1>raft:1|12|30']],
        fletcher: [['st:32>topaz:1|16|2', 'topaz:1>arrow:16|12|1', 'gv:10,topaz:1>flint:10|12|1'], ['flint:26>topaz:1|12|10', 'topaz:2>bow:1|12|5'],
            ['fiber:14>topaz:1|16|20', 'topaz:3>arrow:32|12|10'], ['feather:24>topaz:1|16|30', 'topaz:7>bow*:1|3|15|.2'], ['topaz:3>spear:1|12|30', 'topaz:2>bshur:8|12|30']],
        farmer: [['wheat:20>topaz:1|16|2', 'potato:26>topaz:1|16|2', 'carrot:22>topaz:1|16|2', 'beet:15>topaz:1|16|2'], ['topaz:1>bread:6|16|5', 'pk:6>topaz:1|12|10', 'topaz:1>pkp:4|12|5'],
            ['mel:4>topaz:1|12|20', 'topaz:1>ap:4|16|5', 'topaz:3>cookie:18|12|10'], ['topaz:1>cake:1|12|15', 'topaz:1>sugar:8|12|15'], ['topaz:3>gcarrot:3|12|30', 'topaz:4>gmels:3|12|30']],
        cleric: [['rf:32>topaz:1|16|2', 'topaz:1>rsd:2|12|1'], ['gi:3>topaz:1|12|10', 'topaz:1>ll:1|12|5'],
            ['rfoot:2>topaz:1|12|20', 'topaz:4>glow:1|12|10'], ['se:6>topaz:1|12|30', 'topaz:5>ep:1|12|15'], ['nw:22>topaz:1|12|30', 'topaz:3>boe:1|12|30']],
        librarian: [['paper:24>topaz:1|16|2', 'topaz:9,book:1>ebook*:1|12|1|.2', 'topaz:9>books:1|12|1'], ['book:4>topaz:1|12|10', 'topaz:1>lant:1|12|5', 'topaz:9,book:1>ebook*:1|12|5|.2'],
            ['ink:5>topaz:1|12|20', 'topaz:1>gs:4|12|10', 'topaz:9,book:1>ebook*:1|12|10|.2'], ['topaz:5>compass:1|12|15', 'topaz:4>clock:1|12|15', 'topaz:9,book:1>ebook*:1|12|15|.2'], ['topaz:20>tag:1|12|30']],
        smith: [['cl:15>topaz:1|16|2', 'topaz:3>IronAxe:1|12|1|.2', 'topaz:7>IronCap:1|12|1|.2', 'topaz:1>StonePickaxe:1|12|1|.2'], ['ii:4>topaz:1|12|10', 'topaz:4>IronShoes:1|12|5|.2', 'topaz:9>IronShirt:1|12|5|.2'],
            ['flint:24>topaz:1|12|20', 'dm:1>topaz:1|12|20', 'topaz:13>IronSword*:1|3|10|.2'], ['topaz:17>DiamondPickaxe*:1|3|15|.2', 'topaz:14>DiamondCap:1|3|15|.2'], ['topaz:13>DiamondSword*:1|3|30|.2', 'topaz:16>DiamondShirt*:1|3|30|.2']]
    };
    const VRESTOCK_MS = 6 * 60 * 1000, VBABY_MS = 20 * 60 * 1000, VBREED_MS = 5 * 60 * 1000, VCURE_MS = 30 * 1000, VWEAK_MS = 90 * 1000;
    const villOn = () => modOn('villagers');
    const isVill = (m) => !!(m && m.type === 'spawnskin' && m.mbweVillager && typeof m.mbweVillager === 'object');
    const isZVill = (m) => !!(m && m.type === 'zombie' && m.mbweZV && typeof m.mbweZV === 'object');
    function vSkinOf(p) { return VSKIN[p] || VSKIN.none; }
    function randEnch(id) {                                             // ✨ un encantamiento al azar que le quede a ese objeto
        try {
            const fams = (typeof window.mbwEnchFamiliesFor === 'function' ? window.mbwEnchFamiliesFor(id) : []) || [];
            if (!fams.length) return {};
            const f = fams[Math.random() * fams.length | 0], lv = 1 + (Math.random() * (f.max || 1) | 0), o = {};
            o[typeof window.mbwEnchKey === 'function' ? window.mbwEnchKey(f.id, lv) : f.id + lv] = 'enchant';
            return o;
        } catch (e) { return {}; }
    }
    function vParse(s) {
        const q = s.split('|'), io = q[0].split('>'), ins = io[0].split(','), out = io[1].split(':');
        const it = (x) => { const p = x.split(':'); return [p[0], Number(p[1]) || 1]; };
        const ench = out[0].slice(-1) === '*', oid = ench ? out[0].slice(0, -1) : out[0];
        return { a: it(ins[0]), b: ins[1] ? it(ins[1]) : null, o: [oid, Number(out[1]) || 1, 0, ench ? randEnch(oid === 'ebook' ? 'ebook' : oid) : {}], max: Number(q[1]) || 12, u: 0, x: Number(q[2]) || 1, pm: Number(q[3]) || .05, d: 0 };
    }
    function vRollLevel(p, lv) {                                        // 2 tradeos de ese nivel (al azar si hay más)
        const L = (VTRADES[p] || [])[lv - 1]; if (!L) return [];
        const pool = L.slice(); const pick = [];
        while (pool.length && pick.length < 2) pick.push(pool.splice(Math.random() * pool.length | 0, 1)[0]);
        return pick.map(vParse);
    }
    // (🔒 los del nivel que sigue ya se eligen ahora: la ventana los muestra bloqueados y son esos los que da al subir)
    function vRollNext(V) { if (VPROF[V.p] && V.lv < 5) { const t = vRollLevel(V.p, V.lv + 1); V.nx = t.length ? { lv: V.lv + 1, t: t } : null; } else V.nx = null; }
    function vAddLevel(V) {
        const T = V.nx && V.nx.lv === V.lv && Array.isArray(V.nx.t) ? V.nx.t : vRollLevel(V.p, V.lv);
        T.forEach(function (t) { V.t.push(t); });
        vRollNext(V);
    }
    function vSetProf(m, p, job) {
        const V = m.mbweVillager;
        V.p = p; V.lv = 1; V.xp = 0; V.t = []; V.tr = 0; V.job = job || null; V.rsAt = Date.now();
        if (VPROF[p]) vAddLevel(V);
        m.skin = vSkinOf(p);
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    function vNew(p) { return { p: p || 'none', lv: 1, xp: 0, t: [], tr: 0, job: null }; }
    function vAdopt(m) {                                                // (una spawnskin con la skin de aldeano: se vuelve aldeano)
        let p = null; for (const k in VSKIN) if (String(m.skin) === VSKIN[k]) p = k;
        if (String(m.skin) === VSKIN_BABY) { m.mbweVillager = Object.assign(vNew('none'), { bb: Date.now() + VBABY_MS }); m.aggro = 'passive'; return true; }   // 👶
        if (!p) return false;
        m.mbweVillager = vNew('none');
        if (p !== 'none') vSetProf(m, p, null);
        m.aggro = 'passive';
        return true;
    }
    function vName(m) {
        const V = m.mbweVillager || {};
        if (V.bb > Date.now()) return tr('vill_baby', 'Baby Villager');
        if (V.p === 'nitwit') return tr('vill_nitwit', 'Nitwit');
        if (VPROF[V.p]) return tr(VPROF[V.p].name[0], VPROF[V.p].name[1]);
        return tr('vill_villager', 'Villager');
    }
    // 💲 el precio: sube con la demanda; baja con los descuentos (como Minecraft):
    //    • el que lo curó de zombie paga la mitad
    //    • cada 5 tradeos tuyos con él te hace 1 de descuento (hasta un 25 % menos): le caes bien
    function vPriceFull(V, t) { return Math.max(1, Math.min(64, t.a[1] + Math.floor(t.a[1] * (t.pm || .05) * (t.d || 0)))); }
    function vPrice(V, t, uid) {
        const full = vPriceFull(V, t); let n = full;
        if (V.cured && V.cured[uid]) n -= Math.max(1, Math.floor(n / 2));
        const rp = (V.rep && V.rep[uid]) | 0;
        if (rp >= 5) n -= Math.min(Math.floor(rp / 5), Math.floor(full * .25));
        return Math.max(1, Math.min(64, n));
    }
    const vFree = () => W().gamemode == 1;                              // 🎨 en creativo se tradea gratis (y sin agotarse)
    function invCount(id) { let n = 0; inv().forEach(function (it) { if (!isEmpty(it) && it[0] === id) n += it[1] | 0; }); return n; }
    function invTakeId(id, n) {
        const L = inv();
        for (let i = 0; i < 45 && n > 0; i++) { const it = L[i]; if (isEmpty(it) || it[0] !== id) continue; const k = Math.min(n, it[1] | 0); it[1] -= k; n -= k; if (it[1] <= 0) L[i] = empty(); }
        hud.dirty = true;
    }
    // ¿qué falta para hacer este tradeo? (null = se puede)
    function vNeed(V, t, uid) {
        if (vFree()) return null;
        if ((t.u | 0) >= (t.max | 0)) return 'out';
        if (invCount(t.a[0]) < vPrice(V, t, uid)) return 'items';
        if (t.b && invCount(t.b[0]) < t.b[1]) return 'items';
        return null;
    }
    // (el que manda en los mobs) el tradeo se hace: se gasta un uso, el aldeano gana experiencia y quizás sube de nivel
    function vTradeOn(id, k, uid, free) {
        const m = mbwom.mobs[id]; if (!isVill(m) || m.dead > 0) return null;
        const V = m.mbweVillager, t = V.t && V.t[k]; if (!t || (!free && (t.u | 0) >= (t.max | 0))) return null;
        if (!free) t.u = (t.u | 0) + 1;
        V.xp = (V.xp | 0) + (t.x | 0); V.tr = 1;
        if (uid) { V.rep = V.rep || {}; V.rep[uid] = Math.min(999, (V.rep[uid] | 0) + 1); }   // (le caes mejor: descuento)
        let up = false;
        while (V.lv < 5 && V.xp >= VLV_XP[V.lv]) { V.lv++; vAddLevel(V); up = true; }
        if (up) { for (let i = 0; i < 10; i++) addPart({ x: m.x + (Math.random() - .5), y: -m.y + Math.random() * 2, vy: .02, life: 30, size: .12, col: '#c86bff', glow: true }); m.health = maxHealth(m); }
        for (let i = 0; i < 5; i++) addPart({ x: m.x + (Math.random() - .5) * .8, y: -m.y + 1.6 + Math.random() * .4, vy: .02, life: 25, size: .12, col: '#59ff7a', glow: true });
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return { up: up };
    }
    // (yo) mis cosas: quitar lo que pidió y darme lo que da (más experiencia)
    function vPay(V, t, up, price) {
        const w = W();
        if (!vFree()) { invTakeId(t.a[0], price); if (t.b) invTakeId(t.b[0], t.b[1]); }
        const left = addToInventory(t.o[0], t.o[1], t.o[2] || 0, t.o[3] || {}); if (left > 0) addDrop(t.o[0], w.worldX, w.worldY, left, t.o[2] || 0, t.o[3] || {});
        w.experience = (Number(w.experience) || 0) + 6 + (Math.random() * 7 | 0) + (up ? 10 : 0);
        snd('orb1'); hud.dirty = true; invRedraw();
    }
    function vTrade(id, k) {
        const m = mbwom.mobs[id]; if (!isVill(m)) return false;
        const V = m.mbweVillager, t = V.t[k]; if (!t || vNeed(V, t, lockMeUid())) return false;
        if (mpFollow()) {                                               // 🎮 invitado: se lo pido a quien lleva los mobs
            if (S.vPend) return false;
            S.vPend = { id: id, k: k, at: Date.now() };
            mpSend({ tipo: 'juego_vill', op: 'trade', id: id, k: k, uid: lockMeUid(), cr: vFree() ? 1 : 0, s: mbwom.currentScene || 1 });
            setTimeout(function () { if (S.vPend && Date.now() - S.vPend.at >= 4000) { S.vPend = null; vWinDraw(); } }, 4100);
            vWinDraw();
            return true;
        }
        const price = vPrice(V, t, lockMeUid());                       // (el precio de antes de este tradeo)
        const r = vTradeOn(id, k, lockMeUid(), vFree()); if (!r) return false;
        vPay(V, t, r.up, price);
        vWinDraw();
        return true;
    }
    // 🎮 los mensajes de los aldeanos entre jugadores
    function vNet(d) {
        if (!S.playing || !d) return;
        const me = window.mbwMpPlay && window.mbwMpPlay.myId ? window.mbwMpPlay.myId() : null;
        if (d.op === 'trade') {                                         // (yo llevo los mobs) un invitado quiere tradear
            if (mpFollow()) return;
            const m = mbwom.mobs[d.id], V = isVill(m) ? m.mbweVillager : null, t = V && V.t[d.k];
            const snap = t ? JSON.parse(JSON.stringify(t)) : null, price = V && t ? vPrice(V, t, String(d.uid || '')) : 0;
            const r = vTradeOn(String(d.id), d.k | 0, String(d.uid || ''), !!d.cr);
            mpSend({ tipo: 'juego_vill', op: 'tok', a: d.peerId, id: d.id, k: d.k, ok: !!r, up: !!(r && r.up), t: snap, n: price });
            return;
        }
        if (d.op === 'tok') {                                           // (invitado) la respuesta a mi tradeo
            if (d.a !== me || !S.vPend || S.vPend.id !== d.id) return;
            S.vPend = null;
            if (d.ok && d.t) {
                const t = d.t;
                const fr = vFree();
                if (fr || (invCount(t.a[0]) >= Number(d.n || t.a[1]) && (!t.b || invCount(t.b[0]) >= t.b[1]))) {
                    if (!fr) { invTakeId(t.a[0], Number(d.n || t.a[1])); if (t.b) invTakeId(t.b[0], t.b[1]); }
                    const w = W(), left = addToInventory(t.o[0], t.o[1], t.o[2] || 0, t.o[3] || {}); if (left > 0) addDrop(t.o[0], w.worldX, w.worldY, left, t.o[2] || 0, t.o[3] || {});
                    w.experience = (Number(w.experience) || 0) + 6 + (Math.random() * 7 | 0) + (d.up ? 10 : 0);
                    snd('orb1'); hud.dirty = true; invRedraw();
                }
            } else flashMsg(tr('vill_trade_fail', 'The villager could not make that trade.'));
            vWinDraw();
            return;
        }
        if (mpFollow()) return;
        const m = mbwom.mobs[d.id];
        if (d.op === 'hold' && isVill(m)) { S.vHold = S.vHold || {}; S.vHold[d.id] = Date.now() + 2500; }
        if (d.op === 'weak' && isZVill(m)) m.mbweZV.wk = Date.now() + VWEAK_MS;
        if (d.op === 'cure' && isZVill(m)) zvCureStart(m, String(d.uid || ''));
    }

    // ---- la ventana para tradear
    function vWinOpen(id) {
        const m = mbwom.mobs[id]; if (!isVill(m)) return false;
        const V = m.mbweVillager;
        if (V.bb > Date.now() || V.p === 'none' || V.p === 'nitwit' || !(V.t && V.t.length)) {   // 🙅 no tradea: niega con la cabeza
            S.vShake = { id: id, until: S.tick + Math.round(FPS * .8) };
            flashMsg(V.p === 'nitwit' ? tr('vill_nitwit_no', 'The nitwit only shakes his head.') : V.bb > Date.now() ? tr('vill_baby_no', 'Baby villagers do not trade.') : tr('vill_none_no', 'This villager has no job yet: place a job block near him.'));
            return true;
        }
        closeModals();
        S.vWin = id;
        S.vHold = S.vHold || {}; S.vHold[id] = Date.now() + 1500;
        if (mpFollow()) mpSend({ tipo: 'juego_vill', op: 'hold', id: id, s: mbwom.currentScene || 1 });
        let el = document.getElementById('play-vill-win');
        if (!el) {
            el = document.createElement('div'); el.id = 'play-vill-win'; el.className = 'pe-overlay pz-overlay';
            el.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (e.target === el) vWinClose(); });
            el.addEventListener('click', function (e) { e.stopPropagation(); });
            document.body.appendChild(el);
        }
        el.style.display = 'flex';
        S.vWinSig = ''; if (S.vWinFor !== id) { S.vSel = 0; S.vWinFor = id; }
        vWinDraw();
        return true;
    }
    function vWinClose() { S.vWin = null; const el = document.getElementById('play-vill-win'); if (el) el.style.display = 'none'; hud.dirty = true; }
    function vIcon(id, ex) { const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; try { g.drawImage(iconFor(id, ex || {}), 0, 0, 16, 16); } catch (e) { /* nada */ } return cv; }
    // 🖼 la ventana (como la de Minecraft): a la izquierda la lista de tradeos; a la derecha el nivel, los espacios del tradeo
    //    elegido (lo que pide → lo que da: clic ahí para tradear, Shift + clic = todas las veces que se pueda) y tu inventario
    //    (4 filas + la hotbar). En tu inventario, lo que pide el tradeo elegido se pinta de verde si te alcanza y de rojo si te falta.
    function vWinDraw() {
        const el = document.getElementById('play-vill-win'); if (!el || !S.vWin) return;
        const m = mbwom.mobs[S.vWin];
        if (!isVill(m) || m.dead > 0) { vWinClose(); return; }
        const V = m.mbweVillager, uid = lockMeUid(), free = vFree();
        S.vWinSig = vSig(V);
        if (!(S.vSel >= 0 && S.vSel < V.t.length)) S.vSel = 0;
        const mk = function (tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
        const keep = el.querySelector('.pv-list'), scroll = keep ? keep.scrollTop : 0;
        el.textContent = '';
        const box = mk('div', 'pe-box pz-box pv-box'); el.appendChild(box);
        const x = mk('button', 'pe-x pv-x', '✕'); x.type = 'button'; x.addEventListener('click', vWinClose); box.appendChild(x);
        // (un espacio con su objeto y su cantidad; "strike" = el precio de antes, tachado)
        const slot = function (cls, id, n, ex, strike) {
            const c = mk('span', 'pv-it ' + (cls || ''));
            if (id) { c.appendChild(vIcon(id, ex)); c.title = itemDisplayName([id, n, 0, ex || {}]); }
            if (strike) c.appendChild(mk('s', null, String(strike)));
            if (id && (n > 1 || strike)) c.appendChild(mk('b', null, String(n)));
            return c;
        };
        const enough = (id, n) => free || invCount(id) >= n;
        // ◀ la lista
        const left = mk('div', 'pv-left'); left.appendChild(mk('div', 'pv-h', tr('vill_trades', 'Trades')));
        const list = mk('div', 'pv-list'); left.appendChild(list); box.appendChild(left);
        V.t.forEach(function (t, k) {
            const out = !free && (t.u | 0) >= (t.max | 0), price = vPrice(V, t, uid), full = vPriceFull(V, t);
            const row = mk('button', 'pv-row' + (out ? ' out' : '') + (k === S.vSel ? ' sel' : '')); row.type = 'button'; row.dataset.k = k;
            row.appendChild(slot('pv-pay', t.a[0], price, null, price < full ? full : 0));
            if (t.b) row.appendChild(slot('pv-pay', t.b[0], t.b[1]));
            else row.appendChild(mk('span', 'pv-it pv-gap'));
            row.appendChild(mk('span', 'pv-arrow' + (out ? ' x' : ''), out ? '✕' : '➜'));
            row.appendChild(slot('pv-get', t.o[0], t.o[1], t.o[3]));
            row.title = itemDisplayName([t.o[0], t.o[1], 0, t.o[3] || {}]) + (t.o[3] && Object.keys(t.o[3]).length ? ' ✨' : '') + (out ? ' — ' + tr('vill_out', 'Out of stock') : free ? '' : ' — ' + (t.max - t.u) + ' / ' + t.max);
            row.addEventListener('click', function () { S.vSel = k; vWinDraw(); });
            list.appendChild(row);
        });
        // 🔒 lo que va a tradear en el siguiente nivel (bloqueado hasta que suba)
        if (V.nx && Array.isArray(V.nx.t) && V.nx.t.length && V.lv < 5) {
            const lvN = VLV_NAME[V.nx.lv - 1] || VLV_NAME[4];
            list.appendChild(mk('div', 'pv-lockh', '🔒 ' + tr(lvN[0], lvN[1])));
            V.nx.t.forEach(function (t) {
                const row = mk('div', 'pv-row lock');
                row.appendChild(slot('pv-pay', t.a[0], t.a[1]));
                if (t.b) row.appendChild(slot('pv-pay', t.b[0], t.b[1])); else row.appendChild(mk('span', 'pv-it pv-gap'));
                row.appendChild(mk('span', 'pv-arrow', '🔒'));
                row.appendChild(slot('pv-get', t.o[0], t.o[1], t.o[3]));
                row.title = itemDisplayName([t.o[0], t.o[1], 0, t.o[3] || {}]) + ' — ' + tr('vill_locked', 'Unlocks when he reaches {lv}').replace('{lv}', tr(lvN[0], lvN[1]));
                list.appendChild(row);
            });
        }
        // ▶ la derecha
        const right = mk('div', 'pv-right'); box.appendChild(right);
        right.appendChild(mk('div', 'pv-h pv-title pe-title', vName(m) + ' · ' + tr(VLV_NAME[V.lv - 1][0], VLV_NAME[V.lv - 1][1])));
        const xb = mk('div', 'pv-xp'), lo = VLV_XP[V.lv - 1], hi = VLV_XP[V.lv] || lo;
        const fill = mk('i'); fill.style.width = (V.lv >= 5 ? 100 : Math.max(0, Math.min(100, ((V.xp - lo) / Math.max(1, hi - lo)) * 100))).toFixed(1) + '%'; xb.appendChild(fill);
        xb.title = V.lv >= 5 ? tr('vill_max', 'Max level') : (V.xp + ' / ' + hi);
        right.appendChild(xb);
        const t = V.t[S.vSel], need = t ? vNeed(V, t, uid) : 'out';
        const tradeRow = mk('div', 'pv-trade');
        if (t) {
            const price = vPrice(V, t, uid), full = vPriceFull(V, t);
            tradeRow.appendChild(slot('pv-big pv-pay', t.a[0], price, null, price < full ? full : 0));
            tradeRow.appendChild(t.b ? slot('pv-big pv-pay', t.b[0], t.b[1]) : slot('pv-big pv-empty'));
            tradeRow.appendChild(mk('span', 'pv-bigarrow' + (need === 'out' ? ' x' : ''), need === 'out' ? '✕' : '➜'));
            const res = mk('button', 'pv-buy pv-res' + (need || S.vPend ? ' no' : '')); res.type = 'button'; res.disabled = !!need || !!S.vPend;
            const rs = slot('pv-big', t.o[0], t.o[1], t.o[3]); while (rs.firstChild) res.appendChild(rs.firstChild);
            if (S.vPend) res.appendChild(mk('em', null, '...'));
            res.title = need === 'out' ? tr('vill_out', 'Out of stock') : need ? tr('vill_need', 'You do not have enough items') : tr('vill_take_tip', 'Click to trade (Shift + click: as many times as you can)');
            res.addEventListener('click', function (ev) {
                const k = S.vSel;
                if (!vTrade(S.vWin, k)) return;
                if (ev.shiftKey && !mpFollow()) { let n = 0; while (n++ < 64 && !free && vTrade(S.vWin, k)) { /* otra vez */ } }
            });
            tradeRow.appendChild(res);
        }
        right.appendChild(tradeRow);
        const info = mk('div', 'pv-info');
        if (free) info.appendChild(mk('b', 'pv-free', '🎨 ' + tr('vill_free', 'Creative: trades are free')));
        else if (need === 'out') info.appendChild(mk('span', 'pv-out', tr('vill_out', 'Out of stock')));
        else if (need) info.appendChild(mk('span', 'pv-miss', tr('vill_need', 'You do not have enough items')));
        if (V.cured && V.cured[uid]) info.appendChild(mk('b', 'pv-disc', tr('vill_discount', 'Discount: you cured him!')));
        else if (((V.rep && V.rep[uid]) | 0) >= 5) info.appendChild(mk('b', 'pv-disc', tr('vill_rep', 'Discount: he likes you!')));
        right.appendChild(info);
        // tu inventario: 4 filas (mochila) + la hotbar; lo que pide el tradeo elegido, marcado
        right.appendChild(mk('div', 'pv-h pv-invh', tr('vill_inventory', 'Inventory')));
        const L = inv(), want = {};
        if (t && !free) { want[t.a[0]] = enough(t.a[0], vPrice(V, t, uid)) ? 'ok' : 'no'; if (t.b) want[t.b[0]] = enough(t.b[0], t.b[1]) ? 'ok' : 'no'; }
        const grid = function (from, to, cls) {
            const g = mk('div', 'pv-inv ' + cls);
            for (let i = from; i < to; i++) {
                const q = L[i], has = q && !isEmpty(q);
                const c = slot('pv-slot' + (has && want[q[0]] ? ' ' + want[q[0]] : '') + (i === selIndex() ? ' cur' : ''), has ? q[0] : null, has ? q[1] | 0 : 0, has ? q[3] : null);
                if (has && (q[1] | 0) === 1 && c.querySelector('b')) c.querySelector('b').remove();
                g.appendChild(c);
            }
            return g;
        };
        right.appendChild(grid(9, 45, 'pv-main'));
        right.appendChild(grid(0, 9, 'pv-hot'));
        const ls = box.querySelector('.pv-list'); if (ls) ls.scrollTop = scroll;
    }
    function vSig(V) { return JSON.stringify([V.lv, V.xp, V.t, V.nx, V.cured, V.rep, S.vSel, vFree(), selIndex(), inv().map(function (q) { return q && q[0] + q[1]; }).join(), !!S.vPend]); }
    function vWinTick() {                                               // (se vuelve a pintar si cambió algo: otro jugador tradeó, subió de nivel...)
        if (!S.vWin || S.tick % 10) return;
        S.vHold = S.vHold || {}; S.vHold[S.vWin] = Date.now() + 1500;   // (mientras tradeas, se queda quieto)
        if (mpFollow() && S.tick % 30 === 0) mpSend({ tipo: 'juego_vill', op: 'hold', id: S.vWin, s: mbwom.currentScene || 1 });   // (y para el que lo mueve: también)
        const m = mbwom.mobs[S.vWin]; if (!isVill(m) || m.dead > 0) { vWinClose(); return; }
        const w = W(); if (Math.hypot(m.x - w.worldX, m.y - w.worldY) > 8) { vWinClose(); return; }   // (te alejaste)
        if (vSig(m.mbweVillager) !== S.vWinSig) vWinDraw();
    }

    // ---- lo que hacen solos (lo lleva quien mueve los mobs)
    function vFind(x0, y0, r, ry, fn) {
        let best = null, bd2 = 1e9;
        for (let y = y0 - ry; y <= y0 + ry; y++) for (let x = x0 - r; x <= x0 + r; x++) { if (!fn(fg(x, y), x, y)) continue; const dd = (x - x0) * (x - x0) + (y - y0) * (y - y0); if (dd < bd2) { bd2 = dd; best = [x, y]; } }
        return best;
    }
    function vClaimed() { const o = {}; for (const k in mbwom.mobs) { const m = mbwom.mobs[k]; if (isVill(m) && m.mbweVillager.job) o[m.mbweVillager.job.join(',')] = k; } return o; }
    function vThink(id, m) {
        const V = m.mbweVillager, now = Date.now(), bx = Math.floor(m.x), by = Math.floor(-m.y + .1);
        if (V.bb && now >= V.bb) { delete V.bb; if (String(m.skin) === VSKIN_BABY) { m.skin = vSkinOf(V.p); if (typeof worldDirty !== 'undefined') worldDirty = true; } }   // 👶 → ya creció
        else if (V.bb > now && String(m.skin) !== VSKIN_BABY) m.skin = VSKIN_BABY;
        vEat(id, m);
        // ❤ con comida guardada se va curando (1 corazón cada 3 s; gasta 1 punto de comida cada 2)
        const dT = tmpOf(id);
        if ((V.food | 0) > 0 && m.health < maxHealth(m) && !(m.dead > 0) && ((dT.vh = (dT.vh | 0) + 1) % 3 === 0)) {
            m.health = Math.min(maxHealth(m), m.health + 1);
            V.fh = (V.fh | 0) + 1; if (V.fh >= 2) { V.fh = 0; V.food = Math.max(0, (V.food | 0) - 1); }
            addPart({ x: m.x + (Math.random() - .5) * .6, y: -m.y + 1.6, vy: .015, life: 22, size: .14, col: '#ff4d6d', glow: true });
        }
        if (VPROF[V.p] && V.lv < 5 && !(V.nx && V.nx.lv === V.lv + 1)) vRollNext(V);   // (🔒 los del siguiente nivel)
        // 🧰 su bloque de trabajo
        if (V.job) {
            const t = fg(V.job[0], V.job[1]);
            if (!VPROF[V.p] || t !== VPROF[V.p].job) {                    // se lo quitaron
                if (!V.tr) { vSetProf(m, 'none', null); for (let i = 0; i < 6; i++) addPart({ x: m.x + (Math.random() - .5), y: -m.y + 1.5 + Math.random() * .5, vy: .01, life: 25, size: .12, col: '#888', glow: false }); }
                else V.job = null;
            }
        }
        if (!V.bb && (V.p === 'none' || (VPROF[V.p] && !V.job))) {     // busca uno libre cerca (el suyo, si ya tiene oficio)
            const C = vClaimed();
            const j = vFind(bx, by, 10, 4, function (t, x, y) { return !!VJOB[t] && !C[x + ',' + y] && (V.p === 'none' || VJOB[t] === V.p); });
            if (j) {
                if (V.p === 'none') vSetProf(m, VJOB[fg(j[0], j[1])], j); else V.job = j;
                for (let i = 0; i < 10; i++) addPart({ x: m.x + (Math.random() - .5), y: -m.y + Math.random() * 2, vy: .02, life: 30, size: .12, col: '#59ff7a', glow: true });
            }
        }
        // 🔄 reabastecerse trabajando en su bloque (de día)
        if (V.job && (Number(W().tim) || 0) < 50 && Math.abs(V.job[0] + .5 - m.x) < 3 && Math.abs(V.job[1] - by) < 3 && now - (V.rsAt || 0) > VRESTOCK_MS && V.t.some(function (t) { return t.u > 0; })) {
            V.t.forEach(function (t) { if (t.u >= t.max) t.d = (t.d | 0) + 1; else if (t.d > 0) t.d--; t.u = 0; });
            V.rsAt = now;
            for (let i = 0; i < 6; i++) addPart({ x: V.job[0] + Math.random(), y: V.job[1] + 1 + Math.random() * .3, vy: .02, life: 25, size: .1, col: '#59ff7a', glow: true });
        }
        // a dónde va: huye de los zombies; de noche, a una cama; de día, a veces a su bloque de trabajo
        let go = null, flee = null;
        for (const k in mbwom.mobs) { const z = mbwom.mobs[k]; if (z && z.type === 'zombie' && !(z.dead > 0) && Math.abs(z.x - m.x) < 7 && Math.abs(z.y - m.y) < 3) { flee = z; break; } }
        if (flee) go = { x: m.x + (m.x >= flee.x ? 12 : -12), y: m.y, max: 30, min: .5 };
        else if ((Number(W().tim) || 0) >= 50) { const b = vFind(bx, by, 16, 5, function (t) { return t === 'bed1' || t === 'bed2'; }); if (b) go = { x: b[0] + .5, y: -b[1] - .95, max: 18, min: 1 }; }
        else {
            // 🌾 (granjero) tierra de cultivo vacía cerca: va y vuelve a plantar (con sus semillas)
            if (V.p === 'farmer' && !V.bb) {
                if (V.seeds == null) V.seeds = 8;
                const f = V.seeds > 0 ? vFind(bx, by, 8, 3, function (t, x, y) { return t === 'farm' && fg(x, y + 1) === 'air' && !(npcOn() && npcZoned(x, y)); }) : null;
                if (f) {
                    const fy0 = Math.floor(-m.y + .5);
                    if (Math.abs(f[0] + .5 - m.x) < 1.4 && Math.abs(f[1] + 1 - fy0) <= 1) {
                        setBlock(f[0], f[1] + 1, 'seed'); setCrop(f[0], f[1] + 1, 1); blockSnd('seed', 'place', f[0], f[1] + 1); growParts(f[0], f[1] + 1);
                        V.seeds--; if (typeof worldDirty !== 'undefined') worldDirty = true;
                    } else go = { x: f[0] + .5, y: -(f[1] + 1), max: 16, min: .3 };
                }
            }
            if (!go && V.job && Math.random() < .5) go = { x: V.job[0] + .5, y: -V.job[1] - .95, max: 16, min: 1.5 };
        }
        tmpOf(id).vgo = go;                                             // (no se guarda en el mob: no viaja por la red)
    }
    function vSteer(id, m, d) {                                         // (después de calcTarget: lo lleva a donde quiere ir)
        const g = d.vgo; if (!g) return;
        d.following = true; d.isFrightened = false; d.followPoint.x = g.x; d.followPoint.y = g.y; d.followMax = g.max; d.followMin = g.min;
    }
    // 🧟 los zombies van tras los aldeanos que tienen cerca (si no hay un jugador más cerca)
    function zSteer(id, z) {
        if (z.target != null && !isPl(z.target) && !mbwom.mobs[z.target]) { z.target = null; z.focus = null; }
        if ((S.tick + id.length) % 15) return;
        let best = null, bd2 = 144;
        for (const k in mbwom.mobs) { const v = mbwom.mobs[k]; if (!isVill(v) || v.dead > 0) continue; const dd = Math.pow(v.x - z.x, 2) + Math.pow(v.y - z.y, 2) * 4; if (dd < bd2) { bd2 = dd; best = k; } }
        if (!best) return;
        const tp = isPl(z.target) ? plPos(z.target) : null;
        if (z.target == null || (tp && Math.pow(tp.x - z.x, 2) + Math.pow(tp.y - z.y, 2) * 4 > bd2 + 9)) { z.target = best; z.focus = best; }
    }
    // 🍞 comida: el aldeano recoge la comida que le tiren cerca (hasta 30 puntos; el pan = 5). Para tener un bebé gastan 5 cada uno.
    const VFOOD_MAX = 30, VFEED = 5, VNOFOOD = { rf: 1, se: 1, puff: 1, ppotato: 1, pfish: 1 };
    function vFoodPts(id) {
        if (VNOFOOD[id]) return 0;
        const b = D.blocks[id]; const h = b && b.food && Number(b.food.hunger);
        return h > 0 ? Math.max(1, Math.round(h / 50)) : 0;
    }
    function vEat(id, m) {
        const V = m.mbweVillager; if (V.bb > Date.now() || ((V.food | 0) >= VFOOD_MAX && V.p !== 'farmer') || !S.drops.length) return;
        for (let j = S.drops.length - 1; j >= 0; j--) {
            const d = S.drops[j]; if (!d || (d.age | 0) < FPS) continue;
            if (Math.abs(d.x - m.x) > 1.3 || Math.abs(d.y - (m.y - .9)) > 1.6) continue;
            if (d.id === 'seed' && V.p === 'farmer') {                      // 🌾 (granjero) las semillas, para volver a plantar
                const take = Math.min(d.n | 0, 64 - (V.seeds | 0)); if (take <= 0) continue;
                V.seeds = (V.seeds | 0) + take; d.n -= take; if (d.n <= 0) S.drops.splice(j, 1);
                if (S.mp && d.nid) mpSend({ tipo: 'juego_tomado', nid: d.nid, n: Math.max(0, d.n) });
                sndAt('pop', m.x, m.y); return;
            }
            const pts = vFoodPts(d.id); if (!pts || (V.food | 0) >= VFOOD_MAX) continue;
            const take = Math.max(1, Math.min(d.n | 0, Math.ceil((VFOOD_MAX - (V.food | 0)) / pts)));
            V.food = Math.min(VFOOD_MAX, (V.food | 0) + take * pts);
            d.n = (d.n | 0) - take;
            if (d.n <= 0) S.drops.splice(j, 1);
            if (S.mp && d.nid) mpSend({ tipo: 'juego_tomado', nid: d.nid, n: Math.max(0, d.n) });
            sndAt('pop', m.x, m.y); hearts(m, 2);
            if (typeof worldDirty !== 'undefined') worldDirty = true;
            return;
        }
    }
    // 💕 bebés: dos aldeanos adultos juntos, con comida, y una cama libre cerca (más camas que aldeanos)
    function vBreedTick() {
        if (S.tick % (FPS * 2) !== 7) return;
        const now = Date.now(), L = [];
        for (const k in mbwom.mobs) { const m = mbwom.mobs[k]; if (isVill(m) && !(m.dead > 0)) L.push([k, m]); }
        if (L.length < 2 || L.length >= 60) return;
        const ready = (V) => !(V.bb > now) && !((V.bt || 0) > now) && (V.food | 0) >= VFEED;
        for (let i = 0; i < L.length; i++) {
            const A = L[i][1], VA = A.mbweVillager; if (!ready(VA)) continue;
            const B = L.filter(function (q, j) { return j !== i && ready(q[1].mbweVillager) && Math.abs(q[1].x - A.x) < 4 && Math.abs(q[1].y - A.y) < 2; })[0];
            if (!B) continue;
            const bx = Math.floor(A.x), by = Math.floor(-A.y + .1);
            let beds = 0; for (let y = by - 6; y <= by + 6; y++) for (let x = bx - 16; x <= bx + 16; x++) if (fg(x, y) === 'bed1') beds++;
            const pop = L.filter(function (q) { return Math.abs(q[1].x - A.x) <= 16 && Math.abs(q[1].y - A.y) <= 6; }).length;
            if (beds <= pop) continue;                                    // (no hay cama libre para el bebé)
            const VB = B[1].mbweVillager;
            VA.food -= VFEED; VB.food -= VFEED;
            VA.bt = VB.bt = now + VBREED_MS;
            const kid = spawnMob('spawnskin', (A.x + B[1].x) / 2, A.y, { skin: VSKIN_BABY, aggro: 'passive', parents: [L[i][0], B[0]], mbweVillager: Object.assign(vNew('none'), { bb: now + VBABY_MS }) });
            hearts(A, 6); hearts(B[1], 6);
            if (kid && typeof worldDirty !== 'undefined') worldDirty = true;
            return;
        }
    }
    // 🧟‍♂️ aldeano zombie
    function zvMake(v) {                                                // (un zombie mató a un aldeano)
        const df = String(W().difficulty || 'normal');
        const ch = df === 'hard' ? 1 : df === 'normal' ? .5 : 0;
        if (Math.random() >= ch) return null;
        const V = JSON.parse(JSON.stringify(v.mbweVillager)); V.job = null;
        const id = spawnMob('zombie', v.x, v.y, { mbweZV: { v: V, skin: String(v.skin || VSKIN.none) } });
        sndAt('zombie1', v.x, v.y);
        return id;
    }
    function zvCureStart(z, uid) {
        const Z = z.mbweZV; if (!Z || !(Z.wk > Date.now()) || Z.cure) return false;
        Z.cure = { at: Date.now() + VCURE_MS, by: uid };
        z.target = null; z.focus = null;
        return true;
    }
    function zvTick(id, z) {
        const Z = z.mbweZV;
        if (Z.cure) {
            z.target = null; z.focus = null; z.aggressiveness = 0;
            if (S.tick % 6 === 0) addPart({ x: z.x + (Math.random() - .5) * .8, y: -z.y + .5 + Math.random() * 1.5, vy: .015, life: 25, size: .11, col: Math.random() < .5 ? '#ff4d7a' : '#c86bff', glow: true });
            if (Date.now() >= Z.cure.at) {                                // ✨ curado: vuelve a ser aldeano (con su oficio y sus tradeos)
                const V = Z.v || vNew('none'); V.cured = V.cured || {}; if (Z.cure.by) V.cured[Z.cure.by] = 1;
                const vid = spawnMob('spawnskin', z.x, z.y, { skin: Z.skin || vSkinOf(V.p), aggro: 'passive', mbweVillager: V });
                delete mbwom.mobs[id]; S.tmp.delete(id);
                for (let i = 0; i < 14; i++) addPart({ x: z.x + (Math.random() - .5), y: -z.y + Math.random() * 2, vy: .02, life: 35, size: .13, col: '#ffd84a', glow: true });
                if (Z.cure.by === lockMeUid()) flashMsg('✨ ' + tr('vill_cured', 'You cured the villager! He will give you a discount.'));
                return vid;
            }
        }
        return null;
    }
    // (cada paso) — lo de los aldeanos que no va mob por mob
    function tickVillagers() {
        if (!villOn()) { if (S.vWin) vWinClose(); return; }
        vWinTick();
        if (S.vShake) { const sm = mbwom.mobs[S.vShake.id]; if (sm) sm.direction = (S.tick >> 2) & 1; if (S.tick > S.vShake.until) S.vShake = null; }
        if (mpFollow()) return;
        if (S.tick % 30 === 3) for (const k in mbwom.mobs) {
            const m = mbwom.mobs[k];
            if (m && m.type === 'spawnskin' && !m.mbweVillager && m.skin != null) vAdopt(m);
            else if (isVill(m) && VPROF[m.mbweVillager.p] && !(Array.isArray(m.mbweVillager.t) && m.mbweVillager.t.length)) vSetProf(m, m.mbweVillager.p, null);   // (puesto con oficio desde el Mob Browser)
        }
        for (const k in mbwom.mobs) { const z = mbwom.mobs[k]; if (isZVill(z)) zvTick(k, z); }
        vBreedTick();
    }
    // (lo llama el ciclo de los mobs, después de decidir a quién sigue cada uno)
    function villMobHook(id, c, d) {
        if (isVill(c)) {
            if ((S.tick + (d.salt | 0) * 7) % FPS === 0 || d.vgo === undefined) vThink(id, c);
            vSteer(id, c, d);
        } else if (c.type === 'zombie') zSteer(id, c);
    }
    // ------------------------------------------------------------------ 🤖 NPCs (mod)
    //  "Jugadores" de mentira para que el servidor se vea vivo. Por dentro son spawnskins (un mob) con sus datos en mbweNPC,
    //  pero jugando se dibujan como jugadores (su skin con animación, armadura, lo que traen en la mano y su nombre).
    //  · Nombre y skin al azar, únicos. Aparecen con armadura e items al azar (cosas que se consiguen jugando).
    //  · Solo aparecen cerca de jugadores conectados; si se quedan lejos de todos un rato, se van ("left the game").
    //  · Caminan, a veces se acercan a los jugadores, recogen lo que hay en el suelo, se ponen lo mejor que tienen y comen.
    //  · Al morir sueltan todo lo que traen y después de un rato vuelven (con otras cosas al azar).
    //  · Salen en la lista de jugadores como uno más; solo el anfitrión puede abrir su inventario (nadie ve que son NPCs).
    //  · No cuentan para el límite de jugadores; en la lista de servidores sí se suman a los que hay.
    //  Datos: mundo.mbweNpcCfg { n: cuántos, diff } · mundo.mbweNPCs { id: { n, sk, inv, armors, sel, fd, on, s, back, kills, deaths } }
    //         el mob: { type: 'spawnskin', skin, mbweNPC: { id } }
    const npcOn = () => modOn('npcs');
    const isNpc = (m) => !!(m && m.type === 'spawnskin' && m.mbweNPC && typeof m.mbweNPC === 'object' && m.mbweNPC.id);
    function npcCfg() {
        const c = (W() && W().mbweNpcCfg) || {}, n = c.n == null ? 3 : Number(c.n);
        return { n: Math.max(0, Math.min(10, isFinite(n) ? n | 0 : 3)), diff: /^(easy|normal|hard)$/.test(c.diff) ? c.diff : 'normal' };
    }
    function npcSetCfg(c) {
        if (!modBoss() || !c) return false;
        const cur = npcCfg();
        const nc = { n: c.n != null && isFinite(Number(c.n)) ? Math.max(0, Math.min(10, Number(c.n) | 0)) : cur.n, diff: /^(easy|normal|hard)$/.test(c.diff) ? c.diff : cur.diff };
        W().mbweNpcCfg = nc;
        if (S.mp) mpSend({ tipo: 'juego_mods', m: cleanMods(modTable()), npc: nc });
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        npcRoomCount();
        return true;
    }
    function npcRoster() { const w = W(); if (!w.mbweNPCs || typeof w.mbweNPCs !== 'object') w.mbweNPCs = {}; return w.mbweNPCs; }
    const npcRand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    const npcPick = (L) => L[Math.floor(Math.random() * L.length)];
    // 🏷 nombres al azar (como los de la gente de verdad), sin repetir con otros NPCs ni con jugadores
    const NPC_A = ['Shadow', 'Pixel', 'Dark', 'Epic', 'Blaze', 'Frost', 'Ender', 'Turbo', 'Lucky', 'Cyber', 'Crafty', 'Ninja', 'Storm', 'Toxic', 'Rocky', 'Lava', 'Iron', 'Night', 'Super', 'Mega', 'Silent', 'Golden', 'Crazy', 'Wild', 'Tiny', 'Sky', 'Red', 'Blue', 'Green', 'Diamond', 'Block', 'Cookie', 'Ghost', 'Rapid', 'Hyper', 'Cool', 'Happy', 'Angry', 'Sneaky', 'Fire'];
    const NPC_B = ['Wolf', 'Gamer', 'Miner', 'Slayer', 'Builder', 'Hunter', 'King', 'Craft', 'Fox', 'Dragon', 'Pro', 'Panda', 'Knight', 'Rider', 'Cat', 'Boss', 'Blade', 'Bear', 'Hawk', 'Shark', 'Tiger', 'Wizard', 'Player', 'Pickaxe', 'Sword', 'Bunny', 'Owl', 'Lion', 'Llama', 'Taco', 'Potato', 'Noodle', 'Penguin', 'Frog', 'Duck', 'Viking'];
    function npcTaken() {
        const t = {}, add = (n) => { if (n) t[String(n).toLowerCase()] = 1; };
        add(myNameNet());
        const R = npcRoster(); Object.keys(R).forEach(function (k) { add(R[k] && R[k].n); });
        const P = W().mbwePlayers || {}; Object.keys(P).forEach(function (k) { add(P[k] && P[k].name); });
        const N = window.mbwMpPlay; if (N && N.remotes) Object.keys(N.remotes).forEach(function (k) { add(N.remotes[k].name); });
        (window.roomPlayers || []).forEach(function (p) { add(p && (p.name || p.username)); });
        return t;
    }
    function npcName() {
        const taken = npcTaken();
        for (let i = 0; i < 60; i++) {
            const a = npcPick(NPC_A), b = npcPick(NPC_B), d = npcRand(1, 999), f = Math.random();
            let n = f < .28 ? a + b : f < .5 ? a + '_' + b + (d % 100) : f < .7 ? (a + b).toLowerCase() + d : f < .82 ? 'xX' + a + b + 'Xx' : f < .92 ? b + a + (d % 10) : a.toLowerCase() + '_' + b.toLowerCase();
            n = n.slice(0, 16);
            if (!taken[n.toLowerCase()]) return n;
        }
        return 'Player' + npcRand(1000, 99999);
    }
    // 🧑 skin al azar de Mine Blocks (si una no existe, se cambia por otra; nunca una de aldeano)
    function npcSkin() {
        const used = {}; const R = npcRoster(); Object.keys(R).forEach(function (k) { if (R[k] && R[k].sk) used[R[k].sk] = 1; });
        const vs = {}; Object.keys(VSKIN).forEach(function (k) { vs[VSKIN[k]] = 1; }); vs[VSKIN_BABY] = 1;
        for (let i = 0; i < 30; i++) { const s = String(npcRand(1000, 76000)); if (!used[s] && !vs[s]) return s; }
        return String(npcRand(1000, 76000));
    }
    // 🎒 lo que traen: armadura e items al azar (todo se puede conseguir jugando: nada de bloques especiales)
    const NPC_TIER = [['Leather', 30], ['Gold', 15], ['Iron', 30], ['Diamond', 14]];
    const NPC_ARMP = ['Cap', 'Shirt', 'Pants', 'Shoes'];
    const NPC_WEAP = ['WoodenSword', 'StoneSword', 'StoneSword', 'IronSword', 'IronSword', 'GoldSword', 'DiamondSword', 'StoneAxe', 'IronAxe'];
    const NPC_TOOL = ['WoodenPickaxe', 'StonePickaxe', 'StonePickaxe', 'IronPickaxe', 'DiamondPickaxe', 'WoodenAxe', 'StoneAxe', 'IronAxe'];
    const NPC_FOOD = [['bread', 2, 10], ['cbeef', 2, 8], ['cpork', 2, 8], ['cchicken', 2, 8], ['ap', 1, 6], ['cookie', 4, 16], ['carrot', 3, 12]];
    const NPC_BLK = [['dt', 16, 64], ['cs', 16, 64], ['wp', 8, 48], ['wd', 4, 24], ['sd', 8, 32], ['r', 8, 32]];
    const NPC_MISC = [['th', 4, 24], ['cl', 2, 16], ['ii', 1, 8], ['gi', 1, 6], ['dm', 1, 3], ['arrow', 4, 24], ['bow', 1, 1], ['st', 4, 16], ['ladder', 2, 12], ['topaz', 1, 5], ['fiber', 2, 12], ['feather', 1, 8], ['bone', 1, 6], ['gs', 4, 16]];
    const npcIt = (id, n) => [id, Math.max(1, Math.min(maxStack(id), n | 0)), 0, {}];
    function npcKit() {
        const inv = []; for (let i = 0; i < 45; i++) inv.push(empty());
        const tier = () => { let r = Math.random() * 89; for (const t of NPC_TIER) { r -= t[1]; if (r <= 0) return t[0]; } return 'Iron'; };
        const armors = NPC_ARMP.map(function (p) { return Math.random() < .68 ? [tier() + p, 0, {}] : ['air', 0, {}]; });
        if (Math.random() < .9) inv[0] = npcIt(npcPick(NPC_WEAP), 1);
        if (Math.random() < .75) inv[1] = npcIt(npcPick(NPC_TOOL), 1);
        const fd = npcPick(NPC_FOOD); inv[2] = npcIt(fd[0], npcRand(fd[1], fd[2]));
        const bl = npcPick(NPC_BLK); inv[3] = npcIt(bl[0], npcRand(bl[1], bl[2]));
        if (Math.random() < .5) { const f2 = npcPick(NPC_FOOD); inv[4] = npcIt(f2[0], npcRand(f2[1], f2[2])); }
        const n = npcRand(2, 7);
        for (let i = 0; i < n; i++) { const q = npcPick(NPC_MISC); const slot = npcRand(9, 44); if (isEmpty(inv[slot])) inv[slot] = npcIt(q[0], npcRand(q[1], q[2])); }
        return { inv: inv, armors: armors };
    }
    function npcNew() {
        const k = npcKit();
        return { n: npcName(), sk: npcSkin(), inv: k.inv, armors: k.armors, sel: 0, fd: 20, on: 0, s: 1, back: 0, kills: 0, deaths: 0, born: Date.now() };
    }
    // ⚔ lo mejor que traen: el arma que más pega en la mano, la mejor armadura puesta
    const NPC_ARM_RANK = { Leather: 1, Gold: 2, Iron: 3, Diamond: 4, Dragon: 5 };
    const armRank = (id) => { const m = /^(Leather|Gold|Iron|Diamond|Dragon)(Cap|Shirt|Pants|Shoes)$/.exec(String(id || '')); return m ? NPC_ARM_RANK[m[1]] : 0; };
    const armPart = (id) => { const m = /(Cap|Shirt|Pants|Shoes)$/.exec(String(id || '')); return m ? NPC_ARMP.indexOf(m[1]) : -1; };
    const hitOf = (id) => { const h = bd(id, 'hitStrength'); return h == null ? 0 : Number(h) || 0; };
    function npcFood(id) { const fd = bd(id, 'food'); return fd && !VNOFOOD[id] ? { f: (Number(fd.hunger) || 0) / 50, h: Number(fd.health) || 0 } : null; }
    function npcEquip(R, keepSel) {
        const inv = R.inv; let best = -1, bh = 0;
        for (let i = 0; i < 45; i++) { const it = inv[i]; if (isEmpty(it)) continue; const h = hitOf(it[0]); if (h > bh) { bh = h; best = i; } }
        if (best >= 9 && !keepSel) { const sw = inv[0]; inv[0] = inv[best]; inv[best] = sw; best = 0; }   // (a la hotbar)
        if (!keepSel) R.sel = best >= 0 ? best : (R.sel | 0);
        for (let i = 0; i < 45; i++) {                                    // (armadura mejor que la puesta: se la pone)
            const it = inv[i]; if (isEmpty(it)) continue;
            const p = armPart(it[0]); if (p < 0) continue;
            const cur = R.armors[p]; const cr = cur && cur[0] !== 'air' ? armRank(cur[0]) : 0;
            if (armRank(it[0]) > cr) { inv[i] = cr ? [cur[0], 1, cur[1] || 0, cur[2] || {}] : empty(); R.armors[p] = [it[0], it[2] || 0, it[3] || {}]; }
        }
    }
    // (del registro al mob: armadura, lo de la mano, cuánto pega)
    function npcSync(m) {
        const R = npcRoster()[m.mbweNPC.id]; if (!R) return;
        m.skin = R.sk;
        m.armor = R.armors.map(function (a) { return a && a[0] && a[0] !== 'air' ? [a[0], 1, a[1] || 0, a[2] || {}] : null; });
        const h = R.inv[R.sel | 0];
        m.handItems = [isEmpty(h) ? null : [h[0], 1, h[2] || 0, h[3] || {}], null];
        m.handDropChances = [0, 0]; m.armorDropChances = [0, 0, 0, 0]; m.defaultDrops = false; m.drops = [];
        m.attackDamage = Math.max(1, Math.round((hitOf(h && h[0]) || 1) * npcDiff().dmg));   // (⚔ con la dificultad de los NPCs)
        m.name = undefined;
        m.mbweNPC.n = R.n; m.mbweNPC.fd = R.fd;                           // (los demás jugadores no tienen la lista: su nombre va en el mob)
    }
    function npcGive(R, id, n, dmg, ex) {                                // (como addToInventory, pero en el suyo)
        const L = R.inv, max = maxStack(id); let left = n | 0;
        for (let i = 0; i < 45 && left > 0; i++) { const it = L[i]; if (!isEmpty(it) && it[0] === id && (Number(it[2]) || 0) === (Number(dmg) || 0) && sameExtras(it[3], ex) && it[1] < max) { const q = Math.min(left, max - it[1]); it[1] += q; left -= q; } }
        for (let i = 0; i < 45 && left > 0; i++) if (isEmpty(L[i])) { const q = Math.min(left, max); L[i] = [id, q, dmg || 0, JSON.parse(JSON.stringify(ex || {}))]; left -= q; }
        return left;
    }
    // 👥 jugadores de verdad (yo y los demás) en esta dimensión
    function npcReal() {
        const w = W(), out = [];
        if (S.playing && !(w.dead > 0) && w.gamemode != 3) out.push({ id: PLAYER_ID, x: Number(w.worldX), y: Number(w.worldY) });
        const N = window.mbwMpPlay;
        if (S.mp && N && N.remotes) Object.keys(N.remotes).forEach(function (k) { const r = remoteOf(RP + k); if (r) out.push({ id: RP + k, x: Number(r.tx), y: Number(r.ty), name: r.name }); });
        return out;
    }
    function npcMobOf(key) { for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (isNpc(m) && m.mbweNPC.id === key) return id; } return null; }
    function npcAnnounce(name, joined) {
        const t = joined ? '→ ' + tr('mpplay_joined', '{name} joined the game').replace('{name}', name) : '← ' + tr('mpplay_left', '{name} left the game').replace('{name}', name);
        say(t);
        if (S.mp) mpSend({ tipo: 'juego_sys', autor: name, k: 'npc', t: t });
    }
    // 📍 dónde aparece: entre 16 y 30 bloques de un jugador de verdad, en el suelo (nada de agua ni lava)
    function npcSpawnSpot(p) {
        for (let i = 0; i < 14; i++) {
            const x = Math.floor(p.x + (Math.random() < .5 ? -1 : 1) * npcRand(16, 30));
            if (x < 2 || !mbwom.scene[x]) continue;
            const top = colTop(x); if (top < 2) continue;
            const below = fg(x, top - 1);
            if (!below || below === 'air' || bd(below, 'liquidCollision') == 1 || below === 'la' || below === 'fire' || below === 'ct') continue;
            if (Math.abs(top - (-p.y)) > 25) continue;                     // (no en lo alto de una montaña lejos ni en un hoyo)
            return { x: x + .5, y: -top };
        }
        return null;
    }
    function npcSpawn(key, R, p) {
        const sp = npcSpawnSpot(p); if (!sp) return null;
        npcEquip(R);
        const id = spawnMob('spawnskin', sp.x, sp.y, { skin: R.sk, aggro: 'passive', mbweNPC: { id: key } });
        const m = mbwom.mobs[id]; if (!m) return null;
        m.health = isFinite(Number(R.hp)) && R.hp > 0 ? Math.min(20, Number(R.hp)) : 20;
        npcSync(m);
        R.on = 1; R.s = mbwom.currentScene || 1; R.far = 0;
        if (R.dth) tmpOf(id).npcBack = Date.now() + npcRand(2, 5) * 1000;   // (↩ en un momento escribe /back)
        if (!(R.ach2 > 0)) { R.ach2 = 1; tmpOf(id).achInv = Date.now() + npcRand(3, 9) * 1000; }   // (🏆 "Open the inventory")
        npcAnnounce(R.n, true);
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return id;
    }
    function npcDespawn(id, m, R) {
        R.hp = Number(m.health) || 20; R.on = 0;
        delete mbwom.mobs[id]; S.tmp.delete(id);
        if (S.mp && window.mbwMpPlay && window.mbwMpPlay.mobGone) window.mbwMpPlay.mobGone(id);
        npcAnnounce(R.n, false);
    }
    // ⏱ cada 2 s (el que lleva la partida): que estén los que tienen que estar, cerca de los jugadores
    function tickNpcs() {
        if (S.tick % (FPS * 5) === 13) npcRoomCount();                 // (la lista de servidores: si cambió)
        if (!npcOn() || mpFollow() || S.tick % (FPS * 2) !== 11) return;
        const cfg = npcCfg(), R = npcRoster(), sc = mbwom.currentScene || 1, now = Date.now();
        // (ahora llevo yo la partida: los NPCs que ya andan por aquí se quedan con su nombre, no salen otros nuevos en su lugar)
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (isNpc(m) && !R[m.mbweNPC.id] && m.mbweNPC.n && !(m.dead > 0)) npcAdopt(m); }
        let keys = Object.keys(R).sort(function (a, b) { return (npcMobOf(b) ? 1 : 0) - (npcMobOf(a) ? 1 : 0); });   // (si sobran, se van primero los que no están)
        while (keys.length < cfg.n) { const k = 'npc' + npcRand(100000, 999999); if (!R[k]) { R[k] = npcNew(); keys.push(k); } }
        if (keys.length > cfg.n) {                                          // (bajaron cuántos: se van los que sobran)
            keys.slice(cfg.n).forEach(function (k) { const mid = npcMobOf(k); if (mid) npcDespawn(mid, mbwom.mobs[mid], R[k]); delete R[k]; });
            keys = keys.slice(0, cfg.n);
        }
        const P = npcReal(), PL = P.slice();
        // ✏ Crystal editando en vivo: donde está mirando también cuenta (los NPCs de por ahí no se van)
        const LB = window.mbwMpPlay && window.mbwMpPlay.liveBy;
        if (LB && now - LB.t < 15000 && isFinite(LB.x) && isFinite(LB.y) && (LB.s || 1) === sc) PL.push({ id: 'live', x: LB.x, y: LB.y });
        keys.forEach(function (k) {
            const E = R[k]; if (!E) return;
            const mid = npcMobOf(k);
            if (mid) {
                const m = mbwom.mobs[mid];
                const near = PL.some(function (p) { return Math.abs(p.x - m.x) < 90 && Math.abs(p.y - m.y) < 60; });
                E.far = near ? 0 : (E.far | 0) + 2;
                if (E.far >= 60 && !(m.dead > 0)) npcDespawn(mid, m, E);
                return;
            }
            if (E.on && E.s !== sc) return;                                // (está en otra dimensión)
            if (E.on && E.s === sc) E.on = 0;                              // (su mob ya no está: se fue)
            if (!P.length || (E.back || 0) > now) return;
            if (Math.random() < .5) npcSpawn(k, E, npcPick(P));           // (no todos a la vez)
        });
    }
    // (un NPC que anda por aquí pero no está en mi lista: lo anoto con lo que trae puesto y en la mano)
    function npcAdopt(m) {
        const k = npcKit();
        if (Array.isArray(m.armor)) m.armor.forEach(function (a, i) { if (i < 4) k.armors[i] = a && a[0] ? [a[0], a[2] || 0, a[3] || {}] : ['air', 0, {}]; });
        const h = Array.isArray(m.handItems) && m.handItems[0]; if (h && h[0]) k.inv[0] = [h[0], 1, h[2] || 0, h[3] || {}];
        return (npcRoster()[m.mbweNPC.id] = { n: String(m.mbweNPC.n), sk: String(m.skin || npcSkin()), inv: k.inv, armors: k.armors, sel: 0, fd: Number(m.mbweNPC.fd) || 20, on: 1, s: mbwom.currentScene || 1, back: 0, kills: 0, deaths: 0, born: Date.now(), hp: Number(m.health) || 20 });
    }
    // 🧠 cada segundo, cada uno: recoger, comer, a dónde ir
    function npcThink(id, m) {
        let R = npcRoster()[m.mbweNPC.id];
        if (!R) {                                                          // (ahora llevo yo la partida y no lo tenía: lo anoto)
            if (!m.mbweNPC.n) { delete mbwom.mobs[id]; S.tmp.delete(id); return; }
            R = npcAdopt(m);
        }
        const d = tmpOf(id), now = Date.now();
        // (la skin no existe: otra)
        try { const im = typeof window.getSpawnskinImage === 'function' ? window.getSpawnskinImage(R.sk) : null; if (im && im.hasFailed && (R.skt | 0) < 6) { R.skt = (R.skt | 0) + 1; R.sk = npcSkin(); m.skin = R.sk; } } catch (e) { /* nada */ }
        // 🍗 hambre y vida: comen cuando tienen hambre o poca vida; con la panza llena se curan solos
        d.nt = (d.nt | 0) + 1;
        if (d.nt % 30 === 0) R.fd = Math.max(0, (R.fd == null ? 20 : R.fd) - 1);
        if ((R.fd < 14 || m.health < 12) && !d.eat && !(d.eatAt > now) && (!d.fight || m.health < 8)) npcEatStart(id, m, d, R);
        if (R.fd >= 17 && m.health < maxHealth(m) && d.nt % 4 === 0) m.health = Math.min(maxHealth(m), m.health + 1);
        // 🧲 lo que hay en el suelo, cerca: se lo lleva
        let goDrop = null, gd2 = 64;
        for (let j = S.drops.length - 1; j >= 0; j--) {
            const q = S.drops[j]; if (!q || (q.age | 0) < FPS * .4) continue;
            const dx = q.x - m.x, dy = q.y - (m.y - .5), dd = dx * dx + dy * dy;
            if (dd < 2.6) {
                const left = npcGive(R, q.id, q.n, q.dmg, q.ex);
                if (left < q.n) {
                    q.n = left; if (q.n <= 0) S.drops.splice(j, 1);
                    if (S.mp && q.nid) mpSend({ tipo: 'juego_tomado', nid: q.nid, n: Math.max(0, q.n) });
                    sndAt('pop', m.x, m.y, { vary: .4 });
                }
            } else if (dd < gd2 && Math.abs(dy) < 4) { gd2 = dd; goDrop = q; }
        }
        npcEquip(R, !!d.eat); npcSync(m);
        if (d.dig) m.handItems = d.dig.tool ? [[d.dig.tool, 1, 0, {}], null] : [null, null];   // (⛏ picando: sigue con la herramienta correcta en la mano)
        R.hp = m.health;
        if (d.eat) { d.npcGo = null; return; }                            // 🍗 comiendo: quieto, como un jugador
        npcBackThink(id, m, d, R);                                         // ↩ /back (al morir)
        if (!d.fight && d.nt % 5 === 2) npcCraft(R);                       // 🛠 craftea lo que le sirve
        // 🚶 a dónde va: ⚔ peleando, tras el jugador; si no, a lo que hay en el suelo; 🪓⛏📦 lo que esté haciendo; a veces con
        //    un jugador; si no, pasea
        if (npcFightThink(id, m, d, now)) return;
        let go = null;
        if (goDrop && !d.dig && !(d.act && d.act.k === 'mine')) go = { x: goDrop.x, y: goDrop.y, max: 12, min: .3 };   // (minando no se sale del pozo)
        else if (npcActThink(id, m, d, R, now)) return;
        else {
            if (!d.npcPlan || now > d.npcPlan.until) {
                const P = npcReal(), near = P.filter(function (p) { return Math.abs(p.x - m.x) < 26 && Math.abs(p.y - m.y) < 8; });
                if (near.length && Math.random() < .4) d.npcPlan = { who: npcPick(near).id, until: now + npcRand(8000, 20000) };
                else d.npcPlan = { x: m.x + (Math.random() < .5 ? -1 : 1) * npcRand(3, 14), until: now + npcRand(4000, 10000) };
            }
            const pl = d.npcPlan;
            if (pl.who) { const pp = plPos(pl.who); if (pp) go = { x: pp.x, y: pp.y, max: 26, min: npcRand(2, 5) }; else d.npcPlan = null; }
            else if (pl.x != null) go = { x: pl.x, y: m.y, max: 20, min: .8 };
        }
        d.npcGo = go;
    }
    function npcSteer(id, m, d) {
        const g = d.npcGo; if (!g) return;
        d.following = true; d.isFrightened = false; d.followPoint.x = g.x; d.followPoint.y = g.y; d.followMax = g.max; d.followMin = g.min;
    }
    function npcMobHook(id, c, d) {                                      // (lo llama el ciclo de los mobs)
        if ((S.tick + (d.salt | 0) * 5) % FPS === 0 || (d.npcGo === undefined && !(d.nextThink > S.tick))) npcThink(id, c);
        if (npcEatStep(id, c, d)) return;                                  // 🍗 comiendo: quieto
        if (npcDigStep(id, c, d)) return;                                  // ⛏ picando: quieto
        if (d.fight) npcFightBuild(id, c, d);                              // ⚔ torre / puente
        npcSteer(id, c, d);
    }
    // 💀 al morir: suelta todo y vuelve en un rato con otras cosas
    function npcDied(id, m) {
        const R = npcRoster()[m.mbweNPC.id]; if (!R) return;
        const drop = (it) => { if (!isEmpty(it)) addDrop(it[0], m.x + (Math.random() - .5) * .6, m.y - .5, it[1] | 0, it[2] || 0, it[3] || {}); };
        R.inv.forEach(drop);
        R.armors.forEach(function (a) { if (a && a[0] && a[0] !== 'air') drop([a[0], 1, a[1] || 0, a[2] || {}]); });
        m.handItems = []; m.armor = []; m.drops = []; m.defaultDrops = false;
        let by = null; const L = m.lastDamageID;
        if (L === PLAYER_ID) by = myNameNet(); else if (isRemoteId(L)) { const r = remoteOf(L); by = r && r.name; } else if (L && mbwom.mobs[L]) { const k = mbwom.mobs[L]; by = isNpc(k) ? (npcRoster()[k.mbweNPC.id] || {}).n : (D.mobs[k.type] && D.mobs[k.type].name) || k.type; }
        if (by && L && mbwom.mobs[L] && isNpc(mbwom.mobs[L])) { const KR = npcRoster()[mbwom.mobs[L].mbweNPC.id]; if (KR) KR.kills = (KR.kills | 0) + 1; }
        const t = '☠ ' + (by ? tr('npc_slain', '{name} was slain by {by}').replace('{name}', R.n).replace('{by}', by) : tr('npc_died', '{name} died').replace('{name}', R.n));
        say(t); if (S.mp) mpSend({ tipo: 'juego_sys', autor: R.n, k: 'npc', t: t });
        const k = npcKit(); R.inv = k.inv; R.armors = k.armors; R.sel = 0; R.fd = 20; R.hp = 20;
        R.deaths = (R.deaths | 0) + 1; R.on = 0; R.back = Date.now() + npcRand(8, 16) * 1000;   // (vuelve rápido)
        // ↩ dónde murió: al volver usa /back para ir por sus cosas (si no murió en lava, en el vacío o ahogado)
        const fx = Math.floor(m.x), fy = Math.floor(-m.y + .5), bad = (t0) => t0 === 'la' || bd(t0, 'liquid') == 1;
        R.dth = (fy < 3 || bad(fg(fx, fy)) || bad(fg(fx, fy + 1)) || bad(fg(fx, fy - 1))) ? null : { x: Number(m.x), y: Number(m.y), s: mbwom.currentScene || 1, t: Date.now() };
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    // ⚔ (NPCs, parte 2) peleas: SOLO A VECES atacan a un jugador de verdad que tengan cerca (más seguido en difícil), y siempre
    //    se defienden si les pegan. Nunca a otro NPC ni a alguien en creativo o espectador. Mientras pelean ponen bloques para
    //    subir a donde estás o para cruzar un hueco (los bloques se quedan). Nada dentro de una zona protegida (My Zone).
    const NPC_DIFF = { easy: { p: .05, dmg: .6, reach: 9, cd: 2 }, normal: { p: .1, dmg: 1, reach: 12, cd: 1.5 }, hard: { p: .2, dmg: 1.3, reach: 16, cd: 1.1 } };   // (cd: segundos entre golpes, como un jugador)
    const npcDiff = () => NPC_DIFF[npcCfg().diff] || NPC_DIFF.normal;
    const NPC_BUILD = { dt: 1, cs: 1, wp: 1, wd: 1, r: 1, gs: 1 };
    function npcZoned(x, y) {
        if (!modOn('myzone')) return false;
        const L = zonesHere();
        for (let i = 0; i < L.length; i++) { const rc = L[i].rc; if (x >= rc.x0 && x <= rc.x1 && y >= rc.y0 && y <= rc.y1) return true; }
        return false;
    }
    function npcCanHit(pid) {                                            // (¿a ese jugador se le puede pelear?)
        if (pid === PLAYER_ID) { const w = W(); return S.playing && !(w.dead > 0) && (w.gamemode == 0 || w.gamemode == 2) && !effLv('invisibility'); }
        const r = remoteOf(pid); return !!(r && (r.gm == 0 || r.gm == 2));
    }
    function npcFightStart(id, m, d, who, secs) {
        d.fight = { who: who, until: Date.now() + secs * 1000 };
        m.aggro = 'hostile'; m.target = who; m.focus = who; m.aggressiveness = 1;
    }
    function npcFightEnd(m, d) {
        d.fight = null; d.fightCd = Date.now() + npcRand(30, 70) * 1000;
        m.aggro = 'passive'; m.target = null; m.focus = null; m.aggressiveness = 0;
    }
    // (cada segundo) ¿pelea? true = está peleando (y ya sabe a dónde ir)
    function npcFightThink(id, m, d, now) {
        const hb = d.npcHitBy;
        if (hb && now - hb.at < 4000 && isPl(hb.who) && npcCanHit(hb.who) && (!d.fight || d.fight.who !== hb.who)) npcFightStart(id, m, d, hb.who, npcRand(20, 40));   // (le pegaron: se defiende)
        d.npcHitBy = null;
        if (!d.fight && !(d.fightCd > now) && now - (d.fightRoll || 0) >= 1000) {   // (se decide una vez por segundo)
            d.fightRoll = now;
            const D0 = npcDiff();
            const P = npcReal().filter(function (p) { return Math.abs(p.x - m.x) < D0.reach && Math.abs(p.y - m.y) < 6 && npcCanHit(p.id); });
            if (P.length && Math.random() < D0.p / 6) npcFightStart(id, m, d, npcPick(P).id, npcRand(15, 40));
        }
        const F = d.fight; if (!F) return false;
        const tp = plPos(F.who);
        if (!tp || !npcCanHit(F.who) || now > F.until || Math.abs(tp.x - m.x) > 32 || Math.abs(tp.y - m.y) > 20) { npcFightEnd(m, d); return false; }
        m.aggro = 'hostile'; m.target = F.who; m.focus = F.who; m.aggressiveness = 1;
        d.npcGo = { x: tp.x, y: tp.y, max: 32, min: .3 };
        return true;
    }
    function npcBuildItem(R) { for (let i = 0; i < 45; i++) { const it = R.inv[i]; if (!isEmpty(it) && NPC_BUILD[it[0]]) return i; } return -1; }
    function npcPut(R, x, y) {                                           // (pone un bloque suyo; false = no pudo)
        if (x < 0 || y < 1 || fg(x, y) !== 'air' || npcZoned(x, y)) return false;
        const i = npcBuildItem(R); if (i < 0) return false;
        const it = R.inv[i];
        setBlock(x, y, it[0]); blockSnd(it[0], 'place', x, y);
        it[1]--; if (it[1] <= 0) R.inv[i] = empty();
        npcAch(R, 1);                                                      // 🏆 "Place a block"
        return true;
    }
    // (cada paso, peleando) subir a donde está el jugador o cruzar un hueco poniendo bloques
    function npcFightBuild(id, m, d) {
        const F = d.fight; if (!F || (d.putAt | 0) > S.tick || m.dead > 0) return;
        const tp = plPos(F.who); if (!tp) return;
        const R = npcRoster()[m.mbweNPC.id]; if (!R) return;
        const bx = Math.floor(m.x), fy = Math.floor(-m.y + .5), ty = Math.floor(-tp.y + .1), dx = tp.x - m.x;
        const onGround = solidAt(bx, fy - 1);
        // ⬆ está arriba de mí (2 o más) y cerca: torre debajo de mí
        if (ty - fy >= 2 && Math.abs(dx) < 3 && onGround && !solidAt(bx, fy + 1) && !solidAt(bx, fy + 2) && fg(bx, fy) === 'air') {
            m.y -= 1; m.speedY = 0;
            if (npcPut(R, bx, fy)) { d.putAt = S.tick + Math.round(FPS * .45); d.swing = 8; return; }
            m.y += 1; return;
        }
        // ➡ un hueco enfrente (y el jugador más o menos a mi altura, del otro lado): puente
        const dir = dx > 0 ? 1 : -1, nx = bx + dir;
        if (Math.abs(dx) > 1.5 && Math.abs(ty - fy) <= 2 && onGround && !solidAt(nx, fy - 1) && !solidAt(nx, fy - 2) && fg(nx, fy) === 'air' && fg(nx, fy + 1) === 'air') {
            if (npcPut(R, nx, fy - 1)) { d.putAt = S.tick + Math.round(FPS * .45); d.swing = 8; }
        }
    }
    // 🪓⛏📦 (NPCs, parte 3) cuando hay un jugador de verdad cerca: talan árboles, hacen pozos para bajar a minar (y buscan
    //    minerales en túneles), y abren cofres para tomar o dejar cosas. Solo rompen bloques NATURALES (troncos, hojas, tierra,
    //    piedra, minerales, arena, grava, nieve): nunca lo que construyen los jugadores, nada dentro de una zona protegida
    //    (My Zone) y no abren cofres con candado (Privated Chest).
    const NPC_NAT = { dt: 1, dtg: 1, r: 1, sd: 1, gv: 1, snow: 1, clore: 1, in: 1, gd: 1, dmore: 1, rs: 1, lap: 1, to: 1, wd: 1, wd1: 1, lv: 1, lv1: 1, lv2: 1, lv3: 1, lv4: 1 };
    const NPC_ORE = { clore: 1, in: 1, gd: 1, dmore: 1, rs: 1, lap: 1, to: 1 };
    const NPC_LOG = { wd: 1, wd1: 1 };
    const npcToolFor = (t) => NPC_LOG[t] || /^lv/.test(t) ? /Axe$/ : (t === 'dt' || t === 'dtg' || t === 'sd' || t === 'gv' || t === 'snow') ? /Shovel$/ : /Pickaxe$/;
    function npcTool(R, t) {                                             // (la mejor herramienta para ese bloque, si tiene)
        const re = npcToolFor(t), mi = bd(t === 'dtg' ? 'dt' : t, 'mining') || {}; let best = null, bf = Infinity;
        for (let i = 0; i < 45; i++) { const it = R.inv[i]; if (isEmpty(it) || !re.test(it[0]) || /Hoe$/.test(it[0])) continue; const f = mi[it[0]]; if (f != null && f < bf) { bf = f; best = it[0]; } }
        return best;
    }
    function npcDigTime(t, tool) {
        const mi = bd(t === 'dtg' ? 'dt' : t, 'mining'); if (!mi) return -1;   // (el pasto se pica como la tierra)
        const f = tool && mi[tool] != null ? mi[tool] : mi.None; if (f == null) return -1;
        return Math.max(4, (Math.max(1, Math.floor(f)) / 25 * FPS) | 0);
    }
    function npcCanDig(R, x, y) {
        const t = fg(x, y);
        if (!NPC_NAT[t] || y < 3 || npcZoned(x, y)) return false;
        if (/^(r|clore|in|gd|dmore|rs|lap|to)$/.test(t) && !npcTool(R, t)) return false;   // (piedra y minerales: con pico)
        for (const q of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const n = fg(x + q[0], y + q[1]); if (bd(n, 'liquid') == 1 || n === 'la' || n === 'wr') return false; }   // (nada de agua ni lava)
        return true;
    }
    function npcStartDig(id, m, d, R, x, y) {
        const t = fg(x, y), tool = npcTool(R, t), n = npcDigTime(t, tool);
        if (n < 0) return false;
        d.dig = { x: x, y: y, t: t, left: n, tool: tool };
        // (🛠 la herramienta que va con ese bloque: pico para piedra, pala para tierra, hacha para madera; si no tiene, con la mano)
        if (tool) { const i = R.inv.findIndex(function (q) { return !isEmpty(q) && q[0] === tool; }); m.handItems = [[tool, 1, 0, {}], null]; d.digSlot = i; }
        else { m.handItems = [null, null]; d.digSlot = -1; }
        return true;
    }
    function npcBreak(R, x, y, tool) {                                   // (como si lo picara un jugador: suelta lo suyo)
        const t = fg(x, y); if (!NPC_NAT[t]) return;
        if (NPC_LOG[t]) npcAch(R, 0); else if (t === 'gd') npcAch(R, 28); else if (t === 'dmore') npcAch(R, 29);   // 🏆
        blockSnd(t, 'break', x, y);
        setBlock(x, y, null);
        const dw = bd(t, 'dropsWith'); if (dw && !dw[tool]) return;
        let drop = bd(t, 'dropDifferent'); if (drop === 'na') drop = null; else if (drop == null) drop = t === 'dtg' ? 'dt' : t;
        if (/^lv/.test(t)) { const fruit = { lv1: 'ap', lv2: 'or', lv3: 'gap', lv4: 'lemon' }[t]; if (fruit) addDrop(fruit, x + .5, -y - .5, 1, 0, {}); drop = Math.random() < 1 / 12 ? 'sl' : null; }
        if (Array.isArray(drop)) drop = drop[0];
        if (drop) addDrop(drop, x + .5, -y - .5, 1, 0, {});
    }
    // (cada paso) picando: si se alejó o ya no está el bloque, lo deja
    function npcDigStep(id, m, d) {
        const g = d.dig; if (!g) return false;
        const R = npcRoster()[m.mbweNPC.id];
        const reach = Math.abs(g.x + .5 - m.x) <= 2.4 && g.y - Math.floor(-m.y + .5) >= -2 && g.y - Math.floor(-m.y + .5) <= 3;
        if (!R || fg(g.x, g.y) !== g.t || !reach || m.dead > 0 || d.fight) { d.dig = null; if (R) npcSync(m); return false; }
        d.keys.left = d.keys.right = false; d.following = false;
        m.direction = g.x + .5 > m.x ? 1 : 0;
        d.swing = 6;
        if (g.left % 13 === 0) blockSnd(g.t, 'mine', g.x, g.y);
        if (--g.left > 0) return true;
        npcBreak(R, g.x, g.y, g.tool);
        d.dig = null; npcSync(m);
        d.npcGo = undefined; d.nextThink = S.tick + 6;                    // (enseguida piensa qué sigue: el siguiente bloque)
        return true;
    }
    function npcNearest(m, r, ry, fn) {                                  // (el bloque más cercano que cumple)
        const bx = Math.floor(m.x), by = Math.floor(-m.y + .5); let best = null, bd2 = Infinity;
        for (let y = by - ry; y <= by + ry; y++) for (let x = bx - r; x <= bx + r; x++) { if (!fn(fg(x, y), x, y)) continue; const dd = (x - bx) * (x - bx) + (y - by) * (y - by) * 2; if (dd < bd2) { bd2 = dd; best = [x, y]; } }
        return best;
    }
    // 📦 abrir un cofre: tomar algo o dejar algo
    function npcChest(m, R, x, y) {
        if (S.openBoxAt && S.openBoxAt.x === x && S.openBoxAt.y === y) return;   // (lo tengo abierto yo)
        const st0 = mbwom.getBlockState(x, y); if (!st0 || st0.type !== 'chest') return;
        const L = Array.isArray(st0.chests) ? JSON.parse(JSON.stringify(st0.chests)) : []; while (L.length < 27) L.push(empty());
        sndAt('chestopen', x + .5, -(y + .5));
        const full = L.map(function (q, i) { return isEmpty(q) ? -1 : i; }).filter(function (i) { return i >= 0; });
        const junk = R.inv.findIndex(function (q, i) { return i >= 9 && !isEmpty(q) && !hitOf(q[0]) && armPart(q[0]) < 0 && !npcFood(q[0]); });
        if (full.length && (Math.random() < .7 || junk < 0)) {          // (toma 1 o 2 cosas; si no trae nada que dejar, toma)
            for (let k = 0; k < npcRand(1, 2) && full.length; k++) {
                const i = full.splice(Math.floor(Math.random() * full.length), 1)[0], it = L[i];
                const take = Math.max(1, Math.ceil(it[1] * (Math.random() < .5 ? 1 : .5)));
                const left = npcGive(R, it[0], take, it[2], it[3]); const got = take - left;
                if (got > 0) { it[1] -= got; if (it[1] <= 0) L[i] = empty(); }
            }
        } else {                                                          // (deja algo que no le sirve)
            const j = junk;
            const e = L.findIndex(isEmpty);
            if (j >= 0 && e >= 0) { const it = R.inv[j], n = Math.max(1, Math.ceil(it[1] / 2)); L[e] = [it[0], n, it[2] || 0, it[3] || {}]; it[1] -= n; if (it[1] <= 0) R.inv[j] = empty(); }
        }
        mbwom.setBlockState(x, y, Object.assign({}, st0, { chests: L }));
        R.chestAt = R.chestAt || {}; R.chestAt[x + ',' + y] = Date.now();
    }
    // (cada segundo, sin pelear) ¿qué hace? true = ya tiene algo que hacer
    function npcActThink(id, m, d, R, now) {
        if (d.dig) return true;
        const P = npcReal(); if (!P.some(function (p) { return Math.abs(p.x - m.x) < 40 && Math.abs(p.y - m.y) < 30; })) { d.act = null; return false; }   // (solo con alguien cerca)
        const bx = Math.floor(m.x), fy = Math.floor(-m.y + .5);
        if (!d.act || now > d.act.until) {
            const r = Math.random();
            d.act = null;
            if (r < .3) { const t = npcNearest(m, 12, 4, function (t0, x, y) { return NPC_LOG[t0] && !npcZoned(x, y); }); if (t) d.act = { k: 'chop', x: t[0], until: now + 30000 }; }
            else if (r < .55 && R.inv.some(function (q) { return !isEmpty(q) && /Pickaxe$/.test(q[0]); })) d.act = { k: 'mine', y0: fy, depth: npcRand(8, 22), dir: Math.random() < .5 ? -1 : 1, until: now + npcRand(30, 60) * 1000 };
            else if (r < .72) {
                const c = npcNearest(m, 10, 3, function (t0, x, y) { return t0 === 'chest' && !npcZoned(x, y) && !(LOCKABLE.chest && lockAt(x, y)) && !((R.chestAt || {})[x + ',' + y] > now - 120000); });
                if (c) d.act = { k: 'chest', x: c[0], y: c[1], until: now + 20000 };
            }
            if (!d.act && r >= .55) d.act = npcOvenPlan(m, R, now);           // 🔥 fundir lo que trae (o recoger lo que ya está)
            if (!d.act) return false;
        }
        const A = d.act;
        if (A.k === 'chop') {                                              // 🪓 el tronco: de abajo hacia arriba lo que alcanza
            let t = null;
            for (let y = fy - 1; y <= fy + 4 && !t; y++) for (const x of [A.x, A.x - 1, A.x + 1]) if (NPC_LOG[fg(x, y)] && npcCanDig(R, x, y)) { t = [x, y]; break; }
            if (t && NPC_GROUND[fg(t[0], t[1] - 1)] && (A.by == null || t[1] < A.by)) { A.bx = t[0]; A.by = t[1]; }   // (🌱 la base del tronco)
            if (!t) {
                const far = npcNearest(m, 3, 6, function (t0, x, y) { return NPC_LOG[t0] && Math.abs(x - A.x) <= 1; });
                if (!far) { d.act = A.by != null && npcHas(R, 'sl') ? { k: 'plant', x: A.bx, y: A.by, until: now + 12000 } : null; return !!d.act; }   // (🌱 terminó: replanta)
                d.npcGo = { x: far[0] + .5 + (m.x < far[0] ? -1 : 1), y: m.y, max: 16, min: .4 }; return true;
            }
            if (Math.abs(t[0] + .5 - m.x) > 2) { d.npcGo = { x: t[0] + .5 + (m.x < t[0] ? -1.2 : 1.2), y: m.y, max: 16, min: .4 }; return true; }
            npcStartDig(id, m, d, R, t[0], t[1]); return true;
        }
        if (A.k === 'mine') {                                              // ⛏ un pozo hacia abajo y luego un túnel buscando minerales
            const ore = npcNearest(m, 2, 2, function (t0, x, y) { return NPC_ORE[t0] && npcCanDig(R, x, y); });
            if (ore) { npcStartDig(id, m, d, R, ore[0], ore[1]); return true; }
            if (!solidAt(bx, fy - 1) || m.falling) return true;               // (va cayendo por el pozo: espera)
            if (A.y0 - fy < A.depth && fy > 6) {
                if (npcCanDig(R, bx, fy - 1)) { d.npcGo = null; d.following = false; m.x = bx + .5; m.speedX = 0; npcStartDig(id, m, d, R, bx, fy - 1); return true; }   // (centrado en el pozo, para caer)
                if (A.y0 - fy < 3) { d.act = null; return false; }           // (aquí no se puede hacer un pozo)
                A.depth = A.y0 - fy;                                       // (abajo no se puede: aquí empieza el túnel)
            }
            const nx = bx + A.dir;
            if (fg(bx, fy) === 'air' && solidAt(bx, fy - 1) && !npcZoned(bx, fy) && npcHas(R, 'th') && (A.tx == null || Math.abs(bx - A.tx) + Math.abs(fy - A.ty) >= 8)) {   // (🕯 una antorcha cada tanto)
                setBlock(bx, fy, 'th'); blockSnd('th', 'place', bx, fy); npcTake(R, 'th', 1); A.tx = bx; A.ty = fy; d.swing = 6;
            }
            for (const y of [fy + 1, fy]) if (solidAt(nx, y)) { if (npcCanDig(R, nx, y)) { npcStartDig(id, m, d, R, nx, y); return true; } A.dir = -A.dir; return true; }
            d.npcGo = { x: nx + .5, y: m.y, max: 6, min: .2 };
            return true;
        }
        if (A.k === 'plant') {                                             // 🌱 un retoño donde estaba el árbol
            if (fg(A.x, A.y) !== 'air' || !NPC_GROUND[fg(A.x, A.y - 1)] || npcZoned(A.x, A.y) || !npcHas(R, 'sl')) { d.act = null; return false; }
            if (Math.abs(A.x + .5 - m.x) > 2.2 || Math.abs(A.y - fy) > 2) { d.npcGo = { x: A.x + .5 + (m.x < A.x ? -1.2 : 1.2), y: -A.y, max: 14, min: .4 }; return true; }
            if (fg(A.x, A.y - 1) === 'dtg') setBlock(A.x, A.y - 1, 'dt');      // (para que crezca, como el juego: sobre tierra)
            setBlock(A.x, A.y, 'sl'); blockSnd('sl', 'place', A.x, A.y); npcTake(R, 'sl', 1); d.swing = 8;
            m.direction = A.x + .5 > m.x ? 1 : 0;
            d.act = null; return false;
        }
        if (A.k === 'oven') return npcOvenAct(id, m, d, R, A, now);        // 🔥
        if (A.k === 'chest') {                                             // 📦
            if (fg(A.x, A.y) !== 'chest') { d.act = null; return false; }
            if (Math.abs(A.x + .5 - m.x) > 1.8 || Math.abs(-(A.y) - m.y) > 3) { d.npcGo = { x: A.x + .5, y: -A.y, max: 14, min: .8 }; return true; }
            npcChest(m, R, A.x, A.y); d.act = null; return false;
        }
        return false;
    }
    // ------------------------------------------------------------------ 🤖 (NPCs, parte 4) como un jugador de verdad
    //  🍗 comen con la comida en la mano (pasan la comida a la hotbar, la seleccionan, mordiditas, migajas y al final se la comen)
    //  ↩ al morir vuelven en 8–16 s y al rato usan /back para ir por sus cosas · 🌱 replantan retoños donde talaron
    //  🛠 craftean (tablas, palos, picos, espada, antorchas, horno) · 🔥 usan hornos (meten mineral / carne cruda y combustible,
    //  y vuelven por lo que salió) · 🕯 ponen antorchas en sus túneles · 🏆 ganan logros (salen en la lista como los de cualquiera)
    const NPC_GROUND = { dt: 1, dtg: 1, cdt: 1 };
    const npcCount = (R, id) => { let n = 0; for (let i = 0; i < 45; i++) { const q = R.inv[i]; if (!isEmpty(q) && q[0] === id) n += q[1] | 0; } return n; };
    const npcHas = (R, id) => npcCount(R, id) > 0;
    function npcTake(R, id, n) { for (let i = 44; i >= 0 && n > 0; i--) { const q = R.inv[i]; if (isEmpty(q) || q[0] !== id) continue; const k = Math.min(n, q[1] | 0); q[1] -= k; n -= k; if (q[1] <= 0) R.inv[i] = empty(); } return n <= 0; }
    function npcKeyOf(R) { const L = npcRoster(); for (const k in L) if (L[k] === R) return k; return null; }
    function npcAch(R, i) {                                              // 🏆 (como cualquier jugador: aviso arriba y en la lista de logros)
        try { const k = npcKeyOf(R); if (k && window.mbwAch && window.mbwAch.other) window.mbwAch.other('npc_' + k, R.n, i); } catch (e) { /* nada */ }
    }
    function npcCrumbs(m, id) {
        if (OPTS.particles === 'none') return;
        const cols = crumbCol[id] || ['#b5793b', '#8a5a2b', '#d9a066'], dir = m.direction === 1 ? 1 : -1;
        for (let i = 0; i < 3; i++) addPart({ x: m.x + dir * .35 + (Math.random() - .5) * .2, y: -m.y + 1.3, vx: dir * Math.random() * .04, vy: Math.random() * .05, g: .006, life: 18, size: .07, col: cols[Math.random() * cols.length | 0] });
    }
    function npcEatStart(id, m, d, R) {
        let i = -1, best = 0;
        for (let k = 0; k < 45; k++) { const it = R.inv[k]; if (isEmpty(it)) continue; const fd = npcFood(it[0]); if (!fd || !(fd.f > 0)) continue; const v = fd.f + fd.h * (m.health < 12 ? 2 : 0); if (v > best) { best = v; i = k; } }
        if (i < 0) { d.eatAt = Date.now() + 5000; return false; }
        if (i >= 9) {                                                      // (a la hotbar: un hueco, o el último que no sea su arma)
            let h = R.inv.findIndex(function (q, k) { return k < 9 && isEmpty(q); });
            if (h < 0) h = R.sel === 8 ? 7 : 8;
            const sw = R.inv[h]; R.inv[h] = R.inv[i]; R.inv[i] = sw; i = h;
        }
        const it = R.inv[i];
        d.eat = { slot: i, id: it[0], left: Math.max(10, ((bd(it[0], 'timerToUse') || 50) / 25 * FPS) | 0), prev: R.sel | 0 };
        R.sel = i; d.dig = null; d.npcGo = null; npcSync(m);
        return true;
    }
    function npcEatStep(id, m, d) {
        const e = d.eat; if (!e) return false;
        const R = npcRoster()[m.mbweNPC.id], it = R && R.inv[e.slot];
        if (!R || m.dead > 0 || isEmpty(it) || it[0] !== e.id) { d.eat = null; if (R) { R.sel = e.prev; npcEquip(R); npcSync(m); } return false; }
        d.keys.left = d.keys.right = false; d.following = false;
        if (e.left % 20 === 0) sndAt('eat' + ((Math.random() * 2 | 0) + 1), m.x, m.y, { vol: .3 });
        if (e.left % 6 === 0) npcCrumbs(m, e.id);
        if (--e.left > 0) return true;
        const fd = npcFood(e.id);
        sndAt('eat' + ((Math.random() * 4 | 0) + 1), m.x, m.y);
        it[1]--; if (it[1] <= 0) R.inv[e.slot] = empty();
        if (fd) { R.fd = Math.min(20, (R.fd | 0) + Math.max(1, Math.round(fd.f))); if (fd.h) m.health = Math.min(maxHealth(m), m.health + fd.h); }
        if (e.id === 'rabbitsoup' || e.id === 'beetsoup' || e.id === 'soup' || e.id === 'icec') npcGive(R, 'bowl', 1, 0, {});
        npcAch(R, 25);
        d.eat = null; d.eatAt = Date.now() + 1500; R.sel = e.prev; npcEquip(R); npcSync(m); R.hp = m.health;
        d.npcGo = undefined;
        return true;
    }
    // ↩ /back: un momento después de volver, va a donde murió (si sigue habiendo alguien por ahí) para recoger sus cosas
    function npcBackThink(id, m, d, R) {
        if (d.achInv && Date.now() > d.achInv) { d.achInv = 0; npcAch(R, 2); }
        if (!d.npcBack || Date.now() < d.npcBack) return;
        d.npcBack = 0;
        const B = R.dth; R.dth = null;
        if (!B || B.s !== (mbwom.currentScene || 1) || Date.now() - B.t > 180000 || d.fight) return;
        if (!npcReal().some(function (p) { return Math.abs(p.x - B.x) < 80 && Math.abs(p.y - B.y) < 50; })) return;
        let x = B.x, y = B.y; const bx = Math.floor(x);
        for (let k = 0; k < 4 && (solidAt(bx, Math.floor(-y + .5)) || solidAt(bx, Math.floor(-y + .5) + 1)); k++) y -= 1;   // (que no quede adentro de un bloque)
        for (let i = 0; i < 12; i++) addPart({ x: m.x + (Math.random() - .5) * .8, y: -m.y + Math.random() * 2, vy: .02, life: 22, size: .1, col: '#c86bff', glow: true });
        m.x = x; m.y = y; m.speedX = 0; m.speedY = 0; d.npcGo = undefined; d.npcPlan = null; d.act = null;
        sndAt('tp' + ((Math.random() * 2 | 0) + 1), m.x, m.y, { vol: .5 });
        for (let i = 0; i < 12; i++) addPart({ x: m.x + (Math.random() - .5) * .8, y: -m.y + Math.random() * 2, vy: .02, life: 22, size: .1, col: '#c86bff', glow: true });
    }
    // 🛠 crafteo (lo que haría un jugador con su inventario y una mesa)
    const PICK_RANK = { WoodenPickaxe: 1, GoldPickaxe: 1, StonePickaxe: 2, IronPickaxe: 3, DiamondPickaxe: 4, ObsidianPickaxe: 5 };
    function npcCraft(R) {
        const made = (id, n, a) => { npcGive(R, id, n, 0, {}); if (a != null) npcAch(R, a); };
        const logs = () => npcCount(R, 'wd') + npcCount(R, 'wd1');
        for (let k = 0; k < 2 && npcCount(R, 'wp') < 12 && logs() > 0; k++) { if (!npcTake(R, npcHas(R, 'wd') ? 'wd' : 'wd1', 1)) break; made('wp', 4); }
        if (npcCount(R, 'st') < 4 && npcCount(R, 'wp') >= 2) { npcTake(R, 'wp', 2); made('st', 4); }
        let pr = 0; for (let i = 0; i < 45; i++) { const q = R.inv[i]; if (!isEmpty(q) && PICK_RANK[q[0]]) pr = Math.max(pr, PICK_RANK[q[0]]); }
        const tool = (id, mat, a) => { if (npcCount(R, mat) >= 3 && npcCount(R, 'st') >= 2) { npcTake(R, mat, 3); npcTake(R, 'st', 2); npcAch(R, 3); made(id, 1, a); return true; } return false; };
        if (pr < 4 && npcCount(R, 'dm') >= 3) tool('DiamondPickaxe', 'dm', null);
        else if (pr < 3 && npcCount(R, 'ii') >= 3) tool('IronPickaxe', 'ii', 6);
        else if (pr < 2 && npcCount(R, 'cs') >= 3) tool('StonePickaxe', 'cs', 5);
        else if (pr < 1 && npcCount(R, 'wp') >= 3) tool('WoodenPickaxe', 'wp', 4);
        let wh = 0; for (let i = 0; i < 45; i++) { const q = R.inv[i]; if (!isEmpty(q) && /(Sword|Axe)$/.test(q[0])) wh = Math.max(wh, hitOf(q[0])); }
        if (wh < hitOf('IronSword') && npcCount(R, 'ii') >= 2 && npcCount(R, 'st') >= 1) { npcTake(R, 'ii', 2); npcTake(R, 'st', 1); made('IronSword', 1); }
        else if (wh < hitOf('StoneSword') && npcCount(R, 'cs') >= 2 && npcCount(R, 'st') >= 1) { npcTake(R, 'cs', 2); npcTake(R, 'st', 1); made('StoneSword', 1); }
        if (npcCount(R, 'th') < 8 && npcCount(R, 'st') >= 1 && (npcHas(R, 'cl') || npcHas(R, 'cl2'))) { npcTake(R, npcHas(R, 'cl') ? 'cl' : 'cl2', 1); npcTake(R, 'st', 1); made('th', 4, 9); }
        if (!npcHas(R, 'oven') && npcCount(R, 'cs') >= 12 && npcSmeltable(R) >= 0) { npcTake(R, 'cs', 8); made('oven', 1, 7); }
    }
    // 🔥 hornos
    const NPC_SMELT = ['in', 'gd', 'beef', 'pork', 'chicken', 'mutton', 'rabbit', 'potato', 'fi', 'salmon', 'sd'];
    function npcSmeltable(R) { for (let k = 0; k < NPC_SMELT.length; k++) if (npcHas(R, NPC_SMELT[k])) return k; return -1; }
    function npcFuel(R) { let best = null, bv = 0; for (let i = 0; i < 45; i++) { const q = R.inv[i]; if (isEmpty(q) || NPC_SMELT.indexOf(q[0]) >= 0 || hitOf(q[0]) || armPart(q[0]) >= 0 || /Pickaxe$/.test(q[0])) continue; const v = fuelOf(q[0]); if (v > bv) { bv = v; best = q[0]; } } return best; }
    const ovenKey = (x, y) => 'blockX' + x + 'Y' + y;
    function ovenData(x, y, make) {
        let T = mbwom.toSmelt;
        if (!T || typeof T !== 'object') { if (!make) return null; T = mbwom.toSmelt = {}; if (W()) W()['toSmelt' + (mbwom.currentScene || 1)] = T; }
        let l = T[ovenKey(x, y)];
        if (!l || typeof l !== 'object') { if (!make) return null; l = T[ovenKey(x, y)] = { input: empty(), fuel: empty(), output: empty(), fuelTimer: 0, fuelTimerTotal: 0, smeltTimer: 0 }; }
        return l;
    }
    function npcOvenPlan(m, R, now) {
        const okOven = (t0, x, y) => t0 === 'oven' && !npcZoned(x, y) && !lockAt(x, y);
        const P = R.ov;                                                    // (ya dejó algo fundiéndose: vuelve por ello)
        if (P && now > P.t && P.s === (mbwom.currentScene || 1) && okOven(fg(P.x, P.y), P.x, P.y) && Math.abs(P.x - m.x) < 40 && Math.abs(-P.y - m.y) < 25) return { k: 'oven', x: P.x, y: P.y, until: now + 25000 };
        if (P && now > P.t + 600000) R.ov = null;
        if (npcSmeltable(R) < 0 || !npcFuel(R)) return null;
        const o = npcNearest(m, 12, 4, okOven);
        if (o) return { k: 'oven', x: o[0], y: o[1], until: now + 25000 };
        if (npcHas(R, 'oven')) return { k: 'oven', x: null, until: now + 25000 };   // (pone el suyo)
        return null;
    }
    function npcOvenAct(id, m, d, R, A, now) {
        const bx = Math.floor(m.x), fy = Math.floor(-m.y + .5);
        if (A.x == null) {                                                 // (pone su horno al lado)
            for (const dx of [1, -1, 2, -2]) {
                const x = bx + dx;
                if (fg(x, fy) === 'air' && solidAt(x, fy - 1) && !npcZoned(x, fy) && Math.abs(x + .5 - m.x) > .9) {
                    setBlock(x, fy, 'oven'); blockSnd('oven', 'place', x, fy); npcTake(R, 'oven', 1); npcAch(R, 1); d.swing = 8;
                    A.x = x; A.y = fy; break;
                }
            }
            if (A.x == null) { d.act = null; return false; }
        }
        if (fg(A.x, A.y) !== 'oven' || lockAt(A.x, A.y)) { d.act = null; if (R.ov && R.ov.x === A.x && R.ov.y === A.y) R.ov = null; return false; }
        if (Math.abs(A.x + .5 - m.x) > 1.9 || Math.abs(A.y - fy) > 2) { d.npcGo = { x: A.x + .5 + (m.x < A.x ? -1.1 : 1.1), y: -A.y, max: 14, min: .4 }; return true; }
        if (S.openBoxAt && S.openBoxAt.x === A.x && S.openBoxAt.y === A.y) { d.act = null; return false; }   // (lo tengo abierto yo)
        const l = ovenData(A.x, A.y, true);
        ['input', 'fuel', 'output'].forEach(function (q) { if (!Array.isArray(l[q]) || isEmpty(l[q])) l[q] = empty(); });
        m.direction = A.x + .5 > m.x ? 1 : 0; d.swing = 6;
        // lo que ya salió
        if (!isEmpty(l.output)) { const o = l.output, left = npcGive(R, o[0], o[1] | 0, o[2] || 0, o[3] || {}); if (o[0] === 'ii' && left < o[1]) npcAch(R, 8); if (left <= 0) l.output = empty(); else o[1] = left; }
        // meter algo para fundir
        if (isEmpty(l.input)) { const k = npcSmeltable(R); if (k >= 0) { const id2 = NPC_SMELT[k], n = Math.min(16, npcCount(R, id2)); npcTake(R, id2, n); l.input = [id2, n, 0, {}]; } }
        else if (npcHas(R, l.input[0]) && l.input[1] < 64) { const n = Math.min(64 - l.input[1], npcCount(R, l.input[0])); npcTake(R, l.input[0], n); l.input[1] += n; }
        // y combustible
        if (!isEmpty(l.input) && isEmpty(l.fuel) && !(l.fuelTimer > 0)) { const f = npcFuel(R); if (f) { const n = Math.min(fuelOf(f) >= 40 ? 2 : 6, npcCount(R, f)); npcTake(R, f, n); l.fuel = [f, n, 0, {}]; } }
        netMark(A.x, A.y);
        if (typeof window.playerInvFurnaceTick === 'function') { try { window.playerInvFurnaceTick(); } catch (e) { /* nada */ } }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        R.ov = isEmpty(l.input) ? null : { x: A.x, y: A.y, s: mbwom.currentScene || 1, t: now + Math.min(90, 11 * (l.input[1] | 0)) * 1000 };
        npcEquip(R); npcSync(m);
        d.act = null; return false;
    }
    // 🖌 jugando se dibujan como jugadores (main.js no los dibuja como mobs)
    function drawNpcs(c2) {
        if (!npcOn() && !Object.keys(mbwom.mobs).some(function (k) { return isNpc(mbwom.mobs[k]); })) return;
        const frank = window.mbwPlay && window.mbwPlay.frank; if (!(frank && frank.complete && frank.naturalWidth >= 272)) return;
        const ts = tileSize, pw = ts * 16 / 11, ph = ts * 2, host = !S.mp || roomHost() || mpHost() || isAdminMe();
        const R = npcRoster();
        for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id]; if (!isNpc(m)) continue;
            const sx = (Number(m.x) - camera.x) * ts, sy = canvas.height - (-Number(m.y) - camera.y) * ts;
            if (sx < -pw * 2 || sx > canvas.width + pw * 2 || sy < -ph || sy > canvas.height + ph * 2) continue;
            const d = tmpOf(id), last = d.animX === undefined ? m.x : d.animX; d.animX = m.x;
            d.walkDist = (d.walkDist || 0) + Math.abs(m.x - last);
            const moving = Math.abs(m.x - last) > .002;
            let a = 'idle';
            if (m.dead > 0 || d.hurt > 0) a = 'hurt'; else if (d.swing > 0) a = 'mine'; else if (m.falling && Math.abs(Number(m.speedY) || 0) > .01) a = 'jump'; else if (moving) a = 'walk';
            const L = FR[a]; const fi = a === 'walk' ? L[Math.floor(d.walkDist / .32) % L.length] : a === 'mine' ? L[Math.floor(S.tick / 3) % L.length] : L[0];
            if (d.swing > 0) d.swing--;
            const sheet = skinSheet(m.skin) || frank;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(sx, sy);
            if (m.dead > 0) { c2.globalAlpha = Math.max(0, 1 - m.dead / 40); c2.rotate(Math.min(1.4, m.dead / 12) * (m.direction === 1 ? -1 : 1)); }
            c2.save();
            if (m.direction === 1) c2.scale(-1, 1);
            const nf = Math.max(1, Math.floor((sheet.naturalWidth || sheet.width) / 16)), ff = fi < nf ? fi : 0;
            if (window.mbwPlay.frameOf) c2.drawImage(window.mbwPlay.frameOf(sheet, ff), 0, 0, 16, 22, -pw / 2, -ph, pw, ph); else c2.drawImage(sheet, ff * 16, 0, 16, 22, -pw / 2, -ph, pw, ph);
            if (typeof drawMobArmorOverlay === 'function') { try { drawMobArmorOverlay(c2, m, -pw / 2, -ph, pw, ph, ff === 8 ? 'all' : (ff >= 1 && ff <= 3) ? 1 : 0); } catch (e) { /* nada */ } }
            const h = Array.isArray(m.handItems) && m.handItems[0];
            if (h && h[0] && window.mbwPlay.drawHeld) { try { window.mbwPlay.drawHeld(c2, h[0], fi, pw, ph); } catch (e) { /* nada */ } }
            if (d.hurt > 0) { c2.globalCompositeOperation = 'source-atop'; c2.fillStyle = 'rgba(255,0,0,0.35)'; c2.fillRect(-pw / 2, -ph, pw, ph); }
            c2.restore();
            if (!(m.dead > 0)) {
                const E = R[m.mbweNPC.id], nm = (E && E.n) || m.mbweNPC.n || 'Player', label = nm;
                const fs = Math.max(10, Math.round(ts * 0.42));
                c2.font = 'bold ' + fs + 'px Arial, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'bottom';
                const tw = c2.measureText(label).width;
                c2.fillStyle = 'rgba(0,0,0,0.45)'; c2.fillRect(-tw / 2 - 4, -ph - fs - 8, tw + 8, fs + 5);
                c2.fillStyle = '#fff'; c2.fillText(label, 0, -ph - 5);
            }
            c2.restore();
        }
    }
    // 📋 para las listas de jugadores (Tab, pausa): los NPCs que andan por aquí
    function npcList() {
        const R = npcRoster(), out = [], seen = {};
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (!isNpc(m) || m.dead > 0) continue; const E = R[m.mbweNPC.id] || m.mbweNPC; if (!E.n || seen[m.mbweNPC.id]) continue; seen[m.mbweNPC.id] = 1; out.push({ key: m.mbweNPC.id, mob: id, name: E.n, hp: m.health, fd: E.fd }); }
        return out;
    }
    // 🖥 en la lista de servidores: cuántos NPCs se suman (el anfitrión de la sala lo pone en la sala)
    function npcRoomCount() {
        try { const v = npcOn() ? npcCfg().n : 0; if (S.mp && typeof isHost !== 'undefined' && isHost && window.myRoomRef && S.npcRoomV !== v) { S.npcRoomV = v; window.myRoomRef.update({ npcs: v }); } } catch (e) { /* nada */ }
    }
    window.mbwPlay.npc = {
        on: npcOn, cfg: npcCfg, setCfg: npcSetCfg, list: npcList, roster: npcRoster, isNpc: isNpc,
        hostView: function () { return !S.mp || roomHost() || mpHost() || isAdminMe(); },     // (👑 solo el anfitrión sabe que son NPCs)
        canEdit: function () { return S.playing && (!S.mp || mpHost()) && (!S.mp || roomHost() || isAdminMe() || mpHost()); },   // (🎒 su inventario: quien lleva la partida)
        rec: function (key) { return npcRoster()[key] || null; },
        changed: function (key) { const mid = npcMobOf(key); const R = npcRoster()[key]; if (mid && R) { npcEquip(R); npcSync(mbwom.mobs[mid]); } if (typeof worldDirty !== 'undefined') worldDirty = true; },
        tick: function () { const t = S.tick; S.tick = FPS * 2 * 1000 + 11; try { tickNpcs(); } finally { S.tick = t; } },
        think: function (id) { const m = mbwom.mobs[id]; if (isNpc(m)) npcThink(id, m); },
        craft: function (key) { const R = npcRoster()[key]; if (R) npcCraft(R); return R; },
        roomCount: npcRoomCount, name: npcName, kit: npcKit
    };
    window.mbwNpcHide = function (m) { return !!(window.mbwPlaying && (isNpc(m) || isGolem(m))); };   // (main.js: jugando no se dibujan como mobs: 🤖 NPCs y 🛡 gólems)
    // 🍎 clic derecho sobre un aldeano / un aldeano zombie
    function villUse(mid, m, id) {
        if (isVill(m)) return vWinOpen(mid);
        if (isZVill(m) && id === 'gap') {
            const Z = m.mbweZV;
            if (!(Z.wk > Date.now()) || Z.cure) { if (!Z.cure) flashMsg(tr('vill_zv_hint', 'First throw a splash potion of weakness at him, then give him a golden apple.')); return !!Z.cure; }
            if (W().gamemode != 1) reduceSelected(1);
            if (mpFollow()) mpSend({ tipo: 'juego_vill', op: 'cure', id: mid, uid: lockMeUid(), s: mbwom.currentScene || 1 });
            else zvCureStart(m, lockMeUid());
            flashMsg('✨ ' + tr('vill_curing', 'The zombie villager is being cured... wait a moment.'));
            return true;
        }
        return false;
    }
    // (main.js) los aldeanos esconden su nombre hasta que les pasas el mouse por encima
    window.mbwMobLabelHide = function (m) {
        if (!m || !window.mbwPlaying) return false;
        if (isWither(m) || isGolem(m)) return true;                      // 💀 (su nombre va en la barra de jefe) · 🛡 (sin nombre, como en el juego)
        const on = (function () { try { return !!modTable().villagers; } catch (e) { return false; } })();
        if (!on) return false;
        const vil = isVill(m) || isZVill(m) || (m.type === 'spawnskin' && !m.mbweNPC && (String(m.skin) === VSKIN_BABY || Object.keys(VSKIN).some(function (k) { return String(m.skin) === VSKIN[k]; })));
        if (!vil) return false;
        const h = hoverMob(); return !(h && mbwom.mobs[h] === m);
    };
    // (main.js) el nombre que se ve arriba de los mobs
    window.mbwMobLabel = function (m) {
        if (!m) return null;
        const on = (function () { try { return !!modTable().villagers; } catch (e) { return false; } })();
        if (isVill(m) && on) return vName(m).toUpperCase();
        if (on && m.type === 'spawnskin' && !m.mbweVillager) { if (String(m.skin) === VSKIN_BABY) return tr('vill_baby', 'Baby Villager').toUpperCase(); for (const k in VSKIN) if (String(m.skin) === VSKIN[k]) return (k === 'nitwit' ? tr('vill_nitwit', 'Nitwit') : VPROF[k] ? tr(VPROF[k].name[0], VPROF[k].name[1]) : tr('vill_villager', 'Villager')).toUpperCase(); }
        if (isZVill(m)) return tr('vill_zombie', 'Zombie Villager').toUpperCase();
        return null;
    };
    // (main.js) el aldeano bebé se ve más chico; el aldeano zombie, con la skin de aldeano en verde
    const ZVIMG = {};
    window.mbwVillDraw = function (m) {
        if (isGolem(m)) return { scale: 2 };                             // 🛡 el doble de grande
        if (isWither(m)) { const W0 = m.mbweWither; return { scale: 1.75 * (W0.ph !== 1 ? .92 + .08 * Math.sin((W0.sp | 0) / 4) : 1) }; }   // 💀 grandote (apareciendo, palpita)
        if (isVill(m) && m.mbweVillager.bb > Date.now()) return { scale: .6 };
        if (isZVill(m)) {
            const sk = String(m.mbweZV.skin || VSKIN.none), c = ZVIMG[sk];
            if (c) return c.img ? { img: c.img } : null;
            const im = typeof window.getSpawnskinImage === 'function' ? window.getSpawnskinImage(sk) : null;
            if (!im || !im.naturalWidth || im.hasFailed) return null;
            if (im.__tainted) { ZVIMG[sk] = { img: null }; return null; }
            try {
                const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
                const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
                const D2 = g.getImageData(0, 0, cv.width, cv.height), p = D2.data;
                for (let i = 0; i < p.length; i += 4) { const r = p[i], gg = p[i + 1], b = p[i + 2]; p[i] = r * .45; p[i + 1] = Math.min(255, gg * .75 + 60); p[i + 2] = b * .4; }
                g.putImageData(D2, 0, 0);
                const out = new Image(); ZVIMG[sk] = { img: null }; out.onload = function () { ZVIMG[sk].img = out; }; out.src = cv.toDataURL('image/png');
            } catch (e) { ZVIMG[sk] = { img: null }; }
            return null;
        }
        return null;
    };
    window.mbwVillagersOn = function () { try { return !!(mbwom && mbwom.world && mbwom.world.mbweMods && mbwom.world.mbweMods.villagers); } catch (e) { return false; } };

    // ------------------------------------------------------------------ 🏗 Build This (como The Forest)
    //  Cualquier jugador abre el Structures Browser (botón 🏗), elige una estructura (guardada, vanilla o de la comunidad) y la
    //  coloca en el mundo como un PLANO FANTASMA en gris. Parado dentro del plano, con clic derecho y el material en la mano, se va
    //  construyendo bloque por bloque (de abajo hacia arriba), gastando tus objetos. En creativo no gasta nada.
    //  Los planos se guardan en el mundo (mbweBuilds) y todos los jugadores los ven y pueden ayudar a construirlos.
    //  Un bloque que ya está ocupado por otra cosa sale en rojo: hay que quitarlo para que se pueda construir ahí.
    const BP_KEEP = { type: 1, states1: 1, states2: 1, text: 1, color: 1, rotation: 1 };   // (no se copian cofres llenos ni cosas así)
    const BP_DOOR_ITEM = { dr: 'dr', bdr: 'bbdr', idr: 'idr' };
    const BP_SUB = { gr: 'd', farm: 'd', mgr: 'd', snowgr: 'd' };     // (pasto y tierra arada se construyen con tierra)
    function bpTable() { const w = W(); if (!w.mbweBuilds || typeof w.mbweBuilds !== 'object') w.mbweBuilds = {}; return w.mbweBuilds; }
    function bpCellItem(st) {                                           // qué objeto hace falta para este bloque ('' = sale solo; null = no se construye)
        const t = st && st.type; if (!t || t === 'air') return null;
        if (isWaterT(t) || t === 'lava' || bd(t, 'liquid') != null || t === 'lgr' || t === 'portal' || t === 'br') return null;
        if (t === 'bed2') return '';
        if (t === 'bed1') return 'bed';
        const dm = /^(dr|bdr|idr)([1-4])$/.exec(t); if (dm) return (dm[2] === '2' || dm[2] === '4') ? '' : BP_DOOR_ITEM[dm[1]];
        return BP_SUB[t] || t;
    }
    function bpClean(st) { const o = {}; Object.keys(st || {}).forEach(function (k) { if (BP_KEEP[k] && st[k] != null) o[k] = st[k]; }); return o; }
    function bpFromStruct(struct) {                                     // [[dx, dy, estado]] desde 0,0 (abajo a la izquierda)
        const D0 = (struct && (struct.data || [])) || [];
        const L = D0.filter(function (b) { return b && b.state && b.state.type && b.state.type !== 'air' && bpCellItem(b.state) !== null; });
        if (!L.length) return null;
        const mx = Math.min.apply(null, L.map(function (b) { return b.dx; })), my = Math.min.apply(null, L.map(function (b) { return b.dy; }));
        const c = L.map(function (b) { return [b.dx - mx, b.dy - my, bpClean(b.state)]; });
        return { c: c, w: Math.max.apply(null, c.map(function (q) { return q[0]; })) + 1, h: Math.max.apply(null, c.map(function (q) { return q[1]; })) + 1 };
    }
    const bpCells = (b) => b.c.map(function (q) { return { x: b.x + q[0], y: b.y + q[1], st: q[2], it: bpCellItem(q[2]) }; }).filter(function (c) { return c.it !== null; });
    const bpDone = (c) => fg(c.x, c.y) === c.st.type;
    const bpFree = (c) => { const t = fg(c.x, c.y); return t === 'air' || isWaterT(t) || bd(t, 'replaceable') != null || t === 'lgr'; };
    function bpHereList() { const T = bpTable(), sc = mbwom.currentScene || 1; return Object.keys(T).filter(function (k) { return T[k] && (T[k].s || 1) === sc; }).map(function (k) { return [k, T[k]]; }); }
    function bpAtMe() {                                                // el plano donde estoy parado (con 1 bloque de margen)
        const w = W(), px = Number(w.worldX), py = -Number(w.worldY) + .5;
        return bpHereList().filter(function (e) { const b = e[1]; return px >= b.x - 1 && px <= b.x + b.w + 1 && py >= b.y - 1 && py <= b.y + b.h + 1; })[0] || null;
    }
    function bpNeeds(b) {                                               // { objeto: cuántos faltan } y cuántos están tapados
        const o = {}; let blocked = 0, left = 0;
        bpCells(b).forEach(function (c) { if (bpDone(c)) return; left++; if (!bpFree(c)) blocked++; if (c.it) o[c.it] = (o[c.it] || 0) + 1; });
        return { items: o, blocked: blocked, left: left };
    }
    // 🔒 lo que se guarda DENTRO del bloque (el contenido de un cofre, un horno...): solo en creativo se pone tal cual. En
    //    supervivencia el bloque sale vacío: si no, un plano con un cofre lleno (ej. "Special Items") regalaría objetos
    //    que no se pueden conseguir (bloques J, cetros...) a cualquiera que pusiera ese cofre.
    const isItemArr = (a) => Array.isArray(a) && typeof a[0] === 'string' && (a.length === 2 || a.length === 3 || a.length === 4) && (a[1] == null || isFinite(Number(a[1])));
    function bpEmptyState(s) {
        Object.keys(s).forEach(function (k) {
            if (k === 'type' || k === 'states1') return;
            const v = s[k];
            if (Array.isArray(v) && v.some(isItemArr)) s[k] = v.map(function (q) { return isItemArr(q) ? ['air', 0, 0, {}] : q; });
            else if (isItemArr(v) && v[0] !== 'air' && Number(v[1]) > 0) s[k] = ['air', 0, 0, {}];
        });
        return s;
    }
    function bpPut(c) {
        const s = Object.assign({}, c.st);
        if (W().gamemode != 1) bpEmptyState(s);
        setBlock(c.x, c.y, s.type, s.states1);
        if (Object.keys(s).some(function (k) { return k !== 'type' && k !== 'states1'; })) { mbwom.setBlockState(c.x, c.y, s); if (typeof window.renderBlock === 'function') window.renderBlock(c.x, c.y); }
        for (let i = 0; i < 4; i++) addPart({ x: c.x + Math.random(), y: c.y + Math.random(), vx: (Math.random() - .5) * .03, vy: .02, life: 18, size: .1, col: '#ffffff', glow: true });
    }
    // ⚒ clic derecho dentro de un plano: pone el siguiente bloque que va con lo que traes en la mano
    function bpBuildTry(mw) {
        if (!modOn('buildthis')) return false;
        const e = bpAtMe(); if (!e) return false;
        const b = e[1], w = W(), creative = w.gamemode == 1, it = selItem(), id = it && !isEmpty(it) ? it[0] : null;
        const pend = bpCells(b).filter(function (c) { return !bpDone(c) && bpFree(c) && c.it; });
        if (!pend.length) return false;
        const fits = (c) => creative ? (!id || c.it === id) : c.it === id;
        const bx = Math.floor(mw.x), by = Math.floor(mw.y);
        let c = pend.filter(function (q) { return q.x === bx && q.y === by && fits(q); })[0];
        if (!c) c = pend.filter(fits).sort(function (p, q) { return p.y - q.y || p.x - q.x; })[0];
        if (!c && creative && id) c = pend.sort(function (p, q) { return p.y - q.y || p.x - q.x; })[0];   // (creativo: cualquiera)
        if (!c) return false;
        if (zoneBlocks(c.x, c.y) && zoneDeny(c.x, c.y)) return true;
        bpPut(c);
        blockSnd(c.st.type, 'place', c.x, c.y);
        if (!creative) reduceSelected(1);
        // lo que sale solo: la otra mitad de la cama, la parte de arriba de la puerta
        bpCells(b).forEach(function (q) {
            if (q.it !== '' || bpDone(q) || !bpFree(q)) return;
            if (q.st.type === 'bed2' && fg(q.x - 1, q.y) === 'bed1') bpPut(q);
            else if (/^(dr|bdr|idr)[24]$/.test(q.st.type) && /^(dr|bdr|idr)[13]$/.test(fg(q.x, q.y - 1))) bpPut(q);
        });
        S.zoneAt = S.tick;                                              // (no cuenta como "poner un bloque")
        hud.dirty = true;
        bpCheckDone(e[0]);
        return true;
    }
    function bpCheckDone(id) {
        const b = bpTable()[id]; if (!b) return;
        if (bpNeeds(b).left > 0) return;
        delete bpTable()[id];
        if (S.mp) mpSend({ tipo: 'juego_build', op: 'del', id: id });
        snd('levelup');
        for (let i = 0; i < 30; i++) addPart({ x: b.x + Math.random() * b.w, y: b.y + Math.random() * b.h, vy: .03, life: 40, size: .14, col: Math.random() < .5 ? '#ffd84a' : '#ffffff', glow: true });
        flashMsg('🏗 ' + tr('bp_done', '{name} is finished!').replace('{name}', b.n || '?'));
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        hud.dirty = true;
    }
    function bpCanCancel(b) { return b && (b.o === lockMeUid() || modBoss()); }
    function bpCancel(id) {
        const b = bpTable()[id]; if (!b || !bpCanCancel(b)) return false;
        delete bpTable()[id];
        if (S.mp) mpSend({ tipo: 'juego_build', op: 'del', id: id });
        flashMsg('🏗 ' + tr('bp_cancelled', 'Blueprint removed.'));
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        hud.dirty = true;
        return true;
    }
    // 📐 elegir dónde va: el plano sigue al mouse; clic = ponerlo aquí; R = voltearlo
    function bpPick(struct) {
        if (!S.playing || !modOn('buildthis')) return false;
        const P0 = bpFromStruct(struct);
        if (!P0) { flashMsg(tr('bp_empty', 'That structure has nothing that can be built.')); return true; }
        if (P0.c.length > 4000) { flashMsg(tr('bp_too_big', 'That structure is too big to build (4000 blocks max).')); return true; }
        S.bpPlace = { n: String(struct.title || 'Structure').slice(0, 40), c: P0.c, w: P0.w, h: P0.h };
        hud.dirty = true;
        return true;
    }
    function bpOrigin(mw) { const p = S.bpPlace; return { x: Math.floor(mw.x) - Math.floor((p.w - 1) / 2), y: Math.floor(mw.y) }; }
    function bpPlaceAt(mw) {
        const p = S.bpPlace; if (!p) return false;
        const o = mw ? bpOrigin(mw) : p.o; if (!o) return false;
        if (o.x < 0 || o.y < 0) return false;
        const over = bpHereList().some(function (e) { const b = e[1]; return o.x < b.x + b.w && o.x + p.w > b.x && o.y < b.y + b.h && o.y + p.h > b.y; });
        if (over) { flashMsg(tr('bp_overlap', 'There is already another blueprint there.')); return false; }
        for (let i = 0; i < p.c.length; i++) { const x = o.x + p.c[i][0], y = o.y + p.c[i][1]; if (zoneBlocks(x, y) && zoneDeny(x, y)) return false; }
        const id = 'bp' + Date.now().toString(36) + (Math.random() * 1e4 | 0).toString(36);
        const b = { o: lockMeUid(), on: myNameNet(), n: p.n, s: mbwom.currentScene || 1, x: o.x, y: o.y, w: p.w, h: p.h, c: p.c };
        bpTable()[id] = b;
        if (S.mp) mpSend({ tipo: 'juego_build', op: 'add', id: id, b: b });
        S.bpPlace = null;
        snd('click'); hud.dirty = true;
        flashMsg('🏗 ' + tr('bp_placed', 'Blueprint placed: stand inside it and right-click with the materials to build it.'));
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return true;
    }
    function bpPlaceCancel() { if (!S.bpPlace) return; S.bpPlace = null; hud.dirty = true; }
    function bpMirror() {
        const p = S.bpPlace; if (!p) return;
        p.c.forEach(function (q) { q[0] = p.w - 1 - q[0]; if (typeof window.flipBlockVariant === 'function') { try { window.flipBlockVariant(q[2], 'h'); } catch (e) { /* nada */ } } });
        // (las camas: bed1 tiene que quedar a la izquierda de bed2)
        p.c.forEach(function (q) { if (q[2].type === 'bed1') { const r = p.c.filter(function (z) { return z[2].type === 'bed2' && z[1] === q[1] && z[0] === q[0] - 1; })[0]; if (r) { const t = q[0]; q[0] = r[0]; r[0] = t; } } });
    }
    // 🎨 dibujo: cada bloque del plano en gris y transparente (se guarda el dibujo gris de cada tipo de bloque)
    const BP_GRAY = new Map();
    function bpGray(st) {
        const k = st.type + '|' + (st.states1 == null ? '' : st.states1);
        let c = BP_GRAY.get(k); if (c !== undefined) return c;
        c = null;
        try {
            if (typeof getBlockObject === 'function' && typeof drawBlock === 'function') {
                const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
                drawBlock(getBlockObject(Object.assign({}, st)), { x: 0, y: 0, width: 16, height: 16 }, g);
                const D2 = g.getImageData(0, 0, 16, 16), p = D2.data; let any = false;
                for (let i = 0; i < p.length; i += 4) { const v = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; p[i] = p[i + 1] = p[i + 2] = Math.min(255, v * .85 + 40); if (p[i + 3]) any = true; }
                g.putImageData(D2, 0, 0);
                c = any ? cv : null;
                if (!any) { BP_GRAY.set(k, undefined); return null; }   // (la imagen todavía no cargaba: se intenta otra vez)
            }
        } catch (e) { c = null; }
        BP_GRAY.set(k, c);
        return c;
    }
    function bpDrawCells(c2, cells, alpha, place) {
        const ts = tileSize;
        cells.forEach(function (c) {
            const a = toScreen(c.x, -(c.y + 1));
            if (a.x > canvas.width || a.y > canvas.height || a.x + ts < 0 || a.y + ts < 0) return;
            const blocked = !bpFree(c);
            const im = bpGray(c.st);
            c2.globalAlpha = alpha;
            if (im) c2.drawImage(im, a.x, a.y, ts, ts); else { c2.fillStyle = '#bbb'; c2.fillRect(a.x, a.y, ts, ts); }
            if (blocked) { c2.globalAlpha = place ? .45 : .35; c2.fillStyle = '#ff2a2a'; c2.fillRect(a.x, a.y, ts, ts); }
        });
        c2.globalAlpha = 1;
    }
    function drawBuilds(c2) {
        if (!modOn('buildthis')) return;
        const ts = tileSize, fs = Math.max(11, Math.round(ts * .38));
        c2.save(); c2.imageSmoothingEnabled = false;
        bpHereList().forEach(function (e) {
            const b = e[1];
            const a = toScreen(b.x, -(b.y + b.h)), wpx = b.w * ts, hpx = b.h * ts;
            if (a.x > canvas.width || a.y > canvas.height || a.x + wpx < 0 || a.y + hpx < 0) return;
            bpDrawCells(c2, bpCells(b).filter(function (c) { return !bpDone(c); }), .5, false);
            c2.setLineDash([6, 4]); c2.strokeStyle = 'rgba(255,255,255,.75)'; c2.lineWidth = 2; c2.strokeRect(a.x, a.y, wpx, hpx); c2.setLineDash([]);
            const n = bpNeeds(b), done = b.c.length ? Math.round((1 - n.left / Math.max(1, bpCells(b).length)) * 100) : 0;
            c2.font = fs + 'px Pixeltype, monospace'; c2.textBaseline = 'bottom'; c2.lineWidth = 3; c2.strokeStyle = 'rgba(0,0,0,.85)'; c2.fillStyle = '#fff';
            const t = '🏗 ' + (b.n || '') + ' · ' + done + '%';
            c2.strokeText(t, a.x + 2, a.y - 3); c2.fillText(t, a.x + 2, a.y - 3);
        });
        if (S.bpPlace) {                                                // (eligiendo dónde va: sigue al mouse)
            const p = S.bpPlace, touch = document.body.classList.contains('is-touch'), o = touch ? p.o : bpOrigin(mouseWorld());
            if (!o) { c2.restore(); return; }
            bpDrawCells(c2, p.c.map(function (q) { return { x: o.x + q[0], y: o.y + q[1], st: q[2] }; }), .65, true);
            const a = toScreen(o.x, -(o.y + p.h));
            c2.setLineDash([6, 4]); c2.strokeStyle = '#7cf0ff'; c2.lineWidth = 2; c2.strokeRect(a.x, a.y, p.w * ts, p.h * ts); c2.setLineDash([]);
        }
        c2.restore();
    }
    // 🧾 el cuadrito de abajo: qué materiales faltan (cuando estás dentro de un plano) / cómo colocarlo
    function bpPanel() {
        const ar = document.querySelector('#mbw-play-hud .ph-bp'); if (!ar) return;
        let html = '', sig = '';
        if (S.playing && modOn('buildthis') && S.bpPlace) {
            const touch = document.body.classList.contains('is-touch');
            sig = 'place|' + S.bpPlace.n + '|' + touch + '|' + !!S.bpPlace.o;
            if (ar.dataset.sig !== sig) {
                ar.dataset.sig = sig; ar.textContent = '';
                const t = document.createElement('div'); t.className = 'ph-bp-t'; t.textContent = '📐 ' + S.bpPlace.n + ' — ' + (touch ? tr('bp_place_hint_touch', 'Tap where you want to build it, then press ✓') : tr('bp_place_hint', 'Click where you want to build it')); ar.appendChild(t);
                const row = document.createElement('div'); row.className = 'ph-bp-btns';
                if (touch) { const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'ph-bp-ok'; ok.disabled = !S.bpPlace.o; ok.textContent = '✓ ' + tr('bp_here', 'Build here'); ok.addEventListener('click', function (ev) { ev.stopPropagation(); bpPlaceAt(null); }); row.appendChild(ok); }
                const mb = document.createElement('button'); mb.type = 'button'; mb.textContent = '⇋ ' + tr('bp_mirror', 'Mirror') + ' (R)'; mb.addEventListener('click', function (ev) { ev.stopPropagation(); bpMirror(); });
                const cb = document.createElement('button'); cb.type = 'button'; cb.textContent = '✕ ' + tr('bp_cancel_place', 'Cancel'); cb.addEventListener('click', function (ev) { ev.stopPropagation(); bpPlaceCancel(); });
                row.appendChild(mb); row.appendChild(cb); ar.appendChild(row);
            }
            ar.style.display = '';
            return;
        }
        const e = S.playing && modOn('buildthis') ? bpAtMe() : null;
        if (!e) { if (ar.style.display !== 'none') { ar.style.display = 'none'; ar.dataset.sig = ''; } return; }
        const b = e[1], n = bpNeeds(b), held = selType();
        sig = e[0] + '|' + JSON.stringify(n) + '|' + held + '|' + inv().map(function (q) { return q && q[0] + q[1]; }).join();
        ar.style.display = '';
        if (ar.dataset.sig === sig) return;
        ar.dataset.sig = sig; ar.textContent = '';
        const t = document.createElement('div'); t.className = 'ph-bp-t'; t.textContent = '🏗 ' + (b.n || '') + ' — ' + tr('bp_left', '{n} blocks left').replace('{n}', n.left); ar.appendChild(t);
        const list = document.createElement('div'); list.className = 'ph-bp-list';
        Object.keys(n.items).sort(function (p, q) { return n.items[q] - n.items[p]; }).forEach(function (id) {
            const s = document.createElement('span'); s.className = 'ph-bp-it' + (id === held ? ' on' : '');
            const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; try { g.drawImage(iconFor(id, {}), 0, 0, 16, 16); } catch (er) { /* nada */ }
            s.appendChild(cv);
            const have = (function () { let k = 0; inv().forEach(function (q) { if (!isEmpty(q) && q[0] === id) k += q[1] | 0; }); return k; })();
            const lb = document.createElement('b'); lb.textContent = 'x' + n.items[id]; s.appendChild(lb);
            s.title = itemDisplayName([id, 1, 0, {}]) + ' — ' + tr('bp_have', 'you have {n}').replace('{n}', have);
            if (have > 0) s.classList.add('have');
            list.appendChild(s);
        });
        ar.appendChild(list);
        if (n.blocked) { const w2 = document.createElement('div'); w2.className = 'ph-bp-warn'; w2.textContent = '⛔ ' + tr('bp_blocked', '{n} spots are taken by other blocks (red): break them first.').replace('{n}', n.blocked); ar.appendChild(w2); }
        const hint = document.createElement('div'); hint.className = 'ph-bp-hint'; hint.textContent = tr('bp_build_hint', 'Right-click with a material in your hand to build.'); ar.appendChild(hint);
        if (bpCanCancel(b)) {
            const cb = document.createElement('button'); cb.type = 'button'; cb.className = 'ph-bp-x'; cb.textContent = '✕ ' + tr('bp_remove', 'Remove blueprint'); cb.title = tr('bp_remove', 'Remove blueprint');
            cb.addEventListener('click', function (ev) { ev.stopPropagation(); bpCancel(e[0]); });
            ar.appendChild(cb);
        }
    }
    // 📚 abrir el Structures Browser jugando (para elegir qué construir)
    function bpBrowse() {
        if (!S.playing || !modOn('buildthis') || typeof window.openStructuresModal !== 'function') return false;
        closeModals();
        document.body.classList.add('mbw-bp-browse');
        const lb = document.querySelector('#structures-modal .btn-load-struct');
        if (lb) { if (!lb.dataset.orig) lb.dataset.orig = lb.textContent; lb.textContent = '🏗 ' + tr('bp_build_this', 'Build This'); }
        window.openStructuresModal();
        try { if (typeof structureDB !== 'undefined' && !structureDB.some(function (q) { return q.category === 'saved'; }) && typeof filterStructures === 'function') filterStructures('vanilla'); } catch (e) { /* nada */ }   // (sin guardadas: las vanilla)
        return true;
    }
    function bpBrowseClosed() {
        document.body.classList.remove('mbw-bp-browse');
        const lb = document.querySelector('#structures-modal .btn-load-struct');
        if (lb && lb.dataset.orig) lb.textContent = lb.dataset.orig;
    }
    const bpBrowsing = () => { const m = document.getElementById('structures-modal'); return !!(m && m.style.display === 'flex' && document.body.classList.contains('mbw-bp-browse')); };
    // 🎮 los planos entre jugadores
    function bpNet(d) {
        if (!d) return;
        const T = bpTable();
        if (d.op === 'add' && d.id && d.b && typeof d.b === 'object') T[d.id] = d.b;
        else if (d.op === 'del' && d.id) delete T[d.id];
        else if (d.op === 'all' && d.t && typeof d.t === 'object') { Object.keys(T).forEach(function (k) { delete T[k]; }); Object.keys(d.t).forEach(function (k) { T[k] = d.t[k]; }); }
        hud.dirty = true;
    }
    window.mbwPlay.buildPick = function (struct) { if (!bpPick(struct)) return false; if (typeof window.closeModal === 'function') window.closeModal('structures-modal'); bpBrowseClosed(); return true; };
    window.mbwPlay.buildNet = bpNet;
    window.mbwPlay.buildBrowseClosed = bpBrowseClosed;

    // ------------------------------------------------------------------ 🐷 Mob Browser jugando (tecla M, solo el anfitrión)
    //  El que lleva la partida (jugando solo, o el anfitrión del server) abre con M el Mob Browser del editor, elige un mob
    //  (normal o personalizado, con todos sus datos) y luego hace clic en el mundo para ponerlo: cada clic pone uno.
    //  Clic derecho o Esc = terminar. Se ve un fantasma del mob donde está el mouse.
    const mobBrowsing = () => { const m = document.getElementById('mobs-modal'); return !!(m && m.style.display === 'block' && document.body.classList.contains('mbw-mob-browse')); };
    function mobBrowse() {
        if (!S.playing || mpFollow() || typeof window.openMobModal !== 'function') return false;
        closeModals(); mobPlaceStop();
        document.body.classList.add('mbw-mob-browse');
        S.keys = {};
        window.openMobModal();
        return true;
    }
    function mobBrowseClosed() {                                        // (se cerró el Mob Browser: se quita la marca)
        if (mobBrowsing()) return;
        const cm = document.getElementById('custom-mob-modal');
        if (cm && cm.style.display && cm.style.display !== 'none') return;
        document.body.classList.remove('mbw-mob-browse');
    }
    function mobPlaceStart(spec) {                                      // (lo llama el botón Spawn del Mob Browser)
        if (!S.playing || mpFollow() || !spec || !spec.base) return false;
        S.mobPlace = { spec: JSON.parse(JSON.stringify(spec)), n: 0 };
        ['mobs-modal', 'custom-mob-modal'].forEach(function (id) { const e = document.getElementById(id); if (e) e.style.display = 'none'; });
        document.body.classList.remove('mbw-mob-browse');
        S.mouse.left = S.mouse.right = S.mouse.leftEdge = S.mouse.rightEdge = false;
        flashMsg('🐷 ' + tr('mobp_hint', 'Click where you want it. Right-click or Esc to stop.'));
        hud.dirty = true;
        return true;
    }
    function mobPlaceStop() { if (!S.mobPlace) return; S.mobPlace = null; hud.dirty = true; }
    function mobBuild(spec) {                                           // (el mob tal cual lo arma el editor: plantilla + datos del panel)
        let m = null;
        try { if (typeof getMobTemplate === 'function') m = getMobTemplate(spec.base); } catch (e) { m = null; }
        m = m ? JSON.parse(JSON.stringify(m)) : { type: spec.base };
        if (typeof window.mbwFixMob === 'function') { try { window.mbwFixMob(m); } catch (e) { /* nada */ } }
        if (typeof window.applyMobSpec === 'function') { try { window.applyMobSpec(m, spec); } catch (e) { /* nada */ } }
        return m;
    }
    function mobPlaceAt(mw) {
        const P = S.mobPlace; if (!P) return false;
        const m = mobBuild(P.spec), x = mw.x, y = -Math.floor(mw.y);
        if (!m || !m.type || !D.mobs[m.type]) { flashMsg(tr('mobp_bad', 'That mob cannot be spawned here.')); return false; }
        const hp = Number(m.health); delete m.x; delete m.y; delete m.id;
        m.scene = mbwom.currentScene || 1;
        const id = spawnMob(m.type, x, y, m);
        const nm = mbwom.mobs[id]; if (nm && hp > 0) nm.health = hp;
        P.n++;
        for (let i = 0; i < 8; i++) addPart({ x: x + (Math.random() - .5), y: y - Math.random() * 1.5, vy: -.02, life: 25, size: .12, col: '#ffffff', glow: true });
        snd('pop');
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return id;
    }
    function drawMobGhost(c2) {                                         // (el fantasma del mob que vas a poner)
        const P = S.mobPlace; if (!P || document.body.classList.contains('is-touch')) return;
        if (!P.ghost || P.ghostFor !== P.spec) { P.ghost = mobBuild(P.spec); P.ghostFor = P.spec; }
        const mw = mouseWorld(), g = P.ghost, ts = tileSize;
        g.x = mw.x; g.y = -Math.floor(mw.y); g.direction = W().worldX > mw.x ? 0 : 1;
        let inf = null; try { if (typeof getMobDrawInfo === 'function') inf = getMobDrawInfo(g); } catch (e) { inf = null; }
        const w2 = (inf && inf.w) || 1, h2 = (inf && inf.h) || 2, p = toScreen(g.x, g.y);
        const L = p.x - w2 * ts / 2, T = p.y - h2 * ts;
        c2.save(); c2.globalAlpha = .55;
        const img = inf && inf.img;
        if (img && img.complete && img.naturalWidth > 0) {
            const sw = inf.isCustomSkin ? 16 : img.naturalWidth, sh = inf.isCustomSkin ? 22 : img.naturalHeight;
            if (g.direction === 1) { c2.translate(L + w2 * ts, T); c2.scale(-1, 1); c2.drawImage(img, 0, 0, sw, sh, 0, 0, w2 * ts, h2 * ts); }
            else c2.drawImage(img, 0, 0, sw, sh, L, T, w2 * ts, h2 * ts);
        } else { c2.fillStyle = 'rgba(255,255,255,.35)'; c2.fillRect(L, T, w2 * ts, h2 * ts); }
        c2.restore();
        c2.save(); c2.strokeStyle = 'rgba(255,255,255,.85)'; c2.setLineDash([4, 3]); c2.lineWidth = 1; c2.strokeRect(L - 2, T - 2, w2 * ts + 4, h2 * ts + 4); c2.restore();
    }
    window.mbwPlay.mobPick = mobPlaceStart;
    window.mbwPlay.mobBrowseClosed = mobBrowseClosed;
    window.mbwPlay.mobBrowsing = function () { return !!(S.playing && document.body.classList.contains('mbw-mob-browse')); };

    // ------------------------------------------------------------------ 🛒 Shop (intercambios entre jugadores)
    //  Cualquier jugador pone a la venta objetos de su inventario y el precio es OTRO objeto (un trueque): "16 flechas por 2 oro".
    //  Al ponerlo a la venta, el objeto sale de su inventario y queda guardado en la tienda. Cuando alguien lo compra, paga con
    //  el objeto del precio y eso le queda guardado al vendedor para que lo recoja (aunque no esté conectado). Si quita su
    //  oferta, le regresa su objeto. Todo se guarda en el mundo: mbweShop = { l: { id: oferta }, e: { uid: [ganancias] } }.
    //  En multijugador lo cuida quien lleva la partida (así dos jugadores no compran lo mismo a la vez).
    const SHOP_MAX = 10;                                                // (ofertas por jugador)
    function shopTable() { const w = W(); if (!w.mbweShop || typeof w.mbweShop !== 'object') w.mbweShop = {}; const T = w.mbweShop; if (!T.l || typeof T.l !== 'object') T.l = {}; if (!T.e || typeof T.e !== 'object') T.e = {}; return T; }
    const shopIt = (q) => Array.isArray(q) && typeof q[0] === 'string' && q[0] && q[0] !== 'air' && (q[1] | 0) > 0;
    function shopGive(it) {                                             // (darme un objeto; lo que no cabe, al suelo)
        const w = W(), left = addToInventory(it[0], it[1] | 0, it[2] || 0, it[3] || {});
        if (left > 0) addDrop(it[0], w.worldX, w.worldY, left, it[2] || 0, it[3] || {});
        hud.dirty = true; invRedraw();
    }
    function shopBroadcast() { if (S.mp && !mpFollow()) mpSend({ tipo: 'juego_shop', op: 'all', t: shopTable() }); if (typeof worldDirty !== 'undefined') worldDirty = true; }
    // ---- lo que hace quien cuida la tienda (yo jugando solo, o el anfitrión)
    function shopAddOn(l) {
        const T = shopTable();
        if (!l || !shopIt(l.it) || !shopIt(l.p) || !l.u) return null;
        if (Object.keys(T.l).filter(function (k) { return T.l[k].u === l.u; }).length >= SHOP_MAX) return null;
        const id = 'sh' + Date.now().toString(36) + (Math.random() * 1e5 | 0).toString(36);
        T.l[id] = { u: String(l.u), n: String(l.n || 'Player').slice(0, 40), it: l.it, p: [String(l.p[0]), Math.max(1, Math.min(64, l.p[1] | 0))], t: Date.now() };
        shopBroadcast();
        return id;
    }
    function shopBuyOn(id, uid) {                                       // → la oferta (para dársela al comprador) o null
        const T = shopTable(), L = T.l[id]; if (!L || L.u === uid) return null;
        delete T.l[id];
        (T.e[L.u] = T.e[L.u] || []).push([L.p[0], L.p[1], 0, {}]);       // (el pago le queda guardado al vendedor)
        shopBroadcast();
        return L;
    }
    function shopCancelOn(id, uid, boss) {
        const T = shopTable(), L = T.l[id]; if (!L || (L.u !== uid && !boss)) return null;
        delete T.l[id]; shopBroadcast(); return L;
    }
    function shopCollectOn(uid) { const T = shopTable(), E = T.e[uid] || []; delete T.e[uid]; if (E.length) shopBroadcast(); return E; }
    // ---- lo que hago yo (si soy invitado, se lo pido al que cuida la tienda)
    function shopReq(op, extra) {
        if (S.shopPend) return false;
        S.shopPend = { op: op, at: Date.now() };
        mpSend(Object.assign({ tipo: 'juego_shop', op: op, uid: lockMeUid(), n: myNameNet() }, extra));
        setTimeout(function () { if (S.shopPend && Date.now() - S.shopPend.at >= 4000) { S.shopPend = null; shopDraw(); } }, 4100);
        shopDraw();
        return true;
    }
    function shopSell(slot, qty, price) {                               // poner a la venta: qty del objeto en esa casilla, por price [id, n]
        const L0 = inv(), it = L0[slot]; if (isEmpty(it) || !shopIt(price)) return false;
        const n = Math.max(1, Math.min(it[1] | 0, qty | 0));
        const mine = Object.keys(shopTable().l).filter(function (k) { return shopTable().l[k].u === lockMeUid(); }).length;
        if (mine >= SHOP_MAX) { flashMsg(tr('shop_max', 'You can have up to {n} offers at a time.').replace('{n}', SHOP_MAX)); return false; }
        const item = [it[0], n, it[2] || 0, JSON.parse(JSON.stringify(it[3] || {}))];
        it[1] -= n; if (it[1] <= 0) L0[slot] = empty();                 // (sale de mi inventario y queda guardado en la tienda)
        hud.dirty = true; invRedraw();
        const l = { u: lockMeUid(), n: myNameNet(), it: item, p: [price[0], price[1] | 0] };
        if (mpFollow()) { shopReq('add', { l: l }); return true; }
        if (!shopAddOn(l)) { shopGive(item); return false; }
        snd('click'); flashMsg('🛒 ' + tr('shop_listed', 'Your offer is in the Shop.'));
        shopDraw();
        return true;
    }
    function shopBuy(id) {
        const L = shopTable().l[id]; if (!L) return false;
        if (L.u === lockMeUid()) return false;
        if (invCount(L.p[0]) < L.p[1]) { flashMsg(tr('shop_need', 'You do not have what the seller asks for.')); return false; }
        if (mpFollow()) return shopReq('buy', { id: id });
        const got = shopBuyOn(id, lockMeUid()); if (!got) return false;
        invTakeId(got.p[0], got.p[1]); shopGive(got.it); snd('orb1');
        flashMsg('🛒 ' + tr('shop_bought', 'You bought it!'));
        shopDraw();
        return true;
    }
    function shopCancel(id) {
        if (mpFollow()) return shopReq('cancel', { id: id });
        const L = shopCancelOn(id, lockMeUid(), modBoss()); if (!L) return false;
        if (L.u === lockMeUid()) shopGive(L.it);
        shopDraw(); return true;
    }
    function shopCollect() {
        if (mpFollow()) return shopReq('collect', {});
        const E = shopCollectOn(lockMeUid()); E.forEach(shopGive); if (E.length) snd('orb1');
        shopDraw(); return true;
    }
    // 🎮 mensajes de la tienda
    function shopNet(d) {
        if (!S.playing || !d) return;
        const me = window.mbwMpPlay && window.mbwMpPlay.myId ? window.mbwMpPlay.myId() : null;
        if (d.op === 'all') { if (d.t && typeof d.t === 'object') { W().mbweShop = d.t; shopDraw(); } return; }
        if (d.op === 'ok') {                                            // (soy el que pidió)
            if (d.a !== me) return;
            S.shopPend = null;
            if (d.r === 'buy' && d.L) { if (invCount(d.L.p[0]) >= d.L.p[1]) { invTakeId(d.L.p[0], d.L.p[1]); shopGive(d.L.it); snd('orb1'); flashMsg('🛒 ' + tr('shop_bought', 'You bought it!')); } }
            else if (d.r === 'cancel' && d.L) shopGive(d.L.it);
            else if (d.r === 'collect' && Array.isArray(d.E)) { d.E.forEach(shopGive); if (d.E.length) snd('orb1'); }
            else if (d.r === 'add') { if (d.fail && d.l) shopGive(d.l.it); else flashMsg('🛒 ' + tr('shop_listed', 'Your offer is in the Shop.')); }
            else if (d.fail) flashMsg(tr('shop_fail', 'That offer is not available anymore.'));
            shopDraw();
            return;
        }
        if (mpFollow()) return;                                         // (lo de abajo lo hace quien cuida la tienda)
        const uid = String(d.uid || ''), reply = function (o) { mpSend(Object.assign({ tipo: 'juego_shop', op: 'ok', a: d.peerId }, o)); };
        if (d.op === 'add') { const id = shopAddOn(d.l && Object.assign({}, d.l, { u: uid, n: d.n })); reply({ r: 'add', fail: !id, l: d.l }); }
        else if (d.op === 'buy') { const L = shopBuyOn(String(d.id), uid); reply({ r: 'buy', L: L, fail: !L }); }
        else if (d.op === 'cancel') { const L = shopCancelOn(String(d.id), uid, false); reply({ r: 'cancel', L: L, fail: !L }); }
        else if (d.op === 'collect') reply({ r: 'collect', E: shopCollectOn(uid) });
    }
    // ---- la ventana: Comprar / Vender / Mis ventas
    function shopOpen(tab) {
        if (!S.playing || !modOn('shop')) return false;
        closeModals();
        S.shop = { tab: tab || (S.shop && S.shop.tab) || 'buy', slot: null, qty: 1, price: null, pq: 1, q: '' };
        let el = document.getElementById('play-shop');
        if (!el) {
            el = document.createElement('div'); el.id = 'play-shop'; el.className = 'pe-overlay pz-overlay';
            el.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (e.target === el) shopClose(); });
            el.addEventListener('click', function (e) { e.stopPropagation(); });
            el.addEventListener('keydown', function (e) { e.stopPropagation(); });
            document.body.appendChild(el);
        }
        el.style.display = 'flex';
        shopDraw();
        return true;
    }
    function shopClose() { S.shop = null; S.shopPend = null; const el = document.getElementById('play-shop'); if (el) el.style.display = 'none'; hud.dirty = true; }
    let SHOP_ITEMS = null;
    function shopItemList() {                                           // (todos los objetos del juego, para elegir el precio)
        if (SHOP_ITEMS) return SHOP_ITEMS;
        const I = (window.MB_GAME && window.MB_GAME.identifiers) || {}, seen = {}, out = [];
        Object.keys(I).forEach(function (k) { const v = I[k]; const id = v && v[0]; if (!id || seen[id] || id === 'air') return; seen[id] = 1; out.push([id, itemDisplayName([id, 1, 0, {}]) || k]); });
        out.sort(function (a, b) { return a[1].localeCompare(b[1]); });
        return (SHOP_ITEMS = out);
    }
    function shopDraw() {
        const el = document.getElementById('play-shop'); if (!el || !S.shop) return;
        const T = shopTable(), uid = lockMeUid(), sh = S.shop;
        const mk = function (tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
        const cell = function (it, big) { const c = mk('span', 'ps-cell' + (big ? ' big' : '')); c.appendChild(vIcon(it[0], it[3] || {})); if ((it[1] | 0) > 1) c.appendChild(mk('b', null, String(it[1]))); c.title = itemDisplayName([it[0], it[1], 0, it[3] || {}]); return c; };
        el.textContent = '';
        const box = mk('div', 'pe-box pz-box sh-box'); el.appendChild(box);
        const head = mk('div', 'pe-head'); head.appendChild(mk('span', 'pe-title', '🛒 ' + tr('shop_title', 'Shop')));
        const x = mk('button', 'pe-x', '✕'); x.type = 'button'; x.addEventListener('click', shopClose); head.appendChild(x); box.appendChild(head);
        const tabs = mk('div', 'sh-tabs');
        const mine = Object.keys(T.l).filter(function (k) { return T.l[k].u === uid; }), earn = T.e[uid] || [];
        [['buy', tr('shop_tab_buy', 'Buy')], ['sell', tr('shop_tab_sell', 'Sell')], ['mine', tr('shop_tab_mine', 'My offers') + (earn.length ? ' (' + earn.length + ' ✦)' : '')]].forEach(function (q) {
            const b = mk('button', 'sh-tab' + (sh.tab === q[0] ? ' on' : ''), q[1]); b.type = 'button';
            b.addEventListener('click', function () { sh.tab = q[0]; shopDraw(); }); tabs.appendChild(b);
        });
        box.appendChild(tabs);
        const body = mk('div', 'sh-body'); box.appendChild(body);
        if (S.shopPend) body.appendChild(mk('div', 'sh-wait', '…'));
        if (sh.tab === 'buy') {
            const ids = Object.keys(T.l).sort(function (a, b) { return T.l[b].t - T.l[a].t; });
            if (!ids.length) body.appendChild(mk('div', 'sh-empty', tr('shop_empty', 'Nothing for sale yet. Put something on sale in the "Sell" tab!')));
            ids.forEach(function (id) {
                const L = T.l[id], r = mk('div', 'sh-row');
                r.appendChild(cell(L.it, true));
                const info = mk('div', 'sh-info'); info.appendChild(mk('b', null, itemDisplayName(L.it))); info.appendChild(mk('span', null, tr('shop_by', 'by {name}').replace('{name}', L.n))); r.appendChild(info);
                r.appendChild(mk('span', 'sh-for', tr('shop_for', 'for')));
                r.appendChild(cell([L.p[0], L.p[1], 0, {}]));
                const own = L.u === uid, can = !own && invCount(L.p[0]) >= L.p[1];
                const b = mk('button', 'pz-buy' + (can ? '' : ' no'), own ? tr('shop_yours', 'Yours') : tr('shop_buy', 'Buy')); b.type = 'button'; b.disabled = !can || !!S.shopPend;
                if (!own && !can) b.title = tr('shop_need', 'You do not have what the seller asks for.');
                b.addEventListener('click', function () { shopBuy(id); });
                r.appendChild(b); body.appendChild(r);
            });
        } else if (sh.tab === 'sell') {
            const wrap = mk('div', 'sh-sell');
            // 1) qué vendes: una casilla de tu inventario
            const left = mk('div', 'sh-col');
            left.appendChild(mk('div', 'sh-lbl', '1 · ' + tr('shop_pick_item', 'Choose what you sell (your inventory)')));
            const g = mk('div', 'sh-inv');
            inv().forEach(function (it, i) {
                if (i >= 36) return;
                const s = mk('button', 'sh-slot' + (sh.slot === i ? ' on' : '')); s.type = 'button';
                if (!isEmpty(it)) { s.appendChild(vIcon(it[0], it[3] || {})); if ((it[1] | 0) > 1) s.appendChild(mk('b', null, String(it[1]))); s.title = itemDisplayName(it); }
                else s.disabled = true;
                s.addEventListener('click', function () { sh.slot = i; sh.qty = inv()[i][1] | 0; shopDraw(); });
                g.appendChild(s);
            });
            left.appendChild(g);
            const sel = sh.slot != null ? inv()[sh.slot] : null;
            if (sel && !isEmpty(sel)) {
                const qr = mk('div', 'sh-qty'); qr.appendChild(mk('span', null, tr('shop_qty', 'How many') + ':'));
                const minus = mk('button', 'sh-step', '−'), plus = mk('button', 'sh-step', '+'), val = mk('b', null, String(sh.qty));
                minus.type = plus.type = 'button';
                minus.addEventListener('click', function () { sh.qty = Math.max(1, sh.qty - 1); shopDraw(); });
                plus.addEventListener('click', function () { sh.qty = Math.min(sel[1] | 0, sh.qty + 1); shopDraw(); });
                qr.appendChild(minus); qr.appendChild(val); qr.appendChild(plus); left.appendChild(qr);
            }
            // 2) el precio: otro objeto (se busca por nombre)
            const right = mk('div', 'sh-col');
            right.appendChild(mk('div', 'sh-lbl', '2 · ' + tr('shop_pick_price', 'Choose the price (another item)')));
            const q = mk('input', 'sh-search'); q.type = 'search'; q.placeholder = tr('shop_search', 'Search an item...'); q.value = sh.q || '';
            right.appendChild(q);
            const res = mk('div', 'sh-items'); right.appendChild(res);
            const fill = function () {
                res.textContent = '';
                const t = (q.value || '').trim().toLowerCase();
                shopItemList().filter(function (p) { return !t || p[1].toLowerCase().indexOf(t) >= 0 || p[0].toLowerCase() === t; }).slice(0, 48).forEach(function (p) {
                    const b = mk('button', 'sh-slot' + (sh.price === p[0] ? ' on' : '')); b.type = 'button'; b.title = p[1]; b.appendChild(vIcon(p[0], {}));
                    b.addEventListener('click', function () { sh.price = p[0]; sh.q = q.value; shopDraw(); });
                    res.appendChild(b);
                });
            };
            q.addEventListener('input', function () { sh.q = q.value; fill(); });
            fill();
            if (sh.price) {
                const pr = mk('div', 'sh-qty'); pr.appendChild(mk('span', null, itemDisplayName([sh.price, 1, 0, {}]) + ' x'));
                const minus = mk('button', 'sh-step', '−'), plus = mk('button', 'sh-step', '+'), val = mk('b', null, String(sh.pq));
                minus.type = plus.type = 'button';
                minus.addEventListener('click', function () { sh.pq = Math.max(1, sh.pq - 1); shopDraw(); });
                plus.addEventListener('click', function () { sh.pq = Math.min(64, sh.pq + 1); shopDraw(); });
                pr.appendChild(minus); pr.appendChild(val); pr.appendChild(plus); right.appendChild(pr);
            }
            wrap.appendChild(left); wrap.appendChild(right); body.appendChild(wrap);
            // resumen + botón
            const sum = mk('div', 'sh-sum');
            if (sel && !isEmpty(sel) && sh.price) { sum.appendChild(cell([sel[0], sh.qty, 0, sel[3] || {}], true)); sum.appendChild(mk('span', 'sh-for', tr('shop_for', 'for'))); sum.appendChild(cell([sh.price, sh.pq, 0, {}], true)); }
            const ok = mk('button', 'pz-buy sh-go', tr('shop_put', 'Put on sale')); ok.type = 'button'; ok.disabled = !(sel && !isEmpty(sel) && sh.price) || !!S.shopPend;
            ok.addEventListener('click', function () { if (shopSell(sh.slot, sh.qty, [sh.price, sh.pq])) { sh.slot = null; sh.tab = 'mine'; shopDraw(); } });
            sum.appendChild(ok); body.appendChild(sum);
            setTimeout(function () { if (document.activeElement !== q && sh.q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 0);
        } else {
            if (earn.length) {
                const er = mk('div', 'sh-earn'); er.appendChild(mk('b', null, '✦ ' + tr('shop_earned', 'You were paid:')));
                earn.forEach(function (it) { er.appendChild(cell(it)); });
                const cb = mk('button', 'pz-buy', tr('shop_collect', 'Collect')); cb.type = 'button'; cb.disabled = !!S.shopPend; cb.addEventListener('click', shopCollect); er.appendChild(cb);
                body.appendChild(er);
            }
            if (!mine.length) body.appendChild(mk('div', 'sh-empty', tr('shop_no_mine', 'You have nothing on sale.')));
            mine.forEach(function (id) {
                const L = T.l[id], r = mk('div', 'sh-row');
                r.appendChild(cell(L.it, true)); r.appendChild(mk('span', 'sh-for', tr('shop_for', 'for'))); r.appendChild(cell([L.p[0], L.p[1], 0, {}]));
                r.appendChild(mk('div', 'sh-info'));
                const b = mk('button', 'pz-buy sh-cancel', tr('shop_cancel', 'Take back')); b.type = 'button'; b.disabled = !!S.shopPend; b.addEventListener('click', function () { shopCancel(id); });
                r.appendChild(b); body.appendChild(r);
            });
            body.appendChild(mk('div', 'sh-note', tr('shop_mine_note', 'Up to {n} offers. When someone buys, what they paid waits here for you.').replace('{n}', SHOP_MAX)));
        }
    }
    window.mbwPlay.shopNet = shopNet;

    window.mbwPlay.mods = {
        list: function () { return MODS.map(function (m) { return { id: m.id, icon: m.icon, name: tr(m.name[0], m.name[1]), desc: tr(m.desc[0], m.desc[1]), on: modOn(m.id) }; }); },
        on: modOn, set: setMod, canEdit: modBoss,
        zoneShop: zoneShopOpen, zones: function () { return JSON.parse(JSON.stringify(zoneTable())); }, fuelOf: fuelOf,
        scanPick: scanPickOpen, scan: function (id) { if (id !== undefined) scanSet(id); return { ore: S.scan, hits: (S.scanHits || []).map(function (h) { return [h[0], h[1]]; }) }; },
        thirst: function (v) { if (v != null) { W().mbweThirst = Number(v); hud.dirty = true; } return thirstVal(); }, dmgNums: function () { return DN.list.map(function (d) { return d.n; }); },
        hbDrawn: function () { return (S.hbDrawn || []).slice(); }, pickBlock: function () { return pickBlock(); },
        shop: { open: shopOpen, close: shopClose, sell: function (a, b, c) { return shopSell(a, b, c); }, buy: function (id) { return shopBuy(id); }, cancel: function (id) { return shopCancel(id); }, collect: function () { return shopCollect(); }, table: function () { return shopTable(); } },
        partner: chestPartner, villTrade: vTrade, villOpen: vWinOpen, villThink: function (id) { const m = mbwom.mobs[id]; if (isVill(m)) vThink(id, m); }, villBreed: function () { const t = S.tick; S.tick = FPS * 20 + 7 - (FPS * 20) * 0; try { vBreedTick(); } finally { S.tick = t; } }, replantTick: function () { S.replant && S.replant.forEach(function (r) { r.at = 0; }); tickReplant(); }
    };
    window.mbwPlay.villNet = vNet;                                    // 🎮 (scripts/mp-play.js: juego_vill)
    window.mbwPlay.wither = { check: witherCheck, is: isWither, armored: witherArmored, hp: WTH_HP, spawnTicks: WTH_SPAWN, hurt: function (id, n, cause, by) { hurtMob(id, n, cause, by); } };   // 💀 (lo usan las pruebas)
    window.mbwPlay.extraFuel = function (id) { return !!(S.playing && modOn('morefuel') && !bd(String(id), 'fuel') && moreFuelTable()[String(id)]); };

    // ------------------------------------------------------------------ paso del juego
    function step() {
        S.tick++;
        const w = W();
        autoTouchMode();
        intervals();
        deathCheck();
        if (modalOpen()) { S.keys = {}; S.mouse.left = S.mouse.right = S.mouse.leftEdge = S.mouse.rightEdge = false; S.mine = null; }
        if (!(w.dead > 0)) { mineAndPlace(); if (!S.ride && !S.sleep) doPlayerLogic(); }
        if (S.treecap) tickTreecap();                                 // 🪓 (mod Tree Capitator)
        if (S.replant) tickReplant();                                 // 🌱 (mod Replant)
        tickThirst();                                                 // 🥤 (mod Thirst)
        tickScan();                                                   // 🔍 (mod Ore Scanner)
        tickDmgNums();                                                // 💥 (mod Damage Numbers)
        tickVillagers();                                              // 🧑‍🌾 (mod Villagers)
        tickNpcs();                                                   // 🤖 (mod NPCs)
        tickLife();
        if (S.spect) spectFollow();
        if (S.ench && (fg(S.ench.x, S.ench.y) !== 'enchant' || Math.pow(S.ench.x + .5 - w.worldX, 2) + Math.pow(-S.ench.y - .5 - w.worldY, 2) > 36)) closeEnchant();   // (lejos o la rompieron)
        // 🌀 portales: el del Nether (bloque "portal") y el del End (marco del portal encendido, estado 2). Como el juego, se cambia
        // al final del paso. Hay que salir del portal antes de volver a usarlo (se llega parado en él).
        if (!(w.dead > 0) && w.gamemode != 3) {
            const bx = Math.floor(w.worldX), by = Math.floor(-w.worldY);
            const isP = function (x, y) { return fg(x, y) === 'portal'; };
            const nether = isP(bx, by) || isP(bx, by + 1) || isP(Math.floor(w.worldX - .3), by) || isP(Math.floor(w.worldX + .3), by);
            const isF = function (x, y) { return fg(x, y) === 'pf' && Number(st(x, y)) === 2 && pfOpen(x, y); };   // (toda la fila con ojos)
            const end = !nether && (isF(bx, by) || isF(bx, by - 1));
            // (como pediste: hay que quedarse 4 segundos en el portal; la pantalla se va poniendo morada)
            if (nether || end) { if (!S.portalLock) { S.portalT = (S.portalT || 0) + 1; S.portalKind = nether ? 1 : 2; if (S.portalT === 1) sndAt('Portal' + ((Math.random() * 5 | 0) + 1)); if (S.portalT >= 4 * FPS) { S.portalLock = true; S.portalT = 0; S.portalGo = S.portalKind; } } }
            else { S.portalLock = false; S.portalT = 0; }
        }
        // el botón "Open": el bloque bajo el cursor (si se abre y está a la mano) o, si no, el más cercano; se revisa 10 veces por segundo
        if (S.tick % 5 === 0) { const b = findBox(); const k = b ? b.x + ',' + b.y + ',' + b.t : ''; if (k !== (S.box ? S.box.x + ',' + S.box.y + ',' + S.box.t : '')) { S.box = b; hud.dirty = true; } }
        // arena / grava que hay que revisar
        if (S.sandCheck.size) {
            let n = 0;
            const due = [];
            S.sandCheck.forEach(function (t, k) { if (t <= S.tick && n < 400) { due.push(k); n++; } });
            due.forEach(function (k) { if (S.sandCheck.get(k) > S.tick) return; S.sandCheck.delete(k); const pp = k.split(','); checkSand(+pp[0], +pp[1]); });   // (si el de abajo acaba de caer, este espera 2 pasos más)
        }
        // 🧭 distancia de simulación: dónde están los jugadores (una vez por paso). Lo que está a más de SIM_DIST bloques
        // de todos se queda quieto (mobs, objetos tirados, flechas, bolitas de experiencia, bloques cayendo, líquidos).
        const px = w.worldX;
        // 🎮 en multijugador el anfitrión mueve también los mobs que están cerca de los otros jugadores; el invitado no los mueve: le llegan
        const pxs = [px];
        if (mpAuth()) { const R = window.mbwMpPlay.remotes; for (const k in R) { const r = remoteOf(RP + k); if (r) pxs.push(r.tx); } }
        S.simX = pxs; S.plPos = null;
        tickLiquids();
        tickFalling();
        tickDrops();
        tickOrbs();
        tickArrows();
        tickSaplings();
        tickShots();
        tickEyes();
        tickBalloons();
        tickFireballs();
        tickWithered();                                               // 💀 (mod Wither) el efecto en los mobs
        if (mpFollow()) { if (window.mbwMpPlay.mobLerp) window.mbwMpPlay.mobLerp(); }
        else for (const id in mbwom.mobs) {
            const m = mbwom.mobs[id];
            if (!m || !m.type) continue;
            if (m.mbweSp && S.tick % 2 === 0 && despawnCheck(id, m, S.plPos || (S.plPos = allPlPos()))) continue;   // 👻 lejos de todos: desaparece
            if (simFar(m.x, MOB_SIM)) continue;                                  // lejos: quieto (como el juego fuera de pantalla)
            if (S.tick % 10 === 0) tmpOf(id).far = simFar(m.x, 24);
            try { mobTick(id, m); } catch (e) { if (!S.mobErr) { S.mobErr = true; console.warn('play mob', e); } }
        }
        if (S.msgT > 0) S.msgT--;
        tickSign();
        if (S.iname.t > 0) S.iname.t--;
        if (S.tick % 10 === 0) tickAmbience();
        if (S.tick % 10 === 5) tickSpawners();
        if (S.tick % (FPS * 2) === 23) tickAnimals();                     // 🐷 animales cerca de los jugadores y los NPCs
        if (S.tick % (FPS * 10) === 37 && villOn()) golemVillageTick();   // 🛡 las aldeas con 3+ aldeanos tienen su gólem
        if (S.tick % 4 === 2) tickRedstone();
        if (S.tick % 3 === 1) tickPlateLook();
        if (S.tick % 5 === 3) tickLeaves();
        tickParticles();
        if (S.portalGo) { const k = S.portalGo; S.portalGo = 0; usePortal(k); }
    }
    // ✨ PARTÍCULAS (menú de pausa > Options > Particles: All / Some / None), como el juego:
    //   · lava y ácido con aire arriba: de vez en cuando "revienta" una burbujita (Block_Lava: lavabubble) — naranja / verde
    //   · antorchas: flamita y humo (la de redstone: polvito rojo) · spawner de monstruos encendido: humo y flamitas
    //   · agua: al entrar o salir del agua (tú y los otros jugadores) salpica; debajo del agua salen burbujas
    // Solo se ven: no cambian nada del mundo. "Some" = menos y sin las de los bloques del fondo.
    S.parts = [];
    function partLevel() { return OPTS.particles === 'none' ? 0 : OPTS.particles === 'some' ? 1 : 2; }
    function addPart(o) { if (S.parts.length >= 500) return; const life = o.life || 25; S.parts.push(Object.assign({ vx: 0, vy: 0, g: 0, drag: 1, size: .1, col: '#fff', max: life, life: life }, o)); }
    const TORCHES = { th: 'fire', ortorch: 'fire', rstorch: 'red' };
    const isWet = function (t) { return t === 'wr' || t === 'sw'; };
    function openAbove(x, y) { const t = fg(x, y + 1); return t === 'air' || (bd(t, 'walkThroughBlockHit') == 1 && bd(t, 'liquid') == null && !isWet(t)); }
    function torchTip(x, y) { const o = Number(st(x, y)); return o === 2 ? { x: x + .68, y: y + .72 } : o === 3 ? { x: x + .32, y: y + .72 } : { x: x + .5, y: y + .66 }; }
    function liquidPop(x, y, t) {
        const acid = t === 'ad';
        const col = acid ? ['#9dff5a', '#54d62c', '#d8ffb0'] : ['#ffb02e', '#ff7a12', '#ffe07a'];
        const n = 1 + (Math.random() * 3 | 0);
        for (let i = 0; i < n; i++) addPart({ x: x + .2 + Math.random() * .6, y: y + 1, vx: (Math.random() - .5) * .05, vy: .06 + Math.random() * .08, g: .006, life: 30 + (Math.random() * 25 | 0), size: .08 + Math.random() * .06, col: col[i % 3], glow: true });
    }
    function torchPuff(x, y, kind) {
        const p = torchTip(x, y);
        if (kind === 'red') { addPart({ x: p.x + (Math.random() - .5) * .15, y: p.y, vx: (Math.random() - .5) * .006, vy: .008 + Math.random() * .01, life: 30, size: .07, col: '#ff3b2f', glow: true }); return; }
        if (Math.random() < .5) addPart({ x: p.x + (Math.random() - .5) * .1, y: p.y, vy: .004, life: 12, size: .08, col: '#ffd24a', glow: true });
        addPart({ x: p.x + (Math.random() - .5) * .1, y: p.y + .08, vx: (Math.random() - .5) * .006, vy: .018 + Math.random() * .01, drag: .97, life: 40, size: .09, col: 'rgba(70,70,70,.8)' });
    }
    function splash(x, y, n) {
        for (let i = 0; i < n; i++) addPart({ x: x + (Math.random() - .5) * .9, y: y, vx: (Math.random() - .5) * .12, vy: .08 + Math.random() * .12, g: .012, life: 28 + (Math.random() * 14 | 0), size: .07 + Math.random() * .05, col: i % 3 ? '#4f8dff' : '#a9d0ff' });
    }
    function bubble(x, y) { if (OPTS.bubbles === false) return; addPart({ kind: 'bubble', x: x + (Math.random() - .5) * .5, y: y, vx: (Math.random() - .5) * .01, vy: .03 + Math.random() * .02, life: 70, size: .08 + Math.random() * .05, col: 'rgba(200,230,255,.9)', ring: true }); }
    function emitBlockParts(L) {
        if (typeof camera === 'undefined' || !mbwom.scene) return;
        const x0 = Math.floor(camera.x) - 1, x1 = Math.ceil(camera.x + canvas.width / tileSize) + 1;
        const y0 = Math.max(0, Math.floor(camera.y) - 1), y1 = Math.ceil(camera.y + canvas.height / tileSize) + 1;
        if ((x1 - x0) * (y1 - y0) > 9000) return;                      // (zoom muy alejado: no)
        const k = L === 2 ? 1 : .3;
        for (let x = x0; x <= x1; x++) {
            const col = mbwom.scene[x]; if (!col) continue;
            const top = Math.min(y1, col.length - 1);
            for (let y = y0; y <= top; y++) {
                const t = col[y]; if (!t) continue;
                if (t === 'la' || t === 'ad') { if (L === 2 && Math.random() < .006 && openAbove(x, y)) liquidPop(x, y, t); }
                else if (TORCHES[t]) { if (Math.random() < .14 * k) torchPuff(x, y, TORCHES[t]); }
                else if (t === 'mobSpawner') { if (Math.random() < .25 * k && S.spawnOn && S.spawnOn.has(x + ',' + y)) { addPart({ x: x + .2 + Math.random() * .6, y: y + .2 + Math.random() * .6, vy: .012, life: 18, size: .09, col: '#ffcf4a', glow: true }); addPart({ x: x + Math.random(), y: y + .5 + Math.random() * .5, vy: .02, drag: .97, life: 35, size: .1, col: 'rgba(60,60,60,.75)' }); } }
            }
        }
    }
    // ¿entró o salió del agua? (el Player y los otros jugadores) — salpicada; debajo del agua, burbujas
    function waterParts(L) {
        const w = W();
        const bodies = [{ k: 'me', x: Number(w.worldX), y: -Number(w.worldY), ok: !(w.dead > 0) && w.gamemode != 3 }];
        if (S.mp && window.mbwMpPlay) { const R = window.mbwMpPlay.remotes || {}; Object.keys(R).forEach(function (q) { const r = remoteOf(RP + q); if (r) bodies.push({ k: q, x: Number(r.tx), y: -Number(r.ty), ok: true }); }); }
        S.wetWas = S.wetWas || {};
        bodies.forEach(function (b) {
            if (!b.ok || !isFinite(b.x) || !isFinite(b.y)) return;
            const bx = Math.floor(b.x), by = Math.floor(b.y);
            const wet = isWet(fg(bx, by)) || isWet(fg(bx, by + 1));
            const was = S.wetWas[b.k];
            if (was !== undefined && wet !== was) {
                let sy = by; for (let i = 0; i < 4 && isWet(fg(bx, sy + 1)); i++) sy++;      // (la superficie del agua)
                splash(b.x, (wet ? sy : by) + (wet ? 1 : .2), L === 2 ? 10 : 4);
            }
            S.wetWas[b.k] = wet;
            if (isWet(fg(bx, by + 1)) && Math.random() < (L === 2 ? .08 : .03)) bubble(b.x, b.y + 1.5);   // (la cabeza debajo del agua)
        });
    }
    function tickParticles() {
        const L = partLevel();
        if (!L) { if (S.parts.length) S.parts.length = 0; return; }
        if (S.tick % 2 === 0) emitBlockParts(L);
        waterParts(L);
        for (let i = S.parts.length - 1; i >= 0; i--) {
            const p = S.parts[i];
            p.vy -= p.g; p.vx *= p.drag; p.vy *= p.drag;
            p.x += p.vx; p.y += p.vy; p.life--;
            if (p.kind === 'bubble' && !isWet(fg(Math.floor(p.x), Math.floor(p.y)))) p.life = 0;   // (la burbuja revienta al salir del agua)
            if (p.life <= 0) S.parts.splice(i, 1);
        }
    }
    function drawParticles(c2) {
        if (!S.parts.length) return;
        const ts = tileSize;
        for (let i = 0; i < S.parts.length; i++) {
            const p = S.parts[i];
            const q = toScreen(p.x, -p.y), sz = Math.max(2, p.size * ts);
            c2.globalAlpha = Math.max(0, Math.min(1, (p.life / p.max) * 1.6));
            if (p.ring) { c2.strokeStyle = p.col; c2.lineWidth = Math.max(1, sz / 4); c2.strokeRect(Math.round(q.x - sz / 2), Math.round(q.y - sz / 2), Math.round(sz), Math.round(sz)); }
            else { c2.fillStyle = p.col; c2.fillRect(Math.round(q.x - sz / 2), Math.round(q.y - sz / 2), Math.round(sz), Math.round(sz)); }
        }
        c2.globalAlpha = 1;
    }
    window.mbwPlay.particles = function () { return S.parts; };
    // ❤ La vida de los mobs y de los otros jugadores en corazones (a los jugadores también el hambre) y 🎒 la casilla con lo que
    // agarró un jugador cuando cambia de casilla (yo y los demás), arriba de la cabeza
    const heartImg = new Image(); heartImg.src = 'assets/HEALTH.png';
    const foodImg = new Image(); foodImg.src = 'assets/HUNGER.png';
    function iconSet(img) {
        if (!(img.complete && img.naturalWidth)) return null;
        if (img.__set) return img.__set;
        const mk = function (fn) { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; fn(x); return c; };
        const empty = mk(function (x) { x.drawImage(img, 0, 0, 32, 32); x.globalCompositeOperation = 'source-in'; x.fillStyle = 'rgba(25,25,25,.6)'; x.fillRect(0, 0, 32, 32); });
        const full = mk(function (x) { x.drawImage(img, 0, 0, 32, 32); });
        const half = mk(function (x) { x.drawImage(empty, 0, 0); x.drawImage(img, 0, 0, 16, 32, 0, 0, 16, 32); });
        return (img.__set = { f: full, h: half, e: empty });
    }
    // una fila (o dos) de corazones / muslos: val y max en medios (como la vida: 20 = 10 corazones). Devuelve cuánto ocupó de alto.
    function iconRows(c2, set, val, max, cx, bottom, sz) {
        const n = Math.ceil(max / 2);
        if (n > 20) {                                                  // muchísima vida (el dragón): un corazón y el número
            const fs = Math.max(9, Math.round(sz * 1.05));
            c2.font = 'bold ' + fs + 'px Arial, sans-serif'; c2.textAlign = 'left'; c2.textBaseline = 'middle';
            const txt = Math.max(0, Math.ceil(val)) + ' / ' + max, tw = c2.measureText(txt).width;
            const x = cx - (sz + 3 + tw) / 2, y = bottom - sz;
            c2.drawImage(set.f, x, y, sz, sz);
            c2.fillStyle = 'rgba(0,0,0,.6)'; c2.fillText(txt, x + sz + 4, y + sz / 2 + 1); c2.fillStyle = '#fff'; c2.fillText(txt, x + sz + 3, y + sz / 2);
            return sz;
        }
        const rows = n > 10 ? 2 : 1, per = Math.min(10, n);
        for (let i = 0; i < n; i++) {
            const row = Math.floor(i / 10), col = i % 10;
            const k = val >= (i + 1) * 2 ? 'f' : val >= i * 2 + 1 ? 'h' : 'e';
            c2.drawImage(set[k], Math.round(cx - per * sz / 2 + col * sz), Math.round(bottom - sz * (row + 1)), sz, sz);
        }
        return rows * sz;
    }
    function slotBox(c2, id, cx, bottom, sz, a) {
        c2.globalAlpha = a;
        c2.fillStyle = 'rgba(30,30,30,.85)'; c2.fillRect(Math.round(cx - sz / 2), Math.round(bottom - sz), sz, sz);
        c2.strokeStyle = '#d8d8d8'; c2.lineWidth = Math.max(1, sz / 14); c2.strokeRect(Math.round(cx - sz / 2) + .5, Math.round(bottom - sz) + .5, sz - 1, sz - 1);
        if (id && id !== 'air') { const p = Math.round(sz * .14); c2.drawImage(iconFor(id), Math.round(cx - sz / 2) + p, Math.round(bottom - sz) + p, sz - 2 * p, sz - 2 * p); }
        c2.globalAlpha = 1;
    }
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
            slotBox(c2, selType(), sx, feet - ph - 6, Math.round(ts * .7), Math.min(1, (1500 - (now - S.selShow)) / 400));
        }
    }


    // 👾 SPAWNER DE MONSTRUOS ("mobSpawner", los de los calabozos): con un jugador a menos de 16 cuadros, cada 10 a 40 segundos
    // saca de 1 a 4 monstruos del Overworld (zombi, esqueleto, araña o creeper; nunca lobos) cerca de él, en un lugar libre,
    // si no hay ya 6 monstruos alrededor. Solo lo hace quien mueve los mobs (solo o el anfitrión de la partida).
    const SPAWNER_MOBS = ['zombie', 'skeleton', 'spider', 'creeper'];
    // 🍃 Hojas que se quedan sin árbol: si se quita un tronco (madera wd / wd1), las hojas que tenía cerca se revisan; las que
    // ya no tienen madera a 6 bloques o menos se van deshaciendo poco a poco, una por una (como en Minecraft). Sueltan a veces
    // un brote, y las que tienen fruta sueltan su fruta. Las hojas que se pusieron lejos de cualquier árbol NO se tocan (solo
    // se revisan las que estaban cerca de un tronco que se quitó). En multijugador lo hace quien lleva la partida.
    const LEAF_FRUIT = { lv: null, lv1: 'ap', lv2: 'or', lv3: 'gap', lv4: 'lemon' }, LOGS = { wd: 1, wd1: 1 }, LEAF_R = 6;
    function isLeaf(t) { return Object.prototype.hasOwnProperty.call(LEAF_FRUIT, t); }
    function logNear(x, y) {
        for (let dx = -LEAF_R; dx <= LEAF_R; dx++) for (let dy = -LEAF_R; dy <= LEAF_R; dy++) if (dx * dx + dy * dy <= LEAF_R * LEAF_R && LOGS[fg(x + dx, y + dy)]) return true;
        return false;
    }
    function leafLogGone(x, y) {                                   // se quitó un tronco en (x, y): sus hojas cercanas a la lista
        if (!S.playing || !S.leafQ) return;
        const R = LEAF_R + 1;
        for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) {
            const lx = x + dx, ly = y + dy;
            if (ly < 0 || !isLeaf(fg(lx, ly))) continue;
            const k = lx + ',' + ly;
            if (!S.leafQ.has(k)) S.leafQ.set(k, S.tick + 20 + (Math.random() * 220 | 0));   // (cada una a su tiempo: se ven caer de a poco)
        }
    }
    function allPlPos() {                                                    // dónde están los jugadores (x, y del mundo)
        const w = W(), out = [[Number(w.worldX), Number(w.worldY)]];
        if (mpAuth()) { const R = window.mbwMpPlay.remotes; for (const k in R) { const r = remoteOf(RP + k); if (r) out.push([Number(r.tx), Number(r.ty)]); } }
        return out;
    }
    function tickLeaves() {
        if (!S.leafQ.size || mpFollow()) return;
        let done = 0;
        for (const [k, at] of S.leafQ) {
            if (at > S.tick) continue;
            S.leafQ.delete(k);
            const i = k.indexOf(','), x = +k.slice(0, i), y = +k.slice(i + 1), t = fg(x, y);
            if (!isLeaf(t) || logNear(x, y)) continue;               // ya no está, o todavía tiene un tronco cerca
            setBlock(x, y, null);
            for (let n = 0; n < 7; n++) addPart({ x: x + Math.random(), y: y + Math.random(), vx: (Math.random() - .5) * .04, vy: -Math.random() * .03, g: .004, life: 26 + (Math.random() * 18 | 0), size: .09, col: n % 2 ? '#3f8f2c' : '#5fb240' });
            if (Math.random() < 1 / 20) addDrop('sl', x + .5, -y - .5, 1, 0, {});
            if (LEAF_FRUIT[t]) addDrop(LEAF_FRUIT[t], x + .5, -y - .5, 1, 0, {});
            if (++done >= 2) break;                                    // (como mucho 2 por vez)
        }
    }
    // cualquier cambio de bloque (míos, de otro jugador, de un pistón, de una explosión...) pasa por mbwom.setBlockState
    function hookLeafWatch() {
        if (typeof mbwom === 'undefined' || typeof mbwom.setBlockState !== 'function') return;
        let f = mbwom.setBlockState; for (let n = 0; f && n < 6; n++) { if (f.__leaf) return; f = f.__inner; }
        const o = mbwom.setBlockState;
        const nw = function (x, y, s) {
            const was = S.playing ? fg(x, y) : null;
            const r = o.apply(this, arguments);
            if (was && LOGS[was] && !(s && LOGS[s.type])) { try { leafLogGone(x, y); } catch (e) { /* nada */ } }
            return r;
        };
        nw.__leaf = true; nw.__inner = o;
        Object.keys(o).forEach(function (k) { if (k !== '__inner') nw[k] = o[k]; });   // (las marcas de los otros enganches se conservan)
        mbwom.setBlockState = nw;
    }
    window.mbwPlay.leaves = { pending: function () { return S.leafQ ? S.leafQ.size : 0; }, logGone: function (x, y) { leafLogGone(x, y); }, tick: function () { tickLeaves(); } };
    function tickSpawners() {
        if (mpFollow() || !mbwom.scene) return;
        const w = W(), pl = [{ x: Number(w.worldX), y: -Number(w.worldY) }];
        if (mpAuth()) { const R = window.mbwMpPlay.remotes; for (const k in R) { const r = remoteOf(RP + k); if (r) pl.push({ x: Number(r.tx), y: -Number(r.ty) }); } }
        const seen = new Set(), on = new Set();
        S.spawnT = S.spawnT || new Map();
        pl.forEach(function (p) {
            const px = Math.floor(p.x), py = Math.floor(p.y);
            for (let x = px - 16; x <= px + 16; x++) {
                const col = mbwom.scene[x]; if (!col) continue;
                for (let y = Math.max(0, py - 16); y <= Math.min(col.length - 1, py + 16); y++) {
                    if (col[y] !== 'mobSpawner') continue;
                    const k = x + ',' + y; if (seen.has(k)) continue; seen.add(k); on.add(k);
                    let t = S.spawnT.get(k); if (t === undefined) t = Math.round(FPS * (10 + Math.random() * 30));
                    t -= 10;                                           // (se revisa cada 10 pasos)
                    if (t <= 0) { spawnerFire(x, y); t = Math.round(FPS * (10 + Math.random() * 30)); }
                    S.spawnT.set(k, t);
                }
            }
        });
        S.spawnOn = on;
    }
    function spawnerFire(x, y) {
        let near = 0;
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (m && SPAWNER_MOBS.indexOf(m.type) >= 0 && Math.abs(m.x - x) < 9 && Math.abs(-m.y - y) < 9) near++; }
        if (near >= 6) return;
        let spawned = 0; for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (m && m.mbweSp) spawned++; }
        if (spawned >= MOB_CAP) return;                                        // (tope de mobs de spawner en la dimensión)
        const n = Math.min(6 - near, 1 + (Math.random() * 4 | 0));
        for (let i = 0; i < n; i++) {
            const type = SPAWNER_MOBS[Math.random() * SPAWNER_MOBS.length | 0];
            if (!D.mobs[type]) continue;
            for (let tries = 0; tries < 8; tries++) {
                const sx = x + Math.round((Math.random() * 2 - 1) * 4), sy = y + Math.round(Math.random() * 2 - 1);
                if (sx === x && sy === y) continue;
                if (!standable(sx, sy)) continue;
                spawnMob(type, sx + .5, -sy, (type === 'zombie' && villOn() && Math.random() < .05) ? { mbweSp: 1, mbweZV: { v: vNew('none'), skin: VSKIN.none } } : { mbweSp: 1 });   // (marcado: puede desaparecer si queda lejos; 🧟‍♂️ a veces aldeano zombie)
                for (let j = 0; j < 6; j++) addPart({ x: sx + Math.random(), y: sy + Math.random() * 1.6, vy: .02, drag: .96, life: 30, size: .14, col: 'rgba(90,90,90,.8)' });
                break;
            }
        }
    }
    window.mbwPlay.spawnerFire = spawnerFire;
    // 🐷 ANIMALES: cada 2 s, cerca de cada jugador y de cada NPC (a veces) aparece un grupito de 2 a 4 animales del mismo tipo
    //   sobre el pasto (conejos en la nieve o la arena), FUERA de la pantalla pero cerca (18 a 34 bloques), como en Minecraft.
    //   Hay un tope por zona y en total; si quedan a más de 64 bloques de todos los jugadores, se van.
    const ANIMAL_CAP = 26, ANIMAL_NEAR = 7;
    const ANIMALS_GRASS = ['pig', 'cow', 'sheep', 'chicken', 'cow', 'sheep', 'pig', 'chicken', 'rabbit'];
    function animalSpot(ax, ay, lo) {
        for (let t = 0; t < 10; t++) {
            const x = Math.floor(ax + (Math.random() < .5 ? -1 : 1) * (lo + Math.random() * 14));
            if (x < 2 || !mbwom.scene[x]) continue;
            const top = colTop(x); if (top < 2 || Math.abs(top - ay) > 18) continue;
            const g = fg(x, top - 1);
            if (fg(x, top) !== 'air' && fg(x, top) != null) continue;
            if (solidAt(x, top + 1)) continue;
            if (g === 'dtg') return { x: x, y: top, list: ANIMALS_GRASS };
            if (g === 'snow' || g === 'snowblock' || g === 'sd') return { x: x, y: top, list: ['rabbit'] };
        }
        return null;
    }
    function tickAnimals() {
        if (mpFollow() || !mbwom.scene || (mbwom.currentScene || 1) !== 1) return;
        let total = 0; const A = [];
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (m && m.mbweSp === 2) { total++; A.push(m); } }
        if (total >= ANIMAL_CAP) return;
        const anchors = allPlPos().map(function (p, i) { return { x: p[0], y: -p[1], me: i === 0 }; });
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (isNpc(m) && !(m.dead > 0)) anchors.push({ x: Number(m.x), y: -Number(m.y), me: false }); }
        const halfW = (typeof canvas !== 'undefined' && tileSize > 0) ? canvas.width / tileSize / 2 : 16;
        anchors.forEach(function (a) {
            if (total >= ANIMAL_CAP || !isFinite(a.x) || !isFinite(a.y) || Math.random() > .4) return;
            const near = A.filter(function (m) { return Math.abs(m.x - a.x) < 40 && Math.abs(-m.y - a.y) < 25; }).length;
            if (near >= ANIMAL_NEAR) return;
            const lo = Math.max(18, a.me ? halfW + 2 : 18);                // (fuera de mi pantalla)
            const sp = animalSpot(a.x, a.y, lo); if (!sp) return;
            if (!a.me && Math.abs(sp.x + .5 - W().worldX) < halfW + 1) return;   // (y tampoco a la vista del Player)
            const type = sp.list[Math.random() * sp.list.length | 0]; if (!D.mobs[type]) return;
            const n = Math.min(ANIMAL_CAP - total, 2 + (Math.random() * 3 | 0));
            for (let i = 0; i < n; i++) {
                const x = sp.x + (i === 0 ? 0 : Math.round((Math.random() - .5) * 4));
                const top = colTop(x); if (Math.abs(top - sp.y) > 2 || solidAt(x, top) || solidAt(x, top + 1)) continue;
                const id = spawnMob(type, x + .5, -top, { mbweSp: 2 });
                if (id && mbwom.mobs[id]) { A.push(mbwom.mobs[id]); total++; }
            }
        });
    }
    window.mbwPlay.animals = { tick: function () { tickAnimals(); }, cap: ANIMAL_CAP };
    // 👻 Mobs lejanos que desaparecen (como en Minecraft): solo los que salieron de un spawner jugando (los que pusiste en el editor
    // NUNCA desaparecen), y no si tienen nombre o están domesticados. A más de 64 bloques de todos los jugadores: se van ya;
    // entre 32 y 64: poco a poco (1 de cada 800 por paso). Así no se juntan cientos de mobs lejos que nadie ve.
    const MOB_CAP = 40, DESPAWN_NEAR = 32, DESPAWN_FAR = 64;
    function despawnCheck(id, m, pls) {
        if (!m.mbweSp || m.name || m.nameChange || m.tamed) return false;
        let d = Infinity; const mx = Number(m.x), my = Number(m.y);
        for (let i = 0; i < pls.length; i++) { const dx = mx - pls[i][0], dy = my - pls[i][1]; const dd = Math.sqrt(dx * dx + dy * dy); if (dd < d) d = dd; }
        if (m.mbweSp === 2 && d <= DESPAWN_FAR) return false;             // (🐷 los animales solo se van si quedan muy lejos de todos)
        if (d > DESPAWN_FAR || (d > DESPAWN_NEAR && Math.random() < 1 / 800)) { delete mbwom.mobs[id]; if (S.mp && window.mbwMpPlay && window.mbwMpPlay.mobGone) { try { window.mbwMpPlay.mobGone(id); } catch (e) { /* nada */ } } return true; }
        return false;
    }
    window.mbwPlay.despawn = { cap: MOB_CAP, check: function (id) { const m = mbwom.mobs[id], w = W(); return m ? despawnCheck(id, m, [[Number(w.worldX), Number(w.worldY)]]) : false; } };

    // 🔴 REDSTONE en el Modo Jugar (12 veces por segundo, cerca de los jugadores; en una partida lo hace solo quien la lleva)
    //   Fuentes (fuerza 15): palanca encendida, antorcha de redstone, botón apretado (1 segundo), placa de presión con alguien encima.
    //   El polvo de redstone ("rsd") lleva la señal y pierde 1 de fuerza por cada polvo (llega a 15 polvos); sube y baja escalones.
    //   Lo que toca una fuente, un polvo encendido o un bloque sólido que está junto a ellos, recibe señal:
    //     lámpara de redstone (se prende) · puertas y trampillas (se abren) · puertas de cerca · pistón y pistón pegajoso (empujan
    //     hasta 12 bloques; el pegajoso jala al regresar) · dispenser (dispara o avienta lo que tiene) · dropper (lo suelta)
    //     · TNT (se prende) · bloque musical (suena).  El polvo encendido se dibuja rojo brillante (hasSignal = [fuerza]).
    const DOOR_RE = /^(dr|bdr|bbdr|idr)([1-4])$/;
    const IMMOVABLE = { br: 1, b: 1, ob: 1, portal: 1, pf: 1, chest: 1, oven: 1, dispense: 1, dropper: 1, sign: 1, enchant: 1, brew: 1, piston1: 1, spiston1: 1, piston2: 1, spiston2: 1, mobSpawner: 1, bed1: 1, bed2: 1 };
    const DIRV = { 1: [0, 1], 2: [1, 0], 3: [0, -1], 4: [-1, 0] };
    const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    function rsKey(x, y) { return x + ',' + y; }
    // 🟫 las placas de presión se ven APLASTADAS mientras alguien (o un mob, o un objeto) está encima — solo el dibujo (main.js renderBlock)
    function tickPlateLook() {
        if (!mbwom.scene) return;
        const now = new Set(), w = W();
        const feet = function (x, y) { const bx = Math.floor(x), by = Math.floor(-y + .1), t = fg(bx, by); if (t === 'pp' || t === 'wpp') now.add(rsKey(bx, by)); };
        if (!(w.dead > 0) && w.gamemode != 3) feet(w.worldX, w.worldY);
        if (S.mp && window.mbwMpPlay) { const R = window.mbwMpPlay.remotes; for (const k in R) { const r = remoteOf(RP + k); if (r) feet(r.tx, r.ty); } }
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (m && !(m.dead > 0)) feet(m.x, m.y); }
        S.drops.forEach(function (d) { feet(d.x, d.y - .05); });
        const old = S.platesVis || new Set();
        S.platesVis = now;
        const redo = function (k) { const c = k.split(','); if (typeof window.renderBlock === 'function') window.renderBlock(+c[0], +c[1]); };
        // 🔊 como el juego (Block_PressurePlate): "on" al pisarla, "off" al bajarse
        const click = function (k, name) { const c = k.split(','); sndAt(name, +c[0] + .5, -(+c[1] + .5)); };
        now.forEach(function (k) { if (!old.has(k)) { redo(k); if (S.platesSnd) click(k, 'on'); } });
        old.forEach(function (k) { if (!now.has(k)) { redo(k); click(k, 'off'); } });
        S.platesSnd = true;                                           // (al empezar a jugar no suena lo que ya estaba pisado)
    }
    window.mbwPlatePressed = function (x, y) { return !!(S.playing && S.platesVis && S.platesVis.has(rsKey(x, y))); };
    function rsSource(x, y, t) {
        if (t === 'lever') return Number((mbwom.getBlockState(x, y) || {}).states2) === 1;
        if (t === 'rstorch') return true;
        if (t === 'button') return (S.btn && S.btn.get(rsKey(x, y)) > S.tick);
        if (t === 'pp' || t === 'wpp') return !!(S.plates && S.plates.has(rsKey(x, y))) || !!(S.plateHold && S.plateHold.get(rsKey(x, y)) > S.tick);   // (al bajarse, 2 s más)
        return false;
    }
    function rsSolid(t) { return !!t && t !== 'air' && bd(t, 'walkThroughBlock') != 1 && bd(t, 'liquid') == null; }
    function rsConsumer(t) { return t === 'light' || t === 'railp' || t === 'raila' || DOOR_RE.test(t) || t === 'td1' || t === 'td2' || t === 'fncg' || t === 'nfncg' || t === 'dispense' || t === 'dropper' || t === 'piston' || t === 'spiston' || t === 'piston1' || t === 'spiston1' || t === 'TNT' || t === 'note'; }
    function tickRedstone() {
        if (mpFollow() || !mbwom.scene) return;
        const w = W();
        // quién está parado en una placa de presión
        S.plates = new Set();
        const feet = function (x, y) { const k = rsKey(Math.floor(x), Math.floor(-y + .1)); S.plates.add(k); };
        if (!(w.dead > 0) && w.gamemode != 3) feet(w.worldX, w.worldY);
        if (mpAuth()) { const R = window.mbwMpPlay.remotes; for (const k in R) { const r = remoteOf(RP + k); if (r) feet(r.tx, r.ty); } }
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (m && !(m.dead > 0)) feet(m.x, m.y); }
        S.drops.forEach(function (d) { feet(d.x, d.y - .05); });     // (también los objetos tirados aprietan la placa)
        // ⏱ la placa sigue apretada 2 segundos después de bajarse (así la puerta queda abierta 2 s y luego se cierra sola)
        S.plateHold = S.plateHold || new Map();
        S.plates.forEach(function (k) { const c = k.split(','), t = fg(+c[0], +c[1]); if (t === 'pp' || t === 'wpp') S.plateHold.set(k, S.tick + 2 * FPS); });
        if (S.plateHold.size > 200) S.plateHold.forEach(function (v, k) { if (v <= S.tick) S.plateHold.delete(k); });
        // la zona: alrededor de cada jugador
        const centers = [[Math.floor(w.worldX), Math.floor(-w.worldY)]];
        if (mpAuth()) { const R = window.mbwMpPlay.remotes; for (const k in R) { const r = remoteOf(RP + k); if (r) centers.push([Math.floor(r.tx), Math.floor(-r.ty)]); } }
        const RX = 32, RY = 24, power = new Map(), sources = [], consumers = [], dusts = [];
        const seen = new Set();
        centers.forEach(function (c) {
            for (let x = c[0] - RX; x <= c[0] + RX; x++) {
                const col = mbwom.scene[x]; if (!col) continue;
                for (let y = Math.max(0, c[1] - RY); y <= Math.min(col.length - 1, c[1] + RY); y++) {
                    const t = col[y]; if (!t) continue;
                    const k = rsKey(x, y); if (seen.has(k)) continue; seen.add(k);
                    if (t === 'rsd') dusts.push([x, y]);
                    else if (rsSource(x, y, t)) sources.push([x, y]);
                    if (rsConsumer(t)) consumers.push([x, y, t]);
                }
            }
        });
        // el polvo: desde las fuentes, perdiendo 1 por paso
        const q = [];
        sources.forEach(function (sc) { N4.forEach(function (d) { const x = sc[0] + d[0], y = sc[1] + d[1]; if (fg(x, y) === 'rsd' && (power.get(rsKey(x, y)) || 0) < 15) { power.set(rsKey(x, y), 15); q.push([x, y, 15]); } }); });
        while (q.length) {
            const c = q.shift(); if (c[2] <= 1) continue;
            [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(function (d) {
                const x = c[0] + d[0], y = c[1] + d[1]; if (fg(x, y) !== 'rsd') return;
                const k = rsKey(x, y); if ((power.get(k) || 0) >= c[2] - 1) return;
                power.set(k, c[2] - 1); q.push([x, y, c[2] - 1]);
            });
        }
        // ¿le llega señal a (x, y)? (junto a una fuente o a un polvo encendido, o a un bloque sólido que está junto a ellos)
        const hot = new Set();
        sources.forEach(function (c) { hot.add(rsKey(c[0], c[1])); });
        power.forEach(function (v, k) { if (v > 0) hot.add(k); });
        // (palanca, antorcha, botón y placa también encienden lo que está en diagonal: radio de 1 bloque alrededor)
        const src = new Set(); sources.forEach(function (c) { src.add(rsKey(c[0], c[1])); });
        const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
        const near = function (x, y) { return N4.some(function (d) { return hot.has(rsKey(x + d[0], y + d[1])); }) || N8.some(function (d) { return src.has(rsKey(x + d[0], y + d[1])); }); };
        const fed = function (x, y) {
            if (near(x, y)) return true;
            return N4.some(function (d) { const bx = x + d[0], by = y + d[1]; return rsSolid(fg(bx, by)) && !rsConsumer(fg(bx, by)) && near(bx, by); });
        };
        // dibujar el polvo (encendido / apagado)
        dusts.forEach(function (c) {
            const k = rsKey(c[0], c[1]), v = power.get(k) || 0, cur = mbwom.getBlockState(c[0], c[1]) || {};
            const was = Array.isArray(cur.hasSignal) ? Number(cur.hasSignal[0]) || 0 : 0;
            if (was !== v) { const ns = JSON.parse(JSON.stringify(cur)); ns.type = 'rsd'; ns.hasSignal = v > 0 ? [v] : undefined; mbwom.setBlockState(c[0], c[1], ns); if (typeof window.renderBlock === 'function') window.renderBlock(c[0], c[1]); }
        });
        // lo que recibe la señal
        S.rsOn = S.rsOn || new Map();
        const first = !S.rsReady; S.rsReady = true;
        consumers.forEach(function (c) {
            const x = c[0], y = c[1], t = c[2];
            let on;
            const dm = DOOR_RE.exec(t);
            if (dm && (dm[2] === '2' || dm[2] === '4')) return;              // (la puerta se maneja desde su parte de abajo)
            if (dm) on = fed(x, y) || fed(x, y + 1);
            else on = fed(x, y);
            const k = rsKey(x, y), prev = S.rsOn.get(k);
            S.rsOn.set(k, on);
            if (t === 'light') { const cur = mbwom.getBlockState(x, y) || {}, was = Array.isArray(cur.hasSignal) && Number(cur.hasSignal[0]) > 0; if (was !== on) { const ns = JSON.parse(JSON.stringify(cur)); ns.type = 'light'; ns.hasSignal = on ? [15] : undefined; mbwom.setBlockState(x, y, ns); if (typeof window.renderBlock === 'function') window.renderBlock(x, y); } return; }
            if (t === 'railp' || t === 'raila') { const was = !!(mbwom.hasSignal && mbwom.hasSignal[key(x, y)]); if (was !== on) { if (!mbwom.hasSignal || typeof mbwom.hasSignal !== 'object') { mbwom.hasSignal = {}; mbwom.world['hasSignal' + (mbwom.currentScene || 1)] = mbwom.hasSignal; } if (on) mbwom.hasSignal[key(x, y)] = [15]; else delete mbwom.hasSignal[key(x, y)]; } return; }   // 🚃 rieles con energía
            if (prev === on || (prev === undefined && !on)) return;          // (solo cuando cambia)
            if (dm) { const cur = DOOR_RE.exec(fg(x, y)); if (cur) { const isOpen = cur[2] === '1'; if (isOpen !== on) { doorToggle(x, y); if (on && nearMe(x + .5, -y, 10)) ach(32); } } return; }
            if (t === 'td1' || t === 'td2') { if ((t === 'td1') !== on) useBlock(x, y); return; }
            if (t === 'fncg' || t === 'nfncg') { if ((st(x, y) == 1) !== on) useBlock(x, y); return; }
            if (t === 'piston' || t === 'spiston' || t === 'piston1' || t === 'spiston1') { pistonSet(x, y, on); return; }
            if (!on || first) return;                                      // (de aquí en adelante: solo al prenderse)
            if (t === 'TNT') igniteTNT(x, y);
            else if (t === 'note') playNote(x, y);
            else if (t === 'dispense' || t === 'dropper') dispenseOne(x, y, t);
        });
    }
    // pistón: extender (empuja hasta 12 bloques) / regresar (el pegajoso jala el de enfrente)
    function pistonSet(x, y, on) {
        const t = fg(x, y), sticky = t.charAt(0) === 's', base = sticky ? 'spiston' : 'piston';
        const dir = Number(st(x, y)) || 1, v = DIRV[dir] || DIRV[1];
        const ext = t === base + '1';
        if (on && !ext) {
            const line = []; let cx = x + v[0], cy = y + v[1];
            while (fg(cx, cy) !== 'air' && bd(fg(cx, cy), 'replaceable') != 1 && fg(cx, cy) !== 'wr' && fg(cx, cy) !== 'la') {
                if (IMMOVABLE[fg(cx, cy)] || line.length >= 12 || cy < 0) return;
                line.push([cx, cy]); cx += v[0]; cy += v[1];
            }
            for (let i = line.length - 1; i >= 0; i--) {                  // (de la punta hacia el pistón, para no pisar nada)
                const a = line[i], stt = JSON.parse(JSON.stringify(mbwom.getBlockState(a[0], a[1]) || {}));
                mbwom.setBlockState(a[0] + v[0], a[1] + v[1], stt); if (typeof window.renderBlock === 'function') window.renderBlock(a[0] + v[0], a[1] + v[1]);
            }
            setBlock(x + v[0], y + v[1], base + '2', dir);
            setBlock(x, y, base + '1', dir);
            sndAt('piston', x + .5, -(y + .5));
        } else if (!on && ext) {
            const ax = x + v[0], ay = y + v[1];
            if (fg(ax, ay) === base + '2') setBlock(ax, ay, null);
            if (sticky) {
                const fx = ax + v[0], fy = ay + v[1], ft = fg(fx, fy);
                if (ft !== 'air' && !IMMOVABLE[ft] && bd(ft, 'liquid') == null && fg(ax, ay) === 'air') {
                    const stt = JSON.parse(JSON.stringify(mbwom.getBlockState(fx, fy) || {}));
                    mbwom.setBlockState(ax, ay, stt); if (typeof window.renderBlock === 'function') window.renderBlock(ax, ay);
                    setBlock(fx, fy, null);
                }
            }
            setBlock(x, y, base, dir);
            sndAt('piston', x + .5, -(y + .5));
        }
    }
    // dispenser: dispara flechas / avienta lo demás; dropper: suelta. Hacia donde mira (states 1 arriba, 2 derecha, 3 abajo, 4 izquierda)
    function dispenseOne(x, y, t) {
        const key = 'blockX' + x + 'Y' + y + '_2';
        const list = mbwom.states && Array.isArray(mbwom.states[key]) ? mbwom.states[key] : null;
        if (!list) { sndAt('off', x + .5, -(y + .5)); return; }
        const idx = []; list.forEach(function (it, i) { if (it && !isEmpty(it)) idx.push(i); });
        if (!idx.length) { sndAt('off', x + .5, -(y + .5)); return; }
        const i = idx[Math.random() * idx.length | 0], it = list[i];
        const dir = Number(st(x, y)) || 2, v = DIRV[dir] || DIRV[2];
        const ox = x + .5 + v[0] * .7, oy = -(y + .5) - v[1] * .7;
        if (t === 'dispense' && it[0] === 'arrow') {
            S.arrows.push({ x: ox, y: oy, vx: migSpeed(22 * v[0]), vy: migSpeed(-22 * v[1] - (v[1] ? 0 : 2)), by: null, age: 0 });
            sndAt('bowsfx', ox, oy);
        } else if (t === 'dispense' && it[0] === 'fireegg') {
            explode(x + v[0] * 3, y + v[1] * 3, 1.5, null);
        } else {
            addDrop(String(it[0]), ox, oy, 1, it[2] || 0, it[3] || {});
            const d = S.drops[S.drops.length - 1]; if (d) { d.vx = 4 * v[0] + (Math.random() - .5); d.vy = -4 * v[1] - 1; }
            sndAt('off', x + .5, -(y + .5));
        }
        it[1] = (it[1] | 0) - 1; if (it[1] <= 0) list[i] = ['air', 0, 0, {}];
        netMark(x, y);
    }
    window.mbwPlay.redstone = { tick: function () { tickRedstone(); }, piston: pistonSet, dispense: dispenseOne };

    // 🎵🌧 Música (Game.onCertainInterval: en el Overworld, una canción al azar cada 4 a 6 minutos), lluvia, el sonido del Nether
    // y del End, y el fuego / los portales que estén cerca (Block_Fire, Block_Portal: de vez en cuando, desde donde están)
    function tickAmbience() {
        const X = SFX(); if (!X) return;
        const w = W(), sc = mbwom.currentScene || 1;
        if (sc === 1) {
            S.musicT -= 10;
            if (S.musicT <= 0) { S.musicT = FPS * (120 * Math.random() + 240) | 0; if (!X.musicName()) X.music('song' + ((Math.random() * 5 | 0) + 1)); }
        }
        X.loop('rain', X.isRaining() && sc === 1 ? 'rainsound' : null, .6, 'weather');
        X.loop('dim', sc === 2 ? 'Nether' : sc === 3 ? 'EnderBG' : null, .5);
        const px = Math.floor(w.worldX), py = Math.floor(-w.worldY);
        for (let x = px - 14; x <= px + 14; x++) for (let y = py - 10; y <= py + 12; y++) {
            const t = fg(x, y);
            if (t === 'fire' && Math.random() < .025 && S.tick - (S.lastFireSnd || -99) > 5) { S.lastFireSnd = S.tick; sndAt('fire' + ((Math.random() * 5 | 0) + 1), x + .5, -(y + .5)); }
            else if (t === 'portal' && Math.random() < .0025) sndAt('Portal' + ((Math.random() * 5 | 0) + 1), x + .5, -(y + .5));
        }
    }
    // 🪧 Letreros: si el jugador está parado frente a un letrero, su texto sale arriba en un tablero que aparece y se desvanece
    // poco a poco (como Game.showSign / renderSign del juego: +0.05 por cuadro al estar ahí, −0.05 al irse; aquí a 50 pasos, la mitad)
    function signTextAt(x, y) {
        if (fg(x, y) !== 'sign') return null;
        const o = mbwom.signs, v = o && typeof o === 'object' ? o[key(Math.floor(x), Math.floor(y))] : undefined;
        return typeof v === 'string' ? v : '';
    }
    function tickSign() {
        const w = W(), P = S.p, G = S.sign;
        let t = null;
        if (P && !(w.dead > 0)) {
            const by = Math.floor(-w.worldY);
            const xs = [w.worldX, w.worldX - .3, w.worldX + .3];
            for (let k = 0; k < xs.length && t === null; k++) for (let dy = 1; dy <= 2 && t === null; dy++) t = signTextAt(xs[k], by + dy);
        }
        if (t !== null && t.replace(/[\r\n\s]/g, '')) { G.text = t; G.a = Math.min(1, G.a + .025); G.on = true; }
        else { G.a = Math.max(0, G.a - .025); G.on = false; }
    }
    // Nombre del objeto de la mano: al cambiar de casilla (o de objeto) sale encima de la hotbar ~2 s y se desvanece
    const NAMES = {};
    function itemDisplayName(it) {
        const ex = (it && it[3] && typeof it[3] === 'object') ? it[3] : {};
        if (typeof ex.nameChange === 'string' && ex.nameChange.trim()) return ex.nameChange;
        const id = String(it[0]);
        if (isEgap(it)) return tr('item_egap', 'Enchanted Golden Apple');   // 🍎✨
        if (!NAMES.__built) {
            const I = (window.MB_GAME && window.MB_GAME.identifiers) || {};
            Object.keys(I).forEach(function (k) { const v = I[k]; if (Array.isArray(v) && v[0] != null && !(v[0] in NAMES)) NAMES[v[0]] = v[1] || k; });
            if (!NAMES.in) NAMES.in = 'Iron Ore';                          // (no viene en la lista del juego)
            NAMES.__built = true;
        }
        if (id === 'potion') {                                          // 🧪 (la botella con agua no es una "Empty Bottle")
            const pt = String(ex.type || 'empty'), PN = { healing: 'Healing', harming: 'Harming', swiftness: 'Swiftness', slowness: 'Slowness', poison: 'Poison', regeneration: 'Regeneration', strength: 'Strength', weakness: 'Weakness', fireresistance: 'Fire Resistance', waterbreathing: 'Water Breathing', leaping: 'Leaping', invisibility: 'Invisibility', nightvision: 'Night Vision' };
            if (pt === 'water') return 'Water Bottle';
            if (PN[pt]) return (ex.category === 'splash' ? 'Splash Potion of ' : 'Potion of ') + PN[pt];
            if (pt !== 'empty') return 'Potion';
        }
        if (NAMES[id]) return NAMES[id];
        return id.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, function (c) { return c.toUpperCase(); });
    }
    window.mbwPlayItemName = itemDisplayName;
    function camSnap() { camFollow(1, 1); }
    // la cámara sigue al Player: de lado se desliza suave (kx); de arriba a abajo va pegada (ky = 1), así al caer rápido
    // el Player no se queda más abajo del centro de la pantalla
    function camFollow(k, ky) {
        if (ky == null) ky = 1;
        const w = W();
        let tx = w.worldX - (canvas.width / tileSize) / 2, ty = (-w.worldY + 1) - (canvas.height / tileSize) / 2;
        const A = window.mbwAspect;
        if (A && A.active && A.offsets) {                          // con la vista del juego: el Player en el centro del recuadro
            const o = A.offsets();
            tx = w.worldX - A.w / 2 - o.offX; ty = (-w.worldY + 1) - A.h / 2 - o.offY;
        }
        camera.x += (tx - camera.x) * k; camera.y += (ty - camera.y) * ky;
        camera._tx = camera.x; camera._ty = camera.y; camera.velX = 0; camera.velY = 0;
    }
    // ⏱ TODO va a 50 cuadros por segundo: el juego avanza 50 pasos por segundo y la pantalla se vuelve a dibujar SOLO cuando
    //    hubo un paso nuevo (antes se dibujaba a la velocidad de la pantalla: 60, 90, 120...). La cámara queda SIEMPRE con el
    //    Player al centro (antes lo alcanzaba poco a poco y se veía desfasada al caminar).
    //    Con la pestaña escondida (otra ventana encima, celular bloqueado) el navegador deja de dar cuadros: entonces un reloj
    //    aparte (Web Worker) sigue empujando el juego, para que el mundo no se congele para los demás jugadores.
    function runSteps(now, draw) {
        if (!S.last) S.last = now;
        S.acc += Math.min(1000, now - S.last); S.last = now;
        if (S.paused && !S.mp) { S.acc = 0; if (draw) { if (typeof worldDirty !== 'undefined') worldDirty = true; hud.update(); } return 0; }   // ⏸ (solo: el mundo se detiene)
        let n = 0;
        const max = draw ? 6 : 60;
        while (S.acc >= 1000 / FPS && n < max) { try { step(); } catch (e) { console.error('play step', e); } S.acc -= 1000 / FPS; n++; }
        if (n >= max) S.acc = 0;
        return n;
    }
    function frame(ts) {
        if (!S.playing) return;
        S.raf = requestAnimationFrame(frame);
        const now = performance.now(), n = runSteps(now, true);
        // 🎞 cuántas veces por segundo se DIBUJA (Pausa > Opciones > Rendimiento). El juego siempre corre a 50 pasos por segundo;
        //    a 25 / 30 se dibuja menos (menos trabajo), a 60 se dibuja en cada cuadro de la pantalla (lo que se anima solo va más suave).
        const fps = Number(OPTS.fps) || 50;
        if (fps < 60 && !n && !S.forceDraw) return;                   // (sin paso nuevo: no se vuelve a dibujar)
        const iv = 1000 / fps;
        if (fps < 50 && !S.forceDraw && now - (S.lastDraw || 0) < iv - 4) return;
        S.lastDraw = fps < 50 ? Math.max((S.lastDraw || 0) + iv, now - iv) : now;   // (en promedio, justo los fps elegidos)
        if (OPTS.fpsShow === true) fpsCount(now);
        S.forceDraw = false;
        camFollow(1);
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        hud.update();
        loupe.update();
    }
    // 📈 contador de FPS en pantalla (Pausa > Opciones > Rendimiento): cuántas veces se dibujó en el último segundo
    function fpsCount(now) {
        const F = S.fpsC || (S.fpsC = { n: 0, t0: now });
        F.n++;
        if (now - F.t0 < 500) return;
        const v = Math.round(F.n * 1000 / (now - F.t0)); F.n = 0; F.t0 = now; S.fpsNow = v;
        const el = hud.el && hud.el.querySelector('.ph-fps');
        if (el) { el.textContent = v + ' FPS'; el.classList.toggle('low', v < (Number(OPTS.fps) || 50) * .7); }
    }
    let bgClock = null;
    function bgTick() { if (!S.playing) return; if (document.hidden) runSteps(performance.now(), false); }
    function startBgClock() {
        if (bgClock) return;
        try {
            const src = 'let t=null;onmessage=function(e){if(e.data==="go"){if(!t)t=setInterval(function(){postMessage(1)},20)}else{clearInterval(t);t=null}}';
            bgClock = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
            bgClock.onmessage = bgTick;
        } catch (e) { bgClock = { postMessage: function () {} }; const iv = setInterval(function () { if (!S.playing) return; bgTick(); }, 20); bgClock.__iv = iv; }
    }
    document.addEventListener('visibilitychange', function () {
        if (!S.playing || !S.mp) { if (bgClock) bgClock.postMessage('stop'); return; }
        startBgClock();
        bgClock.postMessage(document.hidden ? 'go' : 'stop');
        if (!document.hidden) { S.last = performance.now(); S.forceDraw = true; }
    });

    // ------------------------------------------------------------------ 🔍 lupa (celular): el dedo tapa el bloque que tocas
    //   Mientras el dedo está sobre el mapa, arriba sale una burbuja redonda con lo que hay debajo, en grande (×2.2),
    //   y el bloque elegido marcado (blanco = lo alcanzas · rojo = está lejos). Se apaga en Pausa > Opciones.
    const loupe = {
        el: null, cx: null, on: false,
        D: 132, Z: 2.2,
        down: function (e) { if (OPTS.loupe === false) return; S.touchAt = { id: e.pointerId, t: performance.now() }; },
        up: function (e) { if (S.touchAt && (!e || e.pointerId === S.touchAt.id)) S.touchAt = null; this.hide(); },
        hide: function () { if (this.el && this.on) { this.el.style.display = 'none'; this.on = false; } },
        make: function () {
            if (this.el) return;
            const c = document.createElement('canvas');
            c.id = 'ph-loupe';
            const dpr = Math.min(3, window.devicePixelRatio || 1);
            c.width = c.height = Math.round(this.D * dpr);
            document.body.appendChild(c);
            this.el = c; this.cx = c.getContext('2d');
        },
        update: function () {
            const t = S.touchAt;
            if (!t || OPTS.loupe === false || !S.playing || S.paused || performance.now() - t.t < 70) { this.hide(); return; }
            const cv = document.getElementById('canvas'); if (!cv) return;
            this.make();
            const r = cv.getBoundingClientRect(), fx = S.mouse.x, fy = S.mouse.y;
            if (fx < r.left || fx > r.right || fy < r.top || fy > r.bottom) { this.hide(); return; }
            const D = this.D, Z = this.Z, c = this.el, x = this.cx, k = c.width / D;
            // dónde va: arriba del dedo; si no cabe, a un lado
            let lx = fx - D / 2, ly = fy - D - 46;
            if (ly < 6) { ly = Math.max(6, fy - D / 2); lx = fx + 56 + D <= window.innerWidth - 6 ? fx + 56 : fx - 56 - D; }
            lx = Math.max(6, Math.min(window.innerWidth - D - 6, lx));
            c.style.left = Math.round(lx) + 'px'; c.style.top = Math.round(ly) + 'px';
            if (!this.on) { c.style.display = 'block'; this.on = true; }
            // lo que hay debajo del dedo (píxeles del lienzo del juego)
            const sx = cv.width / r.width, sy = cv.height / r.height;
            const half = D / Z / 2;
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.clearRect(0, 0, c.width, c.height);
            x.save();
            x.beginPath(); x.arc(c.width / 2, c.height / 2, c.width / 2, 0, Math.PI * 2); x.clip();
            x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
            x.imageSmoothingEnabled = false;
            try { x.drawImage(cv, (fx - r.left - half) * sx, (fy - r.top - half) * sy, half * 2 * sx, half * 2 * sy, 0, 0, c.width, c.height); } catch (e) { /* nada */ }
            // el bloque elegido
            const mw = mouseWorld(), bx = S.smart ? S.smart.x : Math.floor(mw.x), by = S.smart ? S.smart.y : Math.floor(mw.y);   // (⛏🎯 el que de verdad se pica)
            const a = window.mbwPlay.toClient(bx, by + 1), b = window.mbwPlay.toClient(bx + 1, by);
            const map = function (px, py) { return { x: (px - (fx - half)) * Z * k, y: (py - (fy - half)) * Z * k }; };
            const p0 = map(a.x, a.y), p1 = map(b.x, b.y);
            const far = blockDist(bx, by) > REACH;
            x.lineWidth = 2.5 * k;
            x.strokeStyle = 'rgba(0,0,0,.65)'; x.strokeRect(p0.x - 1.5 * k, p0.y - 1.5 * k, p1.x - p0.x + 3 * k, p1.y - p0.y + 3 * k);
            x.strokeStyle = far ? '#ff5555' : '#ffffff'; x.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
            // la punta del dedo
            x.fillStyle = 'rgba(255,255,255,.9)'; x.beginPath(); x.arc(c.width / 2, c.height / 2, 2.2 * k, 0, Math.PI * 2); x.fill();
            x.restore();
            // el borde
            x.lineWidth = 3 * k; x.strokeStyle = 'rgba(255,255,255,.85)';
            x.beginPath(); x.arc(c.width / 2, c.height / 2, c.width / 2 - 1.5 * k, 0, Math.PI * 2); x.stroke();
        }
    };
    window.mbwPlay.loupe = loupe;

    // ------------------------------------------------------------------ dibujar (encima del dibujo del editor)
    function iconFor(id, extras) {
        const k = id + '|' + (extras && extras.type || '');
        let c = iconFor.cache[k];
        if (c) return c;
        c = document.createElement('canvas'); c.width = c.height = 16;
        try {
            const cx = c.getContext('2d'); cx.imageSmoothingEnabled = false;
            const sst = { type: id === 'bed' ? 'bed1' : id };
            const v = window.itemTexVariant ? window.itemTexVariant(id, 0, extras) : undefined;
            if (v !== undefined) sst.states1 = v;
            const ro = typeof getBlockObject === 'function' ? getBlockObject(sst) : null;
            if (ro && window.drawItemIcon && window.images && window.images.blocks && window.images.blocks.complete) window.drawItemIcon(cx, ro, id, extras, 0, 0, 16, 16);
            else { cx.fillStyle = '#888'; cx.fillRect(2, 2, 12, 12); }
        } catch (e) { /* nada */ }
        iconFor.cache[k] = c;
        return c;
    }
    iconFor.cache = {};
    function toScreen(gx, gy) { return { x: (gx - camera.x) * tileSize, y: canvas.height - ((-gy) - camera.y) * tileSize }; }
    function drawExtras() {
        if (!S.playing) return;
        const c2 = window.ctx || (typeof ctx !== 'undefined' ? ctx : null);
        if (!c2) return;
        c2.save();
        c2.imageSmoothingEnabled = false;
        S.drops.forEach(function (d) { const p = toScreen(d.x, d.y); const s = tileSize * .5; c2.drawImage(iconFor(d.id, d.ex), p.x - s / 2, p.y - s + Math.sin((S.tick + d.age) / 12) * 2, s, s); });
        S.falling.forEach(function (e) { const p = toScreen(e.x, e.y); const s = tileSize; c2.drawImage(iconFor(e.t, e.s ? { type: e.s } : {}), p.x - s / 2, p.y - s / 2, s, s); if (e.tnt && (e.fuse >> 3) % 2) { c2.fillStyle = 'rgba(255,255,255,.55)'; c2.fillRect(p.x - s / 2, p.y - s / 2, s, s); } });
        c2.strokeStyle = '#d9c9a3'; c2.lineWidth = Math.max(1, tileSize / 12);
        S.orbs.forEach(function (o) {                                  // ✨ bolitas de experiencia
            const p = toScreen(o.x, o.y), r = tileSize * (.12 + Math.min(.12, o.v / 400)), pulse = .75 + .25 * Math.sin((S.tick + o.age) / 4);
            c2.fillStyle = 'rgba(140,255,60,' + (.85 * pulse) + ')'; c2.strokeStyle = 'rgba(40,90,0,.9)'; c2.lineWidth = Math.max(1, tileSize / 16);
            c2.beginPath(); c2.arc(p.x, p.y - r, r, 0, Math.PI * 2); c2.fill(); c2.stroke();
            c2.fillStyle = 'rgba(255,255,170,' + pulse + ')'; c2.beginPath(); c2.arc(p.x - r * .3, p.y - r * 1.3, r * .35, 0, Math.PI * 2); c2.fill();
        });
        S.arrows.forEach(function (r) { const p = toScreen(r.x, r.y); const a = Math.atan2(r.vy, r.vx); c2.beginPath(); c2.moveTo(p.x, p.y); c2.lineTo(p.x - Math.cos(a) * tileSize * .6, p.y - Math.sin(a) * tileSize * .6); c2.stroke(); });
        drawLocks(c2);
        drawZones(c2);                                                 // 🛡 (mod My Zone, solo con el bloque en la mano)
        drawBuilds(c2);                                                // 🏗 (mod Build This) los planos fantasma
        drawMobGhost(c2);                                              // 🐷 (Mob Browser) el mob que vas a poner
        drawParticles(c2);
        drawBalloons(c2);
        if (S.sleep) {                                                    // 💤
            const w0 = W(), t0 = S.sleep.t;
            c2.save(); c2.fillStyle = '#fff'; c2.strokeStyle = 'rgba(0,0,0,.6)'; c2.lineWidth = 3; c2.textAlign = 'center';
            for (let k = 0; k < 3; k++) {
                const ph0 = ((t0 + k * 25) % 75) / 75, p0 = toScreen(w0.worldX - 1.1 + ph0 * .6, w0.worldY - .6 - ph0 * 1.6);
                c2.globalAlpha = Math.sin(ph0 * Math.PI); c2.font = 'bold ' + Math.round(tileSize * (.35 + ph0 * .3)) + 'px Arial';
                c2.strokeText('Z', p0.x, p0.y); c2.fillText('Z', p0.x, p0.y);
            }
            c2.restore();
        }
        drawDragonExtras(c2);
        drawShots(c2);
        drawEyes(c2);
        drawFireballs(c2);
        if (S.emote) { const b0 = mobBounds(PLAYER_ID), p0 = toScreen(W().worldX, b0.t); if (!drawEmote(c2, S.emote, p0.x, p0.y)) S.emote = null; }
        drawBobber(c2);
        drawBars(c2);
        if (S.smart && S.mouse.left) {                         // ⛏🎯 el bloque que se está picando con el cursor inteligente
            const p = toScreen(S.smart.x, -S.smart.y - 1);
            c2.save(); c2.lineWidth = Math.max(2, tileSize / 9);
            c2.strokeStyle = 'rgba(0,0,0,.6)'; c2.strokeRect(p.x - 1, p.y - 1, tileSize + 2, tileSize + 2);
            c2.strokeStyle = 'rgba(255,230,90,.95)'; c2.strokeRect(p.x + 1, p.y + 1, tileSize - 2, tileSize - 2);
            c2.restore();
        }
        if (S.mine && S.mine.total > 1) {                       // grietas del bloque que se pica
            const k = 1 - S.mine.left / S.mine.total;
            const p = toScreen(S.mine.x, -S.mine.y);
            c2.fillStyle = 'rgba(0,0,0,' + (.15 + .45 * k) + ')';
            c2.fillRect(p.x, p.y - tileSize, tileSize, tileSize);
            c2.strokeStyle = 'rgba(255,255,255,.7)'; c2.lineWidth = 1;
            c2.strokeRect(p.x + .5, p.y - tileSize + .5, tileSize - 1, tileSize - 1);
        }
        if (S.mouse.inside && !(W().dead > 0)) {                 // recuadro del bloque bajo el mouse
            const mw = mouseWorld(); const bx = Math.floor(mw.x), by = Math.floor(mw.y);
            const ok = blockDist(bx, by) <= REACH + 1;
            const p = toScreen(bx, -by);
            const barrier = mbwom.getBlock(bx, by) === 'b';            // un Barrier (no se ve): el recuadro sale azul
            c2.strokeStyle = barrier ? 'rgba(60,150,255,.95)' : ok ? 'rgba(255,255,255,.85)' : 'rgba(255,80,80,.6)'; c2.lineWidth = 2;
            c2.strokeRect(p.x + 1, p.y - tileSize + 1, tileSize - 2, tileSize - 2);
        }
        const w = W();
        if (S.sleep) { c2.fillStyle = 'rgba(0,0,10,' + Math.min(.92, S.sleep.t / (2.5 * FPS)) + ')'; c2.fillRect(0, 0, canvas.width, canvas.height); }   // 🛏 durmiendo
        else if (S.wake) { const k = 1 - (performance.now() - S.wake) / 1400; if (k <= 0) S.wake = 0; else { c2.fillStyle = 'rgba(0,0,10,' + (.92 * k) + ')'; c2.fillRect(0, 0, canvas.width, canvas.height); } }   // ☀ despertando
        if ((S.p && S.p.hurt > 0 && OPTS.effects !== false) || w.dead > 0) { c2.fillStyle = w.dead > 0 ? 'rgba(140,0,0,.35)' : 'rgba(255,0,0,.12)'; c2.fillRect(0, 0, canvas.width, canvas.height); }
        try { marks.arrows(c2); } catch (e) { /* nada */ }
        c2.restore();
        if (S.p && S.p.hurt > 0) S.p.hurt--;
    }

    // ------------------------------------------------------------------ ⭐ marcadores (todos pueden, sin permisos; hasta 10)
    //   Botón ⭐ al lado de ⚙: poner un marcador donde estás (con nombre), ver a qué distancia está cada uno y borrarlos.
    //   Son los mismos marcadores del editor (View > Bookmarks, de cada quien). En el mapa salen como estrellas y, si están
    //   fuera de la pantalla, una flechita en la orilla dice hacia dónde quedan y a cuántos bloques.
    const MARKS_MAX = 10;
    const marks = {
        open: false,
        list: function () { try { return (window.mbwBookmarks && window.mbwBookmarks.list()) || []; } catch (e) { return []; } },
        toggle: function (on) { this.open = on == null ? !this.open : !!on; this.render(); },
        // ➜ ir a un marcador: cualquiera, sin permisos de comandos; se espera 3 segundos (como /back)
        go: function (b) {
            if (!b) return;
            const w = W();
            if (w.dead > 0) return;
            clearTimeout(S.markWait);
            say('[INFO] ⭐ ' + tr('play_marks_wait', 'Teleporting you to "{name}" in 3 seconds...').replace('{name}', b.name));
            flashMsg('⭐ ' + tr('play_marks_wait', 'Teleporting you to "{name}" in 3 seconds...').replace('{name}', b.name));
            S.markWait = setTimeout(function () {
                S.markWait = 0;
                const w2 = W();
                if (!S.playing || w2.dead > 0) return;
                const dim = Number(b.dim) || 1;
                if (dim !== (mbwom.currentScene || 1)) {
                    if (!mbwom.world['scene' + dim]) { say('[INFO] ' + tr('ex_bm_dim_missing', 'That dimension is not generated in this world.')); return; }
                    if (!changeDim(dim, 'cmd')) { say('[INFO] ' + tr('play_back_dim', 'You cannot go back to that dimension right now.')); return; }
                }
                const p = safeSpot(Number(b.x) + .5, -Number(b.y));
                w2.worldX = p.x; w2.worldY = p.y; w2.xSpeed = 0; w2.ySpeed = 0; w2.riding = '';
                if (S.p) { S.p.falling = S.p.wasFalling = false; S.p.wasFallingSpeed = 0; S.p.wasFallingAndNotFalling = 0; S.p.suffocate = 0; S.p.jumpTimer = 0; }
                S.mine = null; S.ride = null; camSnap(); hud.dirty = true;
                say('[INFO] ⭐ ' + tr('play_marks_done', 'You are at "{name}".').replace('{name}', b.name));
            }, TP_WAIT);
        },
        dist: function (b) { const w = W(); return Math.round(Math.hypot(Number(b.x) + .5 - Number(w.worldX), Number(b.y) - (-Number(w.worldY)))); },
        render: function () {
            const box = hud.el && hud.el.querySelector('.ph-marks'); if (!box) return;
            box.style.display = this.open ? '' : 'none';
            if (hud.el) hud.el.classList.toggle('marks-open', this.open);
            if (!this.open) return;
            const L = this.list(), cur = mbwom.currentScene || 1, DN = ['', '', ' (Nether)', ' (End)'];
            box.innerHTML = '';
            const head = document.createElement('div'); head.className = 'ph-mk-head';
            head.textContent = '⭐ ' + tr('play_marks', 'Markers') + ' (' + L.length + '/' + MARKS_MAX + ')';
            const x = document.createElement('button'); x.type = 'button'; x.className = 'ph-mk-x'; x.textContent = '✕'; x.onclick = function () { marks.toggle(false); };
            const ar = document.createElement('button'); ar.type = 'button'; ar.className = 'ph-mk-arrows' + (marks.arrowsOn() ? ' is-on' : '');
            ar.textContent = (marks.arrowsOn() ? '➜ ' : '🚫 ') + tr('play_marks_arrows', 'Arrows'); ar.title = tr('play_marks_arrows_tip', 'Show or hide the arrows on the edges of the screen that point to your markers');
            ar.onclick = function () { marks.setArrows(!marks.arrowsOn()); marks.render(); };
            head.appendChild(ar); head.appendChild(x); box.appendChild(head);
            const form = document.createElement('form'); form.className = 'ph-mk-add'; form.autocomplete = 'off';
            const inp = document.createElement('input'); inp.type = 'text'; inp.maxLength = 40; inp.placeholder = tr('play_marks_name', 'Name (optional)');
            ['keydown', 'keyup', 'keypress'].forEach(function (n) { inp.addEventListener(n, function (e) { e.stopPropagation(); }); });
            const add = document.createElement('button'); add.type = 'submit'; add.textContent = '➕ ' + tr('play_marks_add', 'Mark here');
            const full = L.length >= MARKS_MAX;
            add.disabled = full; inp.disabled = full;
            form.appendChild(inp); form.appendChild(add);
            form.onsubmit = function (e) {
                e.preventDefault();
                if (marks.list().length >= MARKS_MAX || !window.mbwBookmarks || !window.mbwBookmarks.add) return;
                const w = W();
                const b = window.mbwBookmarks.add({ x: Math.floor(Number(w.worldX)), y: Math.round(-Number(w.worldY)), dim: mbwom.currentScene || 1 }, inp.value);
                if (b) flashMsg('⭐ ' + tr('play_marks_saved', 'Marker saved: {name}').replace('{name}', b.name));
                marks.render();
            };
            box.appendChild(form);
            if (full) { const n = document.createElement('div'); n.className = 'ph-mk-note'; n.textContent = tr('play_marks_full', 'You have 10 markers (the limit). Delete one to add another.'); box.appendChild(n); }
            const ul = document.createElement('div'); ul.className = 'ph-mk-list';
            if (!L.length) { const n = document.createElement('div'); n.className = 'ph-mk-note'; n.textContent = tr('play_marks_none', 'No markers yet. Go somewhere and press "Mark here".'); ul.appendChild(n); }
            L.forEach(function (b) {
                const r = document.createElement('div'); r.className = 'ph-mk-row'; r.dataset.id = b.id;
                const nm = document.createElement('span'); nm.className = 'ph-mk-name'; nm.textContent = '⭐ ' + b.name; r.appendChild(nm);
                const at = document.createElement('span'); at.className = 'ph-mk-at'; at.textContent = 'X ' + b.x + ' · Y ' + b.y + (DN[b.dim] || '');
                r.appendChild(at);
                const d = document.createElement('span'); d.className = 'ph-mk-d'; d.textContent = b.dim === cur ? marks.dist(b) + ' m' : '—'; r.appendChild(d);
                const goB = document.createElement('button'); goB.type = 'button'; goB.className = 'ph-mk-go'; goB.textContent = '➜'; goB.title = tr('play_marks_go', 'Go there (3 seconds)');
                goB.onclick = function () { marks.toggle(false); marks.go(b); };
                r.appendChild(goB);
                const del = document.createElement('button'); del.type = 'button'; del.className = 'ph-mk-del'; del.textContent = '🗑'; del.title = tr('play_marks_del', 'Delete');
                del.onclick = function () { if (window.mbwBookmarks && window.mbwBookmarks.remove) window.mbwBookmarks.remove(b.id); marks.render(); };
                r.appendChild(del);
                ul.appendChild(r);
            });
            box.appendChild(ul);
            // 👑 el anfitrión también ve los de los demás (y puede ir)
            const O = marks.others();
            if (O.length) {
                const h2 = document.createElement('div'); h2.className = 'ph-mk-head ph-mk-sub'; h2.textContent = '👥 ' + tr('play_marks_others', "Other players' markers") + ' (' + O.length + ')'; box.appendChild(h2);
                const ul2 = document.createElement('div'); ul2.className = 'ph-mk-list';
                O.forEach(function (b) {
                    const r = document.createElement('div'); r.className = 'ph-mk-row';
                    const nm = document.createElement('span'); nm.className = 'ph-mk-name'; nm.textContent = '⭐ ' + b.name; r.appendChild(nm);
                    const at = document.createElement('span'); at.className = 'ph-mk-at'; at.textContent = b.who + ' · X ' + b.x + ' · Y ' + b.y + (DN[b.dim] || ''); r.appendChild(at);
                    const d = document.createElement('span'); d.className = 'ph-mk-d'; d.textContent = b.dim === cur ? marks.dist(b) + ' m' : '—'; r.appendChild(d);
                    const goB = document.createElement('button'); goB.type = 'button'; goB.className = 'ph-mk-go'; goB.textContent = '➜'; goB.title = tr('play_marks_go', 'Go there (3 seconds)');
                    goB.onclick = function () { marks.toggle(false); marks.go(b); };
                    r.appendChild(goB);
                    ul2.appendChild(r);
                });
                box.appendChild(ul2);
            }
        },
        distances: function () {
            const box = hud.el && hud.el.querySelector('.ph-marks'); if (!box) return;
            const cur = mbwom.currentScene || 1, L = this.list();
            box.querySelectorAll('.ph-mk-row').forEach(function (r) { const b = L.find(function (q) { return q.id === r.dataset.id; }); const d = r.querySelector('.ph-mk-d'); if (b && d) d.textContent = b.dim === cur ? marks.dist(b) + ' m' : '—'; });
        },
        // ➜ flechitas en la orilla para los marcadores que no se ven
        arrowsOn: function () { try { return localStorage.getItem('mbw_mark_arrows') !== '0'; } catch (e) { return true; } },
        setArrows: function (on) { try { localStorage.setItem('mbw_mark_arrows', on ? '1' : '0'); } catch (e) { /* nada */ } },
        // 👑 (anfitrión) los marcadores que guardaron los demás jugadores (llegan con sus datos: scripts/mp-play.js saveMine)
        others: function () {
            const out = [];
            if (!marks.canSeeOthers()) return out;                    // (👑 en un servidor permanente: solo su creador, aunque haya entrado de invitado)
            const P = (W() && W().mbwePlayers) || {}, me = localStorage.getItem('mbw_uid');
            Object.keys(P).forEach(function (u) { if (u === me || !Array.isArray(P[u].marks)) return; P[u].marks.slice(0, MARKS_MAX).forEach(function (b) { if (b && isFinite(Number(b.x)) && isFinite(Number(b.y))) out.push({ id: 'o' + u + b.id, name: String(b.name || '').slice(0, 40), x: Number(b.x), y: Number(b.y), dim: Number(b.dim) || 1, who: P[u].name || 'Player' }); }); });
            return out;
        },
        arrows: function (c2) {
            if (!this.arrowsOn()) return;                                // (👁 se pueden esconder: en el panel ⭐ y en View > Bookmarks)
            const L = this.list(); if (!L.length) return;
            const cur = mbwom.currentScene || 1;
            const A = window.mbwAspect, f = (A && A.active && A.frame) ? A.frame() : { x: 0, y: 0, w: canvas.width, h: canvas.height };
            const cx = f.x + f.w / 2, cy = f.y + f.h / 2, pad = Math.max(18, tileSize * .9);
            c2.save();
            c2.font = 'bold ' + Math.max(11, Math.round(tileSize * .42)) + 'px Arial'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
            const used = [], lh = Math.max(14, Math.round(tileSize * .55));
            L.slice().sort(function (a, b2) { return marks.dist(a) - marks.dist(b2); }).forEach(function (b) {
                if (b.dim !== cur) return;
                const p = toScreen(Number(b.x) + .5, -(Number(b.y) + .5));
                if (p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h) return;   // (se ve: ya está la estrella)
                const dx = p.x - cx, dy = p.y - cy;
                const k = Math.min((f.w / 2 - pad) / Math.abs(dx || 1e-6), (f.h / 2 - pad) / Math.abs(dy || 1e-6));
                const ax = cx + dx * k, ay = cy + dy * k, ang = Math.atan2(dy, dx), s = Math.max(9, tileSize * .38);
                c2.save(); c2.translate(ax, ay); c2.rotate(ang);
                c2.beginPath(); c2.moveTo(s, 0); c2.lineTo(-s * .7, -s * .75); c2.lineTo(-s * .35, 0); c2.lineTo(-s * .7, s * .75); c2.closePath();
                c2.fillStyle = '#FFD700'; c2.fill(); c2.lineWidth = 1.5; c2.strokeStyle = '#7a5a00'; c2.stroke();
                c2.restore();
                // (el nombre va del lado de adentro de la flecha, sin taparla)
                const side = ax <= f.x + pad + 2 ? 'left' : ax >= f.x + f.w - pad - 2 ? 'right' : 'center';
                c2.textAlign = side;
                const lx = side === 'left' ? ax + s * 1.4 : side === 'right' ? ax - s * 1.4 : Math.max(f.x + 60, Math.min(f.x + f.w - 60, ax));
                let ty = side === 'center' ? ay - Math.sin(ang) * s * 2.2 : ay;
                // (varios hacia el mismo lado: los nombres van uno debajo del otro, el más cercano primero)
                for (let g = 0; g < 12 && used.some(function (u) { return Math.abs(u.x - lx) < 110 && Math.abs(u.y - ty) < lh; }); g++) ty += lh;
                ty = Math.max(f.y + 10, Math.min(f.y + f.h - 10, ty));
                used.push({ x: lx, y: ty });
                c2.shadowColor = 'black'; c2.shadowBlur = 4; c2.fillStyle = '#fff';
                c2.fillText(b.name + ' · ' + marks.dist(b) + ' m', lx, ty);
                c2.shadowBlur = 0;
            });
            c2.restore();
        }
    };
    window.mbwPlay.marks = marks;
    // 👑⭐ (anfitrión; en un servidor permanente, su creador) los marcadores de UN jugador, conectado o no: desde la lista
    //    de jugadores de la pausa (botón ⭐ junto a 🎒). Se guardan con sus datos (mbwePlayers[uid].marks). "Ir" te lleva.
    marks.ofPlayer = function (uid) {
        const P = (W() && W().mbwePlayers) || {}, r = P[uid];
        return (r && Array.isArray(r.marks) ? r.marks : []).filter(function (b) { return b && isFinite(Number(b.x)) && isFinite(Number(b.y)); })
            .slice(0, MARKS_MAX).map(function (b) { return { id: String(b.id || ''), name: String(b.name || '⭐').slice(0, 40), x: Math.floor(Number(b.x)), y: Math.floor(Number(b.y)), dim: Number(b.dim) || 1 }; });
    };
    marks.canSeeOthers = function () { return !!(S.mp && (roomHost() || (typeof window.mbwIsSlotOwner === 'function' && window.mbwIsSlotOwner()))); };
    marks.showOf = function (uid, name) {
        let o = document.getElementById('ph-mk-of');
        if (o) o.remove();
        o = document.createElement('div'); o.id = 'ph-mk-of'; o.className = 'mk-of-overlay';
        ['pointerdown', 'keydown', 'keyup', 'wheel'].forEach(function (n) { o.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'keydown' && e.key === 'Escape') o.remove(); }); });
        o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
        const box = document.createElement('div'); box.className = 'mk-of-box';
        const h = document.createElement('div'); h.className = 'mk-of-title'; h.textContent = '⭐ ' + tr('mk_of_title', 'Markers of {name}').replace('{name}', String(name || 'Player'));
        const x0 = document.createElement('button'); x0.type = 'button'; x0.className = 'mk-of-x'; x0.textContent = '✕'; x0.onclick = function () { o.remove(); };
        h.appendChild(x0); box.appendChild(h);
        const L = marks.ofPlayer(uid);
        const DIM = { 1: tr('dim_overworld', 'Overworld'), 2: tr('dim_nether', 'Nether'), 3: tr('dim_end', 'The End') };
        if (!L.length) { const n = document.createElement('div'); n.className = 'mk-of-empty'; n.textContent = tr('mk_of_none', 'This player has no markers yet.'); box.appendChild(n); }
        L.forEach(function (b) {
            const r = document.createElement('div'); r.className = 'mk-of-row';
            const t = document.createElement('div'); t.className = 'mk-of-name'; t.textContent = b.name;
            const c = document.createElement('div'); c.className = 'mk-of-pos'; c.textContent = 'X: ' + b.x + '  Y: ' + b.y + ' · ' + (DIM[b.dim] || DIM[1]) + (b.dim === (mbwom.currentScene || 1) ? ' · ' + marks.dist(b) + ' m' : '');
            const info = document.createElement('div'); info.className = 'mk-of-info'; info.appendChild(t); info.appendChild(c);
            const go = document.createElement('button'); go.type = 'button'; go.className = 'mk-of-go'; go.textContent = '➜ ' + tr('mk_of_go', 'Go');
            go.onclick = function () { o.remove(); if (window.mbwPlayMenu && window.mbwPlayMenu.close) window.mbwPlayMenu.close(); marks.go(b); };
            r.appendChild(info); r.appendChild(go); box.appendChild(r);
        });
        o.appendChild(box);
        document.body.appendChild(o);
        return L.length;
    };

    // ------------------------------------------------------------------ 👥 tabla de jugadores conectados (a la derecha, en partidas)
    //   De más a menos logros. El anfitrión sale en celeste.
    const ptab = {
        update: function () {
            const box = hud.el && hud.el.querySelector('.ph-ptab'); if (!box) return;
            const M = window.mbwMpPlay;
            const on = !!(S.mp && M && M.playerList);
            box.style.display = on ? '' : 'none';
            if (!on) return;
            const cnt = {};
            try { (window.mbwAch ? window.mbwAch.ranking() : []).forEach(function (r) { cnt[r.uid] = r.count; }); } catch (e) { /* nada */ }
            const list = M.playerList().filter(function (p) { return p.online; })
                .map(function (p) { return { name: String(p.name || 'Player'), host: !!p.host, me: !!p.me, n: cnt[p.uid] || 0 }; })
                .sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
            const key = JSON.stringify(list);
            if (key === this.key) return; this.key = key;
            box.innerHTML = '';
            const h = document.createElement('div'); h.className = 'ph-pt-head'; h.textContent = '👥 ' + tr('pm_players', 'Players') + ' (' + list.length + ')'; box.appendChild(h);
            list.slice(0, 16).forEach(function (p, i) {
                const r = document.createElement('div'); r.className = 'ph-pt-row' + (p.host ? ' host' : '') + (p.me ? ' me' : '');
                const a = document.createElement('span'); a.className = 'ph-pt-pos'; a.textContent = (i + 1) + '.'; r.appendChild(a);
                const n = document.createElement('span'); n.className = 'ph-pt-name'; n.textContent = p.name + (p.host ? ' 👑' : ''); r.appendChild(n);
                const c = document.createElement('span'); c.className = 'ph-pt-ach'; c.textContent = '🏆 ' + p.n; r.appendChild(c);
                box.appendChild(r);
            });
        }
    };
    window.mbwPlay.ptab = ptab;

    // ------------------------------------------------------------------ HUD (vida, comida, aire, hotbar, botones)
    const hud = {
        el: null, dirty: true,
        build: function () {
            const el = this.el = document.createElement('div');
            el.id = 'mbw-play-hud';
            this.areaKey = null; this.effKey = null;                       // (HUD nuevo: se vuelve a acomodar)
            ptab.key = null; marks.open = false;
            el.innerHTML =
                // (lo de la cámara: viñeta, ⏸ y 💬, coordenadas, efectos y el morado del portal van DENTRO del recuadro de la cámara)
                '<div class="ph-area"><div class="ph-vig"></div><div class="ph-portal"></div><div class="ph-bp" style="display:none"></div>' +
                '<div class="ph-top"><div class="ph-topbtns"><span class="ph-modbtns"><button type="button" class="ph-shop-btn" aria-label="Shop" style="display:none"><canvas width="16" height="16"></canvas></button><button type="button" class="ph-bp-btn" aria-label="Build This" style="display:none"><canvas width="16" height="16"></canvas></button><button type="button" class="ph-scan-btn" aria-label="Ore Scanner" style="display:none"><canvas width="16" height="16"></canvas></button><button type="button" class="ph-zone-btn" aria-label="My Zone" style="display:none"><canvas width="16" height="16"></canvas></button></span><button type="button" class="ph-marks-btn" aria-label="Markers">⭐</button><button type="button" class="ph-gear" aria-label="Menu">⚙</button></div><div class="ph-msg"></div><div class="ph-scan-lbl" style="display:none"></div></div>' +
                '<div class="ph-marks" style="display:none"></div><div class="ph-ptab" style="display:none"></div>' +
                '<button type="button" class="ph-chat-btn"><img src="assets/chat.png" alt=""></button><div class="ph-coords"></div><div class="ph-fps"></div><div class="ph-effects"></div></div>' +
                '<div class="ph-bars"><div class="ph-left"><div class="ph-armor"></div><div class="ph-hearts"></div></div><div class="ph-right"><div class="ph-air"></div><div class="ph-thirst"></div><div class="ph-food"></div></div></div>' +
                '<div class="ph-xp"><div class="ph-xp-fill"></div><b class="ph-xp-lv"></b></div>' +
                '<div class="ph-iname"></div>' +
                '<div class="ph-hotbar"></div>' +
                '<div class="ph-sign"><div class="ph-sign-t"></div></div>' +
                '<button type="button" class="ph-inv ph-side"><canvas width="16" height="16"></canvas><b>E</b></button>' +
                '<button type="button" class="ph-cmds ph-side"><img src="assets/chat.png" alt=""></button>' +
                '<button type="button" class="ph-mode-pc ph-side">⛏</button>' +
                '<div class="ph-open" style="display:none"></div>' +
                '<div class="ph-joy"><div class="ph-knob"></div></div>' +
                '<div class="ph-pad2">' +
                    // 🎮 botones táctiles: íconos dibujados (SVG) y centrados; el de minar / construir usa los dibujos del juego
                    '<button type="button" data-k="down" class="ph-sneak ph-tb"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.6 8.6 12 15l6.4-6.4" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 19.5h12" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>' +
                    '<button type="button" data-k="up" class="ph-jump ph-tb"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.6 15.4 12 9l6.4 6.4" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 4.5h12" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>' +
                    '<button type="button" class="ph-mode ph-tb"><canvas class="ph-ic ph-ic-mine" width="16" height="16"></canvas><canvas class="ph-ic ph-ic-place" width="16" height="16"></canvas><span class="ph-mode-sw"></span></button>' +
                '</div>';
            document.body.appendChild(el);
            el.querySelector('.ph-gear').addEventListener('click', function (e) { e.stopPropagation(); openPause(); });
            el.querySelector('.ph-marks-btn').addEventListener('click', function (e) { e.stopPropagation(); marks.toggle(); });
            el.querySelector('.ph-zone-btn').addEventListener('click', function (e) { e.stopPropagation(); zoneShopOpen(); });   // 🛡 tienda de My Zone
            el.querySelector('.ph-scan-btn').addEventListener('click', function (e) { e.stopPropagation(); scanPickOpen(); });   // 🔍 Ore Scanner
            el.querySelector('.ph-bp-btn').addEventListener('click', function (e) { e.stopPropagation(); bpBrowse(); });   // 🏗 Build This
            el.querySelector('.ph-shop-btn').addEventListener('click', function (e) { e.stopPropagation(); shopOpen(); });   // 🛒 Shop
            document.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') S.mouseAny = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true, capture: true });   // (el mouse sobre los botones también cuenta)
            // (los botones de los mods solo aparecen cuando el mouse se acerca a esa esquina; el de Menú siempre se ve)
            ['pointerdown', 'mousedown', 'touchstart', 'click', 'wheel'].forEach(function (n) { el.querySelector('.ph-marks').addEventListener(n, function (e) { e.stopPropagation(); }); });
            joystick(el.querySelector('.ph-joy'));
            el.querySelectorAll('[data-k]').forEach(function (b) {
                const k = b.getAttribute('data-k');
                const on = function (e) {
                    e.preventDefault(); e.stopPropagation(); S.keys[k] = true; b.classList.add('on');
                    if (k === 'up') {                                     // tocar 2 veces rápido el botón de saltar: volar (creativo)
                        const now = performance.now(), w = W();
                        if (now - (S.dbl.touchUp || 0) < 320 && w.gamemode == 1) { w.fly = !w.fly; flashMsg(w.fly ? tr('play_fly_on', 'Flying') : tr('play_fly_off', 'Not flying')); S.dbl.touchUp = 0; }
                        else S.dbl.touchUp = now;
                    }
                };
                const off = function (e) { e.preventDefault(); e.stopPropagation(); S.keys[k] = false; b.classList.remove('on'); };
                b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
            });
            el.querySelector('.ph-inv').addEventListener('click', function (e) { e.stopPropagation(); toggleInv(); });
            // 💬 a la izquierda de la barra: el chat / consola (con el botón de la lista de comandos) · a la derecha: 🧰 el inventario (E)
            el.querySelector('.ph-cmds').addEventListener('click', function (e) { e.stopPropagation(); if (chat.open) chat.close(); else chat.show('', true); });   // (este abre con la lista de comandos)
            try { const cv = el.querySelector('.ph-inv canvas'), ic = iconFor('chest', {}); if (cv && ic) { const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(ic, 0, 0, 16, 16); } } catch (er) { /* nada */ }
            chat.build(el);
            emo.build(el);
            el.querySelector('.ph-chat-btn').addEventListener('click', function (e) { e.stopPropagation(); if (chat.open) chat.close(); else chat.show(''); });
            const mb = el.querySelector('.ph-mode');
            mb.addEventListener('click', function (e) { e.stopPropagation(); S.touchMode = S.touchMode === 'mine' ? 'place' : 'mine'; hud.dirty = true; });
            el.querySelector('.ph-mode-pc').addEventListener('click', function (e) { e.stopPropagation(); S.touchMode = S.touchMode === 'mine' ? 'place' : 'mine'; hud.dirty = true; });   // (⛏ Old Style, en PC)
            el.querySelector('.ph-hotbar').addEventListener('click', function (e) {
                const s = e.target.closest('[data-i]'); if (!s) return;
                e.stopPropagation(); W().selectedInventoryItem = +s.getAttribute('data-i'); hud.dirty = true;
            });
            this.texts();
        },
        // el recuadro de la cámara (Aspect) en la pantalla: ahí van los botones, la viñeta, las coordenadas...
        place: function (w) {
            const ar = this.el.querySelector('.ph-area'); if (!ar || typeof canvas === 'undefined') return;
            const br = canvas.getBoundingClientRect(), k = canvas.width ? br.width / canvas.width : 1, A = window.mbwAspect;
            let r = { x: 0, y: 0, w: canvas.width, h: canvas.height };
            try { if (A && A.active && A.screen) r = A.screen(); } catch (e) { /* nada */ }
            const key = [br.left, br.top, k, r.x, r.y, r.w, r.h].map(Math.round).join(',');
            if (key !== this.areaKey) {
                this.areaKey = key; ar.style.left = (br.left + r.x * k) + 'px'; ar.style.top = (br.top + r.y * k) + 'px'; ar.style.width = (r.w * k) + 'px'; ar.style.height = (r.h * k) + 'px';
                // 💬 el chat / la consola también dentro del recuadro de la cámara (no en las barras negras)
                const ce = this.el.querySelector('.ph-chat');
                if (ce) {
                    const L = br.left + r.x * k, gapB = Math.max(0, window.innerHeight - (br.top + (r.y + r.h) * k));
                    ce.style.left = (L + 10) + 'px'; ce.style.maxWidth = Math.max(200, r.w * k - 20) + 'px';
                    ce.style.transform = gapB > 0 ? 'translateY(-' + Math.round(gapB) + 'px)' : '';
                }
            }
            // coordenadas (Options > Coordinates)
            const co = ar.querySelector('.ph-coords');
            co.style.display = OPTS.coords ? 'block' : 'none';
            const zb = ar.querySelector('.ph-zone-btn'), zon = modOn('myzone');   // 🛡 (mod My Zone) el botón de la tienda
            if (zb && (zb.style.display !== 'none') !== zon) { zb.style.display = zon ? '' : 'none'; if (zon) { const g = zb.querySelector('canvas').getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, 16, 16); g.drawImage(iconFor('b', {}), 0, 0, 16, 16); } zb.title = tr('zone_shop', 'My Zone · Shop'); }
            {   // 🧩 los botones de los mods solo aparecen con el mouse cerca de esa esquina (el ⚙ Menú siempre se ve)
                const mb = ar.querySelector('.ph-modbtns'), tb = ar.querySelector('.ph-topbtns');
                const MA = (S.mouseAny && (!S.mouse || (S.mouseAny.t || 0) >= (S.mouseT || 0))) ? S.mouseAny : S.mouse;
                if (mb && tb && MA && isFinite(MA.x)) {
                    const r = tb.getBoundingClientRect(), pad = 110, mx = MA.x, my = MA.y;
                    const near = mx >= r.left - pad && mx <= r.right + pad && my >= r.top - pad && my <= r.bottom + pad;
                    if (mb.classList.contains('near') !== near) mb.classList.toggle('near', near);
                }
            }
            const shb = ar.querySelector('.ph-shop-btn'), shon = modOn('shop');   // 🛒 (mod Shop) el botón
            if (shb && (shb.style.display !== 'none') !== shon) { shb.style.display = shon ? '' : 'none'; if (shon) { const g = shb.querySelector('canvas').getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, 16, 16); g.drawImage(iconFor('gi', {}), 0, 0, 16, 16); } shb.title = tr('shop_title', 'Shop'); }
            const bb = ar.querySelector('.ph-bp-btn'), bon = modOn('buildthis');   // 🏗 (mod Build This) el botón y el cuadrito de materiales
            if (bb && (bb.style.display !== 'none') !== bon) { bb.style.display = bon ? '' : 'none'; if (bon) { const g = bb.querySelector('canvas').getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, 16, 16); g.drawImage(iconFor('craft', {}), 0, 0, 16, 16); } bb.title = tr('bp_btn_tip', 'Build This: choose a structure to build'); }
            if (S.tick % 6 === 0 || !bon) bpPanel();
            const sb = ar.querySelector('.ph-scan-btn'), son = modOn('orescan');   // 🔍 (mod Ore Scanner) el botón y lo que encontró
            if (sb && (sb.style.display !== 'none') !== son) { sb.style.display = son ? '' : 'none'; if (son) { const g = sb.querySelector('canvas').getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, 16, 16); g.drawImage(iconFor('compass', {}), 0, 0, 16, 16); } sb.title = tr('scan_title', 'Ore Scanner'); }
            if (sb) sb.classList.toggle('on', !!S.scan);
            const sl = ar.querySelector('.ph-scan-lbl');
            if (sl) { const lt = S.tick % 8 === 0 || !sl.textContent ? scanLabel() : sl.textContent; const show = !!(son && S.scan); if ((sl.style.display !== 'none') !== show) sl.style.display = show ? '' : 'none'; if (show && sl.textContent !== lt) sl.textContent = lt; if (S.scan) sl.style.setProperty('--oc', ORE_COL[S.scan] || '#fff'); }
            if (OPTS.coords) { const t = 'X: ' + Math.floor(Number(w.worldX)) + '   Y: ' + Math.floor(-Number(w.worldY)); if (co.textContent !== t) co.textContent = t; }
            // efectos que tengo puestos (pociones, comida...) con el tiempo que les queda
            const ef = ar.querySelector('.ph-effects'), E = w.effects || {};
            const et = Object.keys(E).filter(function (q) { return E[q] && E[q].duration > 0 && EFFECT_NAMES[q]; }).map(function (q) { const e = E[q], sec = Math.max(0, e.duration | 0); return q + '~' + EFFECT_NAMES[q] + (e.level > 1 ? ' ' + ['', 'I', 'II', 'III', 'IV'][Math.min(4, e.level)] : '') + '  ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }).join('|');
            if (et !== this.effKey) { this.effKey = et; ef.textContent = ''; et.split('|').forEach(function (q) {
                if (!q) return;
                const sp = document.createElement('span'), k = q.slice(0, q.indexOf('~'));
                if (EFFECT_ICONS[k]) { const im = document.createElement('img'); im.src = 'assets/UI/' + EFFECT_ICONS[k] + '.png'; im.alt = ''; sp.appendChild(im); }   // 🧪 su dibujo
                sp.appendChild(document.createTextNode(q.slice(q.indexOf('~') + 1))); ef.appendChild(sp);
            }); }
            // arriba a la izquierda, uno debajo del otro: coordenadas (más grandes) → FPS → efectos
            const co0 = ar.querySelector('.ph-coords'), fpsOn = OPTS.fpsShow === true, topC = 10, hC = (co0 && co0.offsetHeight) ? co0.offsetHeight + 2 : 34, hF = 30;   // (lo alto de las coordenadas: cambia con la pantalla)
            const fe = this.el.querySelector('.ph-fps');
            if (fe) fe.style.top = (topC + (OPTS.coords ? hC : 0)) + 'px';
            ef.style.top = (topC + (OPTS.coords ? hC : 0) + (fpsOn ? hF : 0) + 2) + 'px';
            // 🌀 parado en un portal: la pantalla se pone morada poco a poco (4 segundos)
            const pt = ar.querySelector('.ph-portal'), pk = Math.min(1, (S.portalT || 0) / (4 * FPS));
            const po = (pk * (S.portalKind === 2 ? .7 : .55)).toFixed(2);
            if (pt.style.opacity !== po) { pt.style.opacity = po; pt.style.background = S.portalKind === 2 ? 'radial-gradient(ellipse at center, rgba(10,0,30,.6), rgba(0,0,0,.95))' : 'radial-gradient(ellipse at center, rgba(150,40,220,.35), rgba(90,0,160,.85))'; }
        },
        texts: function () { if (!this.el) return; chat.texts(); this.el.querySelector('.ph-chat-btn').title = tr('play_chat_tip', 'Chat / commands (T)'); this.el.querySelector('.ph-gear').title = tr('play_menu_tip', 'Menu (Esc)'); },
        update: function () {
            if (!this.el) return;
            const w = W();
            this.place(w);
            try { emo.update(); } catch (e) { /* nada */ }
            if (S.tick % 5 === 0) { try { bossUpdate(); } catch (e) { /* nada */ } }
            const um = modalOpen();                                   // con el inventario / un cofre / un horno abierto, el HUD se esconde (no tapa la ventana)
            if (um !== this.underModal) { this.underModal = um; this.el.classList.toggle('under-modal', um); }
            const msg = this.el.querySelector('.ph-msg');
            const mtxt = S.msgT > 0 ? S.msg : '';
            if (msg.textContent !== mtxt) msg.textContent = mtxt;
            chat.render();
            if (S.tick % 25 === 0) { try { ptab.update(); } catch (e) { /* nada */ } }
            if (marks.open && S.tick % 15 === 0) { try { marks.distances(); } catch (e) { /* nada */ } }
            // 🪧 el letrero que se está leyendo
            const sg = this.el.querySelector('.ph-sign'), G = S.sign;
            if (G.a > 0) {
                const st = sg.querySelector('.ph-sign-t');
                if (st.textContent !== G.text) st.textContent = G.text;
            }
            const so = G.a.toFixed(2);
            if (sg.style.opacity !== so) { sg.style.opacity = so; sg.style.display = G.a > 0 ? 'block' : 'none'; }
            // nombre del objeto que se acaba de elegir
            const ni = this.el.querySelector('.ph-iname'), cur = selItem(), nk = selIndex() + ':' + (cur ? String(cur[0]) + '|' + JSON.stringify(cur[3] || {}) : '');
            const si = selIndex();
            if (S.selSnd !== null && S.selSnd !== si) snd('tick');            // 🔊 cambiar de casilla: "tick", como el juego
            S.selSnd = si;
            if (S.iname.key === null) S.iname.key = nk;                        // al empezar no se muestra
            else if (nk !== S.iname.key) { S.iname.key = nk; S.iname.text = cur ? itemDisplayName(cur) : ''; S.iname.t = cur ? Math.round(2.2 * FPS) : 0; }
            const na = S.iname.t > 0 ? Math.min(1, S.iname.t / (0.5 * FPS)) : 0;
            if (ni.textContent !== S.iname.text) ni.textContent = S.iname.text;
            const nao = na.toFixed(2);
            if (ni.style.opacity !== nao) ni.style.opacity = nao;
            const ap = armorPoints(w);                                  // 🛡 la armadura cambió (se la puso, se gastó...)
            if (ap !== this.armKey) { this.armKey = ap; this.dirty = true; }
            if (!this.dirty) return;
            this.dirty = false;
            const surv = w.gamemode != 1 && w.gamemode != 3;
            let h = '';
            // vida (assets/HEALTH.png) a la izquierda y hambre (assets/HUNGER.png) a la derecha, como en Minecraft;
            // las dos barras se vacían de derecha a izquierda
            const icon = function (st) { return '<i class="' + st + '"><u></u></i>'; };
            // 🍊 (mod Annoying Orangen't) lo que se va a llenar con la comida de la mano parpadea
            const pv = surv ? foodPreview() : null;
            const st3 = function (v, i) { return v >= (i + 1) * 2 ? 'f' : v >= i * 2 + 1 ? 'h' : 'e'; };
            const icon2 = function (now, after) { return now === after ? icon(now) : '<i class="' + after + ' pv"><u></u></i>'; };
            if (surv) {
                const hp = Math.max(0, w.health | 0), hp2 = pv && pv.h ? Math.min(20, hp + pv.h) : hp;
                for (let i = 0; i < 10; i++) h += icon2(hp >= (i + 1) * 2 ? 'f' : hp === i * 2 + 1 ? 'h' : 'e', st3(hp2, i));
                const ab = Math.max(0, Number(w.mbweAbs) | 0);                // 💛 (absorción) corazones dorados de más
                for (let i = 0; i < Math.ceil(ab / 2); i++) h += '<i class="' + (ab >= (i + 1) * 2 ? 'f' : 'h') + ' gold"><u></u></i>';
            }
            const hEl = this.el.querySelector('.ph-hearts'); hEl.innerHTML = h;
            hEl.classList.toggle('withered', surv && effLv('wither') > 0);     // 💀 (efecto Wither: corazones negros)
            // 🛡 barra de armadura arriba de los corazones (solo si traes algo que protege), como en Minecraft
            let am = '';
            if (surv && ap > 0) for (let i = 0; i < 10; i++) am += icon(ap >= (i + 1) * 2 ? 'f' : ap === i * 2 + 1 ? 'h' : 'e');
            this.el.querySelector('.ph-armor').innerHTML = am;
            let fd = '';
            if (surv) { const f = Math.max(0, (w.food | 0) / 50), f2 = pv && pv.f ? Math.min(20, f + pv.f) : f; for (let i = 0; i < 10; i++) fd += icon2(st3(f, i), st3(f2, i)); }
            this.el.querySelector('.ph-food').innerHTML = fd;
            let tq = '';                                                // 🥤 (mod Thirst) la barra de sed, arriba de la del hambre
            if (surv && modOn('thirst')) { const tv = Math.max(0, thirstVal() / 50), tp = modOn('orange') ? thirstFor(selItem()) / 50 : 0, tv2 = Math.min(20, tv + tp); for (let i = 0; i < 10; i++) tq += icon2(st3(tv, i), st3(tv2, i)); }
            const tqe = this.el.querySelector('.ph-thirst'); if (tqe) tqe.innerHTML = tq;
            let ai = '';
            if (surv && w.air < 11) for (let i = 0; i < 10; i++) ai += '<i class="' + (w.air > i ? 'f' : 'e') + '">●</i>';
            this.el.querySelector('.ph-air').innerHTML = ai;
            // ✨ barra de experiencia (10 partes) y el nivel encima, como en el juego (100 de experiencia = 1 nivel)
            const xp = Math.max(0, Number(w.experience) || 0), lvl = Math.floor(xp / 100);
            const xb = this.el.querySelector('.ph-xp');
            xb.style.display = w.gamemode == 3 ? 'none' : '';
            this.el.querySelector('.ph-xp-fill').style.width = ((xp % 100) / 100 * 100).toFixed(1) + '%';
            const xl = this.el.querySelector('.ph-xp-lv'); xl.textContent = lvl > 0 ? lvl : ''; xb.title = tr('play_xp_tip', 'Experience: {n} (level {l})', { n: xp, l: lvl });
            const hb = this.el.querySelector('.ph-hotbar');
            hb.innerHTML = '';
            const list = inv(), sel = selIndex();
            for (let i = 0; i < 9; i++) {
                const s = document.createElement('div');
                s.className = 'ph-slot' + (i === sel ? ' sel' : '');
                s.setAttribute('data-i', i);
                const it = list[i];
                if (!isEmpty(it)) {
                    const c = document.createElement('canvas'); c.width = c.height = 16;
                    c.getContext('2d').drawImage(iconFor(String(it[0]), it[3] || {}), 0, 0);
                    if (window.mbwDrawDurBar && Number(it[2]) > 0) window.mbwDrawDurBar(c.getContext('2d'), 16, it[2], String(it[0]));   // 🔧 cuánto le queda a la herramienta
                    s.appendChild(c);
                    if (hasEnch(it)) s.classList.add('ench');                     // ✨ (encantado / manzana dorada encantada: brilla)
                    if (it[1] > 1) { const n = document.createElement('b'); n.textContent = it[1]; s.appendChild(n); }
                    s.title = String(it[0]);
                }
                hb.appendChild(s);
            }
            const ob = this.el.querySelector('.ph-open');
            ob.style.display = S.box ? '' : 'none';
            if (S.box) ob.textContent = boxLabel(S.box.t);
            this.el.querySelector('.ph-inv').title = tr('play_inv', 'Inventory (E)');
            this.el.querySelector('.ph-cmds').title = tr('play_chat_tip', 'Chat / commands (T)');
            const mbt = this.el.querySelector('.ph-mode');
            mbt.classList.toggle('is-place', S.touchMode !== 'mine');
            if (!this.modeIc) {                                          // (⛏ / 🧱 con los dibujos del juego: pico de hierro y tierra)
                let ok = 0;
                [['.ph-ic-mine', 'IronPickaxe'], ['.ph-ic-place', 'dt']].forEach(function (q) { try { const cv = mbt.querySelector(q[0]), ic = iconFor(q[1], {}); if (cv && ic && (ic.width || ic.naturalWidth)) { const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.clearRect(0, 0, 16, 16); x.drawImage(ic, 0, 0, 16, 16); ok++; } } catch (er) { /* nada */ } });
                this.modeIc = ok === 2;
            }
            this.el.querySelector('.ph-mode').title = S.touchMode === 'mine' ? tr('play_mode_mine', 'Tap = break / hit') : tr('play_mode_place', 'Tap = place / use');
            const mpc = this.el.querySelector('.ph-mode-pc');
            if (mpc) { mpc.textContent = S.touchMode === 'mine' ? '⛏' : '🧱'; mpc.title = (S.touchMode === 'mine' ? tr('play_mode_mine_pc', 'Click = break / hit') : tr('play_mode_place_pc', 'Click = place / use')) + ' (R)'; }
        },
        destroy: function () { this.modeIc = false; if (chat.open) chat.close(); chat.el = null; chat.input = null; chat.qc = null; emo.el = null; emo.picking = false; if (this.el) this.el.remove(); this.el = null; }
    };
    function flashMsg(t) { S.msg = t; S.msgT = 2 * FPS; }
    // 💬 Chat / consola de comandos del mundo (T, Enter o / para abrirlo; en el celular, el botón 💬).
    // Se escribe un comando del juego (con o sin "/"): tp, give, gamemode, time, weather, clone, fill, summon... y Enter.
    // ↑ / ↓ recuerdan lo último que se escribió.
    // ⌨ Autocompletar: mientras se escribe salen sugerencias (el comando y lo que va en cada parte); Tab completa (otra vez Tab = la
    // siguiente); en el celular se toca la sugerencia.
    const CMDS = {
        tp: ['[~]x [~]y | @player | dimension overworld|nether|end', 'Teleport'], spectate: ['@player', 'Follow another player'], give: ['item [amount] [damage]', 'Give an item'], clear: ['[inventory | item [max]]', 'Remove ALL dropped items in the world (inventory: empty yours)'],
        setblock: ['block [~]x [~]y [replace|keep|destroy]', 'Place a block'], fill: ['block [~]x [~]y width height', 'Fill an area'],
        clone: ['[~]x1 [~]y1 width height [~]xDest [~]yDest [move]', 'Copy an area'], summon: ['mob [quantity] [~]x [~]y', 'Spawn a mob'],
        kill: ['', 'Die'], heal: ['', 'Full health and hunger'], gamemode: ['survival|creative|adventure|spectator', 'Change game mode'],
        gamerule: ['rule true|false', 'Change a game rule'], home: ['[set]', 'Go to (or set) the spawn point'], explode: ['size [~]x [~]y', 'Explosion'],
        say: ['message', 'Write in the chat'], time: ['get|set <t|day|night>', 'Time of day'], weather: ['get|set <clear|rain|thunder>', 'Weather'],
        difficulty: ['peaceful|easy|normal|hard', 'Difficulty'], xp: ['[add] value[L]', 'Experience (L = levels)'], help: ['', 'List of commands'], cls: ['', 'Clear the chat'], back: ['', 'Go back to where you died'],
        kick: ['@player', 'Kick a player (host)'], ban: ['@player', 'Ban a player from this world (host)'], unban: ['player', 'Let a banned player join again (host)'],
        banlist: ['', 'Who is banned (host)'], mute: ['@player', 'Mute a player in the chat (host)'], unmute: ['@player', 'Unmute a player (host)']
    };
    const GAMERULES = ['keepinventory', 'mobgriefing', 'dodaylightcycle', 'dofiretick', 'passivemobs', 'domobloot', 'sendcommandfeedback'];
    function argOptions(cmd, i, prev) {                               // lo que puede ir en la parte i (1 = la primera después del comando)
        const I = (window.MB_GAME && window.MB_GAME.identifiers) || {};
        const items = () => Object.keys(I).map(function (k) { return k.trim(); });
        const blocks = () => Object.keys(I).filter(function (k) { const id = I[k][0]; return bd(id, 'placeable') == 1; }).map(function (k) { return k.trim(); });
        const mobs = () => Object.keys(D.mobs).filter(function (k) { return k !== 'player'; }).concat(Object.keys(MOB_ALIAS));
        switch (cmd) {
            case 'give': return i === 1 ? items() : null;
            case 'clear': return i === 1 ? ['inventory'].concat(items()) : null;
            case 'setblock': return i === 1 ? ['air'].concat(blocks()) : i === 4 ? ['replace', 'keep', 'destroy'] : (i === 2 || i === 3) ? ['~'] : null;
            case 'fill': return i === 1 ? ['air'].concat(blocks()) : (i === 2 || i === 3) ? ['~'] : null;
            case 'summon': return i === 1 ? mobs() : (i === 3 || i === 4) ? ['~'] : null;
            case 'tp': {
                if (i === 2 && (prev[1] === 'dimension' || prev[1] === 'dim')) return ['overworld', 'nether', 'end'];
                if (i === 1) return ['~', 'dimension'].concat(playerTags());
                return ['~'];
            }
            case 'spectate': case 'kick': case 'ban': case 'mute': case 'unmute': return i === 1 ? playerTags() : null;
            case 'unban': return i === 1 ? (typeof window.mpBanList === 'function' ? window.mpBanList().map(function (b) { return b.name; }) : []) : null;
            case 'clone': case 'explode': return (cmd === 'explode' ? i >= 2 : true) ? ['~'] : null;
            case 'gamemode': return i === 1 ? ['survival', 'creative', 'adventure', 'spectator'] : null;
            case 'gamerule': return i === 1 ? GAMERULES : i === 2 ? ['true', 'false'] : null;
            case 'time': return i === 1 ? ['set', 'get'] : (i === 2 && prev[1] === 'set') ? ['day', 'night'] : null;
            case 'weather': return i === 1 ? ['set', 'get', 'clear', 'rain', 'thunder'] : (i === 2 && prev[1] === 'set') ? ['clear', 'rain', 'thunder'] : null;
            case 'difficulty': return i === 1 ? ['peaceful', 'easy', 'normal', 'hard'] : null;
            case 'home': return i === 1 ? ['set'] : null;
            case 'xp': return i === 1 ? ['add'] : null;
        }
        return null;
    }
    function suggest(text) {                                          // → { hint, list, tokStart }
        const slash = /^\s*[\/\\]/.test(text) ? text.match(/^\s*[\/\\]/)[0].length : 0;
        const body = text.slice(slash);
        const parts = body.split(' ');
        const cur = parts[parts.length - 1].toLowerCase();
        const tokStart = text.length - parts[parts.length - 1].length;
        if (parts.length === 1) {
            const list = Object.keys(CMDS).filter(function (c) { return c.indexOf(cur) === 0; });
            return { list: list, tokStart: tokStart, cmd: true };
        }
        const cmd = parts[0].toLowerCase();
        if (!CMDS[cmd]) return { list: [], tokStart: tokStart, hint: '' };
        const hint = '/' + cmd + ' ' + CMDS[cmd][0];
        let opts = argOptions(cmd, parts.length - 1, parts.map(function (t) { return t.toLowerCase(); })) || [];
        if (opts.length === 1 && opts[0] === '~') opts = cur === '' ? ['~'] : [];
        const list = opts.filter(function (o) { return o.indexOf(cur) === 0 && o !== cur; }).slice(0, 60);
        return { list: list, tokStart: tokStart, hint: hint };
    }
    // comandos que siempre salen al abrir el chat (con la caja vacía)
    function playerTags() { const R = (S.mp && window.mbwMpPlay) ? window.mbwMpPlay.remotes || {} : {}; return Object.keys(R).filter(function (k) { return R[k] && R[k].name; }).map(function (k) { return '@' + R[k].name; }); }
    function quickCmds() {
        const l = ['/gamemode survival', '/gamemode creative', '/gamemode adventure', '/gamemode spectator', '/tp '];
        if (S.deathPos) l.unshift('/back');                                  // ↩ (después de morir)
        // 🎮 en una partida: /tp @nombre y /spectate @nombre de cada jugador
        playerTags().forEach(function (t) { l.push('/tp ' + t); });
        if (roomHost() || isAdminMe()) playerTags().forEach(function (t) { l.push('/tp ' + t + ' @' + myNameNet()); });   // 👑 traerlo hacia mí
        const sc = mbwom.currentScene || 1;
        [1, 2, 3].forEach(function (n) { if (n !== sc && dimReady(n)) l.push('/tp dimension ' + ['', 'overworld', 'nether', 'end'][n]); });
        playerTags().forEach(function (t) { l.push('/spectate ' + t); });
        return l;
    }
    const chat = {
        open: false, dirty: true, hist: [], hi: -1, el: null,
        build: function (root) {
            const el = this.el = document.createElement('div');
            el.className = 'ph-chat';
            el.innerHTML = '<div class="ph-chat-log"></div><div class="ph-chat-sug"></div><form class="ph-chat-form" autocomplete="off"><button type="button" class="ph-chat-cmdl">/</button><input class="ph-chat-in" type="text" maxlength="200" spellcheck="false" autocapitalize="off" autocorrect="off" enterkeyhint="send"><button type="submit" class="ph-chat-send">➤</button><button type="button" class="ph-chat-x">✕</button></form>';
            root.appendChild(el);
            const inp = this.input = el.querySelector('.ph-chat-in');
            el.querySelector('.ph-chat-form').addEventListener('submit', function (e) { e.preventDefault(); chat.send(); });
            el.querySelector('.ph-chat-x').addEventListener('click', function (e) { e.stopPropagation(); chat.close(); });
            // 📜 la lista de comandos (Teleport, Game mode, Weather, Time...) se abre con este botón; al abrir el chat se ve el historial
            el.querySelector('.ph-chat-cmdl').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); chat.cmdsOn = !chat.cmdsOn; if (chat.qc) chat.qc.reset(); const bx = el.querySelector('.ph-chat-sug'); if (bx) bx.innerHTML = ''; chat.sug(); });
            inp.addEventListener('input', function () { chat.tabN = 0; chat.tabBase = null; chat.sug(); });
            el.querySelector('.ph-chat-sug').addEventListener('click', function (e) {
                const q = e.target.closest && e.target.closest('[data-q]');
                if (q) {                                                  // comando rápido
                    e.preventDefault(); e.stopPropagation();
                    const c = q.getAttribute('data-q'), more = / $/.test(c);
                    inp.value = c; chat.tabBase = null; chat.sug();
                    if (more || !document.body.classList.contains('is-touch')) { inp.focus(); try { inp.setSelectionRange(c.length, c.length); } catch (er) { /* nada */ } }
                    return;
                }
                const b = e.target.closest && e.target.closest('[data-s]'); if (!b) return;
                e.preventDefault(); e.stopPropagation(); chat.apply(b.getAttribute('data-s'));
                if (!document.body.classList.contains('is-touch')) inp.focus();
            });
            inp.addEventListener('keydown', function (e) {
                e.stopPropagation();
                if (e.key === 'Tab') { e.preventDefault(); chat.tab(); return; }
                if (e.key === 'Escape') { e.preventDefault(); chat.close(); }
                else if (e.key === 'ArrowUp' && chat.hist.length) { e.preventDefault(); chat.hi = Math.max(0, (chat.hi < 0 ? chat.hist.length : chat.hi) - 1); inp.value = chat.hist[chat.hi]; }
                else if (e.key === 'ArrowDown' && chat.hi >= 0) { e.preventDefault(); chat.hi++; if (chat.hi >= chat.hist.length) { chat.hi = -1; inp.value = ''; } else inp.value = chat.hist[chat.hi]; }
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { chat.tabBase = null; chat.sug(); }
            });
            inp.addEventListener('keyup', function (e) { e.stopPropagation(); });
            el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
            this.texts();
        },
        texts: function () { if (!this.input) return; this.input.placeholder = tr('play_chat_ph', 'Type a command (tp, give, gamemode, time...) and press Enter'); },
        show: function (prefix, cmds) {
            if (!this.el) return;
            this.cmdsOn = !!cmds;                                     // (los comandos solo si se pidieron: si no, se ve el historial)
            this.open = true; S.keys = {}; S.mouse.left = S.mouse.right = false; S.mine = null;
            if (S.joyReset) S.joyReset();
            this.el.classList.add('open'); this.input.value = prefix || ''; this.hi = -1; this.dirty = true; this.tabBase = null; this.tabN = 0;
            if (this.qc) { const bx = this.el.querySelector('.ph-chat-sug'); if (bx) bx.innerHTML = ''; this.qc.reset(); }   // (siempre empieza en la primera lista)
            this.sug();
            if (window.mbwKbUpdate) window.mbwKbUpdate();
            const inp = this.input;
            // 📱 en el celular NO se abre el teclado solo: salen las sugerencias para tocarlas (el teclado sale al tocar la caja)
            if (document.body.classList.contains('is-touch') && !prefix) { try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) { /* nada */ } return; }
            setTimeout(function () { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) { /* nada */ } }, 0);
        },
        close: function () { if (!this.el) return; this.open = false; this.el.classList.remove('open'); this.input.blur(); this.dirty = true; this.sug(); },
        // sugerencias
        sug: function () {
            const box = this.el && this.el.querySelector('.ph-chat-sug'); if (!box) return;
            const v = this.open ? this.input.value : '';
            if (!this.open) { box.innerHTML = ''; box.style.display = 'none'; this.cur = null; return; }
            const cl = this.el.querySelector('.ph-chat-cmdl'); if (cl) { cl.classList.toggle('on', !!this.cmdsOn); cl.title = tr('play_cmd_list', 'Commands list'); }
            if (!v.trim()) {
                // caja vacía: botones grandes (Teleport ›, Game mode ›, Weather ›, Time ›), como en Minecraft — solo con el botón 📜
                this.cur = null;
                if (!this.cmdsOn) { box.innerHTML = ''; box.style.display = 'none'; return; }
                if (!this.qc && window.mbwQuickCmd) this.qc = window.mbwQuickCmd(box, quickCtx);
                if (this.qc) { if (!box.querySelector('.qc')) this.qc.render(); box.style.display = 'block'; }
                return;
            }
            const r = this.cur = suggest(this.tabBase != null ? this.tabBase : v);
            let h = '';
            if (r.hint) h += '<div class="ph-sug-hint">' + esc(r.hint) + '</div>';
            if (r.list.length) {
                h += '<div class="ph-sug-list">' + r.list.slice(0, 12).map(function (o, i) {
                    const d = r.cmd ? ' <i>' + esc(CMDS[o][0]) + '</i>' : '';
                    return '<button type="button" data-s="' + esc(o) + '"' + (i === ((chat.tabN || 1) - 1) % Math.min(12, r.list.length) && chat.tabBase != null ? ' class="on"' : '') + '>' + esc(o) + d + '</button>';
                }).join('') + (r.list.length > 12 ? '<span class="ph-sug-more">+' + (r.list.length - 12) + '</span>' : '') + '</div>';
            }
            box.innerHTML = h; box.style.display = h ? 'block' : 'none';
        },
        apply: function (word) {                                      // pone la sugerencia en la parte que se está escribiendo
            const base = this.input.value, r = suggest(base);
            this.input.value = base.slice(0, r.tokStart) + word + ' ';
            this.tabBase = null; this.tabN = 0;
            try { this.input.setSelectionRange(this.input.value.length, this.input.value.length); } catch (e) { /* nada */ }
            this.sug();
        },
        tab: function () {                                            // Tab: la 1.ª sugerencia; otra vez Tab = la siguiente
            if (this.tabBase == null) this.tabBase = this.input.value;
            const r = suggest(this.tabBase);
            if (!r.list.length) { this.tabBase = null; return; }
            const n = this.tabN = (this.tabN || 0) + 1;
            const word = r.list[(n - 1) % r.list.length];
            this.input.value = this.tabBase.slice(0, r.tokStart) + word;
            if (r.list.length === 1) { this.input.value += ' '; this.tabBase = null; this.tabN = 0; }
            try { this.input.setSelectionRange(this.input.value.length, this.input.value.length); } catch (e) { /* nada */ }
            this.sug();
        },
        send: function () {
            const t = this.input.value.trim();
            this.input.value = '';
            if (t) {
                if (this.hist[this.hist.length - 1] !== t) this.hist.push(t);
                if (this.hist.length > 30) this.hist.shift();
                if (S.mp && t[0] !== '/' && t[0] !== '\\' && typeof window.mpAmMuted === 'function' && window.mpAmMuted()) {
                    say('[INFO] ' + tr('mp_you_muted', 'The host muted you: your messages are not sent.'));   // 🔇
                } else if (S.mp && t[0] !== '/' && t[0] !== '\\') {
                    // 🎮 en una partida, lo que no es comando es un mensaje para los demás (también sale en el chat de la sala)
                    const me = myNameNet();
                    say('<' + me + '> ' + t);
                    mpSend({ tipo: 'chat', autor: me, texto: t });
                    if (typeof window.agregarMensajeChatPublico === 'function') { try { window.agregarMensajeChatPublico(me, t); } catch (e) { /* nada */ } }
                } else {
                    say('> ' + t);
                    try { runCommand(t); } catch (e) { say('[INFO] Error: ' + e.message); }
                }
                hud.dirty = true;
            }
            this.close();
        },
        render: function () {
            if (!this.el) return;
            const now = performance.now();
            const lines = this.open ? cmdLog.slice(-12) : cmdLog.filter(function (l) { return now - l.at < 10000; }).slice(-6);
            const key = (this.open ? 'o' : 'c') + lines.map(function (l) { return l.t + (now - l.at > 9000 && !chat.open ? '~' : ''); }).join('\n');
            if (key === this.last && !this.dirty) return;
            this.last = key; this.dirty = false;
            const log = this.el.querySelector('.ph-chat-log');
            log.innerHTML = '';
            const names = chatNames();
            lines.forEach(function (l) {
                const d = document.createElement('div');
                paintNames(d, l.t, names);
                if (!chat.open && now - l.at > 9000) d.className = 'fade';
                if (/^> /.test(l.t)) d.classList.add('me');
                log.appendChild(d);
            });
        }
    };
    window.mbwPlay.chat = chat;
    // 🎨 los nombres de los jugadores en el chat: en negritas y cada uno con su color (siempre el mismo para el mismo nombre)
    const NAME_COLORS = ['#55ffff', '#ffff55', '#ff9de2', '#7dff7d', '#ffb347', '#9fb4ff', '#ff7b7b', '#d6a6ff'];
    function nameColor(n) { let h = 0; const s = String(n).toLowerCase(); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return NAME_COLORS[h % NAME_COLORS.length]; }
    function chatNames() {
        const L = [myNameNet()];
        const R = (S.mp && window.mbwMpPlay) ? window.mbwMpPlay.remotes || {} : {};
        Object.keys(R).forEach(function (k) { if (R[k] && R[k].name) L.push(String(R[k].name)); });
        if (window.mbwMpPlay && window.mbwMpPlay.hostName) L.push(String(window.mbwMpPlay.hostName));
        return L.filter(function (n, i) { return n && n.length > 1 && L.indexOf(n) === i; }).sort(function (a, b) { return b.length - a.length; });
    }
    function paintNames(el, text, names) {
        text = String(text);
        // (también el que habla en "<Ana> hola" o "[Ana: ...]", aunque ya no esté en la partida)
        const m = /^<([^>]{1,40})> /.exec(text) || /^\[([^\]:]{1,40})[:\]]/.exec(text);
        const list = names.slice(); if (m && m[1] !== 'INFO' && m[1] !== 'SAY' && list.indexOf(m[1]) < 0) list.unshift(m[1]);
        if (!list.length) { el.textContent = text; return; }
        const esc = function (q) { return q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
        const re = new RegExp('(^|[^\\w])(@?)(' + list.map(esc).join('|') + ')(?![\\w])', 'g');
        let last = 0, r;
        while ((r = re.exec(text))) {
            const at = r.index + r[1].length;
            if (at > last) el.appendChild(document.createTextNode(text.slice(last, at)));
            const b = document.createElement('b'); b.className = 'ph-name'; b.textContent = r[2] + r[3]; b.style.color = nameColor(r[3]);
            el.appendChild(b);
            last = at + r[2].length + r[3].length;
            re.lastIndex = last;
        }
        if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
    }
    window.mbwPlay.paintNames = paintNames;
    // lo que hacen los botones grandes del chat (scripts/world-chat.js)
    const quickCtx = {
        run: function (c) { chat.close(); say('> ' + c); try { runCommand(c); } catch (e) { say('[INFO] Error: ' + e.message); } hud.dirty = true; },
        players: function () {
            const R = (S.mp && window.mbwMpPlay) ? window.mbwMpPlay.remotes || {} : {};
            return Object.keys(R).filter(function (k) { return R[k] && R[k].name; }).map(function (k) { return { name: String(R[k].name), sk: R[k].sk || '', id: k }; });
        },
        tpPlayer: function (p) {
            const R = (S.mp && window.mbwMpPlay) ? window.mbwMpPlay.remotes || {} : {}, r = R[p.id];
            if (!r) { chat.close(); say('[INFO] ' + tr('mpplay_tp_noone', 'There is no player called "{name}" in this game.').replace('{name}', p.name)); return; }
            if (!/\s/.test(p.name)) { quickCtx.run('/tp @' + p.name); return; }
            chat.close(); say('> /tp @' + p.name);
            if (r.s !== (mbwom.currentScene || 1) && !changeDimension(r.s)) { say('[INFO] ' + tr('mpplay_tp_dim', '{name} is in another dimension.').replace('{name}', p.name)); return; }
            try { runCommand('/tp ' + r.tx + ' ' + (-r.ty)); } catch (e) { /* nada */ }
        },
        marks: function () { return window.mbwChatMarks ? window.mbwChatMarks() : []; },
        back: function () { return !!S.deathPos; },                          // ↩ botón /back arriba de todo (después de morir)
        tpMark: function (b) { chat.close(); marks.go(b); hud.dirty = true; }   // ⭐ (cualquiera, sin permisos, a los 3 segundos)
    };
    // ---------------------------------------------------------------- 😀 EMOTES
    // Al pasar el mouse sobre mi personaje (en el celular: al tocarlo) sale arriba un botón con el dibujo del chat; al tocarlo, los
    // emotes (los mismos del chat de la sala: window.customEmotes). El elegido sale arriba de mi cabeza 3 segundos y lo ven todos.
    const EMO_MS = 3000, emoImgs = {};
    function emoImg(n) { const src = (window.customEmotes || {})[n]; if (!src) return null; let i = emoImgs[n]; if (!i) { i = emoImgs[n] = new Image(); i.src = src; } return i; }
    function doEmote(n) {
        if (!(window.customEmotes || {})[n]) return false;
        S.emote = { e: n, t: Date.now() };
        mpSend({ tipo: 'juego_emote', e: n, autor: myNameNet() });
        emo.pick(false); emo.until = 0;
        return true;
    }
    // (cx, cy) = en la pantalla, el centro de arriba de la cabeza
    function drawEmote(c2, e, cx, cy) {
        if (!e) return false;
        const age = Date.now() - e.t; if (age > EMO_MS || age < 0) return false;
        const im = emoImg(e.e); if (!im || !im.complete || !im.naturalWidth) return true;
        const pop = Math.min(1, age / 160), out = age > EMO_MS - 350 ? Math.max(0, (EMO_MS - age) / 350) : 1;
        const s = Math.max(18, tileSize * 1.05) * (.55 + .45 * pop), pad = s * .14, bw = s + pad * 2, by = cy - bw - 8;
        c2.save();
        c2.globalAlpha = out;
        c2.fillStyle = 'rgba(255,255,255,.93)'; c2.strokeStyle = 'rgba(0,0,0,.55)'; c2.lineWidth = 2;
        c2.beginPath();
        c2.rect(cx - bw / 2, by, bw, bw);
        c2.moveTo(cx - 5, by + bw); c2.lineTo(cx, by + bw + 6); c2.lineTo(cx + 5, by + bw);
        c2.fill(); c2.stroke();
        c2.imageSmoothingEnabled = false;
        c2.drawImage(im, cx - s / 2, by + pad, s, s);
        c2.restore();
        return true;
    }
    window.mbwPlay.drawEmote = drawEmote;
    window.mbwPlay.iconFor = function (id, ex) { return iconFor(id, ex || {}); };
    window.mbwPlay.give = function (id, n, dmg, ex) { return addToInventory(id, n, dmg, ex); };
    window.mbwPlay.hudDirty = function () { hud.dirty = true; };
    window.mbwPlay.emote = doEmote;
    function overMe() {
        const w = W(); if (!w || w.dead > 0) return false;
        const mw = mouseWorld(), b = mobBounds(PLAYER_ID), y = -mw.y;
        return mw.x >= b.l - .25 && mw.x <= b.r + .25 && y >= b.t - .35 && y <= b.b + .05;
    }
    const emo = {
        el: null, until: 0, over: false, picking: false,
        build: function (root) {
            const el = this.el = document.createElement('div');
            el.className = 'ph-emote';
            el.innerHTML = '<div class="ph-emote-pick"></div><button type="button" class="ph-emote-btn"><img src="assets/chat.png" alt=""></button>';
            root.appendChild(el);
            const btn = el.querySelector('.ph-emote-btn');
            btn.title = tr('play_emote_tip', 'Emotes');
            btn.addEventListener('click', function (e) { e.stopPropagation(); emo.pick(!emo.picking); });
            el.addEventListener('pointerenter', function () { emo.over = true; });
            el.addEventListener('pointerleave', function () { emo.over = false; emo.until = performance.now() + 700; });
            el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        },
        pick: function (on) {
            this.picking = !!on;
            if (!this.el) return;
            const p = this.el.querySelector('.ph-emote-pick');
            if (on) {
                p.innerHTML = '';
                Object.keys(window.customEmotes || {}).forEach(function (n) {
                    const b = document.createElement('button'); b.type = 'button'; b.title = ':' + n + ':'; b.setAttribute('data-e', n);
                    const im = document.createElement('img'); im.src = window.customEmotes[n]; im.alt = n; b.appendChild(im);
                    b.addEventListener('click', function (e) { e.stopPropagation(); doEmote(n); });
                    p.appendChild(b);
                });
                this.until = performance.now() + 6000;
            }
            this.el.classList.toggle('picking', this.picking);
        },
        update: function () {
            if (!this.el) return;
            const now = performance.now();
            if (!S.playing || chat.open || S.paused || modalOpen()) { this.el.style.display = 'none'; this.picking = false; this.el.classList.remove('picking'); return; }
            if (S.mouse.inside && !document.body.classList.contains('is-touch') && overMe()) this.until = now + 900;
            const on = this.over || this.picking || now < this.until;
            this.el.style.display = on ? 'flex' : 'none';
            if (!on) return;
            const w = W(), b = mobBounds(PLAYER_ID);
            const p = window.mbwPlay.toClient(w.worldX, -b.t), p1 = window.mbwPlay.toClient(w.worldX, -b.t + 1);
            const k = Math.max(.2, Math.abs(p.y - p1.y) / Math.max(1, tileSize));   // (cuántos px de la pantalla mide 1 px del dibujo, con el zoom)
            const up = (S.emote && Date.now() - S.emote.t < EMO_MS) ? (Math.max(18, tileSize * 1.05) * 1.3 + 16) * k : 0;   // (si hay un emote, el botón va más arriba)
            this.el.style.left = p.x + 'px';
            this.el.style.top = (p.y - up - 6) + 'px';
        }
    };
    window.mbwPlay.emoteUi = emo;
    // 🕹️ Joystick (celular): un círculo; el punto del centro se arrastra con el dedo.
    // Solo izquierda y derecha: a los lados = caminar; hasta la orilla = correr. (Saltar / bajar: los botones ⇧ y ⇩.)
    function joystick(base) {
        if (!base) return;
        const knob = base.querySelector('.ph-knob');
        let id = null, edge = 0;
        const set = function (dx) {
            const nx = Math.max(-1, Math.min(1, dx));
            knob.style.transform = 'translateX(' + (nx * 46) + 'px)';
            S.keys.left = nx < -0.3; S.keys.right = nx > 0.3;
            const run = Math.abs(nx) > 0.88 ? (nx > 0 ? 1 : -1) : 0;
            if (run !== edge) {                                           // llegar a la orilla = empezar a correr (como el doble toque)
                const w = W();
                if (run && S.p && w.food > 300 && !thirstLow() && !S.keys.down) { if (run > 0) S.p.rightSprinting = 1; else S.p.leftSprinting = 1; }
                edge = run;
            }
            base.classList.toggle('run', !!run && !!S.p && (S.p.leftSprinting > 0 || S.p.rightSprinting > 0));
        };
        const at = function (e) { const r = base.getBoundingClientRect(); return { dx: (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy: (e.clientY - (r.top + r.height / 2)) / (r.height / 2) }; };
        base.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); id = e.pointerId; try { base.setPointerCapture(id); } catch (er) { /* nada */ } const p = at(e); set(p.dx, p.dy); base.classList.add('on'); });
        base.addEventListener('pointermove', function (e) { if (e.pointerId !== id) return; e.preventDefault(); e.stopPropagation(); const p = at(e); set(p.dx, p.dy); });
        const end = function (e) { if (e.pointerId !== id) return; e.preventDefault(); e.stopPropagation(); id = null; edge = 0; set(0, 0); S.keys.left = S.keys.right = false; base.classList.remove('on', 'run'); };
        base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
        S.joyReset = function () { id = null; edge = 0; knob.style.transform = ''; base.classList.remove('on', 'run'); };
    }

    // ------------------------------------------------------------------ teclado / mouse / dedos (mientras se juega, el editor no los recibe)
    const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down', ShiftLeft: 'down' };
    function typing(e) { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); }
    function toggleInv() {
        const m = document.getElementById('inventory-modal');
        if (m && m.style.display === 'block') { if (typeof toggleInventory === 'function') toggleInventory(); }
        else if (typeof window.togglePlayerInventory === 'function') { S.keys = {}; window.togglePlayerInventory(); ach(2); }
        hud.dirty = true;
    }
    function onKeyDown(e) {
        if (!S.playing || typing(e)) return;
        if (S.paused) {                                              // ⏸ el menú de pausa: Esc lo cierra
            if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (window.mbwPlayMenu) { if (window.mbwPlayMenu.back) window.mbwPlayMenu.back(); else window.mbwPlayMenu.close(); } }
            return;
        }
        if (modalOpen()) {                                           // con el inventario / un cofre abierto: las teclas son de la ventana
            if (e.code === 'KeyE' || e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeModals(); hud.dirty = true; }
            return;
        }
        if (S.mobPlace && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); mobPlaceStop(); return; }   // 🐷 (dejar de poner mobs)
        if (e.code === 'KeyM' && !e.repeat && !mpFollow()) { e.preventDefault(); e.stopImmediatePropagation(); mobBrowse(); return; }   // 🐷 M: el Mob Browser (solo el anfitrión)
        if (S.bpPlace && (e.code === 'Escape' || e.code === 'KeyR')) { e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'KeyR') bpMirror(); else bpPlaceCancel(); return; }   // 🏗 (eligiendo dónde va el plano)
        if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); openPause(); return; }   // ⏸ Esc abre el menú de pausa (como el juego)
        if (e.code === 'KeyE') { e.preventDefault(); e.stopImmediatePropagation(); toggleInv(); return; }
        if (e.code === 'KeyT' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === '/') { e.preventDefault(); e.stopImmediatePropagation(); chat.show(e.key === '/' ? '/' : ''); return; }
        const k = KEYMAP[e.code];
        const w = W();
        if (k) {
            if (!e.repeat) {
                const now = performance.now();
                const lastT = S.dbl[k] || 0;
                if (now - lastT < 300) {                                // doble toque: correr / volar (creativo)
                    if (k === 'left' && w.food > 300 && !thirstLow()) S.p.leftSprinting = 1;
                    if (k === 'right' && w.food > 300 && !thirstLow()) S.p.rightSprinting = 1;
                    if (k === 'up' && w.gamemode == 1) w.fly = !w.fly;
                }
                S.dbl[k] = now;
            }
            S.keys[k] = true;
        }
        const dg = /^Digit([1-9])$/.exec(e.code);
        if (dg) { w.selectedInventoryItem = +dg[1] - 1; hud.dirty = true; }
        if (e.code === 'KeyR' && oldStyle() && !e.repeat) { S.touchMode = S.touchMode === 'mine' ? 'place' : 'mine'; hud.dirty = true; }   // ⛏ / 🧱 (Old Style)
        if (e.code === 'KeyC' && w.gamemode == 1 && !(w.dead > 0) && !e.repeat) { pickBlock(); return; }   // 🎯 (creativo) C: copiar el bloque del mouse a la casilla seleccionada
        if (e.code === 'KeyQ' && !(w.dead > 0)) {                    // tirar el objeto
            const it = selItem();
            if (it) { addDrop(it[0], w.worldX + (S.p.xScale < 0 ? 1.2 : -1.2), w.worldY - 1.2, 1, it[2], it[3]); S.drops[S.drops.length - 1].age = -40; reduceSelected(1); }
        }
        e.preventDefault(); e.stopImmediatePropagation();
    }
    function onKeyUp(e) {
        if (!S.playing || typing(e) || modalOpen()) return;
        const k = KEYMAP[e.code];
        if (k) { S.keys[k] = false; if (k === 'left' && !S.keys.left) { /* nada */ } }
        e.preventDefault(); e.stopImmediatePropagation();
    }
    function onCanvas(e) { const cv = document.getElementById('canvas'); return e.target === cv || (cv && e.target && e.target.closest && e.target.closest('#canvas-container') && !e.target.closest('#mbw-play-hud')); }
    function onPointer(e) {
        if (!S.playing) return;
        if (e.target && e.target.closest && e.target.closest('#mbw-play-hud')) return;
        const cv = document.getElementById('canvas');
        if (!cv) return;
        if (e.type === 'pointermove' || e.type === 'mousemove') {
            S.mouse.x = e.clientX; S.mouse.y = e.clientY; S.mouseT = performance.now();
            const r = cv.getBoundingClientRect();
            S.mouse.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
            if (onCanvas(e)) e.stopImmediatePropagation();
            return;
        }
        if (!onCanvas(e)) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.type === 'pointerdown') {
            S.mouse.x = e.clientX; S.mouse.y = e.clientY; S.mouse.inside = true;
            if (e.pointerType === 'touch' && overMe()) { emo.until = performance.now() + 4500; return; }   // 😀 tocar a mi personaje: el botón de emotes
            // (en el celular, tocar con un Command Book en la mano lo usa, sin importar si está en ⛏ o 🧱)
            const tapLike = e.pointerType === 'touch' || (oldStyle() && e.button === 0);   // (⛏ Old Style: el clic izquierdo es como tocar)
            const right = e.button === 2 || (tapLike && (S.touchMode === 'place' || selType() === 'cbook' || selType() === 'boe'));
            // dos toques / dos clics rápidos sobre un cofre o un horno: se abre
            if (!right || tapLike) {
                const mw = mouseWorld(), bx = Math.floor(mw.x), by = Math.floor(mw.y), now = performance.now();
                const L = S.lastTap;
                S.lastTap = { x: bx, y: by, t: now };
                if (L && now - L.t < 380 && L.x === bx && L.y === by && BOX[fg(bx, by)] && blockDist(bx, by) <= REACH + 1) { S.lastTap = null; openBox(bx, by); return; }
            }
            if (right) { S.mouse.right = true; S.mouse.rightEdge = true; } else { S.mouse.left = true; S.mouse.leftEdge = true; }
            if (e.pointerType === 'touch') loupe.down(e);                    // 🔍
            S.touchHeld = e.pointerType === 'touch';                         // ⛏🎯
            S.placeDelay = 99;
            try { cv.setPointerCapture && cv.setPointerCapture(e.pointerId); } catch (er) { /* nada */ }
        } else if (e.type === 'pointerup' || e.type === 'pointercancel') {
            S.mouse.left = false; S.mouse.right = false;
            loupe.up(e);
            S.touchHeld = false; S.smart = null;
            if (e.pointerType === 'touch') S.mouse.inside = false;
        }
    }
    function swallow(e) { if (S.playing && onCanvas(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }
    function onWheel(e) { if (!S.playing || !onCanvas(e)) return; e.preventDefault(); e.stopImmediatePropagation(); const w = W(); w.selectedInventoryItem = (selIndex() + (e.deltaY > 0 ? 1 : 8)) % 9; hud.dirty = true; }
    function onBlur() { S.keys = {}; S.mouse.left = S.mouse.right = false; }

    // ------------------------------------------------------------------ entrar / salir
    // ---- foto por partes: { base: el mundo sin las listas de cada dimensión, dims: { n: listas de esa dimensión } } (texto JSON)
    function dimKeys(n) { return mbwom.sceneList.map(function (k) { return k + n; }); }
    function snapTake(cur, lazy) {
        const w = mbwom.world;
        if (!lazy) return { full: JSON.stringify(w) };
        const skip = {}; [1, 2, 3].forEach(function (n) { dimKeys(n).forEach(function (k) { skip[k] = 1; }); });
        const base = {}; Object.keys(w).forEach(function (k) { if (!skip[k]) base[k] = w[k]; });
        const sn = { base: JSON.stringify(base), dims: {}, order: Object.keys(w) };
        sn.dims[cur] = snapDimJSON(cur);
        return sn;
    }
    function snapDimJSON(n) { const w = mbwom.world, o = {}; dimKeys(n).forEach(function (k) { if (w[k] !== undefined) o[k] = w[k]; }); return JSON.stringify(o); }
    function snapDim(n) { const sn = S.snapshot; if (sn && !sn.full && !sn.dims[n]) sn.dims[n] = snapDimJSON(n); }   // (antes de entrar a esa dimensión)
    // el mundo de antes de jugar (objeto nuevo): las dimensiones que nunca se visitaron se copian tal como están (no cambiaron)
    function snapWorld() {
        const sn = S.snapshot; if (!sn) return null;
        if (sn.full) return JSON.parse(sn.full);
        const o = JSON.parse(sn.base), w = mbwom.world;
        [1, 2, 3].forEach(function (n) {
            if (sn.dims[n]) Object.assign(o, JSON.parse(sn.dims[n]));
            else dimKeys(n).forEach(function (k) { if (w[k] !== undefined) o[k] = JSON.parse(JSON.stringify(w[k])); });
        });
        // las claves en el mismo orden que tenía el mundo (así el archivo queda igual que antes de jugar)
        const r = {};
        (sn.order || []).forEach(function (k) { if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; });
        Object.keys(o).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(r, k)) r[k] = o[k]; });
        return r;
    }
    window.mbwPlay.snapWorld = function () { return snapWorld(); };   // el mundo de antes de jugar (copia nueva)
    window.mbwPlay.snapInfo = function () { const sn = S.snapshot; return sn ? (sn.full ? { full: true } : { dims: Object.keys(sn.dims).map(Number) }) : null; };   // (lo usan las pruebas)
    function syncScene() {
        const cur = (typeof mbwom.currentScene !== 'undefined') ? mbwom.currentScene : 1;
        mbwom.sceneList.forEach(function (k) { if (mbwom[k] !== undefined) mbwom.world[k + cur] = mbwom[k]; });
        return cur;
    }
    function startPlay(sopts) {
        if (S.playing) return;
        S.test = !!(sopts && sopts.test);                                 // 🧪 Test: nada se guarda
        if (typeof mbwom === 'undefined' || !mbwom.world || !mbwom.scene) { alert(tr('play_no_world', 'Open or create a world first')); return; }
        hookLeafWatch();                                                  // 🍃 (una sola vez)
        // 🎮 en una sala de multijugador: se juega todos juntos (scripts/mp-play.js). Viendo otro mundo (otra pestaña): solo.
        let mpMode = false;
        if (typeof isMultiplayer !== 'undefined' && isMultiplayer) {
            const N = window.mbwMpPlay;
            if (!N) { alert(tr('play_no_mp', 'Play mode is not available inside a multiplayer room.')); return; }
            const how = N.beforeStart();
            if (!how) return;
            mpMode = how === 'mp';
        }
        if (!window.MB_PLAY_DATA) { alert('play-data.js missing'); return; }
        const cur = syncScene();
        let snap;
        // 📸 la foto del mundo de antes de jugar. Solo: se toma de la dimensión donde estás; el Nether y el End se fotografían
        // la primera vez que entras (antes de que cambie nada ahí) → empezar a jugar es más rápido. En multijugador, todo de una vez.
        try { snap = snapTake(cur, !mpMode); } catch (e) { alert(tr('play_snap_err', 'Could not take the snapshot of the world, so Play mode did not start.')); return; }
        S.snapshot = snap; S.scene = cur;
        S.old = { tool: (typeof currentTool !== 'undefined') ? currentTool : null, smooth: window.smoothScroll, cam: { x: camera.x, y: camera.y }, scrollOffset: null, anims: window.mbwAnimationsOn !== false };
        S.paused = false;
        const w = mbwom.world;
        if (typeof mbwom.mobs !== 'object' || !mbwom.mobs) { mbwom.mobs = {}; w['mobs' + cur] = mbwom.mobs; }
        // el Player: el del mundo (su posición, inventario y vida). Si está en otra dimensión o no tiene posición, aparece en el centro de la pantalla.
        const sameScene = (w.scene || 1) === cur;
        let px = Number(w.worldX), py = Number(w.worldY);
        if (!sameScene || !isFinite(px) || !isFinite(py)) {
            const sp = spGet();
            if (sp && sameScene) { px = sp.x; py = sp.y; }
            else { px = camera.x + (canvas.width / tileSize) / 2; py = -(camera.y + (canvas.height / tileSize) / 2); }
        }
        w.worldX = px; w.worldY = py; w.scene = cur;
        S.start = { x: px, y: py };
        S.sign = { text: '', a: 0, on: false }; S.iname = { key: null, text: '', t: 0 };
        S.musicT = FPS * (15 + Math.random() * 25) | 0; S.selSnd = null;          // (la primera canción sale a los 15-40 s)
        if (window.mbSfx) { window.mbSfx.stopLoops(); window.mbSfx.stopMusic(); }   // (lo que sonaba editando)
        w.xSpeed = 0; w.ySpeed = 0; w.dead = 0;
        if (!isFinite(Number(w.health))) w.health = 20;
        if (!isFinite(Number(w.food))) w.food = 1000;
        if (!isFinite(Number(w.air))) w.air = 11;
        w.gamemode = Number(w.gamemode) || 0;
        const gmEl = document.getElementById('gamemode');
        if (gmEl && gmEl.value !== '') w.gamemode = Number(gmEl.value) || 0;
        if (w.gamemode != 1) w.fly = false;
        inv();
        for (const id in mbwom.mobs) { const m = mbwom.mobs[id]; if (m && typeof m === 'object') { m.target = null; m.focus = null; m.speedX = Number(m.speedX) || 0; m.speedY = Number(m.speedY) || 0; } }
        S.dropsRestored = false;
        S.p = newPlayer(); S.tmp = new Map(); S.drops = []; S.falling = []; S.arrows = []; S.shots = []; S.fballs = []; S.eyes = []; S.draw = null; S.orbs = []; S.liqFresh = new Set(); S.sandCheck = new Map(); S.leafQ = new Map(); S.dropSeq = 0; S.dropBase = Date.now().toString(36); S.lastPvp = null; S.parts = []; S.wetWas = {}; S.spawnT = new Map(); S.spawnOn = new Set(); S.selShow = null; S.selPrev = null; S.rsOn = new Map(); S.rsReady = false; S.btn = new Map(); S.plates = new Set(); S.platesVis = null; S.platesSnd = false; S.portalLock = true; S.portalGo = 0; S.dimStash = {}; S.spect = null; S.tick = 0; S.acc = 0; S.last = 0; S.mine = null; S.useTimer = -1; S.keys = {}; S.mouse.left = S.mouse.right = false; S.mobErr = false;
        // arena y grava cerca: se revisan para que caigan si no tienen nada abajo
        const x0 = Math.max(0, Math.floor(px) - 60), x1 = Math.floor(px) + 60;
        for (let x = x0; x <= x1; x++) { const col = mbwom.scene[x]; if (!col) continue; for (let y = 0; y < col.length; y++) if (col[y] === 'sd' || col[y] === 'gv') S.sandCheck.set(x + ',' + y, 2); }
        S.playing = true; S.mp = mpMode; S.openBoxAt = null; S.openBoxAt2 = null; S.replant = null; S.scanHits = null; dnReset();
        S.deathPos = null;
        try { const D0 = W().mbweDeaths, dr = D0 && D0[lockMeUid()]; if (dr && isFinite(Number(dr.x)) && isFinite(Number(dr.y))) S.deathPos = { x: Number(dr.x), y: -Number(dr.y), s: Number(dr.s) || 1, v: !!dr.v }; } catch (e) { /* nada */ }   // 💀 (/back después de recargar: la última muerte guardada en el mundo) S.ride = null; try { if (window.mbwAch) window.mbwAch.start(); } catch (e) { /* nada */ }
        S.ride = null; S.bob = null; S.sleep = null; S.fires = new Set();
        window.mbwPlaying = true;
        document.body.classList.add('mbw-playing');
        // el bloque Barrier no se ve jugando: si el mundo tiene alguno, el dibujo del mundo se rehace sin ellos
        // (y el tronco de árbol "wd1" se ve igual que la madera "wd")
        try { if ((mbwom.scene || []).some(function (c) { return c && (c.indexOf('b') >= 0 || c.indexOf('wd1') >= 0 || (OPTS.fastLeaves === true && c.some(function (t) { return typeof t === 'string' && t.slice(0, 2) === 'lv'; }))); }) && typeof initializeWorldCache === 'function') initializeWorldCache(); } catch (e) { /* nada */ }
        window.smoothScroll = true;
        // pantalla completa + solo el mapa (el CSS de body.mbw-playing esconde todo el editor) + la vista del juego (Aspect, medidas de fábrica)
        S.old.fs = !!(document.fullscreenElement || document.webkitFullscreenElement);
        S.enteredFs = false;
        if (!S.old.fs && !document.documentElement.classList.contains('is-app')) {
            const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
            if (req) { try { const pr = req.call(el); S.enteredFs = true; if (pr && pr.catch) pr.catch(function () { S.enteredFs = false; }); } catch (e) { S.enteredFs = false; } }
        }
        document.body.classList.toggle('play-survival', w.gamemode != 1);
        try { window.dispatchEvent(new Event('resize')); } catch (e) { /* nada */ }
        const A = window.mbwAspect;
        if (A && A.startView) {
            S.old.aspect = A.active ? { w: A.w, h: A.h } : null;
            const d = RES[OPTS.res] || A.defaults || { w: 18, h: 14 };      // (Options > Resolution)
            A.startView(d.w, d.h);
        }
        try { if (typeof selectTool === 'function') selectTool('move'); } catch (e) { /* nada */ }
        try { if (typeof toggleMobInfo === 'function') toggleMobInfo(false); } catch (e) { /* nada */ }
        hud.build(); hud.dirty = true;
        applyOpts();
        camSnap();
        S.raf = requestAnimationFrame(frame);
        flashMsg(S.test ? tr('play_test_started', '🧪 Testing: nothing you do will be saved. Esc or ⚙ opens the menu') : tr('play_started2', '▶ Playing! Esc or ⚙ opens the menu'));
        syncButton();
        if (S.mp && window.mbwMpPlay) { try { window.mbwMpPlay.afterStart(); } catch (e) { console.error('mp-play start', e); } }
    }
    // Vuelve a poner la foto del mundo (en el mismo objeto "world", así lo que lo tenga guardado sigue apuntando bien)
    function restoreSnapshot() {
        const w = mbwom.world;
        const fresh = snapWorld();
        Object.keys(w).forEach(function (k) { delete w[k]; });
        Object.assign(w, fresh);
        mbwom.loadScene(S.scene);
        mbwom.currentScene = S.scene;
    }
    function closeModals() {
        if (S.ench) closeEnchant();
        if (S.zshop) zoneShopClose();
        if (S.scanPick) scanPickClose();
        if (S.vWin) vWinClose();
        if (S.shop) shopClose();
        if (bpBrowsing() && typeof window.closeModal === 'function') window.closeModal('structures-modal');
        if (document.body.classList.contains('mbw-mob-browse')) { ['custom-mob-modal', 'mobs-modal'].forEach(function (id) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }); document.body.classList.remove('mbw-mob-browse'); }
        const m = document.getElementById('inventory-modal');
        if (m && m.style.display === 'block' && typeof toggleInventory === 'function') { try { toggleInventory(); } catch (e) { m.style.display = 'none'; } }
        ['sign-editor-modal', 'command-book-modal'].forEach(function (id) { const e = document.getElementById(id); if (e) e.style.display = 'none'; });
    }
    function openPause() {
        if (!S.playing) return;
        if (window.mbwPlayMenu && window.mbwPlayMenu.open) { window.mbwPlayMenu.open(); return; }
        saveAndQuit();
    }
    // 💾 "Save and Quit": se sale del Modo Jugar GUARDANDO todo lo que pasó (bloques, cofres, mobs, el Player...). Antes se guarda en
    // el historial de versiones (columna "Modo Jugar") cómo estaba el mundo antes de jugar, por si se quiere volver.
    // Un invitado de una partida: guarda su Player en el mundo del anfitrión y sale (su copia del mundo se la manda el anfitrión).
    function saveAndQuit() {
        if (!S.playing) return;
        if (S.test) { stopPlay({ keep: false }); flashToast('🧪 ' + tr('play_test_done', 'Test finished: nothing was saved')); return; }
        // (todos — anfitrión e invitados — se quedan con lo que pasó en SU copia del mundo y la guardan; los demás siguen jugando)
        let pre = null;
        const fm = window.fileManager || (typeof fileManager !== 'undefined' ? fileManager : null);
        try { if (fm && fm.prepareData) { const d = fm.prepareData(); pre = d && d.textData; } } catch (e) { pre = null; }   // (jugando, prepareData da el mundo de ANTES)
        // 🚪 en un SERVIDOR, "Guardar y salir" sale del servidor por completo y cierra su pestaña (así su mundo no se queda abierto
        //    en el editor, donde se podía mezclar con otro). Un servidor permanente se guarda SOLO en línea (no en My Worlds).
        const inServer = typeof isMultiplayer !== 'undefined' && isMultiplayer && !!(window.mpServerKind || (W() && W().mbweServerMap));
        const perm = !!(window.mbwIsPermServerWorld && window.mbwIsPermServerWorld(W()));
        stopPlay({ keep: true });
        if (inServer) { leaveServerFully(fm, perm ? null : pre); return; }
        if (fm && typeof fm.saveLocal === 'function') {
            Promise.resolve(fm.saveLocal(false, { playBackup: pre })).then(function () {
                const t = document.createElement('div'); t.className = 'play-saved-toast'; t.textContent = '💾 ' + tr('play_saved', 'World saved (Play mode)');
                document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600);
            }).catch(function (e) { console.error('play save', e); });
        }
    }
    function leaveServerFully(fm, pre) {
        const T = typeof WorldTabsManager !== 'undefined' ? WorldTabsManager : null;
        const tabId = window.mpWorldTabId || (T ? T.activeWorldId : null);
        if (pre !== null && fm && typeof fm.saveLocal === 'function') {          // (servidor normal: tu copia va a My Worlds, como siempre)
            try { Promise.resolve(fm.saveLocal(false, { playBackup: pre })).catch(function (e) { console.error('play save', e); }); } catch (e) { /* nada */ }
        }
        // (el anfitrión de un servidor permanente lo guarda en línea al salir: scripts/mp-saved.js) — un momento después, para que
        //  lo último que se mandó (tu Player al anfitrión) alcance a llegar
        setTimeout(function () {
            try { if (typeof isMultiplayer !== 'undefined' && isMultiplayer && typeof window.disconnectFromMultiplayer === 'function') window.disconnectFromMultiplayer(true); } catch (e) { console.warn('leave server', e); }
            try { if (T && tabId && T.openWorlds.some(function (w) { return w.id === tabId; })) T.closeWorld(tabId, { stopPropagation: function () {} }); } catch (e) { console.warn('close server tab', e); }
        }, 400);
        flashToast('🚪 ' + (pre === null ? tr('play_left_perm', 'You left the server. It is saved online (not in My Worlds).') : tr('play_left_server', 'World saved. You left the server.')));
    }
    window.mbwPlay.saveAndQuit = saveAndQuit;
    window.mbwPlay.isTest = function () { return !!(S.playing && S.test); };
    function flashToast(text) { const t = document.createElement('div'); t.className = 'play-saved-toast'; t.textContent = text; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600); }
    window.mbwPlay.setMp = function (on) { S.mp = !!on; };
    window.mbwPlay.setPaused = function (on) { S.paused = !!on; S.keys = {}; S.mouse.left = S.mouse.right = false; S.mine = null; hud.dirty = true; };
    window.mbwPlay.opts = function () { return Object.assign({}, OPTS); };
    window.mbwPlay.setOpt = setOpt;
    window.mbwPlay.RES = RES;
    function stopPlay(opts) {
        if (!S.playing) return;
        S.touchAt = null; loupe.hide();
        // ¿lo que pasó jugando se queda? Sí (todo se guarda), menos para un invitado de una partida: su copia vuelve a como estaba
        // y el anfitrión le manda el mundo nuevo
        const keep = (opts && opts.keep != null) ? !!opts.keep : !S.test;
        S.paused = false;
        if (window.mbwPlayMenu && window.mbwPlayMenu.close) { try { window.mbwPlayMenu.close(true); } catch (e) { /* nada */ } }
        closeModals();                                              // (con el juego todavía activo: lo del cofre no entra al historial)
        const wasMp = S.mp;
        if (wasMp && window.mbwMpPlay) { try { window.mbwMpPlay.beforeStop(); } catch (e) { console.error('mp-play stop', e); } }
        S.mp = false; S.openBoxAt = null; S.openBoxAt2 = null;
        S.playing = false;
        cancelAnimationFrame(S.raf);
        try { if (bgClock) bgClock.postMessage('stop'); } catch (e) { /* nada */ }
        if (keep) { try { const cs = syncScene(); mbwom.world.scene = mbwom.world.scene || cs; S.keptAt = Date.now(); if (typeof window.markWorldUnsaved === 'function') window.markWorldUnsaved(); } catch (e) { console.error('play keep', e); } }
        else { try { restoreSnapshot(); } catch (e) { console.error('play restore', e); alert('Error restoring the world: ' + e.message); } }
        try { if (window.mbwAch) window.mbwAch.afterRestore(); } catch (e) { /* nada */ }   // 🏆 los logros no se pierden
        if (keep) { try { if (typeof window.mbwFormFromWorld === 'function') window.mbwFormFromWorld(); } catch (e) { /* nada */ } }   // 🔁 (World settings muestra lo del juego: modo, vida, hora...)
        S.snapshot = null; S.drops = []; S.falling = []; S.arrows = []; S.shots = []; S.fballs = []; S.eyes = []; S.draw = null; S.orbs = []; S.tmp = new Map(); S.keys = {}; S.mine = null;
        if (window.mbSfx) { window.mbSfx.stopLoops(); window.mbSfx.stopMusic(); }   // 🔊 se apaga la música, la lluvia, bajo el agua...
        try { const gw = document.getElementById('gr-weather'); if (gw && typeof setWeatherEffect === 'function') setWeatherEffect(gw.value); } catch (e) { /* nada */ }   // (el clima vuelve al de World Settings)
        window.mbwPlaying = false;
        document.body.classList.remove('mbw-playing', 'play-survival');
        hud.destroy();
        const A = window.mbwAspect;
        if (A && A.off) { try { A.off(); if (S.old && S.old.aspect && A.startView) A.startView(S.old.aspect.w, S.old.aspect.h); } catch (e) { /* nada */ } }
        if (S.enteredFs && (document.fullscreenElement || document.webkitFullscreenElement)) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* nada */ } }
        S.enteredFs = false;
        try { window.dispatchEvent(new Event('resize')); } catch (e) { /* nada */ }
        if (S.old) {
            window.smoothScroll = S.old.smooth;
            camera.x = S.old.cam.x; camera.y = S.old.cam.y; camera._tx = camera.x; camera._ty = camera.y; camera.velX = 0; camera.velY = 0;
            try { if (S.old.tool && typeof selectTool === 'function') selectTool(S.old.tool); } catch (e) { /* nada */ }
        }
        document.body.classList.remove('mbw-no-glint', 'mbw-fps-on');
        try { if (typeof initializeWorldCache === 'function') initializeWorldCache(); } catch (e) { /* nada */ }
        try { if (typeof window.playerInvRefresh === 'function') window.playerInvRefresh(); } catch (e) { /* nada */ }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        syncButton();
        if (wasMp && window.mbwMpPlay) { try { window.mbwMpPlay.afterStop(keep); } catch (e) { console.error('mp-play after stop', e); } }
        if (S.old && typeof window.setAnimationsEnabled === 'function' && S.old.anims != null) { try { window.setAnimationsEnabled(S.old.anims); } catch (e) { /* nada */ } }
        document.body.classList.remove('play-no-trans');
    }
    window.mbwStartPlay = startPlay;
    window.mbwStopPlay = stopPlay;
    window.mbwTogglePlay = function () { if (S.playing) openPause(); else startPlay(); };

    // Mientras se juega, lo que se guarda / descarga / sube es la FOTO (el mundo de antes de jugar)
    function withSnapshot(fn, self, args) {
        if (!S.playing || !S.snapshot) return fn.apply(self, args);
        if (window.__mbwSaveLive && !S.test) { syncScene(); if (isServer()) mbwom.world.mbweDrops = packAllDrops(); return fn.apply(self, args); }   // 💾 servidor guardado en línea: con lo que pasó jugando (y lo tirado en el suelo)
        const liveWorld = mbwom.world;
        const cur = syncScene();
        const tmpW = snapWorld();
        mbwom.world = tmpW; mbwom.loadScene(S.scene);
        try { return fn.apply(self, args); }
        finally { mbwom.world = liveWorld; mbwom.loadScene(cur); }
    }
    function wrapSaves() {
        const fm = window.fileManager || (typeof fileManager !== 'undefined' ? fileManager : null);
        if (fm && !fm.__playWrapped) {
            fm.__playWrapped = true;
            ['prepareData', 'prepareNetworkJson'].forEach(function (n) { const o = fm[n]; if (typeof o === 'function') fm[n] = function () { return withSnapshot(o, this, arguments); }; });
            const ld = fm.load; if (typeof ld === 'function') fm.load = function () { if (S.playing) stopPlay(); return ld.apply(this, arguments); };
        }
        // Deshacer / Rehacer mientras se juega movería el historial del editor sin que el mundo de antes cambie: se ignora
        const hm = (typeof historyManager !== 'undefined') ? historyManager : null;
        if (hm && !hm.__playWrapped) {
            hm.__playWrapped = true;
            ['undo', 'redo'].forEach(function (n) { const o = hm[n]; if (typeof o === 'function') hm[n] = function () { if (S.playing) { flashMsg(tr('play_no_undo', 'Undo is off while playing')); return; } return o.apply(this, arguments); }; });
            // lo que se cambie jugando (un cofre, un horno) no entra al historial: al parar se vuelve a la foto
            ['startAction', 'recordChange', 'recordMobChange', 'recordMobPlacement', 'commitAction'].forEach(function (n) { const o = hm[n]; if (typeof o === 'function') hm[n] = function () { if (S.playing) return; return o.apply(this, arguments); }; });
        }
        const wt = (typeof WorldTabsManager !== 'undefined') ? WorldTabsManager : null;
        if (wt && !wt.__playWrapped) {
            wt.__playWrapped = true;
            ['switchWorld', 'addWorld', 'closeWorld', 'saveCurrentWorldStateToMemory'].forEach(function (n) { const o = wt[n]; if (typeof o === 'function') wt[n] = function () { if (S.playing) stopPlay(); return o.apply(this, arguments); }; });
        }
    }
    function wrapNet() {
        if (typeof window.enviarMensajeEnRed !== 'function' || window.enviarMensajeEnRed.__play) return;
        const o = window.enviarMensajeEnRed;
        // (jugando solo salen los mensajes de la partida en multijugador, el chat y el espectador; lo demás del editor no)
        const nw = function (d) {
            if (S.playing) {
                const t = d && typeof d.tipo === 'string' ? d.tipo : '';
                if (!(S.mp && t.indexOf('juego_') === 0) && t !== 'chat' && t !== 'spectator_update' && t !== 'ender_cofre' && t !== 'grupo_mundo' && t !== 'grupo_pedir') return;   // (el cofre de ender sí: es de todos; 👥 y el grupo de chat del mundo también)
            }
            return o.apply(this, arguments);
        };
        nw.__play = true;
        window.enviarMensajeEnRed = nw;
    }
    // 🧔 Frank (assets/mobs/Frank.png): el Player animado mientras se juega. 17 cuadros de 16×22:
    // 0 quieto · 1-5 caminar · 6-7 agachado · 8 saltar / en el aire · 9-13 picar / golpear · 14 lastimado · 15 sentado · 16 vagoneta.
    // El dibujo mira a la izquierda; hacia la derecha se voltea.
    const frank = new Image();
    frank.src = 'assets/mobs/Frank.png';
    window.mbwPlay.frank = frank;
    const FR = { idle: [0], walk: [1, 2, 3, 4, 5], sneak: [6, 7], jump: [8], mine: [9, 10, 11, 12, 13], hurt: [14], sit: [15], cart: [16] };
    function frankFrame() {
        const w = W(), P = S.p;
        if (!P) return { a: 'idle', f: 0 };
        const ax = Number(w.worldX), last = P.animX === undefined ? ax : P.animX;
        P.animX = ax;
        P.walkDist = (P.walkDist || 0) + Math.abs(ax - last);
        const moving = Math.abs(ax - last) > 0.002 || P.keysX;
        // (P.falling se borra al final de cada paso: lo que dice si está en el aire es wasFalling / la velocidad hacia arriba)
        const climbing = bd(fg(Math.floor(ax), Math.floor(-Number(w.worldY)) + 1), 'climbable') == 1;
        const inAir = (P.wasFalling || Math.abs(Number(w.ySpeed) || 0) > 0.01) && !w.fly && !P.inWater && !climbing && w.gamemode != 3;
        let a = 'idle';
        if (P.hurt > 0) a = 'hurt';
        else if ((S.swing || 0) > 0 || S.mine) a = 'mine';
        else if (inAir) a = 'jump';                                        // en el aire: solo el salto (nunca caminar)
        else if (P.sneaking) a = 'sneak';
        else if (moving) a = 'walk';
        const L = FR[a];
        let i = 0;
        if (a === 'walk') i = Math.floor(P.walkDist / 0.32) % L.length;
        else if (a === 'sneak') i = moving ? Math.floor(P.walkDist / 0.3) % L.length : 0;
        else if (a === 'mine') i = Math.floor(S.tick / 3) % L.length;
        return { a: a, f: L[i] };
    }
    // 🧑 la skin del Player jugando (de la galería de skins; misma tira de 17 cuadros de 16×22 que Frank). Se recuerda en este
    // navegador para todos los mundos ('mbw_play_skin') y los demás la ven (va en juego_jugador).
    const SKIN_KEY = 'mbw_play_skin';
    S.skin = (function () { try { const v = localStorage.getItem(SKIN_KEY) || ''; return /^[0-9]{1,12}$/.test(v) ? v : ''; } catch (e) { return ''; } })();
    function skinSheet(id) {
        if (!id || typeof window.getSpawnskinImage !== 'function') return null;
        const im = window.getSpawnskinImage(id);
        const wd = im ? (im.naturalWidth || im.width || 0) : 0;
        return (im && !im.hasFailed && wd >= 16 && (im.complete !== false)) ? im : null;
    }
    window.mbwPlaySkinSheet = skinSheet;
    // 🧍 la skin del jugador (de frente) con su armadura, para el inventario. Devuelve false si la imagen todavía no está.
    window.mbwPlay.drawPreview = function (cv) {
        const c2 = cv && cv.getContext && cv.getContext('2d'); if (!c2) return false;
        const sk = skinSheet(S.skin), sheet = sk || frank;
        if (!(sheet && (sheet.naturalWidth || sheet.width))) return false;
        c2.clearRect(0, 0, cv.width, cv.height);
        c2.imageSmoothingEnabled = false;
        const k = Math.min(cv.width / 16, cv.height / 22), pw = 16 * k, ph = 22 * k, x = (cv.width - pw) / 2, y = cv.height - ph;
        c2.drawImage(frameOf(sheet, 0), 0, 0, 16, 22, x, y, pw, ph);
        try { const pa = window.mbwPlayerArmorMob && window.mbwPlayerArmorMob(); if (pa && typeof drawMobArmorOverlay === 'function') drawMobArmorOverlay(c2, pa, x, y, pw, ph); } catch (e) { /* nada */ }
        return true;
    };
    window.mbwPlay.skin = function () { return S.skin; };
    window.mbwPlay.setSkin = function (id) {
        id = /^[0-9]{1,12}$/.test(String(id || '')) ? String(id) : '';
        S.skin = id;
        try { if (id) localStorage.setItem(SKIN_KEY, id); else localStorage.removeItem(SKIN_KEY); } catch (e) { /* nada */ }
        if (id) skinSheet(id);                                         // (que empiece a bajarse)
        hud.dirty = true; if (typeof worldDirty !== 'undefined') worldDirty = true;
    };
    // 🪓 lo que traigo en la mano, dibujado EN la mano del Player (y se mueve con la animación de picar).
    //   Se dibuja con el Player mirando a la izquierda (como el dibujo); si mira a la derecha, el que llama ya volteó todo.
    //   Mano (centro, en píxeles del cuadro de 16×22) para cada uno de los 17 cuadros, y cuánto se gira la herramienta al picar.
    const HAND = [[4, 15], [4, 14], [4, 14], [4, 14], [4, 15], [4, 15], [4, 16], [4, 16], [3, 14], [1, 8], [2, 7], [1, 8], [1, 14], [2, 15], [3, 16], [7, 13], [7, 12]];
    const SWING = { 9: .75, 10: 1, 11: .6, 12: -.45, 13: -.85 };
    const TOOL_HELD = /(Sword|Pickaxe|Axe|Shovel|Hoe|Shears?)$|^(bow|fr|FishingRod|fas|stick|bone|blaze|cos|coas)$/;
    function drawHeld(c2, id, f, pw, ph) {
        id = String(id || '');
        if (!id || id === 'air' || id === 'bl') return;                    // (el globo se dibuja aparte)
        if (/(Cap|Shirt|Pants|Shoes)$/.test(id)) return;
        const hp = HAND[f] || HAND[0], u = pw / 16;
        const hx = -pw / 2 + hp[0] * u, hy = -ph + hp[1] * (ph / 22);
        const im = iconFor(id, {});
        const tool = TOOL_HELD.test(id) || (bd(id, 'tool') == 1 && bd(id, 'placeable') != 1);
        const block = !tool && bd(id, 'placeable') == 1;
        const sz = (tool ? 8 : block ? 5 : 6.5) * u;
        c2.save();
        c2.translate(hx, hy);
        c2.rotate(SWING[f] || 0);
        c2.imageSmoothingEnabled = false;
        if (tool) { c2.scale(-1, 1); c2.drawImage(im, -sz * .22, -sz * .78, sz, sz); }   // (el mango en la mano y la punta hacia adelante y arriba)
        else c2.drawImage(im, -sz * .6, -sz * .55, sz, sz);
        c2.restore();
    }
    window.mbwPlay.drawHeld = drawHeld;
    // 🏊 (mod Let's Swimm) el dibujo acostado boca abajo: la cabeza hacia donde nada, a la altura del cuerpo (también los demás jugadores)
    function swimPose(c2, right, ph) {
        c2.translate(0, -tileSize * .85);
        if (right) c2.scale(-1, 1);
        c2.rotate(-Math.PI / 2);
        c2.translate(0, ph / 2);
    }
    window.mbwPlay.swimPose = swimPose;
    // ✂ cada cuadro de la tira (16×22) se recorta a un lienzo propio y se dibuja desde ahí: así, al agrandarlo, el navegador
    //    no mezcla la fila de abajo de la tira (la tira tiene 2 filas: salía una rayita horizontal en los pies o la cabeza)
    const frameCuts = new Map();
    function frameOf(sheet, fi) {
        let m = frameCuts.get(sheet); if (!m) { m = {}; frameCuts.set(sheet, m); }
        if (m[fi]) return m[fi];
        const c = document.createElement('canvas'); c.width = 16; c.height = 22;
        const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
        try { g.drawImage(sheet, fi * 16, 0, 16, 22, 0, 0, 16, 22); } catch (e) { return sheet; }
        if ((sheet.complete !== false) && (sheet.naturalWidth || sheet.width)) m[fi] = c;
        return c;
    }
    window.mbwPlay.frameOf = frameOf;
    const BOB = { 1: 1, 2: 1, 3: 1 };                                   // (los 3 cuadros de caminar en que el cuerpo sube 1 pixel)
    function drawFrank() {
        if (!(frank.complete && frank.naturalWidth >= 272)) return false;
        const w = W();
        if (!w || w.worldX === undefined) return false;
        if ((w.scene || 1) !== (mbwom.currentScene || 1)) return true;
        if (w.dead > 0) return true;                                   // muerto: no se dibuja
        const c2 = window.ctx || (typeof ctx !== 'undefined' ? ctx : null);
        if (!c2) return false;
        const sx = (Number(w.worldX) - camera.x) * tileSize, sy = canvas.height - (-Number(w.worldY) - camera.y) * tileSize;
        const pw = tileSize * 16 / 11, ph = tileSize * 2;           // (16×22 píxeles: 2 cuadros de alto, como el Player del editor)
        const fr = frankFrame();
        S.frankAnim = fr.a; S.frankF = fr.f;          // (el cuadro también se manda a los demás en multijugador)
        c2.save();
        c2.imageSmoothingEnabled = false;
        c2.translate(Math.round(sx), Math.round(sy));
        if (S.sleep) { c2.translate(ph / 2, -pw / 2 + tileSize * .12); c2.rotate(-Math.PI / 2); }   // 🛏 acostado (la cabeza hacia la cabecera)
        else if (S.swimming) swimPose(c2, S.p && S.p.xScale < 0, ph);                // 🏊 nadando: acostado boca abajo, la cabeza hacia donde va
        else if (S.p && S.p.xScale < 0) c2.scale(-1, 1);
        if (S.p && S.p.hurt > 0) c2.globalAlpha = 0.85;
        const sk = skinSheet(S.skin), sheet = sk || frank;
        const nf = Math.max(1, Math.floor((sheet.naturalWidth || sheet.width) / 16)), fi = fr.f < nf ? fr.f : 0;
        c2.drawImage(frameOf(sheet, fi), 0, 0, 16, 22, -pw / 2, -ph, pw, ph);   // (el cuadro ya recortado: sin la rayita de la fila de abajo)
        c2.globalAlpha = 1;
        try {
            const pArmor = window.mbwPlayerArmorMob && window.mbwPlayerArmorMob();
            if (pArmor && typeof drawMobArmorOverlay === 'function') drawMobArmorOverlay(c2, pArmor, -pw / 2, -ph, pw, ph, fi === 8 ? 'all' : BOB[fi] ? 1 : 0);   // (saltando: toda la armadura 1 pixel arriba)
        } catch (e) { /* nada */ }
        if (!S.sleep && !effLv('invisibility')) { try { drawHeld(c2, selType(), fr.f, pw, ph); } catch (e) { /* nada */ } }
        c2.restore();
        if (S.swing > 0) S.swing--;
        return true;
    }

    // dibujar encima: se envuelve drawPlayer (el editor lo llama en cada cuadro, después de los mobs)
    function wrapDraw() {
        if (typeof window.drawPlayer !== 'function' || window.drawPlayer.__play) return;
        const o = window.drawPlayer;
        const nw = function () {
            if (S.playing) {
                if (S.mp && window.mbwMpPlay) { try { window.mbwMpPlay.draw(); } catch (e) { /* nada */ } }   // 🎮 los otros jugadores (debajo del mío)
                try { drawNpcs(window.ctx || ctx); } catch (e) { /* nada */ }   // 🤖 los NPCs, como jugadores
                try { drawGolems(window.ctx || ctx); } catch (e) { /* nada */ }   // 🛡 los gólems de hierro (animados, el doble de grandes)
                if (!drawFrank()) o.apply(this, arguments);
                drawExtras();
                return;
            }
            return o.apply(this, arguments);
        };
        nw.__play = true;
        window.drawPlayer = nw;
    }

    // ------------------------------------------------------------------ botón ▶ Play
    function syncButton() {
        const b = document.getElementById('btn-play-mode');
        if (!b) return;
        b.classList.toggle('playing', S.playing);
        const sp = b.querySelector('span');
        if (sp) sp.textContent = S.playing ? tr('play_stop', 'Stop') : tr('play_btn', 'Play');
        b.title = S.playing ? tr('play_menu_tip', 'Menu (Esc)') : tr('play_btn_tip2', 'Play this world. Esc or ⚙ opens the menu; "Save and Quit" keeps what happened.');
        const ic = b.querySelector('.pb-ic');
        if (ic) ic.textContent = S.playing ? '■' : '▶';
    }
    // ▶ el botón Play flota sobre el mapa, arriba a la derecha (más grande); jugando se esconde (arriba sale el ⚙ del menú)
    // 🧪 al pasar el mouse por Play sale "Test": jugar SIN guardar nada (al salir, el mundo queda como estaba)
    function floatButton() {
        const b = document.getElementById('btn-play-mode'), ws = document.getElementById('workspace');
        if (!b || !ws || (b.parentNode && b.parentNode.classList && b.parentNode.classList.contains('play-float-wrap'))) return;
        const wrap = document.createElement('div'); wrap.className = 'play-float-wrap';
        b.classList.add('play-float');
        const t = document.createElement('button'); t.type = 'button'; t.id = 'btn-play-test'; t.className = 'btn-play-mode play-float btn-play-test';
        const ic = document.createElement('b'); ic.className = 'pb-ic'; ic.textContent = '🧪';
        const sp = document.createElement('span'); sp.setAttribute('data-i18n', 'play_test_btn'); sp.textContent = tr('play_test_btn', 'Test');
        t.appendChild(ic); t.appendChild(document.createTextNode(' ')); t.appendChild(sp);
        t.title = tr('play_test_tip', 'Test: play without saving anything. When you leave, the world stays as it was.');
        t.addEventListener('click', function (e) { e.stopPropagation(); startPlay({ test: true }); });
        wrap.appendChild(b); wrap.appendChild(t);
        ws.appendChild(wrap);
    }
    window.mbwStartTest = function () { startPlay({ test: true }); };
    function init() {
        window.mbwPlay.flash = flashMsg;
        floatButton();
        // 🎮 Etapa 2 (scripts/mp-play.js)
        window.mbwPlay.net = {
            // 🔒 otro jugador protegió / desprotegió algo, o (al entrar tarde) la lista entera
            lock: function (d) { if (!d) return; const x = Math.floor(Number(d.x)), y = Math.floor(Number(d.y)); if (!isFinite(x) || !isFinite(y)) return; lockSet(x, y, d.v || null, Number(d.s) || 1, false); },
            locks: function (tb) { if (tb && typeof tb === 'object') { W().mbweLocks = JSON.parse(JSON.stringify(tb)); lockUiRefresh(); } },
            lockTable: function () { return (W() && W().mbweLocks) || {}; },
            // 🛡 (mod My Zone) otro jugador puso / quitó una zona, o (al entrar tarde) la lista entera
            zone: function (d) { if (!d) return; const x = Math.floor(Number(d.x)), y = Math.floor(Number(d.y)); if (!isFinite(x) || !isFinite(y)) return; zoneSet(zoneKey(x, y, Number(d.s) || 1), d.v || null, false); hud.dirty = true; },
            zones: function (tb) { if (tb && typeof tb === 'object') { W().mbweZones = JSON.parse(JSON.stringify(tb)); hud.dirty = true; } },
            zoneTable: function () { return (W() && W().mbweZones) || {}; },
            // 🧩 el anfitrión instaló / quitó mods
            mods: function (m) { if (!W()) return; W().mbweMods = cleanMods(m); modsChanged(); },
            // 👑 el anfitrión (o Crystal) usó un comando sobre mí
            cmd: function (d) {
                const M = window.mbwMpPlay;
                if (!S.playing || !d || !M || d.peerId === (M.myId && M.myId())) return false;
                const ok = (d.peerId && (d.peerId === M.leaderPeer || (M.roomHostPeer && d.peerId === M.roomHostPeer()))) || isAdminUid(d.uid);
                if (!ok) return false;
                const c = String(d.c || '').slice(0, 200);
                if (!/^\/(tp|heal|kill|give|clear|gamemode)(\s|$)/.test(c)) return false;
                const s = Number(d.s) || 0;
                if (d.dn && /^\/tp /.test(c)) { tpToPlayerSoon(String(d.dn).slice(0, 40), c, s); return true; }   // ⏱ con otro jugador: en 3 segundos
                if (s && s !== (mbwom.currentScene || 1) && !changeDim(s, 'cmd')) return false;
                say('[INFO] 👑 ' + tr('play_cmd_by', '{name} used {cmd} on you.').replace('{name}', String(d.autor || 'Host')).replace('{cmd}', c.split(' ')[0]));
                runCommand(c, { forced: true }); hud.dirty = true;
                return true;
            },
            hurtMe: function (amount, cause, nm) { if (!S.playing) return; if (nm) S.hitBy = { m: 'spawnskin', t: Date.now(), nm: String(nm).slice(0, 40) }; if (cause === 'wskull') { cause = 'explosion'; if (W().gamemode != 1 && W().gamemode != 3) addEffect('wither', 10, 2); } ouch(1, Number(amount) || 0, String(cause || 'attack')); },
            hitMob: function (id, dmg, kx, ky, by, loot) {
                const m = mbwom.mobs[id]; if (!S.playing || !m || m.dead > 0) return;
                hurtMob(id, Math.max(0, Number(dmg) || 0), 'attack', by);
                if (isGolem(m)) return;                                      // 🛡
                m.speedX = (Number(m.speedX) || 0) + (Number(kx) || 0);
                const cb = cbounds(m);
                if (ky && collision(m.x + .7 * cb.left, m.y + 1, .7 * cb.width, 0, 4, false)) { m.speedY = (Number(m.speedY) || 0) + Number(ky); m.y -= 1 / 3; }
            },
            boom: function (x, y, c, by) { if (S.playing) netBoom(Number(x), Number(y), Number(c), by); },
            loot: function (list) {
                if (!S.playing || !Array.isArray(list)) return;
                list.forEach(function (e) { if (e[0] === 'd') addDrop(e[1], e[2], e[3], e[4], e[5], e[6]); else if (e[0] === 'x') dropXP(e[1], e[2], e[3], 0, true); });
            },
            newMob: function (m) { if (!S.playing || !m || !m.type || !D.mobs[m.type]) return null; const id = spawnMob(String(m.type), Number(m.x) || 0, Number(m.y) || 0); Object.keys(m).forEach(function (k) { if (k !== 'type') mbwom.mobs[id][k] = m[k]; }); return id; },
            setArrows: function (list) {
                list = list || [];
                S.arrows = list.filter(function (r) { return !r[4]; }).map(function (r) { return { x: r[0], y: r[1], vx: r[2], vy: r[3], age: 0, ghost: true }; });
                S.fballs = list.filter(function (r) { return r[4]; }).map(function (r) { return { x: r[0], y: r[1], vx: r[2], vy: r[3], big: r[4] === 1, wk: r[4] === 3 ? 1 : r[4] === 4 ? 2 : 0, age: 0, ghost: true }; });   // (💀 3/4: calaveras del Wither)   // 🔥 (las bolas de fuego del anfitrión)
            },
            arrows: function () { return S.arrows.concat(S.fballs.filter(function (f) { return !f.ghost; }).map(function (f) { return { x: f.x, y: f.y, vx: f.vx, vy: f.vy, fb: f.wk ? 2 + f.wk : f.big ? 1 : 2 }; })); },                  // (lo que tira el Player va aparte: juego_tiro)
            shot: function (d) { ghostShot(d); },
            forget: function (id) { S.tmp.delete(id); },
            heldId: function () { return selType(); },
            gm: function () { return W().gamemode; },
            say: function (t) { say(String(t)); chat.dirty = true; },
            flash: flashMsg,
            // objetos en el suelo
            dropIn: function (o) {
                if (!S.playing || !o || !o.nid || dropIdx(o.nid) >= 0) return;
                const d = { nid: String(o.nid), id: String(o.id), n: o.n | 0, dmg: o.dmg || 0, ex: o.ex || {}, x: Number(o.x), y: Number(o.y), vx: Number(o.vx) || 0, vy: Number(o.vy) || 0, age: o.age | 0, born: Number(o.born) || Date.now() };
                const sc = Number(o.s) || 0;
                // (un objeto que cayó en otra dimensión se guarda para cuando vaya allá)
                if (sc && sc !== (mbwom.currentScene || 1)) { S.dimStash = S.dimStash || {}; const b = S.dimStash[sc] = S.dimStash[sc] || {}; b.drops = b.drops || []; if (!b.drops.some(function (q) { return q.nid === d.nid; })) b.drops.push(d); return; }
                S.drops.push(d);
            },
            dropsPack: function () {
                const out = S.drops.filter(function (d) { return d.nid; }).map(function (d) { return packDrop(d); });
                Object.keys(S.dimStash || {}).forEach(function (k) { ((S.dimStash[k] || {}).drops || []).forEach(function (d) { if (d.nid) out.push(packDrop(d, Number(k))); }); });
                return out;
            },
            // (anfitrión) un invitado quiere recogerlo: se lo lleva si todavía está
            dropGrant: function (nid, peerId) {
                if (!peerId) return;
                let d = null; const i = dropIdx(nid);
                if (i >= 0) { d = S.drops[i]; S.drops.splice(i, 1); }
                else Object.keys(S.dimStash || {}).forEach(function (k) { const b = S.dimStash[k]; if (d || !b || !b.drops) return; const j = b.drops.findIndex(function (q) { return q.nid === nid; }); if (j >= 0) { d = b.drops[j]; b.drops.splice(j, 1); } });   // (en otra dimensión)
                if (!d) return;
                mpSend({ tipo: 'juego_tomado', nid: nid, n: 0, a: peerId, item: [d.id, d.n, d.dmg, d.ex] });
            },
            dropTaken: function (m) {
                if (!S.playing) return;
                Object.keys(S.dimStash || {}).forEach(function (k) { const b = S.dimStash[k]; if (b && b.drops) { const j = b.drops.findIndex(function (q) { return q.nid === m.nid; }); if (j >= 0) { if (m.n > 0) b.drops[j].n = m.n | 0; else b.drops.splice(j, 1); } } });
                const i = dropIdx(m.nid);
                if (i >= 0) { if (m.n > 0) { S.drops[i].n = m.n | 0; S.drops[i].pend = 0; } else S.drops.splice(i, 1); }
                // a mí me tocó: a mi inventario (si no cabe todo, lo que sobra se vuelve a tirar)
                if (m.a && window.mbwMpPlay && m.a === window.mbwMpPlay.myId() && Array.isArray(m.item)) {
                    const it = m.item, left = addToInventory(String(it[0]), it[1] | 0, it[2] || 0, it[3] || {});
                    if (left < (it[1] | 0)) pickSnd();
                    if (left > 0) { const w = W(); addDrop(String(it[0]), w.worldX, w.worldY - .5, left, it[2] || 0, it[3] || {}); }
                    hud.dirty = true;
                }
            },
            // 💾 (invitado) mis datos guardados en el mundo del anfitrión; la primera vez: aparezco en el /home o el spawn
            unstuck: function () {                                      // ✏ (editar en vivo) si me pusieron un bloque encima: subo hasta quedar libre
                const w = W(); if (!S.playing || w.gamemode == 3) return false;
                const x = Math.floor(w.worldX); let y = Math.floor(-w.worldY + .1), n = 0;
                if (!solidAt(x, y) && !solidAt(x, y + 1)) return false;
                while (n++ < 128 && (solidAt(x, y) || solidAt(x, y + 1))) y++;
                w.worldY = -y; w.ySpeed = 0; if (S.p) { S.p.suffocate = 0; S.p.falling = false; }
                camSnap(); hud.dirty = true; return true;
            },
            guestBlank: function () {                                   // 🔒 (mp-play.js) invitado recién entrado, antes de que lleguen sus datos
                const w = W(); if (!S.playing) return;
                w.gamemode = 0; w.fly = false; document.body.classList.add('play-survival');
                w.inventoryList = []; for (let i = 0; i < 45; i++) w.inventoryList.push(empty());
                w.armors = []; for (let i = 0; i < 4; i++) w.armors.push(['air', 0, {}]);
                closeModals(); hud.dirty = true;
            },
            loadMine: function (data, spawn, gm0) {
                const w = W(); if (!S.playing) return;
                dnReset();                                              // (💥 que el cambio de vida al cargar no salga como golpe)
                // 🧍 la PRIMERA vez que entro (no hay nada guardado mío): un jugador NUEVO — nada del anfitrión (su inventario,
                //    armadura, vida, experiencia, modo de juego, efectos...) se queda conmigo. El modo de juego es el que el servidor
                //    da a los nuevos (Pausa > Servidor; si no dice nada: supervivencia).
                const g0 = isFinite(Number(gm0)) ? Number(gm0) | 0 : (isFinite(Number(w.mbweNewGm)) ? Number(w.mbweNewGm) | 0 : 0);
                const setGm = function (g) { w.gamemode = g; w.fly = g === 3; document.body.classList.toggle('play-survival', g != 1); };
                if (!(data && typeof data === 'object')) {
                    w.inventoryList = []; for (let i = 0; i < 45; i++) w.inventoryList.push(empty());
                    w.armors = []; for (let i = 0; i < 4; i++) w.armors.push(['air', 0, {}]);
                    w.health = 20; w.food = 1000; w.mbweThirst = 1000; w.experience = 0; w.selectedInventoryItem = 0; w.dead = 0;   // (🍗 hambre llena: va de 0 a 1000)
                    setGm(g0);
                    w.effects = {};                                         // (sin las pociones del anfitrión)
                } else if (data.gm == null || data.gm === '' || !isFinite(Number(data.gm))) setGm(g0);   // (datos viejos sin modo: el de los nuevos)
                if (data && typeof data === 'object') {
                    if (isFinite(Number(data.x)) && isFinite(Number(data.y)) && (data.s == null || Number(data.s) === (mbwom.currentScene || 1))) { w.worldX = Number(data.x); w.worldY = Number(data.y); }
                    if (Array.isArray(data.inv)) w.inventoryList = JSON.parse(JSON.stringify(data.inv));
                    if (Array.isArray(data.armors)) w.armors = JSON.parse(JSON.stringify(data.armors));
                    if (isFinite(Number(data.health)) && Number(data.health) > 0) w.health = Number(data.health);
                    if (isFinite(Number(data.food))) w.food = Number(data.food);
                    w.mbweThirst = isFinite(Number(data.th)) ? Number(data.th) : 1000;   // (🥤 la sed de cada quien)
                    if (isFinite(Number(data.xp))) w.experience = Number(data.xp);
                    if (isFinite(Number(data.sel))) w.selectedInventoryItem = Number(data.sel) | 0;
                    if (data.gm != null && data.gm !== '' && isFinite(Number(data.gm))) {   // (su modo de juego: cada quien el suyo)
                        const g = Number(data.gm) | 0; w.gamemode = g; if (g === 3) w.fly = true; else if (g !== 1) w.fly = false;
                        document.body.classList.toggle('play-survival', g != 1);
                    }
                } else if (spawn && isFinite(Number(spawn.x)) && isFinite(Number(spawn.y))) { w.worldX = Number(spawn.x); w.worldY = Number(spawn.y); }
                w.xSpeed = 0; w.ySpeed = 0; inv(); hud.dirty = true; camSnap();
                try { if (typeof window.playerInvRefresh === 'function') window.playerInvRefresh(); } catch (e) { /* nada */ }
            },
            // otro jugador me pegó
            pvp: function (dmg, kx, name) {
                const w = W(); if (!S.playing || w.dead > 0 || w.gamemode == 1 || w.gamemode == 3) return;
                S.pvpGot = S.pvpGot || {}; const nk = String(name || 'Player');      // (también aquí: no más de 1 golpe cada 1.5 s del mismo jugador)
                if (Date.now() - (S.pvpGot[nk] || 0) < PVP_COOLDOWN - 150) return;
                S.pvpGot[nk] = Date.now();
                S.lastPvp = { name: String(name || 'Player'), t: Date.now() };
                ouch(1, Math.max(0, Number(dmg) || 0), 'attack');
                w.xSpeed = (Number(w.xSpeed) || 0) - (Number(kx) || 0);      // (en el juego, xSpeed positivo mueve al Player a la IZQUIERDA)
                if (!S.p.falling) { w.ySpeed = Math.max(Number(w.ySpeed) || 0, migSpeed(5)); w.worldY -= 1 / 30; }
            }
        };
        wrapSaves(); wrapDraw(); wrapNet();
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('keyup', onKeyUp, true);
        ['pointerdown', 'pointerup', 'pointercancel', 'pointermove'].forEach(function (n) { window.addEventListener(n, onPointer, true); });
        ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend'].forEach(function (n) { window.addEventListener(n, swallow, { capture: true, passive: false }); });
        window.addEventListener('mousemove', function (e) { if (S.playing && onCanvas(e)) e.stopImmediatePropagation(); }, true);
        window.addEventListener('wheel', onWheel, { capture: true, passive: false });
        window.addEventListener('blur', onBlur);
        window.addEventListener('beforeunload', function () { if (S.playing) { try { restoreSnapshot(); } catch (e) { /* nada */ } } });
        window.addEventListener('mbw-lang-changed', function () { syncButton(); hud.texts(); });
        syncButton();
        setTimeout(function () { wrapSaves(); wrapDraw(); wrapNet(); }, 1500);
        ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (n) { document.addEventListener(n, function () {
            // Esc en pantalla completa: el navegador sale de pantalla completa (y no avisa la tecla): se deja de jugar también
            if (S.playing && S.enteredFs && !(document.fullscreenElement || document.webkitFullscreenElement)) { S.enteredFs = false; openPause(); }   // (salir de pantalla completa: abre el menú de pausa)
            else if (S.playing) { try { window.dispatchEvent(new Event('resize')); } catch (e) { /* nada */ } }
        }); });
        window.addEventListener('resize', function () { if (S.playing && window.mbwAspect && window.mbwAspect.refit) setTimeout(function () { window.mbwAspect.refit(); camSnap(); }, 0); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
