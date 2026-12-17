// ==========================================================
// 🌑 OSCURIDAD BAJO TIERRA + ✨ AURAS DE LUZ + 🗺️ FRANJA DE BIOMAS   (solo visual: nada de esto se guarda en el mundo)
//
// · Oscuridad: en el Overworld, mientras más abajo, más oscuro. Y 90 = la oscuridad más leve, Y 66 (y más abajo) = la más oscura.
//   Se apaga / prende en la pestaña View (grupo "Darkness"); viene prendida. La primera vez que alguien la ve, sale un aviso
//   que dice que se puede apagar ahí (y un botón para apagarla en ese momento).
// · Auras: alrededor del jugador y de algunas luces la oscuridad no llega (un círculo con borde suave):
//     antorcha = radio grande · antorcha de redstone = radio chico · lámpara de redstone encendida y jack o'lantern = radio grande
//     coral lantern = radio grande y además un brillo magenta · odd torch = al revés: hace un círculo de OSCURIDAD mediano.
//     glowstone, fuego, lava y ácido = la misma luz que la antorcha (radio grande, sin color).
// · Biomas: una franja de colores arriba del mundo con el bioma de cada columna (biomeList del mundo). Pestaña View, grupo "Biomes".
//
// Cómo se dibuja (rápido): se arma una imagen chiquita con UN píxel por cuadro del mundo (negro con más o menos transparencia)
// y se estira sobre la pantalla con suavizado, así las orillas quedan en degradado. Solo se rehace cuando la cámara cambia de cuadro,
// cuando se edita algo o cuando se mueve el jugador.
// ==========================================================
(function () {
    'use strict';

    const KEY = { dark: 'mbw_darkness', biomes: 'mbw_show_biomes', notice: 'mbw_dark_notice_seen', map: 'mbw_light_map', level: 'mbw_dark_level' };
    function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function write(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* no se recuerda */ } }
    function tr(k, fb, vars) { return typeof window.tmsg === 'function' ? window.tmsg(k, fb, vars) : fb; }

    const D = window.mbwDarkness = {
        on: read(KEY.dark) !== '0',            // de fábrica: prendida
        biomes: read(KEY.biomes) === '1',
        map: read(KEY.map) === '1',            // 🔆 Vista de luz: mapa de calor con cuánta luz recibe cada zona (apagada de fábrica)
        TOP: 90, BOTTOM: 66,                   // Y donde empieza (lo más leve) y donde ya es lo más oscuro
        SPACE: 270, SPACE_FULL: 300,           // el espacio: desde Y 270 el cielo se va oscureciendo hasta quedar lo más oscuro en Y 300
        MIN: 0.14, MAX: 0.86,                  // qué tan oscuro en Y 90 y en Y 66 (1 = negro) — cambia con "Darkness opacity" (Configuration > Display)
        level: 86,                             // "Darkness opacity" en % (0 = nada, 100 = negro total en lo más hondo). De fábrica 86 %
        rev: 0,                                // sube cada vez que se edita el mundo (para rehacer la imagen)
        stats: { builds: 0, lights: 0, maxAlpha: 0, drawn: false }
    };

    // Las luces (radio en cuadros). "dark" = en vez de quitar oscuridad, la pone (odd torch). "color" = brillo de color.
    const LIGHTS = {
        torch: { r: 6.5 },
        redstone: { r: 3.5 },
        lamp: { r: 6.5 },
        jack: { r: 6.5 },
        coral: { r: 6, color: [255, 70, 225], glow: 0.6 },
        glowstone: { r: 6.5 },                 // glowstone, lava y ácido: la misma luz que la antorcha
        fire: { r: 6.5 },                      // el fuego también: como una antorcha
        lava: { r: 6.5, group: 3 },            // group: en lagos grandes, una luz por cada cuadro de 3 x 3 (rápido)
        acid: { r: 6.5, group: 3 },
        odd: { r: 4.5, dark: 0.75 },
        player: { r: 3.5 },
        // ✨ luces que se mueven (los disparos de energía del mod MegaMan X, la explosión del creeper de Better Mobs): window.mbwDynLights()
        dynS: { r: 3, color: [255, 235, 110], glow: 0.45 },
        dynG: { r: 4.5, color: [120, 255, 110], glow: 0.55 },
        dynB: { r: 5.5, color: [90, 190, 255], glow: 0.6 },
        dynP: { r: 7, color: [255, 90, 220], glow: 0.45 },
        dynO: { r: 9, color: [255, 170, 60], glow: 0.7 }
    };
    D.LIGHTS = LIGHTS;
    // 🎚️ Qué tan opaca se ve la oscuridad: el % es lo más oscuro (Y 66 y más abajo); arriba (Y 90) queda en la misma proporción que antes
    function applyLevel(v) {
        v = Math.round(Number(v));
        if (!isFinite(v)) v = 86;
        v = Math.max(0, Math.min(100, v));
        D.level = v;
        D.MAX = v / 100;
        D.MIN = D.MAX * (0.14 / 0.86);
        LIGHTS.odd.dark = Math.min(0.75, D.MAX);            // la odd torch tampoco pasa de lo que elegiste
        return v;
    }
    { const saved = read(KEY.level); applyLevel(saved === null || saved === '' ? 86 : saved); }
    let lightOf = null;   // Map: dibujo del bloque (de texturesMap) -> tipo de luz
    function buildLightMap() {
        const TM = window.texturesMap;
        if (!TM) return null;
        const m = new Map();
        const add = (keys, kind) => keys.forEach(k => { if (TM[k]) m.set(TM[k], kind); });
        add(['th_1', 'th_2', 'th_3', 'th'], 'torch');
        add(['rstorch', 'rstorch_1', 'rstorch_2', 'rstorch_3'], 'redstone');
        add(['ortorch_1', 'ortorch_2', 'ortorch_3', 'ortorch'], 'odd');
        add(['light_true'], 'lamp');
        add(['jl'], 'jack');
        add(['lant_1', 'lant_2', 'lant_3', 'lant'], 'coral');
        add(['glow'], 'glowstone');
        add(['fire'], 'fire');
        // el fuego es animado: en el mundo cada bloque de fuego guarda la "señal" de su animación (scripts/rendering.js)
        if (window.blockAnim && window.blockAnim.live && window.blockAnim.live.fire) m.set(window.blockAnim.live.fire, 'fire');
        const liquid = (base, kind) => Object.keys(TM).forEach(k => { if (k === base || new RegExp('^' + base + '_[0-9]+n?$').test(k)) m.set(TM[k], kind); });
        liquid('la', 'lava');
        liquid('ad', 'acid');
        // agua, lava y ácido animados: en el mundo guardan su señal viva (scripts/rendering.js)
        if (window.blockAnim && window.blockAnim.liqLive) window.blockAnim.liqLive.forEach(function (mk) { if (mk.lq === 'la') m.set(mk, 'lava'); else if (mk.lq === 'ad') m.set(mk, 'acid'); });
        return m;
    }
    D.lightKindAt = function (x, y) {
        if (!lightOf) lightOf = buildLightMap();
        const wc = window.worldCache;
        const o = wc && wc[x] ? wc[x][y] : null;
        return o && lightOf ? (lightOf.get(o) || null) : null;
    };

    // Qué tan oscuro es la fila Y (0 = nada, 1 = negro), sin contar luces
    //  🎮 En el Modo Jugar es MUCHO más oscuro (casi negro en lo más hondo): sin antorchas casi no se ve, como en el juego.
    //     Se respeta "Darkness opacity": 86 % en el editor → 97 % jugando (lo que falta para llegar a negro se reduce a la quinta parte).
    D.PLAY_K = 0.8;
    function maxNow() { return window.mbwPlaying && D.MAX > 0 ? D.MAX + (1 - D.MAX) * D.PLAY_K : D.MAX; }
    function minNow() { return window.mbwPlaying && D.MAX > 0 ? maxNow() * 0.35 : D.MIN; }
    D.maxNow = maxNow;
    D.darkAt = function (y) {
        const MX = maxNow(), MN = minNow();
        if (y >= D.SPACE) return MX * Math.min(1, (y - D.SPACE + 1) / (D.SPACE_FULL - D.SPACE + 1));   // espacio: más oscuro entre más arriba
        if (y > D.TOP) return 0;
        if (y <= D.BOTTOM) return MX;
        return MN + (MX - MN) * (D.TOP - y) / (D.TOP - D.BOTTOM);
    };

    function scene() { return (typeof mbwom !== 'undefined' && mbwom.currentScene) ? mbwom.currentScene : 1; }
    function ready() {
        return typeof mbwom !== 'undefined' && mbwom.scene && window.worldCache && typeof camera !== 'undefined' && typeof tileSize !== 'undefined' && tileSize > 0 && typeof canvas !== 'undefined';
    }
    function playerTile() {
        const w = (typeof mbwom !== 'undefined') ? mbwom.world : null;
        if (!w || w.worldX === undefined || w.worldY === undefined) return null;
        if ((w.scene || 1) !== scene()) return null;
        const px = Number(w.worldX), py = -Number(w.worldY);
        if (!isFinite(px) || !isFinite(py)) return null;
        return { x: px, y: py + 1 };       // el centro del cuerpo (los pies + 1 cuadro)
    }

    // 🎮 los otros jugadores de la partida (Modo Jugar en multijugador): cada uno también lleva su aura de luz
    function remoteTiles() {
        if (!window.mbwPlaying) return [];
        const M = window.mbwMpPlay, out = [], now = Date.now(), sc = scene();
        if (M && M.on && M.remotes) Object.keys(M.remotes).forEach(function (k) {
            const r = M.remotes[k];
            if (!r || r.s !== sc || r.d || now - r.t > 3500) return;
            const x = Number(r.tx), y = -Number(r.ty);
            if (isFinite(x) && isFinite(y)) out.push({ x: x, y: y + 1 });
        });
        // 🤖 (mod NPCs) también llevan su aura de luz, como cualquier jugador
        try {
            const P = window.mbwPlay && window.mbwPlay.npc, L = mbwom.mobs || {};
            if (P && P.isNpc) for (const id in L) {
                const m = L[id]; if (!P.isNpc(m) || m.dead > 0) continue;
                const x = Number(m.x), y = -Number(m.y);
                if (isFinite(x) && isFinite(y)) out.push({ x: x, y: y + 1 });
            }
        } catch (e) { /* nada */ }
        // ✨ luces que se mueven (mods): { x, y (hacia arriba), kind: 'dynS' | 'dynG' | 'dynB' | 'dynP' | 'dynO' }
        try { const f = window.mbwDynLights; if (typeof f === 'function') (f() || []).forEach(function (q) { if (q && isFinite(q.x) && isFinite(q.y) && LIGHTS[q.kind]) out.push({ x: q.x, y: q.y, kind: q.kind }); }); } catch (e) { /* nada */ }
        return out;
    }
    D.remoteTiles = remoteTiles;

    // ---------------------------------------------------------
    // 🔆 VISTA DE LUZ = ¿DÓNDE PUEDEN APARECER MONSTRUOS? (la regla exacta del juego)
    //   Game.ifDark(x, y): se cuentan las luces en un cuadrado de 11 × 11 alrededor (5 para cada lado):
    //     antorcha (th), jack o'lantern (jl), coral lantern (lant) y lámpara de redstone ENCENDIDA (light) = +1 · odd torch = −1.
    //     (glowstone, fuego, lava, antorcha de redstone... NO cuentan: no impiden que salgan monstruos)
    //     · más de 0 → hay luz: aquí NO salen   · menos de 0 → oscuro siempre (la odd torch)
    //     · 0 → depende: en Y 270 o más (el espacio) nunca; de día (y sin tormenta) arriba de Y 70 (Y 80 si llueve) tampoco;
    //       de noche o en una tormenta, sí.
    //   Entity_Mob.findSpawnArea("dark", ...): el monstruo sale PARADO en un cuadro libre (que se pueda atravesar, sin líquido) con
    //   un bloque firme debajo (que no sea hojas) y el de arriba libre también (zombi, esqueleto, creeper: 2 de alto).
    //   En el Nether y el End la luz no importa: los monstruos de ahí salen en cualquier piso libre.
    //   Colores: rojo = salen de día y de noche · amarillo = solo de noche (o en tormenta) · sin color = aquí no salen.
    // ---------------------------------------------------------
    const SP_LIGHT = { th: 1, jl: 1, lant: 1 };
    function pdata(t) { const B = window.MB_PLAY_DATA && window.MB_PLAY_DATA.blocks; return B ? B[t] : null; }
    function passable(t) { if (!t || t === 'air') return true; const d = pdata(t); return !!(d && d.walkThroughBlockHit === true && !d.liquid) && t !== 'wr' && t !== 'sw' && t !== 'la' && t !== 'ad'; }
    function firmFloor(t) { if (!t || t === 'air' || t.slice(0, 2) === 'lv') return false; const d = pdata(t); return !(d && d.walkThroughBlockHit === true); }
    function lampOn(x, y) { const hs = mbwom.hasSignal; const v = hs && hs['blockX' + x + 'Y' + y]; return Array.isArray(v) ? Number(v[0]) !== 0 : !!v; }
    // códigos por cuadro: 0 = no salen, 1 = solo de noche, 2 = de día y de noche
    function spawnCodes(X0, Y0, w, h) {
        const sc = mbwom.scene || [], S2 = scene(), R = 5;
        const W2 = w + 2 * R, H2 = h + 2 * R;
        // suma acumulada de luces (+1) y odd torches (−1) para contar el cuadrado de 11 × 11 de cada cuadro de un jalón
        const P = new Int32Array((W2 + 1) * (H2 + 1));
        for (let j = 0; j < H2; j++) {
            const y = Y0 - R + j;
            let row = 0;
            for (let i = 0; i < W2; i++) {
                const x = X0 - R + i, col = sc[x];
                const t = (col && y >= 0) ? col[y] : null;
                let v = 0;
                if (t) { if (SP_LIGHT[t]) v = 1; else if (t === 'ortorch') v = -1; else if (t === 'light' && lampOn(x, y)) v = 1; }
                row += v;
                P[(j + 1) * (W2 + 1) + (i + 1)] = P[j * (W2 + 1) + (i + 1)] + row;
            }
        }
        const sum = function (i0, j0, i1, j1) { return P[(j1 + 1) * (W2 + 1) + (i1 + 1)] - P[j0 * (W2 + 1) + (i1 + 1)] - P[(j1 + 1) * (W2 + 1) + i0] + P[j0 * (W2 + 1) + i0]; };
        const w0 = mbwom.world || {}, rain = Number(w0.raining) || 0;
        const dayLine = rain === 1 ? 80 : 70;
        const out = new Uint8Array(w * h);                            // fila j = Y1 - j (como la imagen de la oscuridad)
        const Y1 = Y0 + h - 1;
        for (let j = 0; j < h; j++) {
            const y = Y1 - j; if (y < 1) continue;
            for (let i = 0; i < w; i++) {
                const x = X0 + i, col = sc[x]; if (!col) continue;
                if (!firmFloor(col[y - 1]) || !passable(col[y]) || !passable(col[y + 1])) continue;
                let code;
                if (S2 !== 1) code = 2;                                // Nether / End: la luz no importa
                else {
                    const jj = h - 1 - j, c = sum(i, jj, i + 2 * R, jj + 2 * R);   // (el cuadrado de 11 × 11 centrado en x, y)
                    if (c > 0) code = 0;
                    else if (c < 0) code = 2;
                    else if (y >= 270) code = 0;
                    else if (rain === 2) code = 2;                     // tormenta: oscuro en todos lados
                    else code = y >= dayLine ? 1 : 2;
                }
                out[j * w + i] = code;
            }
        }
        return out;
    }
    D.spawnCodes = spawnCodes;
    // ¿qué pasa en este cuadro? (para el texto de abajo a la izquierda)
    D.spawnAt = function (x, y) {
        x = Math.floor(x); y = Math.floor(y);
        const c = spawnCodes(x, y, 1, 1)[0];
        return c;
    };
    const SP_COL = [null, [255, 205, 40, 110], [235, 40, 40, 125]];

    // ---------------------------------------------------------
    // La imagen de la oscuridad (1 píxel = 1 cuadro)
    // ---------------------------------------------------------
    const mask = document.createElement('canvas');
    const mctx = mask.getContext('2d');
    let maskKey = '', maskInfo = null, lastForce = 0;
    const cacheIds = new WeakMap(); let cacheSeq = 0;
    function cacheId(o) { if (!o) return 0; let id = cacheIds.get(o); if (!id) { id = ++cacheSeq; cacheIds.set(o, id); } return id; }

    // 🎮 (jugando) Pausa > Opciones > Rendimiento: sombras (suaves / simples / no) · luz (suave / por bloques) · calidad de las luces
    function popt(k) { return typeof mbwPlayOpt === 'function' ? mbwPlayOpt(k) : undefined; }
    function build(X0, Y0, w, h, far) {
        if (!lightOf) lightOf = buildLightMap();
        const SH = popt('shadows'), LQ = popt('lightQ');
        const A = new Float32Array(w * h);
        const Y1 = Y0 + h - 1;
        const MAP = !!D.map;
        let any = MAP;
        const NIGHT = D.night || 0;
        for (let j = 0; j < h; j++) {                      // fila j de la imagen = Y1 - j en el mundo (arriba en la pantalla = Y más alto)
            const a = Math.max(D.on && SH !== 'off' ? D.darkAt(Y1 - j) : 0, NIGHT);   // 🌙 de noche (Modo Jugar) todo se oscurece un poco
            if (a > 0) any = true;
            if (a === 0) continue;
            for (let i = 0; i < w; i++) A[j * w + i] = a;
        }
        // luces cercanas (también las que están un poco fuera de la pantalla: su círculo se alcanza a ver)
        const R = 7;
        const wc = window.worldCache || [];
        const found = [], groups = new Set();
        const xa = Math.max(0, X0 - R), xb = Math.min(wc.length - 1, X0 + w - 1 + R);
        const ya = Math.max(0, Y0 - R), yb = Y1 + R;
        if (lightOf && lightOf.size && SH !== 'simple') {            // (sombras "simples": sin los círculos de luz de antorchas)
            for (let x = xa; x <= xb; x++) {
                const col = wc[x];
                if (!col) continue;
                const top = Math.min(col.length - 1, yb);
                for (let y = ya; y <= top; y++) {
                    const o = col[y];
                    if (o === undefined || o === null) continue;
                    const k = lightOf.get(o);
                    if (!k) continue;
                    const g = LIGHTS[k].group;
                    if (g) {                                       // lava / ácido: una luz por grupo de g x g cuadros
                        const gk = k + ':' + Math.floor(x / g) + ':' + Math.floor(y / g);
                        if (groups.has(gk)) continue;
                        groups.add(gk);
                    }
                    found.push({ x: x + 0.5, y: y + 0.5, kind: k });
                }
            }
        }
        const pt = playerTile();
        if (pt) found.push({ x: pt.x, y: pt.y, kind: 'player' });
        remoteTiles().forEach(function (q) { found.push({ x: q.x, y: q.y, kind: q.kind || 'player' }); });
        if (!far) { D.lastA = A; D.lastX0 = X0; D.lastY1 = Y1; D.lastW = w; D.lastH = h; }   // (para decir el % de luz bajo el mouse)
        // calidad de las luces: media = las 24 más cercanas al centro, baja = las 10 más cercanas (y sin brillo de color)
        const LMAX = LQ === 'low' ? 10 : LQ === 'medium' ? 24 : 0;
        if (LMAX && found.length > LMAX) {
            const cx = X0 + w / 2, cy = Y0 + h / 2, d2 = function (q) { return (q.x - cx) * (q.x - cx) + (q.y - cy) * (q.y - cy); };
            const pl = found.filter(function (q) { return q.kind === 'player'; });
            const rest = found.filter(function (q) { return q.kind !== 'player'; }).sort(function (p, q) { return d2(p) - d2(q); }).slice(0, Math.max(0, LMAX - pl.length));
            found.length = 0; pl.concat(rest).forEach(function (q) { found.push(q); });
        }
        D.stats.lights = found.length;
        // primero las que quitan oscuridad, después las odd torch (su oscuridad gana)
        found.sort((p, q) => (LIGHTS[p.kind].dark ? 1 : 0) - (LIGHTS[q.kind].dark ? 1 : 0));
        const base = A.slice();                             // la oscuridad sin luces (el brillo de color se nota más donde está oscuro)
        let G = null;                                       // brillo de color (lava, ácido, glowstone, coral lantern): R, G, B por cuadro
        for (let n = 0; n < found.length; n++) {
            const L = found[n], def = LIGHTS[L.kind];
            const r = def.r, core = r * 0.4;
            const i0 = Math.max(0, Math.floor(L.x - r - X0)), i1 = Math.min(w - 1, Math.ceil(L.x + r - X0));
            const j0 = Math.max(0, Math.floor(Y1 - (L.y + r))), j1 = Math.min(h - 1, Math.ceil(Y1 - (L.y - r)));
            for (let j = j0; j <= j1; j++) {
                const cy = Y1 - j + 0.5;
                for (let i = i0; i <= i1; i++) {
                    const cx = X0 + i + 0.5;
                    const d = Math.sqrt((cx - L.x) * (cx - L.x) + (cy - L.y) * (cy - L.y));
                    if (d >= r) continue;
                    const s = d <= core ? 1 : 1 - (d - core) / (r - core);      // 1 en el centro → 0 en la orilla
                    const k = j * w + i;
                    if (def.dark) { const v = def.dark * s; if (v > A[k]) { A[k] = v; any = true; } }
                    else A[k] = A[k] * (1 - s);
                    if (def.color && !far && LQ !== 'low') {
                        if (!G) G = new Float32Array(w * h * 3);
                        const wgt = s * def.glow * (0.55 + 0.45 * (D.MAX > 0 ? Math.min(1, base[k] / maxNow()) : 0));   // (también se nota a plena luz: un halo de color)
                        G[k * 3] += def.color[0] * wgt; G[k * 3 + 1] += def.color[1] * wgt; G[k * 3 + 2] += def.color[2] * wgt;
                    }
                }
            }
        }
        // el brillo de color también se arma una sola vez (1 píxel por cuadro, estirado con suavizado)
        let glowOk = false;
        if (G) {
            if (gmask.width !== w || gmask.height !== h) { gmask.width = w; gmask.height = h; }
            const gi = gctx.createImageData(w, h), gp = gi.data;
            for (let k = 0; k < w * h; k++) {
                const p = k * 4;
                gp[p] = Math.min(255, G[k * 3]); gp[p + 1] = Math.min(255, G[k * 3 + 1]); gp[p + 2] = Math.min(255, G[k * 3 + 2]); gp[p + 3] = 255;
            }
            gctx.putImageData(gi, 0, 0);
            glowOk = true;
        }
        const SPC = MAP ? spawnCodes(X0, Y0, w, h) : null;
        const MK = far ? fmask : mask, MC = far ? fmctx : mctx;
        if (MK.width !== w || MK.height !== h) { MK.width = w; MK.height = h; }
        let maxA = 0, firstRow = h;
        const img = MC.createImageData(w, h), px = img.data;
        for (let k = 0; k < A.length; k++) {
            const a = A[k];
            if (a > maxA) maxA = a;
            if ((MAP || a > 0.004) && firstRow === h) firstRow = Math.floor(k / w);
            const p = k * 4;
            if (MAP) { const sp = SP_COL[SPC[k]]; if (sp) { px[p] = sp[0]; px[p + 1] = sp[1]; px[p + 2] = sp[2]; px[p + 3] = sp[3]; } else px[p + 3] = 0; }
            else { px[p] = 4; px[p + 1] = 4; px[p + 2] = 14; px[p + 3] = Math.round(a * 255); }
        }
        MC.putImageData(img, 0, 0);
        if (far) {                                          // vista de lejos: se dibuja directo desde la imagen chiquita (cada fotograma)
            D.stats.builds++; D.stats.farBuilds = (D.stats.farBuilds || 0) + 1; D.stats.maxAlpha = maxA;
            return { X0: X0, Y0: Y0, w: w, h: h, empty: !MAP && (!any || maxA < 0.004), maxA: maxA, far: true };
        }
        // Se estira UNA vez a tamaño de pantalla (con suavizado = degradado) y en cada cuadro solo se copia (rápido)
        const ts = tileSize, bw = Math.ceil(w * ts), bh = Math.ceil(h * ts);
        const top = Math.max(0, Math.floor((firstRow - 1) * ts));        // (las filas de arriba sin oscuridad no se copian)
        const dark = MAP || maxA >= 0.004;
        if ((dark || (glowOk && !MAP)) && bw * bh <= 16000000) {
            if (dark) {
                if (big.width !== bw || big.height !== bh) { big.width = bw; big.height = bh; } else bctx.clearRect(0, 0, bw, bh);
                bctx.imageSmoothingEnabled = !MAP && popt('lighting') !== 'blocky';   // (la vista de luz va en cuadros nítidos · 🧱 luz "por bloques")
                bctx.drawImage(mask, 0, 0, w, h, 0, 0, w * ts, h * ts);
            }
            if (glowOk && !MAP) {
                if (bigGlow.width !== bw || bigGlow.height !== bh) { bigGlow.width = bw; bigGlow.height = bh; }
                bgctx.imageSmoothingEnabled = popt('lighting') !== 'blocky';
                bgctx.drawImage(gmask, 0, 0, w, h, 0, 0, w * ts, h * ts);
            }
        }
        D.stats.builds++;
        D.stats.maxAlpha = maxA;
        D.stats.glow = glowOk;
        return { X0: X0, Y0: Y0, w: w, h: h, ts: ts, top: top, bw: bw, bh: bh, empty: !MAP && (!any || maxA < 0.004) && !glowOk, noDark: !MAP && (!any || maxA < 0.004), glow: glowOk && !MAP, maxA: maxA, bigOk: bw * bh <= 16000000 };   // (🌸 en la superficie, sin oscuridad, el brillo de color de la coral lantern igual se ve)
    }
    const fmask = document.createElement('canvas');      // vista de lejos: la oscuridad del mundo ENTERO (1 píxel = 1 cuadro)
    const fmctx = fmask.getContext('2d');
    let farKey = '', farInfo = null;
    const big = document.createElement('canvas');
    const bctx = big.getContext('2d');
    const gmask = document.createElement('canvas');
    const gctx = gmask.getContext('2d');
    const bigGlow = document.createElement('canvas');
    const bgctx = bigGlow.getContext('2d');

    function drawDarkness(c) {
        // 🌙 la noche del Modo Jugar (scripts/play-mode.js: la hora del mundo)
        D.night = (window.mbwPlaying && window.mbwPlay && typeof window.mbwPlay.nightAlpha === 'function') ? Math.round(window.mbwPlay.nightAlpha() * 40) / 40 : 0;
        if ((!D.on && !D.map && !D.night) || (scene() !== 1 && !D.map)) { D.stats.drawn = false; return; }
        if (!D.map && window.mbwPlaying && window.mbwPlay && window.mbwPlay.effect && window.mbwPlay.effect('nightvision')) { D.stats.drawn = false; return; }   // (poción de visión nocturna)
        const ts = tileSize;
        if (ts < 4) { drawFar(c, ts); return; }          // zoom de lejos (3 % a 10 %): la oscuridad del mundo entero, hecha una sola vez
        const X0 = Math.floor(camera.x) - 1, Y0 = Math.floor(camera.y) - 1;
        const w = Math.ceil(canvas.width / ts) + 3, h = Math.ceil(canvas.height / ts) + 3;
        if (w * h > 1200000) { D.stats.drawn = false; return; }            // zoom tan alejado que no vale la pena
        const pt = playerTile();
        const rk = remoteTiles().map(function (q) { return Math.floor(q.x * 2) + ',' + Math.floor(q.y * 2); }).join(';') + (D.map ? '|' + scene() + '|' + ((mbwom.world && mbwom.world.raining) || 0) : '');
        const key = [X0, Y0, w, h, ts, D.rev, D.night, D.on ? 1 : 0, D.map ? 'm' : '', cacheId(window.worldCache), pt ? Math.floor(pt.x * 2) + ',' + Math.floor(pt.y * 2) : '-', rk, popt('shadows'), popt('lighting'), popt('lightQ')].join('|');
        const now = performance.now();
        if (key !== maskKey || !maskInfo || now - lastForce > 1500) {
            maskInfo = build(X0, Y0, w, h);
            maskKey = key; lastForce = now;
        }
        const M = maskInfo;
        D.stats.drawn = !M.empty;
        if (M.empty) return;
        const dx = (M.X0 - camera.x) * ts, dy = canvas.height - (M.Y0 + M.h - camera.y) * ts;
        c.save();
        if (M.noDark) { /* (sin oscuridad: solo el brillo de color, abajo) */ }
        else if (M.bigOk) {
            const sy = M.top, sh = M.bh - M.top;
            if (sh > 0) c.drawImage(big, 0, sy, M.bw, sh, Math.round(dx), Math.round(dy + sy), M.bw, sh);
        } else {
            c.imageSmoothingEnabled = !D.map && popt('lighting') !== 'blocky';
            c.drawImage(mask, 0, 0, M.w, M.h, dx, dy, M.w * ts, M.h * ts);
        }
        // brillo de color (lava, ácido, glowstone, coral lantern): se "suma" a lo que hay debajo
        if (M.glow) {
            c.globalCompositeOperation = 'screen';
            if (M.bigOk) c.drawImage(bigGlow, 0, 0, M.bw, M.bh, Math.round(dx), Math.round(dy), M.bw, M.bh);
            else { c.imageSmoothingEnabled = true; c.drawImage(gmask, 0, 0, M.w, M.h, dx, dy, M.w * ts, M.h * ts); }
        }
        c.restore();
        if (M.maxA >= 0.3 && !D.map && !window.mbwPlaying) maybeNotice();
    }

    // Vista de lejos: en vez de rehacer la oscuridad cada vez que la cámara pasa a otro cuadro (al moverse, en cada fotograma),
    // se hace UNA vez para todo el mundo y solo se rehace si se edita algo o se mueve el jugador. Cada fotograma solo la copia.
    function drawFar(c, ts) {
        const wc = window.worldCache || [];
        let H = 0;
        const sc = (typeof mbwom !== 'undefined' && Array.isArray(mbwom.scene)) ? mbwom.scene : [];
        for (let x = 0; x < sc.length; x++) { const col = sc[x]; if (col && col.length > H) H = col.length; }
        const Wd = Math.max(1, wc.length, sc.length);
        H = Math.max(H, D.SPACE_FULL + 2);
        if (Wd * H > 6000000) { D.stats.drawn = false; return; }
        const pt = playerTile();
        const key = ['far', Wd, H, D.rev, D.map ? 'm' : '', cacheId(window.worldCache), pt ? Math.floor(pt.x * 2) + ',' + Math.floor(pt.y * 2) : '-'].join('|');
        if (key !== farKey || !farInfo) { farInfo = build(0, 0, Wd, H, true); farKey = key; }
        const M = farInfo;
        D.stats.drawn = !M.empty;
        if (M.empty) return;
        // el mapa va de Y = H - 1 (arriba) a Y = 0 (abajo); fuera del mundo (a los lados / abajo) sigue la oscuridad de esa altura
        const dx = (0 - camera.x) * ts, dy = canvas.height - (H - camera.y) * ts;
        c.save();
        c.imageSmoothingEnabled = !D.map;
        c.drawImage(fmask, 0, 0, M.w, M.h, dx, dy, M.w * ts, M.h * ts);
        c.restore();
        if (M.maxA >= 0.3) maybeNotice();
    }

    // ---------------------------------------------------------
    // Aviso de la primera vez
    // ---------------------------------------------------------
    let noticeShown = false;
    function maybeNotice() {
        if (noticeShown || read(KEY.notice) === '1') return;
        noticeShown = true;
        write(KEY.notice, '1');
        const box = document.createElement('div');
        box.id = 'dark-notice';
        box.innerHTML = '<div class="dn-icon" aria-hidden="true"></div><div class="dn-text"><b class="dn-title"></b><span class="dn-body"></span></div>' +
            '<div class="dn-btns"><button type="button" class="dn-off"></button><button type="button" class="dn-ok"></button></div>';
        box.querySelector('.dn-title').textContent = tr('dark_notice_title', 'Underground darkness');
        box.querySelector('.dn-body').textContent = tr('dark_notice_body', 'Below Y 90 the world gets darker the deeper you go (torches and the player light it up). You can turn it off any time in View > Darkness.');
        box.querySelector('.dn-off').textContent = tr('dark_notice_off', 'Turn it off');
        box.querySelector('.dn-ok').textContent = tr('dark_notice_ok', 'Got it');
        const close = () => { box.classList.remove('show'); setTimeout(() => box.remove(), 250); };
        box.querySelector('.dn-off').onclick = () => { window.setDarkness(false); close(); };
        box.querySelector('.dn-ok').onclick = close;
        (document.getElementById('workspace') || document.body).appendChild(box);
        requestAnimationFrame(() => box.classList.add('show'));
        D.noticeEl = box;
    }

    // ---------------------------------------------------------
    // 🗺️ Franja de biomas
    // ---------------------------------------------------------
    const BIOME_COLORS = {
        forest: '#2f8f3a', plain: '#9ccc3d', desert: '#e3cf7a', mountain: '#8d8d8d',
        water: '#3b6fe0', ruins: '#9a6a3a', mushroom: '#b24fc9'
    };
    D.BIOME_COLORS = BIOME_COLORS;
    function biomeList() {
        const w = (typeof mbwom !== 'undefined') ? mbwom.world : null;
        return w && Array.isArray(w.biomeList) ? w.biomeList : null;
    }
    D.biomeAt = function (x) {
        const b = biomeList();
        if (!b || x < 0 || x >= b.length) return null;
        return typeof b[x] === 'string' ? b[x] : null;
    };
    D.biomeName = function (id) {
        if (!id) return '';
        return tr('biome_' + id, id.charAt(0).toUpperCase() + id.slice(1));
    };
    D.bandHeight = function () { return 14; };
    function drawBiomes(c) {
        if (!D.biomes || scene() !== 1) return;
        const b = biomeList();
        if (!b) return;
        const ts = tileSize, H = D.bandHeight();
        const X0 = Math.floor(camera.x), X1 = Math.ceil(camera.x + canvas.width / ts);
        c.save();
        c.font = 'bold 11px Arial, sans-serif';
        c.textBaseline = 'middle';
        let x = X0;
        while (x <= X1) {
            const id = (x >= 0 && x < b.length) ? b[x] : null;
            let e = x;
            while (e + 1 <= X1 && ((e + 1 >= 0 && e + 1 < b.length) ? b[e + 1] : null) === id) e++;
            const sx = Math.round((x - camera.x) * ts), ex = Math.round((e + 1 - camera.x) * ts);
            c.fillStyle = id ? (BIOME_COLORS[id] || '#666') : 'rgba(0,0,0,0.35)';
            c.globalAlpha = id ? 0.9 : 1;
            c.fillRect(sx, 0, ex - sx, H);
            c.globalAlpha = 1;
            if (id && ex - Math.max(sx, 0) > 54) {
                const label = D.biomeName(id);
                const lx = Math.max(sx, 0) + 5;
                c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.fillStyle = '#fff';
                c.strokeText(label, lx, H / 2 + 0.5); c.fillText(label, lx, H / 2 + 0.5);
            }
            x = e + 1;
        }
        c.fillStyle = 'rgba(0,0,0,0.45)';
        c.fillRect(0, H, canvas.width, 1);
        c.restore();
    }

    // 🔆 Vista de luz: color según cuánta luz hay (1 = toda la luz, 0 = nada): verde → amarillo → naranja → rojo → morado oscuro
    const HEAT = [[0, [70, 20, 110]], [0.15, [200, 30, 40]], [0.4, [240, 130, 30]], [0.65, [240, 215, 50]], [0.85, [120, 215, 70]], [1, [60, 200, 90]]];
    D.heatColor = function (v) {
        v = Math.max(0, Math.min(1, v));
        for (let i = 1; i < HEAT.length; i++) {
            if (v <= HEAT[i][0]) {
                const a = HEAT[i - 1], b = HEAT[i], t = (v - a[0]) / (b[0] - a[0]);
                return [Math.round(a[1][0] + (b[1][0] - a[1][0]) * t), Math.round(a[1][1] + (b[1][1] - a[1][1]) * t), Math.round(a[1][2] + (b[1][2] - a[1][2]) * t)];
            }
        }
        return HEAT[HEAT.length - 1][1].slice();
    };
    // % de luz en un cuadro (0 a 100) o null si ese cuadro no está en la última imagen armada
    D.lightAt = function (x, y) {
        if (scene() !== 1) return null;
        const A = D.lastA;
        if (A && D.lastW) {
            const i = Math.floor(x) - D.lastX0, j = D.lastY1 - Math.floor(y);
            if (i >= 0 && i < D.lastW && j >= 0 && j < D.lastH) return Math.round((1 - A[j * D.lastW + i]) * 100);
        }
        return Math.round((1 - D.darkAt(Math.floor(y))) * 100);
    };
    window.mbwLightLabel = function (x, y) {
        if (!D.map) return '';
        const c = D.spawnAt(x, y);
        return '  ·  ' + (c === 2 ? '👾 ' + tr('lightmap_sp_always', 'Monsters can spawn here (day and night)') : c === 1 ? '🌙 ' + tr('lightmap_sp_night', 'Monsters can spawn here at night') : '✓ ' + tr('lightmap_sp_no', 'No monsters here'));
    };
    // El texto que se agrega a "X: .. Y: .." (abajo a la izquierda) con el bioma de la columna del mouse
    window.mbwBiomeLabel = function (x) {
        if (!D.biomes || scene() !== 1) return '';
        const id = D.biomeAt(x);
        return id ? '  ·  ' + D.biomeName(id) : '';
    };

    // ---------------------------------------------------------
    // Enganche con main.js (se llama en cada cuadro, después del jugador)
    // ---------------------------------------------------------
    D.draw = function (c) {
        if (!ready()) return;
        try { drawDarkness(c); } catch (e) { if (!D.err) { D.err = true; console.error('darkness:', e); } }
        try { drawBiomes(c); } catch (e) { if (!D.err2) { D.err2 = true; console.error('biomes:', e); } }
    };
    D.invalidate = function () { D.rev++; };

    // Cada edición del mundo (renderBlock) o mundo nuevo (initializeWorldCache) rehace la imagen de la oscuridad
    ['renderBlock', 'initializeWorldCache', 'initializeWorldCacheAsync'].forEach(function (name) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__dkWrapped) return;
        const wrapped = function () { D.rev++; lightOf = lightOf || null; return orig.apply(this, arguments); };
        wrapped.__dkWrapped = true;
        window[name] = wrapped;
    });

    // ---------------------------------------------------------
    // Botones (pestaña View) y Configuration > Display
    // ---------------------------------------------------------
    function sync() {
        const a = document.getElementById('darkness-toggle'); if (a) a.checked = D.on;
        const b = document.getElementById('biomes-toggle'); if (b) b.checked = D.biomes;
        const m = document.getElementById('lightmap-toggle'); if (m) m.checked = D.map;
        const c = document.getElementById('animations-toggle'); if (c) c.checked = window.mbwAnimationsOn !== false;
        const lv = document.getElementById('darkness-level-slider'); if (lv && Number(lv.value) !== D.level) lv.value = D.level;
        const ld = document.getElementById('darkness-level-display'); if (ld) ld.textContent = D.level + '%';
    }
    window.setDarkness = function (on) {
        D.on = !!on;
        write(KEY.dark, on ? '1' : '0');
        if (!on && D.noticeEl) { D.noticeEl.remove(); D.noticeEl = null; }
        sync();
    };
    function ensureLegend() {
        let lg = document.getElementById('lightmap-legend');
        if (!lg) {
            const ws = document.getElementById('workspace'); if (!ws) return null;
            lg = document.createElement('div'); lg.id = 'lightmap-legend';
            const sw = function (rgba) { const e = document.createElement('span'); e.className = 'lml-sw'; e.style.background = 'rgba(' + rgba.slice(0, 3).join(',') + ',.85)'; return e; };
            const a = document.createElement('span'); a.className = 'lml-lo';
            const b = document.createElement('span'); b.className = 'lml-hi';
            lg.appendChild(sw(SP_COL[2])); lg.appendChild(a); lg.appendChild(sw(SP_COL[1])); lg.appendChild(b); ws.appendChild(lg);
        }
        lg.querySelector('.lml-lo').textContent = tr('lightmap_leg_always', 'Day and night');
        lg.querySelector('.lml-hi').textContent = tr('lightmap_leg_night', 'Only at night');
        lg.title = tr('lightmap_note2', 'Where monsters can spawn, with the game rule: only torches, jack o\'lanterns, coral lanterns and lit redstone lamps stop them (within 5 blocks); odd torches make it dark. During the day they spawn only below Y 70 (Y 80 if it rains); at night and in thunderstorms, everywhere without light. They need a solid floor (not leaves) and 2 free blocks.');
        lg.style.display = D.map ? 'flex' : 'none';
        return lg;
    }
    window.mbwLightLegend = ensureLegend;
    window.addEventListener('mbw-lang-changed', function () { ensureLegend(); });
    window.setLightMap = function (on) {
        D.map = !!on;
        write(KEY.map, on ? '1' : '0');
        D.rev++;
        sync();
        ensureLegend();
    };
    window.setShowBiomes = function (on) {
        D.biomes = !!on;
        write(KEY.biomes, on ? '1' : '0');
        sync();
    };
    window.setDarknessLevel = function (v) {
        v = applyLevel(v);
        write(KEY.level, v);
        D.rev++; farKey = ''; maskKey = '';
        sync();
    };
    window.mbwDarknessSync = sync;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { sync(); ensureLegend(); }); else { sync(); ensureLegend(); }
})();
