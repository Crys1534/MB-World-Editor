// =====================================================================
// 🧑‍🌾 Villagers (aldeanos)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        D, FPS, S, W, addDrop, addPart, addToInventory, blockSnd, closeModals, empty, fg, flashMsg, growParts, hearts, hud, iconFor, inv, invRedraw, isEmpty,
        isPl, itemDisplayName, lockMeUid, maxHealth, modOn, mpFollow, mpSend, npcOn, npcZoned, plPos, selIndex, setBlock, setCrop, snd, sndAt, spawnMob, tmpOf,
        tr
    } = K;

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
    const villOn = () => modOn('villagers') || modOn('mcmobs');   // (🐈 el mod MC Mobs también trae todo lo de los aldeanos)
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

    K.def({
        VNOFOOD: VNOFOOD, VPROF: VPROF, VSKIN: VSKIN, VSKIN_BABY: VSKIN_BABY, VWEAK_MS: VWEAK_MS, invCount: invCount, invTakeId: invTakeId, isVill: isVill,
        isZVill: isZVill, tickVillagers: tickVillagers, vBreedTick: vBreedTick, vIcon: vIcon, vName: vName, vNet: vNet, vNew: vNew, vThink: vThink,
        vTrade: vTrade, vWinClose: vWinClose, vWinOpen: vWinOpen, villMobHook: villMobHook, villOn: villOn, zvCureStart: zvCureStart, zvMake: zvMake
    });
})();

// ====================================================================================================
// ▼▼▼ 🛡 IRON GOLEM (antes: mods/Villagers/Iron Golem.js)
// ====================================================================================================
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
