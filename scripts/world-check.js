// 🩺 REVISAR Y PONER AL DÍA LOS MUNDOS, junto en un solo archivo:
//   🩺 revisar y reparar con las reglas del juego · 🕰 poner al día los mundos de versiones viejas

// ====================================================================================================
// ▼▼▼ (antes: scripts/world-validator.js)
// ====================================================================================================
// ==========================================================
// 🩺 REVISAR Y REPARAR MUNDOS con las reglas del juego original (scripts/game-data.js)
//  · mbwCheckWorld(world, { repair: true/false, safeOnly: true/false }) -> { issues: [...], fixed: n }
//  · Al GUARDAR se reparan solas las cosas seguras (no cambian cómo se ve el mundo):
//      versión del mundo, bloques guardados con nombre de variante ("dt_1"), nombres viejos del editor,
//      datos sueltos de bloques que ya no existen, cofres / inventario incompletos, reglas mal escritas...
//  · Lo que sí cambiaría algo (bloques, objetos o mobs que el juego no conoce) solo se avisa en la ventana
//    "Revisar mundo" (World Info), y ahí se puede reparar con un botón.
// ==========================================================
(function () {
    'use strict';
    const G = () => window.MB_GAME;
    function t(k, fb) { try { const v = (typeof window.t === 'function') ? window.t(k) : null; return (v && v !== k) ? v : fb; } catch (e) { return fb; } }

    // nombres que usaba el editor y que el juego llama de otra forma
    const ALIAS = { frodcarrot: 'coas', bsed: 'bseed', Scepter: 'scepter' };
    // firstTimes: el juego guarda "true" (casi siempre en agua / lava / ácido, que todavía se van a mover) y "false".
    //   "false" es lo mismo que no tener nada (hay miles de bloques iguales con false y sin dato), así que los false se quitan:
    //   en mundos grandes eran ¼ del archivo. Los "true" NO se tocan.
    const BLOCK_DATA = ['states', 'chests', 'toSmelt', 'water', 'wheat', 'toBrew', 'signs', 'hasSignal', 'toGrow'];
    const CROPS = ['wseed', 'pseed', 'seed', 'carrot', 'potato', 'nw', 'bseed'];
    const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
    const SAFE = { ver: 1, sceneNum: 1, variantId: 1, alias: 1, nullData: 1, orphan: 1, ftFalse: 1, dmgFloat: 1, orbsType: 1, chestPad: 1, chestBadSlot: 1, invPad: 1, stack: 1, rules: 1, crop: 1, achieve: 1, signType: 1, numbers: 1 };

    function known(id) { return typeof id === 'string' && G().has(id); }
    // "dt_1" -> { base: 'dt', v: 1 }
    function splitVariant(id) {
        if (typeof id !== 'string') return null;
        const i = id.indexOf('_'); if (i <= 0) return null;
        const base = id.slice(0, i), rest = id.slice(i + 1);
        if (!known(base) || rest === '') return null;
        return { base: base, v: /^\d+$/.test(rest) ? parseInt(rest, 10) : rest };
    }
    function emptyItem() { return ['air', 0, 0, {}]; }
    function isEmptyItem(it) { return it == null || !Array.isArray(it) || it[0] == null || it[0] === '' || it[0] === 'air' || it[0] === 'na' || !(Number(it[1]) > 0); }

    function check(world, opts) {
        opts = opts || {};
        const repair = !!opts.repair, safeOnly = !!opts.safeOnly;
        const issues = {};
        let fixed = 0;
        function add(code, sev, sample, canFix) {
            const it = issues[code] || (issues[code] = { code: code, sev: sev, count: 0, samples: [], fixable: !!canFix });
            it.count++;
            if (it.samples.length < 6 && sample !== undefined) it.samples.push(sample);
            const doFix = repair && canFix && (!safeOnly || SAFE[code]);
            if (doFix) { fixed++; it.fixed = (it.fixed || 0) + 1; }
            return doFix;
        }
        if (!world || typeof world !== 'object') return { issues: [], fixed: 0 };
        const g = G();
        if (!g) return { issues: [], fixed: 0 };

        // ---- versión del mundo: sin ella el juego cree que es un mundo MUY viejo y lo "actualiza" (y lo puede romper)
        if (typeof world.worldVer !== 'string' || !world.worldVer) { if (add('ver', 'error', String(world.worldVer), true)) world.worldVer = g.version; }
        if ([1, 2, 3].indexOf(Number(world.sceneNum)) < 0 && world.sceneNum !== undefined) { if (add('sceneNum', 'warn', String(world.sceneNum), true)) world.sceneNum = 1; }
        ['worldX', 'worldY', 'health', 'food', 'experience'].forEach(function (k) {
            if (world[k] !== undefined && world[k] !== null && !isFinite(Number(world[k]))) { if (add('numbers', 'warn', k + ' = ' + world[k], true)) world[k] = 0; }
            else if (typeof world[k] === 'string' && world[k] !== '' && isFinite(Number(world[k]))) { if (add('numbers', 'info', k, true)) world[k] = Number(world[k]); }
        });

        // ---- bloques de cada dimensión
        for (let s = 1; s <= 3; s++) {
            const scene = world['scene' + s];
            if (!Array.isArray(scene)) continue;
            const states = isObj(world['states' + s]) ? world['states' + s] : (world['states' + s] = {});
            // (opts.skipBlocks: al guardar seguido sin haber cambiado ningún bloque, no hace falta revisar los miles de bloques otra vez)
            if (!opts.skipBlocks) for (let x = 0; x < scene.length; x++) {
                const col = scene[x];
                if (!Array.isArray(col)) { if (col != null && add('badColumn', 'error', 'x=' + x, true)) scene[x] = []; continue; }
                for (let y = 0; y < col.length; y++) {
                    const id = col[y];
                    if (id == null || id === '' || id === 'air' || id === 0 || id === '0') continue;
                    if (typeof id === 'string' && known(id)) continue;
                    const key = 'blockX' + x + 'Y' + y;
                    if (typeof id === 'string' && ALIAS[id]) { if (add('alias', 'warn', id + ' → ' + ALIAS[id], true)) col[y] = ALIAS[id]; continue; }
                    const sv = splitVariant(id);
                    if (sv) {
                        if (add('variantId', 'error', id + ' (' + x + ', ' + y + ')', true)) {
                            col[y] = sv.base;
                            if (states[key] === undefined || states[key] === null || states[key] === '') states[key] = sv.v;
                        }
                        continue;
                    }
                    if (add('unknownBlock', 'error', String(id) + ' (' + x + ', ' + y + ')', true)) col[y] = null;
                }
            }
            // datos sueltos: datos de un bloque que ya no está (pasaba al borrar con el editor)
            BLOCK_DATA.forEach(function (k) {
                const d = world[k + s];
                if (!isObj(d)) return;
                for (const key in d) {
                    if (d[key] === null) { if (add('nullData', 'info', k + ' ' + key, true)) delete d[key]; continue; }
                    const m = /^blockX(\d+)Y(\d+)(?:_[23])?$/.exec(key);
                    if (!m) continue;
                    const bx = +m[1], by = +m[2];
                    const here = scene[bx] && scene[bx][by];
                    if (here == null || here === '' || here === 'air') { if (add('orphan', 'info', k + ' ' + key, true)) delete d[key]; }
                }
            });
            // 🧹 marcas de "primera vez" en false (= lo mismo que no tenerlas)
            const ft = world['firstTimes' + s];
            if (isObj(ft)) {
                const off = Object.keys(ft).filter(function (key) { return ft[key] === false || ft[key] === null; });
                if (off.length) {
                    const doFix = add('ftFalse', 'info', off.length + ' (dim ' + s + ')', true);
                    issues.ftFalse.count += off.length - 1;
                    if (doFix) off.forEach(function (key) { delete ft[key]; });
                }
            }
            // cofres: 27 casillas, objetos que existan
            const chests = world['chests' + s];
            if (isObj(chests)) for (const key in chests) checkContainer(chests, key, g.chestSlots, 'chest ' + key);
            // letreros: texto
            const signs = world['signs' + s];
            if (isObj(signs)) for (const key in signs) if (signs[key] != null && typeof signs[key] !== 'string') { if (add('signType', 'warn', key, true)) signs[key] = String(signs[key]); }
            // cultivos: crecimiento 1 a 7
            const wheat = world['wheat' + s];
            if (isObj(wheat)) for (const key in wheat) {
                const m = /^blockX(\d+)Y(\d+)$/.exec(key); if (!m) continue;
                const type = scene[+m[1]] && scene[+m[1]][+m[2]];
                if (CROPS.indexOf(type) < 0) continue;
                const v = Number(wheat[key]);
                if (!(v >= 1 && v <= 7) || v !== Math.floor(v)) { if (add('crop', 'warn', key + ' = ' + wheat[key], true)) wheat[key] = Math.max(1, Math.min(7, Math.round(v) || 1)); }
            }
            // mobs que el juego no conoce
            const mobs = world['mobs' + s];
            if (isObj(mobs)) for (const key in mobs) {
                const mob = mobs[key];
                if (!isObj(mob)) { if (add('badMob', 'error', key, true)) delete mobs[key]; continue; }
                const type = mob.type;
                if (typeof type === 'string' && type.indexOf('custom_') === 0) continue;
                if (!g.mobs[type]) { if (add('unknownMob', 'warn', key + ': ' + type, true)) delete mobs[key]; continue; }
                if (!isFinite(Number(mob.x)) || !isFinite(Number(mob.y))) { if (add('numbers', 'warn', key + ' x/y', true)) { mob.x = Number(mob.x) || 0; mob.y = Number(mob.y) || 0; } }
            }
        }
        if (isObj(world.enderChests)) for (const key in world.enderChests) checkContainer(world.enderChests, key, g.chestSlots, 'ender chest ' + key);

        // ---- inventario del jugador (45) y armadura (4)
        if (Array.isArray(world.inventoryList)) {
            const inv = world.inventoryList;
            if (inv.length < g.inventorySlots) { if (add('invPad', 'warn', inv.length + ' / ' + g.inventorySlots, true)) while (inv.length < g.inventorySlots) inv.push(emptyItem()); }
            for (let i = 0; i < inv.length; i++) checkItem(inv, i, 'inventory #' + (i + 1));
        }
        if (Array.isArray(world.armors)) {
            const ar = world.armors;
            if (ar.length < g.armorSlots) { if (add('invPad', 'warn', 'armor ' + ar.length + ' / 4', true)) while (ar.length < g.armorSlots) ar.push(['air', 0, {}]); }
            for (let i = 0; i < ar.length; i++) {
                const it = ar[i];
                if (!Array.isArray(it) || isEmptyItem(it)) continue;
                if (!known(it[0]) && !ALIAS[it[0]]) { if (add('unknownItem', 'warn', 'armor: ' + it[0], true)) ar[i] = ['air', 0, {}]; }
                else if (ALIAS[it[0]]) { if (add('alias', 'warn', it[0] + ' → ' + ALIAS[it[0]], true)) it[0] = ALIAS[it[0]]; }
                if (typeof it[1] === 'number' && it[1] !== Math.floor(it[1])) { if (add('dmgFloat', 'warn', 'armor: ' + it[0] + ' ' + it[1], true)) it[1] = Math.round(it[1]); }
            }
        }
        // ---- bolitas de experiencia: el juego las guarda como { }, no como lista
        [1, 2, 3].forEach(function (s) { if (Array.isArray(world['xpOrbs' + s])) { if (add('orbsType', 'warn', 'xpOrbs' + s, true)) world['xpOrbs' + s] = {}; } });

        // ---- reglas del juego: verdadero / falso
        if (world.gameRules !== undefined && world.gameRules !== null && !isObj(world.gameRules)) { if (add('rules', 'error', typeof world.gameRules, true)) world.gameRules = {}; }
        if (isObj(world.gameRules)) for (const k in world.gameRules) {
            const v = world.gameRules[k];
            if (typeof v === 'boolean') continue;
            const b = (v === 1 || v === '1' || String(v).toLowerCase() === 'true');
            if (add('rules', 'warn', k + ' = ' + v, true)) world.gameRules[k] = b;
        }
        // ---- logros: lista de 1 / vacío, máximo 46
        if (world.achieve !== undefined && world.achieve !== null) {
            if (!Array.isArray(world.achieve)) { if (typeof world.achieve !== 'number' && add('achieve', 'warn', typeof world.achieve, true)) world.achieve = []; }
            else if (world.achieve.length > g.achievements) { if (add('achieve', 'info', world.achieve.length + ' / ' + g.achievements, true)) world.achieve.length = g.achievements; }
        }

        function checkContainer(map, key, size, label) {
            const c = map[key];
            if (c === null || c === undefined) return;                     // (ya se quitó arriba si era un dato vacío)
            if (!Array.isArray(c)) { if (add('chestBadSlot', 'error', label, true)) map[key] = Array.from({ length: size }, emptyItem); return; }
            if (c.length < size) { if (add('chestPad', 'warn', label + ' (' + c.length + ' / ' + size + ')', true)) while (c.length < size) c.push(emptyItem()); }
            for (let i = 0; i < c.length; i++) checkItem(c, i, label + ' #' + (i + 1));
        }
        function checkItem(arr, i, label) {
            const it = arr[i];
            if (!it) return;                 // null, 0, "": el juego también deja casillas vacías así
            if (!Array.isArray(it)) { if (add('chestBadSlot', 'error', label, true)) arr[i] = emptyItem(); return; }
            if (isEmptyItem(it)) return;
            let id = it[0];
            if (ALIAS[id]) { if (add('alias', 'warn', id + ' → ' + ALIAS[id], true)) { it[0] = ALIAS[id]; id = it[0]; } }
            if (!known(id)) { if (add('unknownItem', 'warn', label + ': ' + id, true)) arr[i] = emptyItem(); return; }
            const n = Number(it[1]);
            const max = g.flag(id, 'unstackable') ? 1 : g.maxStack;
            if (n > max || n !== Math.floor(n)) { if (add('stack', 'warn', label + ': ' + id + ' × ' + it[1], true)) it[1] = Math.max(1, Math.min(max, Math.floor(n) || 1)); }
            if (typeof it[2] === 'number' && it[2] !== Math.floor(it[2])) { if (add('dmgFloat', 'warn', label + ': ' + id + ' ' + it[2], true)) it[2] = Math.round(it[2]); }   // (desgaste con decimales)
        }

        const order = { error: 0, warn: 1, info: 2 };
        const list = Object.keys(issues).map(k => issues[k]).sort((a, b) => order[a.sev] - order[b.sev] || b.count - a.count);
        return { issues: list, fixed: fixed };
    }
    window.mbwCheckWorld = check;
    window.mbwWorldAliases = ALIAS;

    // ---------- ventana "Revisar mundo" ----------
    const TEXT = {
        ver: ['val_ver', 'The world has no version: the game would think it is very old and "update" it (and could break it).'],
        sceneNum: ['val_scenenum', 'The saved dimension is not valid.'],
        variantId: ['val_variant', 'Blocks saved with the name of a variant (for example "dt_1"): the game does not know them.'],
        alias: ['val_alias', 'Old editor names that the game calls differently.'],
        unknownBlock: ['val_unknown_block', 'Blocks that do not exist in the game.'],
        badColumn: ['val_bad_column', 'Broken columns of blocks.'],
        orphan: ['val_orphan', 'Leftover data of blocks that are not there any more (chests, signs, variants...).'],
        nullData: ['val_null_data', 'Empty block data (it came from an old multiplayer bug).'],
        dmgFloat: ['val_dmg_float', 'Tools or armor with a broken wear number (with decimals).'],
        orbsType: ['val_orbs_type', 'Experience orbs saved in the wrong shape (a list instead of { }).'],
        ftFalse: ['val_ft_false', '"First time" marks that say "no" (they are the same as having nothing: they only make the file heavier).'],
        chestPad: ['val_chest_pad', 'Chests with fewer than 27 slots.'],
        chestBadSlot: ['val_chest_bad', 'Broken chest slots.'],
        unknownItem: ['val_unknown_item', 'Items that do not exist in the game (in chests or in the inventory).'],
        stack: ['val_stack', 'Stacks bigger than the game allows (64, or 1 for tools and armor).'],
        invPad: ['val_inv_pad', 'Incomplete player inventory.'],
        rules: ['val_rules', 'Game rules that are not true / false.'],
        achieve: ['val_achieve', 'Badly saved achievements.'],
        crop: ['val_crop', 'Crops with a growth outside 1–7.'],
        signType: ['val_sign', 'Signs whose text is not text.'],
        unknownMob: ['val_unknown_mob', 'Mobs that do not exist in the game (the game ignores them).'],
        badMob: ['val_bad_mob', 'Broken mobs.'],
        numbers: ['val_numbers', 'Numbers saved as text or not valid.']
    };
    function liveWorld() {
        if (typeof mbwom === 'undefined' || !mbwom.world) return null;
        const cur = mbwom.currentScene || 1;
        (mbwom.sceneList || []).forEach(k => { if (mbwom[k] !== undefined) mbwom.world[k + cur] = mbwom[k]; });
        return mbwom.world;
    }
    function afterRepair() {
        if (typeof mbwom !== 'undefined' && typeof mbwom.loadScene === 'function') {
            const cur = mbwom.currentScene || 1;
            mbwom.loadScene(cur); mbwom.currentScene = cur;
        }
        if (typeof initializeWorldCache === 'function') initializeWorldCache();
        try { worldDirty = true; } catch (e) { window.worldDirty = true; }
        if (typeof window.mbwMarkUnsaved === 'function') window.mbwMarkUnsaved();
    }
    function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
    window.openWorldCheck = function () {
        const w = liveWorld();
        let m = document.getElementById('mbw-check-modal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'mbw-check-modal';
            m.className = 'mbw-check-modal';
            document.body.appendChild(m);
            m.addEventListener('click', e => { if (e.target === m) m.remove(); });
        }
        if (!w) { m.innerHTML = '<div class="mcm-box"><p>' + esc(t('val_no_world', 'Open a world first.')) + '</p><button class="mcm-close">OK</button></div>'; m.querySelector('.mcm-close').onclick = () => m.remove(); return; }
        const res = check(w, { repair: false });
        let html = '<div class="mcm-box"><div class="mcm-head"><h3>🩺 ' + esc(t('val_title', 'Check world')) + '</h3><span class="mcm-x">×</span></div>';
        html += '<p class="mcm-sub">' + esc(t('val_sub', 'Checked with the rules of the original game (Mine Blocks 1.31.2).')) + '</p>';
        if (!res.issues.length) html += '<div class="mcm-ok">✅ ' + esc(t('val_all_ok', 'Everything is fine: the game can open this world without problems.')) + '</div>';
        else {
            html += '<ul class="mcm-list">';
            res.issues.forEach(function (it) {
                const tx = TEXT[it.code] || [it.code, it.code];
                html += '<li class="sev-' + it.sev + '"><b>' + (it.sev === 'error' ? '⛔' : it.sev === 'warn' ? '⚠️' : 'ℹ️') + ' ' + esc(t(tx[0], tx[1])) + '</b> <span class="mcm-n">× ' + it.count + '</span>' +
                    (it.samples.length ? '<div class="mcm-sample">' + it.samples.map(esc).join(' · ') + (it.count > it.samples.length ? ' …' : '') + '</div>' : '') + '</li>';
            });
            html += '</ul>';
        }
        html += '<div class="mcm-actions">' + (res.issues.length ? '<button class="mcm-fix">🔧 ' + esc(t('val_fix_all', 'Repair all')) + '</button>' : '') + '<button class="mcm-close">' + esc(t('val_close', 'Close')) + '</button></div></div>';
        m.innerHTML = html;
        m.querySelector('.mcm-x').onclick = () => m.remove();
        m.querySelector('.mcm-close').onclick = () => m.remove();
        const fx = m.querySelector('.mcm-fix');
        if (fx) fx.onclick = function () {
            if (typeof isMultiplayer !== 'undefined' && isMultiplayer) { alert(t('val_no_mp', 'You cannot repair the world while you are on a server.')); return; }
            const r = check(liveWorld(), { repair: true });
            afterRepair();
            m.remove();
            alert('🔧 ' + t('val_fixed_n', 'Repaired: {n}').replace('{n}', r.fixed));
        };
    };
})();

// Aviso chiquito al abrir un mundo que tiene cosas que el juego no conoce (y que no se arreglan solas)
(function () {
    'use strict';
    function t(k, fb) { try { const v = (typeof window.t === 'function') ? window.t(k) : null; return (v && v !== k) ? v : fb; } catch (e) { return fb; } }
    const LOUD = { unknownBlock: 1, unknownItem: 1, unknownMob: 1, badMob: 1, badColumn: 1, chestBadSlot: 1 };
    window.mbwWorldCheckNotice = function (chk) {
        const left = (chk && chk.issues || []).filter(i => LOUD[i.code] && !(i.fixed >= i.count));
        const old = document.getElementById('mbw-check-toast'); if (old) old.remove();
        if (!left.length) return;
        const n = left.reduce((a, i) => a + i.count, 0);
        const d = document.createElement('div');
        d.id = 'mbw-check-toast';
        d.innerHTML = '<span></span><button type="button"></button><b class="mct-x">×</b>';
        d.querySelector('span').textContent = '🩺 ' + t('val_toast', 'This world has {n} thing(s) the game does not know.').replace('{n}', n);
        d.querySelector('button').textContent = t('val_toast_btn', 'Check');
        d.querySelector('button').onclick = function () { d.remove(); if (typeof window.openWorldCheck === 'function') window.openWorldCheck(); };
        d.querySelector('.mct-x').onclick = function () { d.remove(); };
        document.body.appendChild(d);
        setTimeout(function () { if (d.parentNode) d.remove(); }, 15000);
    };
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/world-upgrade.js)
// ====================================================================================================
// ==========================================================
// 🕰 MUNDOS VIEJOS: se ponen al día como lo hace el juego (World.updateWorldVersion de Mine Blocks 1.31.2)
//
//  Los mundos de versiones anteriores guardaban las cosas distinto. Por ejemplo, hasta la 1.30.3 la posición del
//  jugador, los mobs, los objetos tirados, el spawn... se guardaban en PÍXELES (×30), así que el editor ponía la
//  cámara lejísimos del mapa y el mundo se veía vacío. El juego los convierte al abrirlos; aquí se hace lo mismo
//  (paso por paso, según la versión del mundo) antes de dibujarlo.
//
//  window.mbwUpgradeWorld(world) → { from, to, changed } (cambia el objeto del mundo directamente)
// ==========================================================
(function () {
    'use strict';
    const LATEST = '1.31.2';
    const SCENES = [0, 1, 2, 3];

    // (igual que World.versionToNumber: las 1.30.4 en adelante cuentan como "2.x")
    function vnum(v) {
        const b = String(v == null ? '' : v).split('.');
        while (b.length < 4) b.push('0');
        const p = (s) => { const n = parseInt(s, 10); return isNaN(n) ? 0 : n; };
        if (b[0] === '1' && (p(b[1]) > 30 || (p(b[1]) === 30 && p(b[2]) > 3))) b[0] = '2';
        let a = 0;
        for (let i = 0; i < b.length; i++) a += p(b[i]) * Math.pow(1000, b.length - i - 1);
        return a;
    }
    const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
    const keysOf = (o) => (o && typeof o === 'object') ? Object.keys(o) : [];
    const sp = (v) => (Number(v) || 0) / 2;                       // Game.migrateSpeed
    const item = (id, n, d, ex) => [id, n, d || 0, ex || {}];

    // ---------------------------------------------------- cambiar nombres de objetos / bloques (World.migrateItems)
    // regla: [de, a, tipo, dónde]  · tipo true = el resto del nombre es el color ("clothred" → cloth + red)
    //                               · tipo "texto" = ese color · tipo false = sin color
    //                               · dónde: "block" (solo el mapa), "item" (solo objetos), "both"
    function migrateItems(w, rules) {
        const match = (id, r) => typeof id === 'string' && id.substr(0, (r[2] === true ? r[0] : r[1]).length) === r[0];
        const fixItem = (it, idIdx, exIdx) => {
            if (!Array.isArray(it) || it[idIdx] == null) return;
            const id = String(it[idIdx]);
            for (const r of rules) {
                if (r[3] === 'block') continue;
                if (!match(id, r) || id === r[1]) continue;
                if (r[2] === true) { if (!isObj(it[exIdx])) it[exIdx] = {}; it[exIdx].type = id.substr(r[0].length); }
                else if (r[2] !== false) { if (!isObj(it[exIdx])) it[exIdx] = {}; it[exIdx].type = r[2]; }
                it[idIdx] = r[1];
                break;
            }
        };
        (Array.isArray(w.inventoryList) ? w.inventoryList : []).forEach((it) => fixItem(it, 0, 3));
        SCENES.forEach((f) => {
            const drops = w['drops' + f];
            keysOf(drops).forEach((k) => { const d = drops[k]; if (Array.isArray(d) && isNaN(parseFloat(String(d[2])))) fixItem(d, 2, 6); });
            if (typeof w['states' + f] === 'string') w['states' + f] = {};
            const sc = w['scene' + f], st = w['states' + f];
            if (Array.isArray(sc)) {
                for (let x = 0; x < sc.length; x++) {
                    const col = sc[x];
                    if (!Array.isArray(col)) continue;
                    for (let y = 0; y < col.length; y++) {
                        const t = col[y];
                        if (t == null) continue;
                        if (t === 'dispense' || t === 'dropper') {
                            const box = isObj(st) ? st['blockX' + x + 'Y' + y + '_2'] : null;
                            if (Array.isArray(box)) box.forEach((it) => fixItem(it, 0, 3));
                            continue;
                        }
                        if (!isNaN(parseFloat(t))) continue;
                        for (const r of rules) {
                            if (r[3] === 'item') continue;
                            if (!match(t, r) || !(t !== r[1] || r[0] === r[1])) continue;
                            if (r[2] === true || (r[2] !== false)) {
                                if (!isObj(w['states' + f])) w['states' + f] = {};
                                w['states' + f]['blockX' + x + 'Y' + y] = r[2] === true ? t.substr(r[0].length) : r[2];
                            }
                            col[y] = r[1];
                            break;
                        }
                    }
                }
            }
            const ch = w['chests' + f];
            keysOf(ch).forEach((k) => { if (Array.isArray(ch[k])) ch[k].forEach((it) => fixItem(it, 0, 3)); });
        });
        const ec = w.enderChests;
        keysOf(ec).forEach((k) => { if (Array.isArray(ec[k])) ec[k].forEach((it) => fixItem(it, 0, 3)); });
    }

    // ---------------------------------------------------- mobs guardados como lista (antes de la 1.29)
    function mobFromArray(l, playerId) {
        const M = {
            type: l[0], id: l[1], scene: l[2], name: null, variant: '', babyTimer: 0, breedTimer: 0, x: l[3], y: l[4],
            speedX: parseInt(String(l[5]), 10) || 0, speedY: parseInt(String(l[6]), 10) || 0, direction: 1, health: l[7],
            keys: { left: l[8], right: l[9], up: l[10] }, target: null, focus: null, riddenBy: null, riding: null, leash: null,
            inventory: [], handItems: [], armor: [], defaultDrops: true, handDropChances: [.085, .085], armorDropChances: [.085, .085, .085, .085],
            persists: false, air: 0, airTimer: 0, startUnderwaterTimer: 0, animationType: 'idle', animationFrame: 0, attackCooldown: 0, hitCooldown: 0,
            lastDamageType: '', lastDamageID: '', ticksSinceLastDamageID: 0, falling: false, wasFalling: false, wasFallingSpeed: 0, effects: {}
        };
        const tgt = (v) => { M.focus = v; M.target = v; };
        switch (M.type) {
            case 'chicken': M.target = l[11]; M.name = l[12]; if (l[13] == 1) { M.armor[0] = item('ShadesCap', 1, 0); M.armorDropChances[0] = 1; } break;
            case 'cow': if (l[10] == 1) M.variant = 'mooshroom'; tgt(l[11]); M.name = l[12]; break;
            case 'creeper': M.charged = false; M.fuse = l[11]; tgt(l[12]); M.name = l[13]; break;
            case 'dummy': M.type = 'spawnskin'; tgt(l[11]); M.skin = l[12]; M.name = l[13]; break;
            case 'enderdragon': tgt(l[11]); M.nextSpotX = l[12]; M.nextSpotY = l[13]; M.official = l[14]; M.endTimer = l[15]; M.endingX = l[16]; M.endingY = l[17]; M.name = l[18]; M.flyBob = 0; M.flameBallThread = 0; M.flameBallDelay = 0; break;
            case 'enderman': tgt(l[11]); if (l[12] == 1) M.handItems[0] = [l[12], 1, 0, {}]; M.name = l[14]; M.teleportDistance = 10; break;
            case 'magmacube': case 'slime': tgt(l[11]); M.size = Math.log(l[12] / 15) / Math.log(2) + 1; M.name = l[13]; break;
            case 'netherwalker': M.type = 'nethereye'; tgt(l[11]); M.name = l[12]; break;
            case 'pig': if (l[11] == 1) M.saddleItem = ['saddle', 1, 0, {}]; M.riddenBy = l[12]; tgt(l[13]); M.name = l[14]; break;
            case 'rabbit': tgt(l[11]); M.rabbitType = l[12]; M.name = l[13]; break;
            case 'sheep': M.color = l[11]; M.sheared = l[12]; M.eating = false; tgt(l[13]); M.name = l[14]; break;
            case 'skeleton': M.handItems[0] = item('bow', 1, Math.floor(50 * Math.random() + 10)); tgt(l[11]); M.name = l[12]; break;
            case 'blaze': case 'ghast': case 'snowgolem': case 'spider': case 'zombie': tgt(l[11]); M.name = l[12]; break;
            case 'squid': tgt(l[11]); M.name = l[12]; M.actualRotation = l[13]; M.rotationDirection = l[14]; M.cooldownSpeed = l[15]; M.actualSpeed = l[16]; M.movementCooldown = l[17]; M.rotationSpeed = l[18]; break;
            case 'wolf': tgt(l[11]); M.tameable = true; M.tamed = l[12] == 1; M.tamedBy = M.tamed ? playerId : null; M.sitting = l[13]; M.name = l[14]; M.collarColor = l[15]; break;
            case 'zombiepigman': tgt(l[11]); M.name = l[12]; if (l[13] == 1) M.handItems[0] = [l[13], 1, 0, {}]; M.aggressiveness = l[14]; break;
        }
        return M;
    }

    // ---------------------------------------------------- ponerse al día
    function upgrade(w) {
        if (!isObj(w)) return { changed: false };
        const from = typeof w.worldVer === 'string' ? w.worldVer : '';
        const v = vnum(from);
        if (from && v >= vnum(LATEST)) return { from: from, to: from, changed: false };
        if (!from) return { from: '', to: '', changed: false };   // (sin versión: no se sabe de cuándo es; lo revisa el validador)
        const playerId = (w.fileInfo && w.fileInfo.author) || 'player';

        if (v < vnum('1.27')) {
            const a = w.achieve;
            if (typeof a === 'number' && (a | 0) === a) {
                const T = { 1: [1], 2: [1, 0, 1], 3: [1, 0, 1, 1], 4: [1, 1, 1, 1], 5: [1, 1, 1, 1, 1], 6: [1, 1, 1, 1, 1, 0, 0, 0, 0, 1], 7: [1, 1, 1, 1, 1, 1, 0, 0, 0, 1],
                    8: [1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1], 9: [1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 1] };
                const base = [1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 1].concat(new Array(20).fill(0));
                w.achieve = T[a] || (a <= 11 ? base.concat([1]) : a === 12 ? base.concat([1, 1]) : a <= 15 ? base.slice(0, 34).concat([1, 1, 1]) : a === 16 ? base.slice(0, 34).concat([1, 1, 1, 1, 1]) : a === 17 ? base.slice(0, 34).concat([1, 1, 1, 1, 1, 1]) : [0]);
            }
            if (w.keepInventory != null) { if (!isObj(w.gameRules)) w.gameRules = {}; w.gameRules.keepinventory = w.keepInventory; w.gameRules.dodaylightcycle = w.doDaylightCycle; w.gameRules.dofiretick = w.doFireTick; }
            if (w.firstTimes1 == null && w.firstTimes != null) { w.firstTimes1 = w.firstTimes; delete w.firstTimes; }
            SCENES.forEach((f) => { const d = w['drops' + f]; keysOf(d).forEach((k) => { if (Array.isArray(d[k]) && !isNaN(parseInt(d[k][2], 10))) delete d[k]; }); });
        }
        if (v < vnum('1.28')) {
            migrateItems(w, [['cloth', 'cloth', true, 'both'], ['dye', 'dye', true, 'item']]);
            SCENES.forEach((f) => {
                const sm = w['toSmelt' + f];
                keysOf(sm).forEach((k) => { const a = sm[k]; if (!Array.isArray(a)) return; sm[k] = { input: item(a[0], a[1], 0), fuel: item(a[2], a[3], 0), smeltTimer: a[4], fuelTimer: a[4], fuelTimerTotal: a[8], output: item(a[5], a[6], 0) }; });
                const conv = (name, fn) => { const o = w[name + f]; keysOf(o).forEach((k) => { if (Array.isArray(o[k])) o[k] = fn(o[k]); }); };
                conv('spears', (m) => ({ x: m[1], y: m[2], speedX: m[4], speedY: m[5], rotation: (m[3] + 90) / 180 * Math.PI, shotBy: m[7], timer: 0 }));
                conv('arrows', (a) => ({ x: a[1], y: a[2], speedX: a[3], speedY: a[4], rotation: (a[5] + 90) / 180 * Math.PI, shotBy: a[7], punch: a[8], power: a[9], flame: a[10], infinity: a[11] }));
                conv('shurikens', (m) => ({ x: m[1], y: m[2], speedX: m[3], speedY: m[4], rotation: 0, shotBy: m[6], type: 'bone', timer: 0 }));
                conv('fireballs', (m) => ({ x: m[1], y: m[2], speedX: m[3], speedY: m[4], shotBy: m[5] }));
            });
        }
        if (v < vnum('1.29')) {
            SCENES.forEach((f) => { const ms = w['mobs' + f]; keysOf(ms).forEach((k) => { if (Array.isArray(ms[k])) ms[k] = mobFromArray(ms[k], playerId); }); });
            if (isObj(w.chests1) && w.chests1.ender != null) { w.enderChests = {}; w.enderChests[playerId] = w.chests1.ender; delete w.chests1.ender; }
            if (w.worldX != null) w.worldX = 275 - w.worldX;
            if (w.worldY != null) w.worldY = 200 - w.worldY;
            SCENES.forEach((f) => {
                const s = w['spawnPoint' + f]; if (Array.isArray(s)) w['spawnPoint' + f] = [275 - s[0], 200 - s[1]];
                const c = w['carts' + f];
                if (c != null) {
                    const out = {};
                    keysOf(c).forEach((k) => { const m = c[k]; if (Array.isArray(m)) out['cart' + m[0]] = { id: 'cart' + m[0], x: m[1], y: m[2], speedX: m[3], speedY: m[4], riddenBy: m[5], onActivator: m[6], type: m[7], health: 3, tilt: 0, onRail: 0 }; });
                    w['carts' + f] = out;
                }
            });
            if (Array.isArray(w.portalCoords) && w.portalCoords.length >= 2) w.portalCoords = [275 - w.portalCoords[0], 200 - w.portalCoords[1]];
            migrateItems(w, [['bed', 'bed', 'red', 'item'], ['bed1', 'bed1', 'red', 'block'], ['bed2', 'bed2', 'red', 'block']]);
            w.gamemode = w.creative == 1 ? 1 : 0;
            w.spawnskinNum = w.dummyNum;
        }
        if (v < vnum('1.29.1')) {
            SCENES.forEach((f) => { const ms = w['mobs' + f]; keysOf(ms).forEach((k) => { const M = ms[k]; if (isObj(M) && M.type === 'chicken' && Array.isArray(M.handItems) && M.handItems[0] && M.handItems[0][0] === 'ShadesCap') { M.armor = Array.isArray(M.armor) ? M.armor : []; M.armor[0] = item('ShadesCap', 1, 0); M.armorDropChances = Array.isArray(M.armorDropChances) ? M.armorDropChances : [.085, .085, .085, .085]; M.armorDropChances[0] = 1; M.handItems.splice(0, 1); } }); });
        }
        if (v < vnum('1.30')) {
            const flam = (t) => { try { const B = window.MB_PLAY_DATA && window.MB_PLAY_DATA.blocks; return !!(B && B[t] && B[t].flammable); } catch (e) { return false; } };
            SCENES.forEach((f) => {
                const of = w['onFire' + f]; if (!isObj(of)) return;
                Object.keys(of).forEach((k) => {
                    const m = /^blockX(-?\d+)Y(-?\d+)$/.exec(k); if (!m) return;
                    const x = +m[1], y = +m[2], sc = w['scene' + f];
                    if (Array.isArray(sc) && Array.isArray(sc[x]) && sc[x][y] != null && flam(sc[x][y])) sc[x][y] = 'fire';
                    delete of[k];
                });
            });
        }
        if (v < vnum('2.0')) {                                         // (hasta la 1.30.3) de píxeles a bloques
            SCENES.forEach((f) => {
                const bl = w['balloons' + f];
                keysOf(bl).forEach((k) => { const o = bl[k]; if (!isObj(o)) return; ['x', 'y', 'stringX', 'stringY'].forEach((q) => { if (o[q] != null) o[q] = o[q] / 30; }); ['speedX', 'speedY', 'stringSpeedX', 'stringSpeedY'].forEach((q) => { if (o[q] != null) o[q] = sp(o[q]); }); });
                const dr = w['drops' + f];
                keysOf(dr).forEach((k) => { const d = dr[k]; if (Array.isArray(d)) { d[0] = d[0] / 30; d[1] = d[1] / 30; } });
                const xo = w['xpOrbs' + f];
                if (!Array.isArray(xo)) keysOf(xo).forEach((k) => { const o = xo[k]; if (Array.isArray(o)) { o[1] = o[1] / 30; o[2] = o[2] / 30; } });
                const fb = w['fallingBlocks' + f];
                keysOf(fb).forEach((k) => { const o = fb[k]; if (Array.isArray(o)) { o[2] = o[2] / 30; o[3] = o[3] / 30; } });
                const s = w['spawnPoint' + f]; if (Array.isArray(s)) w['spawnPoint' + f] = [s[0] / 30, s[1] / 30];
                const rf = w['rafts' + f];
                keysOf(rf).forEach((k) => { const o = rf[k]; if (Array.isArray(o)) { o[1] = o[1] / 30; o[2] = o[2] / 30; o[3] = sp(o[3]); o[4] = sp(o[4]); } });
                const fl = w['flameballs' + f];
                keysOf(fl).forEach((k) => { const a = fl[k]; if (!Array.isArray(a)) return; const by = String(a[5]); fl[k] = { x: a[1] / 30, y: a[2] / 30, speedX: sp(a[3]), speedY: sp(a[4]), shotBy: by.substr(0, 3) === 'new' ? by.substr(3) : a[5] }; });
                ['arrows', 'spears', 'shurikens', 'splashPotions', 'carts', 'mobs'].forEach((name) => {
                    const o = w[name + f];
                    keysOf(o).forEach((k) => { const m = o[k]; if (!isObj(m)) return; m.x = (Number(m.x) || 0) / 30; m.y = (Number(m.y) || 0) / 30; m.speedX = sp(m.speedX); m.speedY = sp(m.speedY); });
                });
            });
            if (Array.isArray(w.portalCoords) && w.portalCoords.length >= 2) w.portalCoords = [w.portalCoords[0] / 30, w.portalCoords[1] / 30];
            if (w.worldX != null) w.worldX = w.worldX / 30;
            if (w.worldY != null) w.worldY = w.worldY / 30;
        }
        if (v < vnum('1.30.4')) migrateItems(w, [['cl', 'clore', false, 'block'], ['dm', 'dmore', false, 'block'], ['cy', 'cy1', false, 'block']]);
        w.worldVer = LATEST;
        if (isObj(w.fileInfo)) w.fileInfo.version = LATEST;
        return { from: from, to: LATEST, changed: true };
    }

    window.mbwUpgradeWorld = upgrade;
    window.mbwVersionNumber = vnum;
})();
