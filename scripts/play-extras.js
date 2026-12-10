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
        const out = (o, extra, dmg) => [o[0], o[1], dmg != null ? dmg : (o[2] || 0), extra != null ? extra : clone(o[3] || {})];
        const modOn = (id) => { try { return !!(window.mbwPlay && window.mbwPlay.mods && window.mbwPlay.mods.on(id)); } catch (e) { return false; } };
        for (let r = 0; r < R.length; r++) {
            const rc = R[r], t = rc.t;
            if (rc.mod && !modOn(rc.mod)) continue;                       // 🧩 (receta de un mod que no está puesto)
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
