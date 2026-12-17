// 🧩 COSAS CHIQUITAS DEL MODO JUGAR, juntas en un solo archivo (cada parte es independiente y sigue en el mismo orden):
//   🛠 crafteo · ⌨ comandos del editor (processLocalCommand) · 📍 elegir la posición del Player · 💀 dónde murió cada jugador · 🏆 logros

// ====================================================================================================
// ▼▼▼ (antes: scripts/play-craft.js)
// ====================================================================================================
// =====================================================================
// 🛠 CRAFTEO DEL MODO JUGAR — busca qué sale de lo que hay en la cuadrícula (2×2 en el inventario, 3×3 en la mesa de crafteo)
// =====================================================================
// Copia de Inventory.doWhatYouDoWithWheatThins del juego (código decompilado de Mine Blocks): mismas reglas y mismo orden
// (gana la primera receta de la lista que encaja). Las recetas están en scripts/play-recipes.js (window.MB_RECIPES).
// Un objeto de la cuadrícula = { id, qty, dmg, extras } (o null = vacío). La cuadrícula es una lista de size×size, fila por fila.
//   mbwCraft.match(grid, size)  → [id, cantidad, daño, extras] o null
//   mbwCraft.consume(grid)      → quita 1 de cada espacio usado (las cubetas llenas dejan la cubeta vacía)
// =====================================================================
(function () {
    'use strict';
    const COLORS = ['white', 'lightgray', 'gray', 'black', 'brown', 'purple', 'magenta', 'red', 'orange', 'pink', 'yellow', 'lightgreen', 'green', 'cyan', 'lightblue', 'blue'];
    // qué tinte da cada color (Colors.colors[c].dye en el juego): "DYE" = el objeto dye con extras.type = color
    const DYE_ITEM = { white: 'bonem', black: 'ink', blue: 'll', brown: 'ccb' };
    const FULL_BUCKET = { mbk: 1, wbk: 1, lbk: 1, abk: 1 };
    const ex = (it) => (it && it.extras && typeof it.extras === 'object') ? it.extras : {};
    const typeOf = (it) => ex(it).type;
    function clone(o) { try { return JSON.parse(JSON.stringify(o == null ? {} : o)); } catch (e) { return {}; } }
    // Game.hasExtras: todas las claves pedidas son iguales en el objeto
    function hasExtras(have, need) { if (!need) return true; have = have || {}; return Object.keys(need).every((k) => have[k] == need[k]); }
    function sameExtras(a, b) { return JSON.stringify(sortObj(a || {})) === JSON.stringify(sortObj(b || {})); }
    function sortObj(o) { if (!o || typeof o !== 'object' || Array.isArray(o)) return o; const r = {}; Object.keys(o).sort().forEach((k) => { r[k] = sortObj(o[k]); }); return r; }

    function match(grid, size) {
        const R = window.MB_RECIPES;
        if (!Array.isArray(R) || !Array.isArray(grid)) return null;
        const n = size * size;
        const cell = (i) => grid[i] || null;
        // only(list): todos los espacios con algo son justo los de la lista (y esos tienen algo)
        const only = (list) => { for (let i = 0; i < n; i++) { const inL = list.indexOf(i) >= 0; if (inL && !cell(i)) return false; if (!inL && cell(i)) return false; } return true; };
        if (only([])) return null;
        let first = -1; for (let i = 0; i < n; i++) if (cell(i)) { first = i; break; }
        // el primer espacio con algo, por filas (para las recetas "relative")
        let fx = 0, fy = 0; outer: for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (cell(y * size + x)) { fx = x; fy = y; break outer; }
        // containItems: cada objeto de la cuadrícula usa una entrada distinta y se usan todas
        const contains = (inputs) => {
            const used = inputs.map(() => false);
            for (let i = 0; i < n; i++) {
                const c = cell(i); if (!c) continue;
                let ok = false;
                for (let k = 0; k < inputs.length; k++) {
                    if (used[k]) continue;
                    const q = inputs[k];
                    if (typeof q === 'string') { if (c.id === q) { used[k] = ok = true; break; } }
                    else if (q.exactExtras == 1) { if (c.id === q.ty && sameExtras(ex(c), q.extra)) { used[k] = ok = true; break; } }
                    else if (c.id === q.ty && hasExtras(ex(c), q.extra)) { used[k] = ok = true; break; }
                }
                if (!ok) return false;
            }
            return used.every(Boolean);
        };
        let special = false; for (let i = 0; i < n; i++) { const c = cell(i); if (c && c.id === 'book' && c.extras && (c.extras.type === 'quill' || c.extras.type === 'written')) special = true; }
        const out = (o, extra, dmg) => [o[0], o[1], dmg != null ? dmg : (o[2] || 0), extra != null ? extra : clone(o[3] || {})];
        const modOn = (id) => { try { return !!(window.mbwPlay && window.mbwPlay.mods && window.mbwPlay.mods.on(id)); } catch (e) { return false; } };
        for (let r = 0; r < R.length; r++) {
            const rc = R[r], t = rc.t;
            if (rc.mod && !modOn(rc.mod)) continue;                       // 🧩 (receta de un mod que no está puesto)
            if (!rc.books && special) continue;                           // 📖 (un libro escrito o con pluma no cuenta como libro normal)
            if (t === 'absolute' || t === 'relative') {
                let ok = true; const usedIdx = [];
                for (let k = 0; k < rc.i.length; k++) {
                    const m = rc.i[k];
                    const gx = t === 'relative' ? fx + m.x : m.x, gy = t === 'relative' ? fy + m.y : m.y;
                    if (gx < 0 || gy < 0 || gx >= size || gy >= size) { ok = false; break; }
                    const idx = gy * size + gx, c = cell(idx);
                    let hit = false;
                    if (c) {
                        if (c.id === m.ty) hit = !((m.damage != null && (c.dmg || 0) != m.damage) || (m.type != null && typeOf(c) != m.type));
                        else if (m.ty2 != null && c.id === m.ty2) hit = !((m.damage2 != null && (c.dmg || 0) != m.damage2) || (m.type2 != null && typeOf(c) != m.type2));
                    }
                    if (!hit) { ok = false; break; }
                    usedIdx.push(idx);
                }
                if (ok && only(usedIdx)) return out(rc.o);
            } else if (t === 'large box') {
                if (size === 3) { let ok = true; for (let i = 0; i < 9; i++) if (!cell(i) || cell(i).id !== rc.i) { ok = false; break; } if (ok) return out(rc.o); }
            } else if (t === 'contains') {
                if (contains(rc.i)) return out(rc.o);
            } else if (t === 'rainbow') {
                const seen = []; let ok = true;
                for (let i = 0; i < n && ok; i++) { const c = cell(i); if (!c) continue; if (c.id !== 'cloth') { ok = false; break; } const ty = typeOf(c); if (ty != null && ty !== 'rainbow') { if (seen.indexOf(ty) >= 0 || seen.length > 7) ok = false; else seen.push(ty); } }
                if (ok && seen.length === 7) return out(rc.o);
            } else if (t === 'rainbowcap') {
                const seen = []; let paper = false, ok = true;
                for (let i = 0; i < n && ok; i++) {
                    const c = cell(i); if (!c) continue;
                    let key = null;
                    if (c.id === 'dye') { if (typeOf(c) != null) key = 'dye:' + typeOf(c); }
                    else if (c.id === 'll' || c.id === 'bonem' || c.id === 'ink') key = c.id;
                    else if (c.id === 'paper' && !paper) { paper = true; continue; }
                    else { ok = false; break; }
                    if (key) { if (seen.indexOf(key) >= 0 || seen.length > 3) ok = false; else seen.push(key); }
                }
                if (ok && seen.length === 3 && paper) return out(rc.o);
            } else if (t === 'carpet') {
                for (let i = 0; i < n - 1; i++) {
                    const c = cell(i), right = (i % size) < size - 1 ? i + 1 : -1;
                    if (c && c.id === 'cloth' && right >= 0) { const d = cell(right); if (d && d.id === c.id && typeOf(d) === typeOf(c) && only([i, right])) { const e = clone(rc.o[3] || {}); e.type = typeOf(c); return out(rc.o, e); } }
                }
            } else if (t === 'keepextra') {
                if (first >= 0 && contains(rc.i) && only([first])) { const e = clone(rc.o[3] || {}); Object.assign(e, clone(ex(cell(first)))); return out(rc.o, e); }
            } else if (t === 'dye' || t === 'dyekeepextra') {
                const excl = rc.x || {};
                let col = '', dyeId = '';
                for (let k = 0; k < COLORS.length; k++) {
                    const c = COLORS[k]; if (excl[c]) continue;
                    const d = DYE_ITEM[c];
                    const extra = d ? { ty: d, extra: {} } : { ty: 'dye', extra: { type: c } };
                    if (contains(rc.i.concat([extra]))) { col = c; dyeId = d || 'dye'; break; }
                }
                if (col) {
                    let e = clone(rc.o[3] || {}), dmg = rc.o[2] || 0;
                    if (t === 'dyekeepextra') for (let i = 0; i < n; i++) { const c = cell(i); if (c && c.id !== dyeId) { e = Object.assign(e, clone(ex(c))); dmg = c.dmg || 0; break; } }
                    e.type = col;
                    return out(rc.o, e, dmg);
                }
            } else if (t === 'fix') {
                if (first < 0) continue;
                const a = cell(first), life = typeof window.itemMaxDurability === 'function' ? window.itemMaxDurability(a.id) : 0;
                if (!life) continue;
                let p = -1; for (let i = first + 1; i < n; i++) if (cell(i) && cell(i).id === a.id) { p = i; break; }
                if (p >= 0 && only([first, p])) return [a.id, 1, Math.max(0, Math.round(-1.3 * life + 1.15 * (a.dmg || 0) + 1.15 * (cell(p).dmg || 0))), clone(rc.o[3] || {})];
            }
        }
        return null;
    }
    // se tomó el resultado: 1 menos de cada espacio con algo (una cubeta llena deja la cubeta vacía, como en el juego)
    function consume(grid) {
        for (let i = 0; i < grid.length; i++) {
            const c = grid[i]; if (!c) continue;
            if (FULL_BUCKET[c.id]) { grid[i] = { id: 'bk', qty: 1, dmg: 0, extras: {} }; continue; }
            grid[i] = c.qty > 1 ? { id: c.id, qty: c.qty - 1, dmg: c.dmg || 0, extras: c.extras } : null;
        }
    }
    window.mbwCraft = { match: match, consume: consume, count: function () { return (window.MB_RECIPES || []).length; } };
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/commands.js)
// ====================================================================================================
// ==========================================
// ✨ SISTEMA DE COMANDOS LOCALES
// ==========================================

window.processLocalCommand = function(text) {
    const args = text.slice(1).trim().split(/\s+/);
    const command = args[0].toLowerCase();

    switch (command) {
        
        case 'help':
        case '?':
            window.agregarMensajeChatPublico("System", "Comandos disponibles: /help, /gamemode (o /gm), /time set, /clear");
            break;

        case 'gamemode':
        case 'gm':
            const gmSelect = document.getElementById('gamemode');
            if (!gmSelect) {
                window.agregarMensajeChatPublico("Error", "No se encontró el selector de gamemode en la interfaz.");
                break;
            }

            let newMode = "";
            const argGm = args[1] ? args[1].toLowerCase() : "";

            // Asignar según el argumento
            if (argGm === '0' || argGm === 'survival' || argGm === 's') newMode = 'survival';
            else if (argGm === '1' || argGm === 'creative' || argGm === 'c') newMode = 'creative';
            else if (argGm === '2' || argGm === 'adventure' || argGm === 'a') newMode = 'adventure';
            else if (argGm === '3' || argGm === 'spectator' || argGm === 'sp') newMode = 'spectator';

            if (newMode) {
                // El selector usa números (0-3); antes se le ponía el NOMBRE y el selector quedaba vacío
                gmSelect.value = { survival: '0', creative: '1', adventure: '2', spectator: '3' }[newMode];
                // ✨ FIX: Le avisamos a la página que el valor cambió para que actualice el mundo
                gmSelect.dispatchEvent(new Event('change')); 
                window.agregarMensajeChatPublico("System", `Modo de juego actualizado a ${newMode}.`);
            } else {
                window.agregarMensajeChatPublico("System", "Uso: /gamemode [0|1|2|3] o [survival|creative|adventure|spectator]");
            }
            break;

        case 'time':
            if (args[1] === 'set' && args[2] !== undefined) {
                const timeInput = document.getElementById('gr-time');
                if (!timeInput) {
                    window.agregarMensajeChatPublico("Error", "No se encontró el control de tiempo en la interfaz.");
                    break;
                }

                let newTime = null;
                const argTime = args[2].toLowerCase();

                if (argTime === 'day') {
                    newTime = 0;
                } else if (argTime === 'night') {
                    newTime = 50;
                } else if (!isNaN(argTime)) {
                    // Si es un número, comprobamos que esté entre 0 y 99
                    const parsedTime = parseInt(argTime);
                    if (parsedTime >= 0 && parsedTime <= 99) {
                        newTime = parsedTime;
                    }
                }

                if (newTime !== null) {
                    timeInput.value = newTime;
                    // ✨ FIX: Disparamos eventos 'input' y 'change' para que se mueva la barrita visualmente
                    timeInput.dispatchEvent(new Event('input'));
                    timeInput.dispatchEvent(new Event('change'));
                    
                    let timeName = newTime;
                    if (newTime === 0) timeName = "Día (0)";
                    if (newTime === 50) timeName = "Noche (50)";
                    
                    window.agregarMensajeChatPublico("System", `Tiempo cambiado a: ${timeName}`);
                } else {
                    window.agregarMensajeChatPublico("System", "Uso: /time set [day|night|0-99]");
                }
            } else {
                window.agregarMensajeChatPublico("System", "Uso: /time set [day|night|0-99]");
            }
            break;

        case 'weather': {
            // /weather clear|rain|thunder  (también /weather set rain)
            const wv = String((args[1] === 'set' ? args[2] : args[1]) || '').toLowerCase();
            const sel = document.getElementById('gr-weather');
            if (!sel || ['clear', 'rain', 'thunder'].indexOf(wv) < 0) { window.agregarMensajeChatPublico("System", "Uso: /weather [clear|rain|thunder]"); break; }
            sel.value = wv;
            sel.dispatchEvent(new Event('change'));
            if (typeof setWeatherEffect === 'function') { try { setWeatherEffect(wv); } catch (e) { /* nada */ } }
            window.agregarMensajeChatPublico("System", (window.tmsg ? window.tmsg('qc_weather_set', 'Weather: {w}') : 'Weather: {w}').replace('{w}', wv));
            break;
        }

        case 'fly':
            if (typeof mbwom !== 'undefined' && mbwom.world) {
                mbwom.world.fly = !mbwom.world.fly; 
                const estado = mbwom.world.fly ? "ACTIVADO" : "DESACTIVADO";
                window.agregarMensajeChatPublico("System", `Modo de vuelo ${estado}.`);
            }
            break;

		case 'tp':
        case 'teleport':
            // Verificamos que haya escrito las dos coordenadas: /tp [x] [y]
            if (args.length >= 3) {
                const destX = parseFloat(args[1]);
                const destY = parseFloat(args[2]);

                if (!isNaN(destX) && !isNaN(destY)) {
                    // (Y = número de bloque hacia arriba, el mismo que se ve en la esquina; el Player queda parado ahí)
                    if (typeof window.mbwEditorTp === 'function') window.mbwEditorTp(destX, destY);
                    else if (typeof mbwom !== 'undefined' && mbwom.world) { mbwom.world.worldX = destX + .5; mbwom.world.worldY = -destY; }
                    window.agregarMensajeChatPublico("System", `Teletransportado a X: ${destX}, Y: ${destY}`);
                } else {
                    window.agregarMensajeChatPublico("Error", "Las coordenadas deben ser números. Uso: /tp [x] [y]");
                }
            } else {
                window.agregarMensajeChatPublico("Error", "Faltan coordenadas. Uso: /tp [x] [y]");
            }
            break;
			
        case 'clear':
            const messagesDiv = document.getElementById('chat-messages');
            if (messagesDiv) {
                messagesDiv.innerHTML = '';
            }
            window.agregarMensajeChatPublico("System", "Historial de chat limpiado.");
            break;

        default:
            window.agregarMensajeChatPublico("Error", `Comando desconocido: /${command}. Escribe /help para ver la lista.`);
            break;
			
    }
};

// ====================================================================================================
// ▼▼▼ (antes: scripts/player-pick.js)
// ====================================================================================================
// =====================================================================
// 📍 Elegir en el mapa la nueva posición del Player (pestaña Player > Location)
// =====================================================================
// Al tocar el botón, un Player "fantasma" (medio transparente) sigue al cursor; con un clic se queda ahí.
// La posición acepta decimales (se guarda con 2): los pies del Player quedan justo donde está la punta del cursor.
// Esc o "Cancel" lo cancela. En celular / tablet: se arrastra para mover el mapa, se toca donde va y se confirma.
(function () {
    'use strict';
    const tr = function (k, fb) { try { return (typeof window.tmsg === 'function' && window.tmsg(k, fb)) || fb; } catch (e) { return fb; } };
    let picking = null;      // { ghost: {x, y} | null, stop: fn }

    // Punto EXACTO del mundo (con decimales) bajo una posición de la pantalla
    function worldExact(ev) {
        const cv = document.getElementById('canvas');
        if (!cv || typeof camera === 'undefined' || typeof tileSize === 'undefined') return null;
        const r = cv.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return null;
        const cx = (ev.clientX - r.left) * (cv.width / r.width), cy = cv.height - (ev.clientY - r.top) * (cv.height / r.height);
        return { x: camera.x + cx / tileSize, y: camera.y + cy / tileSize };
    }
    const r2 = function (v) { return Math.round(v * 100) / 100; };

    function apply(p) {
        const w = (typeof mbwom !== 'undefined') ? mbwom.world : null;
        if (!w || !p) return;
        w.worldX = r2(p.x);
        w.worldY = -r2(p.y);                     // (en el archivo la Y del Player va con el signo al revés)
        if (typeof mbwom.currentScene !== 'undefined') w.scene = mbwom.currentScene;   // queda en la dimensión que se está viendo
        if (typeof window.populateLocationSettings === 'function') window.populateLocationSettings();
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }

    // El fantasma se dibuja con el mismo dibujo del Player (drawPlayer de main.js), medio transparente.
    // main.js lo llama DESPUÉS de la oscuridad, para que se vea bien aunque esté bajo tierra.
    function drawGhost() {
        if (!picking || !picking.ghost || typeof mbwom === 'undefined' || !mbwom.world || typeof ctx === 'undefined') return;
        if (typeof window.drawPlayer !== 'function') return;
        const w = mbwom.world;
        const keep = { x: w.worldX, y: w.worldY, s: w.scene, sel: window.mbwPlayerSelected };
        try {
            w.worldX = picking.ghost.x; w.worldY = -picking.ghost.y;
            if (typeof mbwom.currentScene !== 'undefined') w.scene = mbwom.currentScene;
            window.mbwPlayerSelected = false;
            ctx.save(); ctx.globalAlpha = 0.55;
            window.drawPlayer();
        } finally {
            ctx.restore();
            w.worldX = keep.x; w.worldY = keep.y; w.scene = keep.s; window.mbwPlayerSelected = keep.sel;
        }
    }

    function start() {
        if (picking) { picking.stop(false); return; }       // tocar el botón otra vez = cancelar
        if (typeof mbwom === 'undefined' || !mbwom.world) return;
        const el = function (tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
        const banner = el('div', 'cb-pick-banner pp-pick-banner');
        const txt = el('span', null, tr('pp_pick_banner', 'Click on the map to place the Player. Esc cancels.'));
        const pos = el('b', 'cb-pick-pos');
        const cancel = el('button', 'cb-btn', tr('cb_cancel', 'Cancel')); cancel.type = 'button';
        banner.appendChild(txt); banner.appendChild(pos); banner.appendChild(cancel);
        document.body.appendChild(banner);
        document.body.classList.add('cb-picking');
        const btn = document.getElementById('btn-player-pick'); if (btn) btn.classList.add('active');
        const showPos = function (g) { pos.textContent = g ? 'X: ' + r2(g.x) + '  Y: ' + r2(g.y) : ''; };
        const inUi = function (e) { return !!(e.target && e.target.closest && e.target.closest('.pp-pick-banner, #ribbon, #top-area, .modal, .mbw-modal-overlay')); };
        const onCanvas = function (e) { return !inUi(e) && !!worldExact(e); };
        const touchMode = !!(window.mbwMobile && window.mbwMobile.touch);
        const swallow = function (e) { if (!onCanvas(e)) return; e.stopImmediatePropagation(); e.preventDefault(); };
        const onMove = function (e) {
            if (touchMode) return;
            const g = worldExact(e);
            picking.ghost = g; showPos(g);
            if (typeof worldDirty !== 'undefined') worldDirty = true;
        };
        const onUp = function (e) {
            if (touchMode || !onCanvas(e)) return;
            if (e.button !== undefined && e.button !== 0) return;
            e.stopImmediatePropagation(); e.preventDefault();
            const g = worldExact(e);
            if (!g) return;
            stop(true);
            apply(g);
        };
        const onKey = function (e) { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); stop(false); } };
        let okBtn = null;
        if (touchMode) {
            // dedos: mobile.js mueve el mapa; un toque llama a pickCb (pone el fantasma) y "Confirm" lo deja ahí
            banner.classList.add('cb-pick-touch');
            txt.textContent = tr('pp_pick_banner_touch', 'Drag to move the map and tap where the Player goes.');
            okBtn = el('button', 'cb-btn cb-btn-ok', tr('cb_confirm', 'Confirm')); okBtn.type = 'button'; okBtn.disabled = true;
            banner.insertBefore(okBtn, cancel);
            okBtn.addEventListener('click', function () { if (!picking || !picking.ghost) return; const g = picking.ghost; stop(true); apply(g); });
            window.mbwMobile.pickCb = function (x, y) {
                const g = worldExact({ clientX: x, clientY: y });
                if (!g || !picking) return;
                picking.ghost = g; showPos(g); okBtn.disabled = false;
                if (typeof worldDirty !== 'undefined') worldDirty = true;
            };
        }
        const down = touchMode ? ['pointerdown', 'mousedown', 'click', 'contextmenu'] : ['pointerdown', 'mousedown', 'touchstart', 'click', 'contextmenu'];
        function stop(done) {
            down.forEach(function (n) { window.removeEventListener(n, swallow, true); });
            window.removeEventListener('pointerup', onUp, true);
            window.removeEventListener('pointermove', onMove, true);
            window.removeEventListener('keydown', onKey, true);
            if (touchMode && window.mbwMobile) window.mbwMobile.pickCb = null;
            banner.remove(); document.body.classList.remove('cb-picking');
            if (btn) btn.classList.remove('active');
            picking = null;
            if (typeof worldDirty !== 'undefined') worldDirty = true;
        }
        down.forEach(function (n) { window.addEventListener(n, swallow, true); });
        window.addEventListener('pointerup', onUp, true);
        window.addEventListener('pointermove', onMove, true);
        window.addEventListener('keydown', onKey, true);
        cancel.addEventListener('click', function () { stop(false); });
        picking = { ghost: null, stop: stop };
    }
    window.mbwPlayerPick = { start: start, active: function () { return !!picking; }, apply: apply, drawGhost: drawGhost };
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/death-marks.js)
// ====================================================================================================
// 💀 Dónde murió cada jugador (lo guarda el modo jugar en mbwom.world.mbweDeaths: la última muerte de cada uno).
//    En el editor: una calaverita en el mapa en ese lugar (con el nombre y hace cuánto) y, en la pestaña Player, el botón
//    "Deaths" con la lista y un botón "Go" para llevar la cámara ahí (cambia de dimensión si hace falta).
(function () {
    'use strict';
    const T = (k, d) => (typeof tr === 'function' ? tr(k, d) : d);
    const SCN = { 1: ['dim_overworld', 'Overworld'], 2: ['dim_nether', 'Nether'], 3: ['dim_end', 'The End'] };
    function list() {
        const w = (typeof mbwom !== 'undefined' && mbwom.world) ? mbwom.world : null, D = w && w.mbweDeaths;
        if (!D || typeof D !== 'object') return [];
        return Object.keys(D).map(function (k) { return Object.assign({ uid: k }, D[k]); })
            .filter(function (d) { return d && isFinite(Number(d.x)) && isFinite(Number(d.y)); })
            .sort(function (a, b) { return (Number(b.t) || 0) - (Number(a.t) || 0); });
    }
    function ago(t) {
        const s = Math.max(0, (Date.now() - (Number(t) || 0)) / 1000);
        if (!t) return '';
        if (s < 60) return T('death_ago_now', 'just now');
        if (s < 3600) return T('death_ago_min', '{n} min ago').replace('{n}', Math.floor(s / 60));
        if (s < 86400) return T('death_ago_h', '{n} h ago').replace('{n}', Math.floor(s / 3600));
        return T('death_ago_d', '{n} days ago').replace('{n}', Math.floor(s / 86400));
    }
    const coords = (d) => 'X: ' + Math.floor(Number(d.x)) + '  Y: ' + Math.floor(Number(d.y));
    const dimName = (s) => { const q = SCN[Number(s) || 1] || SCN[1]; return T(q[0], q[1]); };
    // 🎨 la calaverita en el mapa (solo editando, no jugando)
    window.mbwDeathMarks = function (ctx) {
        if (window.mbwPlaying || typeof camera === 'undefined' || typeof tileSize === 'undefined') return;
        const L = list(); if (!L.length) return;
        const sc = (typeof mbwom !== 'undefined' && mbwom.currentScene) || 1, ts = tileSize, cv = ctx.canvas;
        ctx.save();
        L.forEach(function (d) {
            if ((Number(d.s) || 1) !== sc) return;
            const x = (Number(d.x) - camera.x) * ts, y = cv.height - (Number(d.y) - camera.y) * ts;
            if (x < -200 || x > cv.width + 200 || y < -100 || y > cv.height + 100) return;
            const sz = Math.max(26, Math.round(ts * 1.1));
            ctx.globalAlpha = .95;
            ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(x, y, sz * .45, sz * .14, 0, 0, Math.PI * 2); ctx.fill();
            ctx.font = sz + 'px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
            ctx.fillText('💀', x, y - sz * .05);
            const fs = Math.max(11, Math.round(ts * .42)), txt = (d.n || '?') + ' · ' + coords(d) + (d.t ? ' · ' + ago(d.t) : '');
            ctx.font = 'bold ' + fs + 'px Arial, sans-serif';
            const tw = ctx.measureText(txt).width, ty = y - sz * 1.15;
            ctx.fillStyle = 'rgba(20,20,24,.78)'; ctx.fillRect(x - tw / 2 - 6, ty - fs - 4, tw + 12, fs + 8);
            ctx.fillStyle = '#ffdede'; ctx.fillText(txt, x, ty + 1);
        });
        ctx.restore();
    };
    // 🎥 llevar la cámara a esa muerte
    function goTo(d) {
        const s = Number(d.s) || 1;
        if (typeof mbwom !== 'undefined' && (mbwom.currentScene || 1) !== s && typeof changeDimension === 'function') changeDimension(s);
        if (typeof camera === 'undefined' || typeof grid === 'undefined') return;
        camera.x = Number(d.x) - grid.width / 2;
        camera.y = Number(d.y) - grid.height / 2;
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        if (typeof window.mbwToast === 'function') window.mbwToast('💀 ' + (d.n || '?') + ' — ' + coords(d) + ' (' + dimName(s) + ')');
    }
    // 📋 la lista (botón "Deaths" de la pestaña Player)
    window.mbwDeathsMenu = function (btn) {
        let pop = document.getElementById('death-pop');
        if (pop && pop.style.display === 'block') { pop.style.display = 'none'; return; }
        if (!pop) {
            pop = document.createElement('div'); pop.id = 'death-pop'; pop.className = 'death-pop';
            document.body.appendChild(pop);
            document.addEventListener('pointerdown', function (e) { if (pop.style.display === 'block' && !pop.contains(e.target) && !(e.target.closest && e.target.closest('#btn-deaths'))) pop.style.display = 'none'; });
        }
        pop.textContent = '';
        const h = document.createElement('div'); h.className = 'death-pop-h'; h.textContent = '💀 ' + T('death_title', 'Where players died'); pop.appendChild(h);
        const L = list();
        if (!L.length) { const e = document.createElement('div'); e.className = 'death-pop-empty'; e.textContent = T('death_none', 'Nobody has died in this world yet (deaths are saved when you play).'); pop.appendChild(e); }
        L.forEach(function (d) {
            const r = document.createElement('div'); r.className = 'death-row';
            const t = document.createElement('div'); t.className = 'death-txt';
            const n = document.createElement('b'); n.textContent = d.n || '?'; t.appendChild(n);
            const c = document.createElement('span'); c.textContent = coords(d) + ' · ' + dimName(d.s) + (d.v ? ' · ' + T('death_void', 'fell into the void') : ''); t.appendChild(c);
            const a = document.createElement('small'); a.textContent = ago(d.t); t.appendChild(a);
            r.appendChild(t);
            const g = document.createElement('button'); g.type = 'button'; g.className = 'death-go'; g.textContent = T('death_go', 'Go'); g.title = T('death_go_tip', 'Move the camera there');
            g.addEventListener('click', function () { goTo(d); pop.style.display = 'none'; });
            r.appendChild(g);
            pop.appendChild(r);
        });
        const b = (btn || document.getElementById('btn-deaths')).getBoundingClientRect();
        pop.style.display = 'block';
        const pw = pop.offsetWidth;
        pop.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, b.left)) + 'px';
        pop.style.top = Math.round(b.bottom + 6) + 'px';
    };
    window.mbwDeaths = { list: list, goTo: goTo };
})();

// ====================================================================================================
// ▼▼▼ (antes: scripts/play-ach.js)
// ====================================================================================================
// ==========================================================
// 🏆 LOGROS DEL MODO JUGAR (los 46 de Mine Blocks: Game.achievements / unlockAchieve)
//
//  · Se ganan jugando (picar madera, hacer una mesa de crafteo, matar un zombi, dormir en una cama...). Sale un aviso arriba.
//  · Se guardan EN EL MUNDO (mbweAch): { uid: { n: nombre, a: { número: cuándo } } }, así se ven los logros de TODOS los que
//    alguna vez jugaron en ese mundo. En multijugador cada logro se avisa a todos (juego_logro) y el que entra recibe la tabla.
//  · Menú de pausa > Logros: los jugadores ordenados de más logros a menos.
// ==========================================================
(function () {
    'use strict';
    const NAMES = ['Mine a block of wood', 'Place a block', 'Open the inventory', 'Craft a crafting table', 'Craft a wooden pickaxe', 'Craft a stone pickaxe', 'Craft an iron pickaxe', 'Make a furnace', 'Make an iron ingot', 'Make some torches', 'Grow a tree', 'Tame a dog', 'Slay a pig', 'Slay a cow', 'Slay a sheep', 'Slay a zombie', 'Slay a skeleton', 'Slay a spider', 'Slay a nethereye', 'Slay a blaze', 'Slay an enderman', 'Slay a creeper', 'Defeat a flaming chicken', 'Grow a farm', 'Make a cake', 'Eat some food', 'Use a bed', 'Mine obsidian', 'Mine gold', 'Mine diamonds', 'Make portal stone', 'Travel to the nether', 'Open a door with wiring', 'Fire a bow', 'Teleport with enderpearl', 'Unlock the ender portal', 'Slay the ender dragon', 'Slay a slime', 'Slay a magma cube', 'Fish a fish', 'Use an anvil', 'Slay a zombie pigman', 'Slay a ghast by its fireball', 'Brew a potion', 'Breed two animals', 'Enchant an item'];
    const ICONS = ['🪵', '🧱', '🎒', '🛠', '⛏', '⛏', '⛏', '🔥', '⚙', '🕯', '🌳', '🐕', '🐷', '🐄', '🐑', '🧟', '💀', '🕷', '👁', '🔥', '🟪', '💥', '🐔', '🌾', '🎂', '🍖', '🛏', '⬛', '🟨', '💎', '🧱', '🌋', '🚪', '🏹', '🔮', '🟢', '🐉', '🟩', '🟧', '🎣', '⚒', '🐖', '👻', '🧪', '🐣', '✨'];
    const tr = (k, fb, v) => { try { const s = window.tmsg ? window.tmsg(k, fb, v) : fb; return s || fb; } catch (e) { return fb; } };
    const W = () => (typeof mbwom !== 'undefined' && mbwom.world) ? mbwom.world : null;
    const myUid = () => { try { return localStorage.getItem('mbw_uid') || 'local'; } catch (e) { return 'local'; } };
    const myName = () => { try { return localStorage.getItem('mbw_username') || 'Player'; } catch (e) { return 'Player'; } };
    const playing = () => !!(window.mbwPlay && window.mbwPlay.isPlaying && window.mbwPlay.isPlaying());
    let keep = {};                                                   // copia (el Modo Jugar pone el mundo de antes al salir de una prueba)
    function table() {
        const w = W(); if (!w) return keep;
        if (!w.mbweAch || typeof w.mbweAch !== 'object' || Array.isArray(w.mbweAch)) w.mbweAch = {};
        return w.mbweAch;
    }
    function entry(t, uid, name) {
        let r = t[uid];
        if (!r || typeof r !== 'object') r = t[uid] = { n: name || 'Player', a: {} };
        if (!r.a || typeof r.a !== 'object') r.a = {};
        if (name) r.n = String(name).slice(0, 40);
        return r;
    }
    function remember() { try { keep = JSON.parse(JSON.stringify(table())); } catch (e) { /* nada */ } }
    function dirty() { if (typeof worldDirty !== 'undefined') { try { worldDirty = true; } catch (e) { /* nada */ } } }
    function send(d) { try { if (window.mbwMpPlay && window.mbwMpPlay.on && typeof window.enviarMensajeEnRed === 'function') window.enviarMensajeEnRed(d); } catch (e) { /* nada */ } }

    let toastEl = null, toastT = 0;
    function toast(i, who) {
        if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'ach-toast'; document.body.appendChild(toastEl); }
        toastEl.innerHTML = '';
        const ic = document.createElement('div'); ic.className = 'ach-toast-ic'; ic.textContent = ICONS[i] || '🏆';
        const tx = document.createElement('div');
        const t1 = document.createElement('div'); t1.className = 'ach-toast-t'; t1.textContent = who ? tr('ach_got_other', '{name} got an achievement!', { name: who }) : tr('ach_got', 'Achievement get!');
        const t2 = document.createElement('div'); t2.className = 'ach-toast-n'; t2.textContent = name(i);
        tx.appendChild(t1); tx.appendChild(t2);
        toastEl.appendChild(ic); toastEl.appendChild(tx);
        toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show');
        clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('show'); }, who ? 2500 : 3800);
    }
    function name(i) { return tr('ach_' + i, NAMES[i] || '?'); }

    const A = window.mbwAch = {
        count: NAMES.length,
        name: name, icon: function (i) { return ICONS[i] || '🏆'; },
        // yo gané el logro i (solo jugando). true = era nuevo
        unlock: function (i) {
            i = i | 0;
            if (!playing() || i < 0 || i >= NAMES.length) return false;
            const r = entry(table(), myUid(), myName());
            if (r.a[i]) return false;
            r.a[i] = Date.now();
            remember(); dirty();
            toast(i);
            try { if (window.mbSfx && window.mbSfx.play) window.mbSfx.play('levelup'); } catch (e) { /* nada */ }
            send({ tipo: 'juego_logro', uid: myUid(), n: myName(), i: i, t: r.a[i] });
            return true;
        },
        // 🤖 (mod NPCs) un NPC ganó un logro: como si fuera otro jugador (se avisa a todos)
        other: function (uid, nm, i) {
            i = i | 0; if (!playing() || !uid || i < 0 || i >= NAMES.length) return false;
            const r = entry(table(), String(uid), nm); if (r.a[i]) return false;
            A.apply(String(uid), nm, i, Date.now());
            send({ tipo: 'juego_logro', uid: String(uid), n: r.n, i: i, t: r.a[i] });
            return true;
        },
        has: function (i, uid) { const r = table()[uid || myUid()]; return !!(r && r.a && r.a[i]); },
        // de otro jugador (multijugador)
        apply: function (uid, nm, i, ts) {
            if (!uid) return;
            const r = entry(table(), String(uid), nm);
            if (i == null) { remember(); return; }
            i = i | 0; if (i < 0 || i >= NAMES.length || r.a[i]) return;
            r.a[i] = Number(ts) || Date.now();
            remember(); dirty();
            if (playing() && uid !== myUid()) toast(i, r.n);
        },
        // juntar una tabla entera (la del anfitrión, o la copia al salir de jugar)
        merge: function (t) {
            if (!t || typeof t !== 'object') return;
            const mine = table();
            Object.keys(t).forEach(function (uid) {
                const o = t[uid]; if (!o || typeof o !== 'object') return;
                const r = entry(mine, uid, o.n);
                Object.keys(o.a || {}).forEach(function (k) { if (!r.a[k]) r.a[k] = o.a[k]; });
            });
            remember();
        },
        table: function () { return table(); },
        // al empezar a jugar: entro a la lista (aunque no tenga logros todavía)
        start: function () { entry(table(), myUid(), myName()); remember(); },
        afterRestore: function () { const k = keep; A.merge(k); },
        // la lista para el menú: [{ uid, name, count, a }] de más logros a menos
        ranking: function () {
            const t = table();
            return Object.keys(t).map(function (uid) { const r = t[uid] || {}; const a = r.a || {}; return { uid: uid, name: String(r.n || 'Player'), count: Object.keys(a).filter(function (k) { return a[k]; }).length, a: a }; })
                .sort(function (x, y) { return y.count - x.count || x.name.localeCompare(y.name); });
        }
    };
})();

// ====================================================================================================
// ▼▼▼ 🩺 ESTADO DEL SERVIDOR (/tps · el foquito de la lista de jugadores · Pausa > Jugadores)
//  El servidor corre en el navegador del anfitrión: el navegador no deja ver el % real del CPU, así que se mide lo que
//  importa para el lag: cuántos pasos por segundo da el juego (TPS, lo normal 50) y cuánto tarda cada paso
//  ("uso del juego": 20 ms por paso = 100 %). El anfitrión lo mide y se lo manda a todos cada 2 segundos.
// ====================================================================================================
(function () {
    'use strict';
    const tr = (k, fb) => (typeof window.tmsg === 'function' ? window.tmsg(k, fb) : fb);
    const P = () => window.mbwPlay, S = () => (window.mbwPlay && window.mbwPlay.state) || null, M = () => window.mbwMpPlay;
    const HIST = 60;
    const ST = window.mbwSrvStat = { cur: null, hist: [], at: 0, redSince: 0, warnAt: 0, sentAt: 0 };
    let last = performance.now(), spikes = [], longObs = false;
    try {                                                                  // (los tirones: el navegador trabado 150 ms o más)
        new PerformanceObserver(function (list) { list.getEntries().forEach(function (e) { if (e.duration >= 150) spikes.push(Date.now()); }); }).observe({ type: 'longtask', buffered: false });
        longObs = true;
    } catch (e) { /* (este navegador no lo tiene: se usa el paso más lento) */ }
    const isMp = () => { const s = S(); return !!(s && s.mp); };
    const amHost = () => !isMp() || !!(M() && M().role === 'host');
    const myName = () => localStorage.getItem('mbw_username') || 'Player';
    function players() { try { return M() && M().playerList ? M().playerList().filter(function (p) { return p.online; }) : []; } catch (e) { return []; } }
    function hostName() { if (!isMp()) return myName(); const h = players().find(function (p) { return p.host; }); return h ? String(h.name || '?') : '?'; }
    function level(c) {
        if (!c) return 'none';
        if (c.tps >= 45 && c.use < 80) return 'ok';
        if (c.tps >= 30 && c.use < 100) return 'slow';
        return 'lag';
    }
    const DOT = { ok: '🟢', slow: '🟡', lag: '🔴', none: '⚪' };
    function levelText(l) { return l === 'ok' ? tr('srv_ok', 'Running well') : l === 'slow' ? tr('srv_slow', 'A bit slow') : l === 'lag' ? tr('srv_lag', 'Lagging') : tr('srv_none', 'No data yet'); }
    function cause(c) {                                                    // (la causa más probable del lag)
        if (!c) return '';
        if (c.mobs > 150) return tr('srv_cause_mobs', 'There are {n} mobs loaded.').replace('{n}', c.mobs);
        if (c.parts > 300) return tr('srv_cause_parts', 'There are a lot of particles ({n}): explosions, fire or water.').replace('{n}', c.parts);
        if (c.npcs > 6) return tr('srv_cause_npcs', 'There are {n} NPCs playing.').replace('{n}', c.npcs);
        if (c.drops > 200) return tr('srv_cause_drops', 'There are {n} items on the ground.').replace('{n}', c.drops);
        if (c.sp > 5) return tr('srv_cause_spikes', "The host's computer froze {n} times in the last minute (other tabs or programs open?).").replace('{n}', c.sp);
        return tr('srv_cause_pc', "The host's computer is slow: closing other tabs or programs can help.");
    }
    function pushHist(c) { ST.hist.push({ tps: c.tps, use: c.use, t: Date.now() }); while (ST.hist.length > HIST) ST.hist.shift(); }
    function sample() {
        const s = S(), pp = P();
        if (!s || !s.playing || !pp || !pp.perf) { last = performance.now(); ST.hist.length = 0; ST.cur = null; return; }
        const PF = pp.perf, now = performance.now(), el = Math.max(1, now - last); last = now;
        if (s.paused && !s.mp) { PF.n = PF.ms = PF.max = 0; return; }   // (⏸ jugando solo, el juego en pausa no cuenta)
        const tps = Math.min(50, PF.n * 1000 / el), mspt = PF.n ? PF.ms / PF.n : 0, peak = PF.max;
        PF.n = 0; PF.ms = 0; PF.max = 0;
        if (!longObs && peak > 150) spikes.push(Date.now());
        const cut = Date.now() - 60000; spikes = spikes.filter(function (t) { return t > cut; });
        if (amHost()) {
            let npcs = 0; try { const N = pp.npc; if (N && N.on && N.on()) npcs = N.list().filter(function (q) { return q.mob; }).length; } catch (e) { /* nada */ }
            const c = {
                tps: Math.round(tps * 10) / 10, use: Math.round(mspt / 20 * 100), ms: Math.round(mspt * 10) / 10, peak: Math.round(peak), sp: spikes.length,
                mobs: (typeof mbwom !== 'undefined' && mbwom.mobs) ? Object.keys(mbwom.mobs).length : 0, npcs: npcs,
                parts: (s.parts || []).length, drops: (s.drops || []).length, pl: isMp() ? players().length : 1,
                mem: (performance.memory && performance.memory.usedJSHeapSize) ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
                cores: navigator.hardwareConcurrency || null, host: hostName()
            };
            ST.cur = c; ST.at = Date.now(); pushHist(c);
            if (isMp() && Date.now() - ST.sentAt >= 2000 && typeof window.enviarMensajeEnRed === 'function') { ST.sentAt = Date.now(); window.enviarMensajeEnRed(Object.assign({ tipo: 'juego_srvstat' }, c)); }
            warn(c);
        } else if (Date.now() - ST.at > 7000) ST.cur = null;             // (el anfitrión dejó de mandar: sin datos)
        paint();
    }
    // ⚠ (solo el anfitrión) si lleva más de 10 segundos con lag, un aviso con la causa (máximo 1 por minuto)
    function warn(c) {
        if (level(c) !== 'lag') { ST.redSince = 0; return; }
        const now = Date.now(); if (!ST.redSince) ST.redSince = now;
        if (now - ST.redSince < 10000 || now - ST.warnAt < 60000) return;
        ST.warnAt = now;
        const t = '⚠ ' + (isMp() ? tr('srv_warn', 'The server is lagging: {cause}') : tr('srv_warn_solo', 'Your game is lagging: {cause}')).replace('{cause}', cause(c)) + ' (/tps)';
        try { if (window.mbwPlayK && window.mbwPlayK.say) window.mbwPlayK.say('[INFO] ' + t); } catch (e) { /* nada */ }
        if (isMp() && typeof window.mpToast === 'function') window.mpToast('🩺 ' + tr('srv_title', 'Server status'), t);
    }
    ST.recv = function (d) {                                               // (los demás: lo que manda el anfitrión)
        const c = { tps: Number(d.tps) || 0, use: Number(d.use) || 0, ms: Number(d.ms) || 0, peak: Number(d.peak) || 0, sp: Number(d.sp) || 0, mobs: Number(d.mobs) || 0, npcs: Number(d.npcs) || 0,
            parts: Number(d.parts) || 0, drops: Number(d.drops) || 0, pl: Number(d.pl) || 0, mem: d.mem == null ? null : Number(d.mem), cores: d.cores == null ? null : Number(d.cores), host: String(d.host || d.autor || '?').slice(0, 40) };
        ST.cur = c; ST.at = Date.now(); pushHist(c); paint();
    };
    ST.level = function () { return level(ST.cur); };
    ST.paint = function () { paint(); };
    function summary(c) { return c ? Math.round(c.tps) + ' TPS · ' + c.use + ' %' : '—'; }
    // 💡 el foquito arriba de la lista de jugadores (a la derecha, en partidas)
    function paint() {
        const head = document.querySelector('#mbw-play-hud .ph-ptab .ph-pt-head');
        if (head) {
            let b = head.querySelector('.ph-pt-srv');
            if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'ph-pt-srv'; b.onclick = function (e) { e.stopPropagation(); ST.open(); }; head.appendChild(b); }
            const l = level(ST.cur);
            b.textContent = DOT[l] + ' ' + summary(ST.cur);
            b.title = tr('srv_title', 'Server status') + ': ' + levelText(l);
            b.dataset.l = l;
        }
        if (document.getElementById('srv-ov')) render();
    }
    // 🪟 la ventanita
    ST.open = function () {
        let o = document.getElementById('srv-ov'); if (o) o.remove();
        o = document.createElement('div'); o.id = 'srv-ov'; o.className = 'mk-of-overlay srv-ov';
        ['pointerdown', 'keydown', 'keyup', 'wheel'].forEach(function (n) { o.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'keydown' && e.key === 'Escape') o.remove(); }); });
        o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
        const box = document.createElement('div'); box.className = 'mk-of-box srv-box'; o.appendChild(box);
        document.body.appendChild(o);
        render();
        return true;
    };
    function render() {
        const o = document.getElementById('srv-ov'); if (!o) return;
        const box = o.querySelector('.srv-box'), c = ST.cur, l = level(c), mp = isMp();
        box.textContent = '';
        const h = document.createElement('div'); h.className = 'mk-of-title'; h.textContent = '🩺 ' + (mp ? tr('srv_title', 'Server status') : tr('srv_title_solo', 'Your game'));
        const x0 = document.createElement('button'); x0.type = 'button'; x0.className = 'mk-of-x'; x0.textContent = '✕'; x0.onclick = function () { o.remove(); };
        h.appendChild(x0); box.appendChild(h);
        const big = document.createElement('div'); big.className = 'srv-big srv-' + l;
        big.textContent = DOT[l] + ' ' + levelText(l); box.appendChild(big);
        if (mp) { const hn = document.createElement('div'); hn.className = 'srv-host'; hn.textContent = '👑 ' + tr('srv_host', 'Running on the computer of: {name}').replace('{name}', c ? c.host : hostName()); box.appendChild(hn); }
        if (c && l !== 'ok') { const ca = document.createElement('div'); ca.className = 'srv-cause'; ca.textContent = tr('srv_cause', 'Possible cause:') + ' ' + cause(c); box.appendChild(ca); }
        const g = document.createElement('div'); g.className = 'srv-grid';
        const tile = function (label, val, bad, tip) { const t = document.createElement('div'); t.className = 'srv-tile' + (bad ? ' bad' : ''); if (tip) t.title = tip; const v = document.createElement('b'); v.textContent = val; const k = document.createElement('span'); k.textContent = label; t.appendChild(v); t.appendChild(k); g.appendChild(t); };
        const M0 = M(), myPing = mp && M0 && M0.role !== 'host' ? (M0.ping | 0) : null;
        tile(tr('srv_use', 'Game load (like CPU)'), c ? c.use + ' %' : '—', c && c.use >= 100, tr('srv_use_tip', 'How much of the 20 ms of each step is used. Over 100 % the game slows down.'));
        tile(tr('srv_tps', 'Steps per second (TPS)'), c ? Math.round(c.tps) + ' / 50' : '—', c && c.tps < 45);
        tile(tr('srv_ms', 'Time per step'), c ? c.ms + ' ms' : '—', c && c.ms > 20);
        tile(tr('srv_spikes', 'Freezes (last minute)'), c ? String(c.sp) : '—', c && c.sp > 3);
        if (myPing != null) tile(tr('srv_ping', 'Your ping'), myPing + ' ms', myPing > 250);
        if (mp) tile(tr('srv_players', 'Players'), c ? String(c.pl) : '—');
        tile(tr('srv_mobs', 'Mobs loaded'), c ? String(c.mobs) : '—', c && c.mobs > 150);
        tile(tr('srv_npcs', 'NPCs'), c ? String(c.npcs) : '—', c && c.npcs > 6);
        tile(tr('srv_parts', 'Particles'), c ? String(c.parts) : '—', c && c.parts > 300);
        tile(tr('srv_drops', 'Items on the ground'), c ? String(c.drops) : '—', c && c.drops > 200);
        if (c && c.mem != null) tile(tr('srv_mem', 'Memory used'), c.mem + ' MB', c.mem > 1500);
        if (c && c.cores) tile(tr('srv_cores', 'Processor cores'), String(c.cores));
        box.appendChild(g);
        // 📈 los últimos 60 segundos
        const gl = document.createElement('div'); gl.className = 'srv-glabel'; gl.innerHTML = '';
        const a1 = document.createElement('span'); a1.className = 'srv-k tps'; a1.textContent = 'TPS'; const a2 = document.createElement('span'); a2.className = 'srv-k use'; a2.textContent = tr('srv_use_short', 'Load %');
        const a3 = document.createElement('span'); a3.className = 'srv-gt'; a3.textContent = tr('srv_graph', 'Last 60 seconds');
        gl.appendChild(a3); gl.appendChild(a1); gl.appendChild(a2); box.appendChild(gl);
        const cv = document.createElement('canvas'); cv.className = 'srv-graph'; cv.width = 480; cv.height = 120; box.appendChild(cv);
        drawGraph(cv);
        const note = document.createElement('div'); note.className = 'srv-note';
        note.textContent = mp ? tr('srv_note', "The server runs in the host's browser. Browsers don't show the real CPU %, so the game load says how busy the game keeps that computer.") : tr('srv_note_solo', "Browsers don't show the real CPU %, so the game load says how busy the game keeps your computer.");
        box.appendChild(note);
    }
    function drawGraph(cv) {
        const g = cv.getContext('2d'), W = cv.width, H = cv.height, L = ST.hist;
        g.clearRect(0, 0, W, H);
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, W, H);
        g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1;
        [.25, .5, .75].forEach(function (f) { g.beginPath(); g.moveTo(0, Math.round(H * f) + .5); g.lineTo(W, Math.round(H * f) + .5); g.stroke(); });
        // (la raya del 100 %: arriba de ella hay lag)
        const y100 = H - H * (100 / 150);
        g.strokeStyle = 'rgba(255,120,90,.45)'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, y100); g.lineTo(W, y100); g.stroke(); g.setLineDash([]);
        if (L.length < 2) return;
        const span = 60000, t1 = Date.now(), xOf = function (t) { return W - (t1 - t) / span * W; };
        const line = function (col, val) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); L.forEach(function (p, i) { const x = xOf(p.t), y = H - 3 - val(p) * (H - 6); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); };
        line('#5fd35f', function (p) { return Math.max(0, Math.min(1, p.tps / 50)); });
        line('#ffad4a', function (p) { return Math.max(0, Math.min(1, p.use / 150)); });
    }
    // (Pausa > Jugadores: una fila con el estado y "Ver")
    ST.row = function () {
        const r = document.createElement('div'); r.className = 'pm-srv-row';
        const l = level(ST.cur);
        const t = document.createElement('span'); t.className = 'pm-srv-t'; t.textContent = DOT[l] + ' ' + tr('srv_title', 'Server status') + ': ' + levelText(l) + (ST.cur ? ' · ' + summary(ST.cur) : ''); r.appendChild(t);
        const b = document.createElement('button'); b.type = 'button'; b.className = 'pm-srv-btn'; b.textContent = tr('srv_view', 'View'); b.onclick = function () { ST.open(); }; r.appendChild(b);
        return r;
    };
    setInterval(sample, 1000);
})();
