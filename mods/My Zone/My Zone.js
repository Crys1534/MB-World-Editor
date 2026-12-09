// =====================================================================
// 🛡 My Zone
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
// Lo de otros mods que no es función (tablas, números) se lee como MI.nombre.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const MI = K.MI;
    const {
        FPS, REACH, S, W, addDrop, addToInventory, blockDist, closeModals, flashMsg, hud, iconFor, invRedraw, isAdminMe, isAdminUid, isEmpty, lockMeUid, modOn,
        mouseWorld, mpSend, myNameNet, reduceSelected, roomHost, selItem, snd, toScreen, tr
    } = K;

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

    K.def({
        drawZones: drawZones, heldZone: heldZone, placeZone: placeZone, removeZoneAt: removeZoneAt, zoneBlocks: zoneBlocks, zoneDeny: zoneDeny,
        zoneItemSize: zoneItemSize, zoneKey: zoneKey, zoneSet: zoneSet, zoneShopClose: zoneShopClose, zoneShopOpen: zoneShopOpen, zoneTable: zoneTable,
        zonesHere: zonesHere
    });
})();
