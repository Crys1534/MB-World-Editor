// =====================================================================
// 🛒 Shop (intercambios entre jugadores)
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        S, W, addDrop, addToInventory, closeModals, empty, flashMsg, hud, inv, invCount, invRedraw, invTakeId, isEmpty, itemDisplayName, lockMeUid, modBoss,
        modOn, mpFollow, mpSend, myNameNet, snd, tr, vIcon
    } = K;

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

    K.def({
        shopBuy: shopBuy, shopCancel: shopCancel, shopClose: shopClose, shopCollect: shopCollect, shopOpen: shopOpen, shopSell: shopSell, shopTable: shopTable
    });
})();
