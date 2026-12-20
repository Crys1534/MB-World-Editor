// =====================================================================
// 🎮 JUGAR EN MULTIJUGADOR (como un mundo LAN de Minecraft) — Etapa 1
// =====================================================================
// Cada quien juega en su propia computadora o celular, con SU Player (su vida, su comida, su inventario), en el mismo mundo.
//   • Cualquiera aprieta ▶ Play (el anfitrión u otro jugador, si nadie está jugando): empieza la partida. A los demás les sale
//     un aviso con el botón "▶ Join" (o entran solos). Quien la empieza la lleva (mobs, objetos del suelo...).
//   • Cada jugador ve a los otros moverse (el mismo dibujo del Player del juego, con su nombre arriba).
//   • Lo que uno rompe o pone (y lo que cambia en un cofre, una puerta, el agua que corre...) les llega a los demás.
//   • Quien entra tarde recibe todo lo que ya se cambió en la partida.
//   • Un jugador puede salirse (■ Stop) y volver a entrar con el aviso. Cuando el anfitrión para, la partida se acaba para todos
//     y el mundo de todos regresa a como estaba antes de jugar (igual que el Modo Jugar normal).
//   • Si alguien EDITA el mundo (sin jugar) mientras otros juegan, sus cambios se guardan y se ponen al terminar la partida.
//   • Lo que pasa solo en el mundo (agua, lava y ácido que corren, hornos que funden, arena y grava sueltas al empezar) lo hace el
//     anfitrión, alrededor de cada jugador, y les llega a los demás (así no sale distinto en cada pantalla).
// ETAPA 2 (mobs compartidos):
//   • Los mobs los mueve SOLO el anfitrión (cerca de cualquier jugador) y les llegan a los demás 10 veces por segundo; en cada
//     pantalla se deslizan suave entre un dato y otro. Las flechas de los esqueletos también se ven.
//   • Los hostiles persiguen al jugador más cercano (también a los invitados); los animales siguen a quien tenga su comida.
//   • Cuando un mob le pega a un invitado (golpe, flecha), el anfitrión le avisa y el invitado pierde vida en su pantalla.
//   • Cuando un invitado le pega a un mob, el golpe va al anfitrión; si lo mata, la experiencia le sale al invitado.
//   • Las explosiones (creeper, TNT) lastiman a todos los que estén cerca; a los mobs los lastima el anfitrión.
//   • Un mob que crea un invitado (huevo, /summon) lo crea el anfitrión.
// ETAPA 3:
//   • Pegarse entre jugadores: clic izquierdo sobre otro jugador (a la mano) = golpe con la fuerza de lo que tengo en la mano y un
//     empujón. Si alguien muere, a todos les sale quién lo derrotó (o que murió).
//   • Objetos en el suelo: lo que se tira (al romper un bloque, lo que suelta un mob, lo que se suelta al morir...) lo ven todos y
//     cae igual en todas las pantallas. Recogerlo lo decide el anfitrión: se lo lleva el primero que lo toca (no se duplica).
//   • Chat: en una partida, lo que se escribe con T (sin "/") les llega a los demás (en el chat del juego y en el de la sala).
// TODAVÍA NO: los mobs de una dimensión donde no está el anfitrión se quedan quietos.
// Mensajes (no son "cambios del mundo": el anfitrión los pasa a todos, aunque el jugador solo pueda ver):
//   juego_inicio / juego_activo (anfitrión: hay partida) · juego_fin (anfitrión: se acabó) · juego_jugador (dónde estoy y cómo me veo)
//   juego_salir (me salí) · juego_bloques (bloques que cambiaron) · juego_pedir (entré tarde: ¿qué cambió?) · juego_cambios (respuesta)
(function () {
    'use strict';
    const SEND_MS = 100;            // cada cuánto se manda la posición y los bloques (10 veces por segundo)
    const ALIVE_MS = 2000;          // el anfitrión avisa "hay partida" cada 2 s
    const STALE_MS = 3500;          // un jugador que no manda nada en 3.5 s se deja de dibujar
    const CHUNK = 300;              // bloques por mensaje al ponerse al día
    const tr = function (k, fb) { try { return (typeof window.tmsg === 'function' && window.tmsg(k, fb)) || fb; } catch (e) { return fb; } };
    // variables de multiplayer.js (son "let" globales: se leen directo, con typeof por si todavía no existen)
    const G = {
        isMultiplayer: function () { return typeof isMultiplayer !== 'undefined' && isMultiplayer; },
        isHost: function () { return typeof isHost !== 'undefined' && isHost; },
        peer: function () { return typeof peer !== 'undefined' ? peer : null; },
        miConexionAlHost: function () { return typeof miConexionAlHost !== 'undefined' ? miConexionAlHost : null; },
        misClientes: function () { return typeof misClientes !== 'undefined' ? misClientes : []; },
        mpInScene: function () { return typeof mpInScene === 'function' ? mpInScene : null; },
        mpIsWorldChange: function () { return typeof mpIsWorldChange === 'function' ? mpIsWorldChange : null; }
    };
    const g = function (name) { return G[name] ? G[name]() : undefined; };

    const M = {
        on: false,            // estoy jugando en la partida de la sala
        role: null,           // 'host' | 'guest' (con qué papel empecé)
        conn: null,           // (invitado) la conexión con la que empecé
        session: false,       // hay partida en la sala
        hostName: '',
        lastAlive: 0,
        remotes: {},          // peerId -> jugador de otro
        mobSig: new Map(), mobHp: new Map(),    // (anfitrión) id -> cómo estaba el mob la última vez que se mandó completo
        mobSent: new Set(),   // (anfitrión) mobs que ya se mandaron (para avisar cuando desaparecen)
        mobFullAt: 0,
        mobT: new Map(),      // (invitado) id -> de dónde a dónde se desliza el mob
        dirty: new Set(),     // 'escena|x|y' que cambié yo
        known: new Map(),     // 'escena|x|y' -> cómo está (JSON), para no mandar lo mismo dos veces
        changes: new Map(),   // (anfitrión) todo lo que cambió en la partida: para los que entran tarde
        queue: [],            // cambios de alguien que estaba editando (se ponen al terminar)
        applying: false,
        timer: 0, alive: 0, banner: null
    };
    window.mbwMpPlay = M;
    M.myId = function () { return myPeer(); };
    // 🌍 (invitado) ¿muevo yo el mundo de MI dimensión? Sí, si el que lleva la partida no está en ella y, de los que sí están,
    //    mi número de conexión es el más chico. (Se calcula una vez cada medio segundo.)
    let leadMemo = { t: 0, v: false };
    M.sceneLead = function () {
        if (!M.on || M.role !== 'guest') return false;
        const now = Date.now();
        if (now - leadMemo.t < 500) return leadMemo.v;
        const sc = curScene(), me = myPeer();
        let v = false;
        if (me) {
            const fresh = function (k) { const r = M.remotes[k]; return r && now - r.t < STALE_MS && Number(r.s) === sc; };
            const leaderHere = M.leaderPeer && fresh(M.leaderPeer);
            if (!leaderHere) v = [me].concat(Object.keys(M.remotes).filter(function (k) { return k !== M.leaderPeer && fresh(k); })).sort()[0] === me;
        }
        if (v !== leadMemo.v && v) { M.mobFullAt = 0; M.mobSig = new Map(); M.mobHp = new Map(); }   // (al empezar a mover esta dimensión: todo completo a los demás)
        leadMemo = { t: now, v: v };
        return v;
    };
    const sceneOk = function (d) { return d.s == null || Number(d.s) === curScene(); };
    const iMove = function (d) { return sceneOk(d) && (M.role === 'host' || M.sceneLead()); };
    M.mobGone = function (id) { if (M.on && (M.role === 'host' || M.sceneLead())) send({ tipo: 'juego_mob_fuera', s: curScene(), id: String(id) }); };

    const inMp = function () { return !!g('isMultiplayer'); };
    const amHost = function () { return !!g('isHost'); };
    const myPeer = function () { const p = g('peer'); return p && p.id ? p.id : 'me'; };
    const myUid = function () { try { return localStorage.getItem('mbw_uid') || ''; } catch (e) { return ''; } };
    // 🧑 mi skin (de la galería de skins; se elige en el menú de pausa y se recuerda en este navegador para todos los mundos)
    const mySkin = function () { try { if (window.mbwPlay && window.mbwPlay.skin) return window.mbwPlay.skin() || ''; const v = localStorage.getItem('mbw_play_skin') || ''; return /^[0-9]{1,12}$/.test(v) ? v : ''; } catch (e) { return ''; } };
    const myName = function () { try { return localStorage.getItem('mbw_username') || 'Player'; } catch (e) { return 'Player'; } };
    const onServerTab = function () { return typeof window.mpOnServerTab !== 'function' || window.mpOnServerTab(); };
    const curScene = function () { return (typeof mbwom !== 'undefined' && (mbwom.currentScene || 1)) || 1; };
    const send = function (d) { if (d && d.tipo === 'juego_activo') d.mods = curMods(); if (typeof window.enviarMensajeEnRed === 'function') window.enviarMensajeEnRed(d); };
    // 🧩 los mods instalados en este mundo (los manda el que lleva la partida, para que todos los tengan)
    const curMods = function () { try { const m = mbwom.world && mbwom.world.mbweMods; return m && typeof m === 'object' ? JSON.parse(JSON.stringify(m)) : {}; } catch (e) { return {}; } };
    function applyMods(m) { if (!m || typeof m !== 'object' || !mbwom.world) return; if (window.mbwPlay && window.mbwPlay.net && window.mbwPlay.net.mods && playing()) window.mbwPlay.net.mods(m); else { const o = {}; Object.keys(m).forEach(function (k) { if (m[k]) o[k] = true; }); mbwom.world.mbweMods = o; } }
    const flash = function (t) { try { if (window.mbwPlay && window.mbwPlay.flash) window.mbwPlay.flash(t); } catch (e) { /* nada */ } };
    const jsonOf = function (st) { try { return JSON.stringify(st); } catch (e) { return ''; } };
    const playing = function () { return !!(window.mbwPlay && window.mbwPlay.isPlaying()); };

    // ------------------------------------------------------------------ entrar / salir (lo llama play-mode.js)
    // ¿Se puede empezar a jugar? 'mp' = en la partida de la sala · 'solo' = solo (estoy viendo otro mundo) · false = no
    M.beforeStart = function () {
        if (!inMp()) return 'solo';
        if (!onServerTab()) return 'solo';
        if (amHost()) return 'mp';
        if (M.session && Date.now() - M.lastAlive < ALIVE_MS * 3) return 'mp';
        // ▶ nadie está jugando: cualquiera puede empezar la partida (no hay que esperar al anfitrión). Quien empieza la lleva
        //   (mobs, objetos del suelo...) y los demás, también el anfitrión, entran con el aviso "▶ Join".
        M.startLead = true;
        return 'mp';
    };
    // el peerId del anfitrión de la SALA (no siempre es el que lleva la partida)
    M.roomHostPeer = function () { if (amHost()) return myPeer(); const c = g('miConexionAlHost'); return c && c.peer ? String(c.peer) : ''; };
    // ¿la partida ya la lleva otro? (el anfitrión salió de jugar y la partida siguió con otro jugador al mando)
    function otherLeads() { return !!(M.session && M.leaderPeer && M.leaderPeer !== myPeer() && Date.now() - M.lastAlive < ALIVE_MS * 3); }
    M.afterStart = function () {
        if (M.live) M.liveStop(true);                                    // (✏ volvió a jugar con el botón Play del editor)
        M.on = true; M.role = ((amHost() || M.startLead) && !otherLeads()) ? 'host' : 'guest'; M.conn = g('miConexionAlHost');
        M.startLead = false;
        M.roomHostAtStart = amHost();
        M.dirty = new Set(); M.known = new Map(); M.remotes = {}; M.queue = [];
        M.mobSig = new Map(); M.mobHp = new Map(); M.mobSent = new Set(); M.mobFullAt = 0; M.mobT = new Map();
        hideBanner();
        if (M.role === 'host') {
            M.session = true; M.changes = new Map(); M.hostName = myName(); M.leaderPeer = myPeer();
            send({ tipo: 'juego_inicio', autor: myName(), peerId: myPeer() });
            // 🧍 un invitado empezó la partida: el Player del mundo es el del ANFITRIÓN (su hambre, inventario, vida...). Se pone el MÍO
            //    (lo guardado de mí en este mundo) o, si nunca jugué aquí, uno nuevo en el /home.
            if (!M.roomHostAtStart && window.mbwPlay.net && window.mbwPlay.net.loadMine) {
                const P0 = (mbwom.world && mbwom.world.mbwePlayers) || {}, rec = P0[myUid()];
                const hs = window.mbwPlay.spawnGet ? window.mbwPlay.spawnGet() : null;
                const sp = hs || { x: Number(mbwom.world.worldX), y: Number(mbwom.world.worldY) };
                try { window.mbwPlay.net.loadMine(rec && Array.isArray(rec.inv) ? rec : null, sp, newGm()); } catch (e) { /* nada */ }
            }
            M.alive = setInterval(function () { if (M.on && M.role === 'host') send({ tipo: 'juego_activo', autor: myName(), peerId: myPeer(), cmds: allowCmds(), tim: curTim() }); }, ALIVE_MS);
            flash(tr('mpplay_started', '▶ Game started! Everyone in the room can join'));
        } else {
            // la arena y la grava sueltas del mundo ya las tiró el anfitrión al empezar: aquí no se vuelven a tirar (saldrían repetidas)
            try { window.mbwPlay.state.sandCheck = new Map(); } catch (e) { /* nada */ }
            // 🔒 mientras llegan MIS datos (los guarda el anfitrión): nada de creativo ni del inventario del Player del mundo
            //    (el del anfitrión, o lo que se haya puesto en el editor) — en supervivencia y con las manos vacías
            if (!M.roomHostAtStart && window.mbwPlay.net && window.mbwPlay.net.guestBlank) { try { window.mbwPlay.net.guestBlank(); } catch (e) { /* nada */ } }
            send({ tipo: 'juego_pedir', peerId: myPeer(), uid: myUid(), autor: myName() });   // entré: ¿qué ya cambió? ¿dónde estaba yo?
        }
        sendMe();
        clearInterval(M.timer);
        M.timer = setInterval(tick, SEND_MS);
    };
    // Salir de la partida. Ya NO saca a los demás: si yo la llevaba (mobs, objetos del suelo...), se la paso a otro que siga jugando.
    // Solo una prueba (Test) del que la lleva la termina para todos (nada se guarda).
    M.beforeStop = function () {
        if (!M.on) return;
        try { flush(); } catch (e) { /* nada */ }
        M.saveMine();
        const test = !!(window.mbwPlay && window.mbwPlay.isTest && window.mbwPlay.isTest());
        if (M.role === 'host') {
            const now = Date.now();
            const next = Object.keys(M.remotes).filter(function (k) { return now - M.remotes[k].t < STALE_MS; }).sort()[0];
            if (test || !next) { send({ tipo: 'juego_fin', peerId: myPeer(), test: test ? 1 : 0 }); M.session = false; M.leaderPeer = null; }
            else {
                send({ tipo: 'juego_lider', peerId: myPeer(), nuevo: next, autor: myName() });
                M.session = true; M.leaderPeer = next; M.lastAlive = now; M.hostName = (M.remotes[next] && M.remotes[next].name) || M.hostName;
            }
            M.changes = new Map();
        }
        const w0 = (typeof mbwom !== 'undefined' && mbwom.world) || {};
        send({ tipo: 'juego_salir', peerId: myPeer(), autor: myName(), ed: M.liveLeaving ? 1 : 0, x: Number(w0.worldX), y: Number(w0.worldY), s: curScene() });   // (ed: se fue a editar en vivo: sin fantasma · x, y, s: dónde estaba JUSTO al irse)
        clearInterval(M.timer); clearInterval(M.alive); M.timer = 0; M.alive = 0;
        M.on = false; M.remotes = {}; M.mobT = new Map(); M.mobSig = new Map(); M.mobSent = new Set();
    };
    // ya se puso el mundo de antes de jugar: ahora van los cambios de quien estaba editando mientras tanto
    M.afterStop = function (kept) {
        const q = M.queue; M.queue = [];
        q.forEach(function (d) { try { window.recibirMensajeDeRed(d); } catch (e) { console.error('mp-play queue', e); } });
        // (ya no se manda el mundo a todos al salir: cada quien se queda con su copia; los demás pueden seguir jugando)
        if (typeof window.mpResetWorldWatch === 'function') { try { window.mpResetWorldWatch(); } catch (e) { /* nada */ } }
        if (M.session && !M.live) showBanner();
    };

    // ------------------------------------------------------------------ ✏ EDITAR EN VIVO (solo Crystal, solo servidores permanentes)
    //  Desde la pausa, "Edit live": sale del Modo Jugar SIN salir del servidor (su personaje desaparece, sin fantasma) y edita
    //  con el editor. Lo que cambia llega al momento a los que juegan (bloques, cofres, rellenos, mobs) y lo que hacen ellos
    //  aparece en su editor. Ella ve a los jugadores y los fantasmas de los desconectados; ellos ven su cursor y el aviso
    //  "Crystal está editando el mundo". "▶ Back to play" la regresa a jugar donde estaba.
    const isAdminMe = () => !!(window.mbwSavedServers && window.mbwSavedServers.isAdmin && window.mbwSavedServers.isAdmin());
    const permWorld = () => !!(window.mbwIsPermServerWorld && typeof mbwom !== 'undefined' && window.mbwIsPermServerWorld(mbwom.world));
    const serverKind = () => !!(window.mpServerKind || (window.mpRoomCfg && window.mpRoomCfg.server) || (typeof mbwom !== 'undefined' && mbwom.world && mbwom.world.mbweServerMap));   // (también de invitada)
    M.canLive = function () { return inMp() && serverKind() && permWorld() && isAdminMe(); };
    M.live = false;
    M.liveStart = function () {
        if (!M.canLive() || M.live) return false;
        M.liveLeaving = true;
        try { if (playing() && typeof window.mbwStopPlay === 'function') window.mbwStopPlay({ keep: true }); } finally { M.liveLeaving = false; }
        M.live = true; M.role = 'guest'; M.remotes = M.remotes || {};
        M.mobT = M.mobT || new Map(); M.known = M.known || new Map();
        hideBanner(); M.autoJoin = false;
        send(liveMsg());
        clearInterval(M.liveT); M.liveT = setInterval(function () { if (!M.live || !inMp()) { if (M.live) M.liveStop(true); return; } send(liveMsg()); }, 4000);
        liveBar(true);
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        return true;
    };
    M.liveStop = function (noPlay) {
        if (!M.live) return;
        M.live = false; clearInterval(M.liveT); M.liveT = 0;
        send({ tipo: 'juego_live', on: 0, autor: myName(), peerId: myPeer() });
        liveBar(false); M.remotes = {};
        if (!noPlay && inMp() && typeof window.mbwStartPlay === 'function') window.mbwStartPlay();
    };
    // (✏ dónde está mirando Crystal: el centro de su pantalla, para que los NPCs que anden por ahí no se vayan)
    function liveMsg() {
        const d = { tipo: 'juego_live', on: 1, autor: myName(), peerId: myPeer() };
        try { if (typeof camera !== 'undefined' && typeof canvas !== 'undefined' && tileSize > 0) { d.cx = Math.round((camera.x + canvas.width / tileSize / 2) * 10) / 10; d.cy = Math.round(-(camera.y + canvas.height / tileSize / 2) * 10) / 10; d.s = curScene(); } } catch (e) { /* nada */ }
        return d;
    }
    function liveBar(on) {
        let b = document.getElementById('mbw-live-bar');
        if (!on) { if (b) b.remove(); document.body.classList.remove('mbw-live-edit'); return; }
        document.body.classList.add('mbw-live-edit');
        if (b) return;
        b = document.createElement('div'); b.id = 'mbw-live-bar';
        const t = document.createElement('span'); t.textContent = '✏ ' + tr('live_bar', 'Live editing: the players see your changes right away'); b.appendChild(t);
        const k = document.createElement('button'); k.type = 'button'; k.className = 'mbw-live-back'; k.textContent = '▶ ' + tr('live_back', 'Back to play');
        k.addEventListener('click', function () { M.liveStop(); });
        b.appendChild(k); document.body.appendChild(b);
    }
    // (los que juegan) aplicar al momento lo que cambia Crystal en su editor
    function liveApply(d) {
        const sc = Number(d.scene) || 1;
        if (d.tipo === 'actualizar_bloque') applyBlocks(sc, [[d.x, d.y, d.estado || {}]]);
        else if (d.tipo === 'accion_lote' && Array.isArray(d.cambios)) applyBlocks(sc, d.cambios.map(function (c) { return [c[0], c[1], c[2] || {}]; }));
        else if (/^accion_(spawn|eliminar|mover)_mob/.test(d.tipo)) {
            if (M.role !== 'host' || sc !== curScene() || !mbwom.mobs) return;          // (los mobs los lleva el que lleva la partida)
            if (d.tipo === 'accion_spawn_mob' && d.mob) mbwom.mobs[d.id] = JSON.parse(JSON.stringify(d.mob));
            else if (d.tipo === 'accion_eliminar_mob') delete mbwom.mobs[d.id];
            else if (mbwom.mobs[d.id] && isFinite(Number(d.x)) && isFinite(Number(d.y))) { mbwom.mobs[d.id].x = Number(d.x); mbwom.mobs[d.id].y = Number(d.y); }
        } else return;                                                            // (ajustes del mundo: al terminar, como siempre)
        if (sc === curScene() && window.mbwPlay && window.mbwPlay.net && window.mbwPlay.net.unstuck) window.mbwPlay.net.unstuck();
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    // (los que juegan) el aviso de arriba mientras Crystal edita
    function liveNotice(d) {
        if (d.peerId === myPeer()) return;
        const was = !!(M.liveBy && Date.now() - M.liveBy.t < 12000);
        if (d.on) { M.liveBy = { name: String(d.autor || 'Crystal').slice(0, 40), t: Date.now(), x: Number(d.cx), y: Number(d.cy), s: Number(d.s) || 1 }; if (!was && M.on) sysSay('✏ ' + tr('live_on', '{name} is editing the world').replace('{name}', M.liveBy.name)); }
        else { if (was && M.on) sysSay('▶ ' + tr('live_off', '{name} stopped editing the world').replace('{name}', M.liveBy.name)); M.liveBy = null; }
        liveBadge();
    }
    function liveBadge() {
        const on = !!(M.liveBy && Date.now() - M.liveBy.t < 12000 && M.on);
        let b = document.getElementById('mbw-live-badge');
        if (!on) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('div'); b.id = 'mbw-live-badge'; document.body.appendChild(b); }
        b.textContent = '✏ ' + tr('live_on', '{name} is editing the world').replace('{name}', M.liveBy.name);
    }
    setInterval(liveBadge, 3000);
    M.liveBadge = liveBadge;
    // (Crystal) lo que manda su editor mientras edita en vivo lleva la marca "le"
    (function wrapSend() {
        const t0 = setInterval(function () {
            if (typeof window.enviarMensajeEnRed !== 'function' || window.enviarMensajeEnRed.__live) return;
            const o = window.enviarMensajeEnRed;
            const nw = function (d) { if (M.live && d && typeof d === 'object' && typeof g('mpIsWorldChange') === 'function' && g('mpIsWorldChange')(d)) d.le = 1; return o.apply(this, arguments); };
            nw.__live = true; window.enviarMensajeEnRed = nw;
            try { enviarMensajeEnRed = nw; } catch (e) { /* nada */ }
            clearInterval(t0);
        }, 500);
    })();
    (function wrapCanEdit() {
        const t0 = setInterval(function () {
            if (typeof window.mpCanEdit !== 'function' || window.mpCanEdit.__live) return;
            const o = window.mpCanEdit;
            const nw = function () { if (M.live) return true; return o.apply(this, arguments); };
            nw.__live = true; window.mpCanEdit = nw; clearInterval(t0);
        }, 500);
    })();

    // ------------------------------------------------------------------ cada 100 ms mientras se juega
    function tick() {
        if (!M.on) return;
        if (!playing()) { M.on = false; clearInterval(M.timer); return; }
        if (window.mpReconnecting) { M.lastAlive = Date.now(); return; }   // 📡 sin conexión: sigo jugando y espero (no me hago cargo de la partida)
        // se fue el anfitrión: la partida SIGUE. Si yo quedé de anfitrión (el servidor pasó a mí), ahora mando yo; si cambió el
        // anfitrión, sigo con el nuevo; si ya no hay sala, sigo jugando solo.
        if (M.role === 'guest') {
            if (inMp() && amHost() && !M.roomHostAtStart) promoteToHost();
            else if (!inMp()) { goSolo(); return; }
            else if (g('miConexionAlHost') !== M.conn) { M.conn = g('miConexionAlHost'); M.lastAlive = Date.now(); }
            // el que llevaba la partida se fue sin avisar: la toma el que tenga el número de conexión más chico de los que juegan
            else if (Date.now() - M.lastAlive > ALIVE_MS * 3.5) {
                const now = Date.now(), cands = [myPeer()].concat(Object.keys(M.remotes).filter(function (k) { return now - M.remotes[k].t < STALE_MS && k !== M.leaderPeer; })).sort();
                if (cands[0] === myPeer()) becomeLeader(tr('mpplay_now_lead', 'You run the game now (mobs and items): it goes on'));
                else M.lastAlive = now - ALIVE_MS * 2;                           // (espera al nuevo)
            }
        }
        if (M.role === 'host' && !inMp()) { goSolo(); return; }
        if (!M.roomHostAtStart && Date.now() - M.lastSaveSent > 2000) M.saveMine();
        if (Date.now() - M.lastPing > 3000) { M.lastPing = Date.now(); if (M.role === 'guest') send({ tipo: 'juego_ping', peerId: myPeer(), t: Date.now() }); }
        sendMe();
        flush();
        if (M.role === 'host' || M.sceneLead()) sendMobs();
        const now = Date.now();
        Object.keys(M.remotes).forEach(function (k) { if (now - M.remotes[k].t > STALE_MS) { ghostSave(M.remotes[k]); delete M.remotes[k]; } });
    }
    // 👻 cuando un jugador se desconecta, su skin se queda quieta donde estaba (con su nombre y "desconectado"). Solo la ve el
    //    anfitrión / dueño del servidor. Se guarda en el mundo (mbweOffline) y se quita sola cuando ese jugador vuelve a entrar.
    //    (también lo guardan los que ven los fantasmas —en un servidor permanente, todos— y el que lleva la partida se lo manda a
    //     todos: así el /tp @nombre funciona para cualquiera, aunque haya entrado después)
    const ghostKeeper = function () { return amHost() || M.role === 'host'; };
    function ghostSave(r) {
        if (!(ghostKeeper() || M.live) || !r || !r.name || typeof mbwom === 'undefined' || !mbwom.world) return;
        if (!isFinite(Number(r.tx)) || !isFinite(Number(r.ty))) return;
        const w = mbwom.world; if (!w.mbweOffline || typeof w.mbweOffline !== 'object') w.mbweOffline = {};
        const k = r.uid || ('n:' + r.name), g0 = { n: String(r.name).slice(0, 40), x: Number(r.tx), y: Number(r.ty), s: r.s || 1, sk: r.sk || null, fl: r.fl ? 1 : 0, ar: r.ar || null, t: Date.now() };
        w.mbweOffline[k] = g0;
        if (ghostKeeper()) { if (typeof worldDirty !== 'undefined') worldDirty = true; send({ tipo: 'juego_ghost', peerId: myPeer(), k: k, g: g0 }); }
    }
    function ghostNet(d) {                                                 // (los demás: el fantasma que guardó el que lleva la partida)
        if (typeof mbwom === 'undefined' || !mbwom.world || !d || !d.k) return;
        const w = mbwom.world; if (!w.mbweOffline || typeof w.mbweOffline !== 'object') w.mbweOffline = {};
        const k = String(d.k).slice(0, 80);
        if (d.del) { delete w.mbweOffline[k]; return; }
        const g0 = d.g || {}; if (!g0.n || !isFinite(Number(g0.x)) || !isFinite(Number(g0.y))) return;
        w.mbweOffline[k] = { n: String(g0.n).slice(0, 40), x: Number(g0.x), y: Number(g0.y), s: Number(g0.s) || 1, sk: g0.sk || null, fl: g0.fl ? 1 : 0, ar: Array.isArray(g0.ar) ? g0.ar.slice(0, 4) : null, t: Number(g0.t) || Date.now() };
    }
    function drawGhosts(c2, frank) {
        const w = mbwom.world, G = w && w.mbweOffline; if (!G || typeof G !== 'object' || !(amHost() || M.live)) return;
        const on = {}; Object.keys(M.remotes).forEach(function (k) { const r = M.remotes[k]; if (r.uid) on[r.uid] = 1; if (r.name) on['n:' + r.name] = 1; });
        const sc = curScene(), pw = tileSize * 16 / 11, ph = tileSize * 2;
        Object.keys(G).forEach(function (k) {
            const g = G[k];
            if (on[k] || (g && on['n:' + g.n])) { delete G[k]; return; }    // (volvió a entrar)
            if (!g || (g.s || 1) !== sc) return;
            const sx = (g.x - camera.x) * tileSize, sy = canvas.height - (-g.y - camera.y) * tileSize;
            if (sx < -pw * 2 || sx > canvas.width + pw * 2 || sy < -ph || sy > canvas.height + ph * 2) return;
            c2.save(); c2.imageSmoothingEnabled = false; c2.translate(sx, sy);
            c2.save(); if (g.fl) c2.scale(-1, 1); c2.globalAlpha = .55;
            const sk = g.sk && window.mbwPlaySkinSheet ? window.mbwPlaySkinSheet(g.sk) : null, sheet = sk || frank;
            if (window.mbwPlay && window.mbwPlay.frameOf) c2.drawImage(window.mbwPlay.frameOf(sheet, 0), 0, 0, 16, 22, -pw / 2, -ph, pw, ph); else c2.drawImage(sheet, 0, 0, 16, 22, -pw / 2, -ph, pw, ph);
            if (g.ar && typeof drawMobArmorOverlay === 'function') { try { drawMobArmorOverlay(c2, { armor: g.ar.map(function (q) { if (!q) return ['air', 0, 0, {}]; const ex = {}; if (q[1] != null) { ex.type = q[1]; ex.color = q[1]; } return { id: q[0], extras: ex }; }) }, -pw / 2, -ph, pw, ph, 0); } catch (e) { /* nada */ } }
            c2.restore();
            const fs = Math.max(10, Math.round(tileSize * 0.42)), txt = g.n + ' · ' + tr('mpplay_offline', 'offline');
            c2.font = 'bold ' + fs + 'px Arial, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'bottom';
            const tw = c2.measureText(txt).width;
            c2.fillStyle = 'rgba(0,0,0,0.45)'; c2.fillRect(-tw / 2 - 4, -ph - fs - 8, tw + 8, fs + 5);
            c2.fillStyle = '#c9c9c9'; c2.fillText(txt, 0, -ph - 5);
            c2.restore();
        });
    }
    function promoteToHost() { becomeLeader(tr('mpplay_now_host', 'The host left: you are the host now and the game goes on')); }
    // ahora YO llevo la partida: mobs, objetos del suelo, los datos de los jugadores, lo que cambió (para los que entran tarde)
    function becomeLeader(msg) {
        M.role = 'host'; M.session = true; M.hostName = myName(); M.leaderPeer = myPeer(); M.lastAlive = Date.now();
        M.changes = new Map();
        M.known.forEach(function (j, k) { try { M.changes.set(k, JSON.parse(j)); } catch (e) { /* nada */ } });   // (todo lo que cambió y yo sé)
        M.mobFullAt = 0;
        clearInterval(M.alive);
        M.alive = setInterval(function () { if (M.on && M.role === 'host') send({ tipo: 'juego_activo', autor: myName(), peerId: myPeer(), cmds: allowCmds(), tim: curTim() }); }, ALIVE_MS);
        send({ tipo: 'juego_activo', autor: myName(), peerId: myPeer(), cmds: allowCmds(), tim: curTim() });
        if (msg) flash(msg);
        sysSay('👑 ' + tr('mpplay_new_lead_me', 'You run the game now'));
    }
    M.becomeLeader = becomeLeader;
    // 📡 volví después de perder la conexión (scripts/mp-extras.js): sigo como jugador y pido lo que cambió mientras no estaba
    M.afterReconnect = function () {
        if (!M.on) return;
        M.conn = g('miConexionAlHost'); M.lastAlive = Date.now();
        if (M.role === 'host' && !amHost()) { M.role = 'guest'; clearInterval(M.alive); M.alive = 0; }   // (mientras no estaba, otro tomó la partida)
        if (M.role === 'guest') { M.skipMine = true; send({ tipo: 'juego_pedir', peerId: myPeer(), uid: myUid(), autor: myName() }); }   // (mis cosas no se cambian por las guardadas: las de ahora son más nuevas)
        sendMe();
    };
    function goSolo() {
        clearInterval(M.timer); clearInterval(M.alive); M.timer = 0; M.alive = 0;
        M.on = false; M.role = 'solo'; M.remotes = {}; M.session = false;
        if (window.mbwPlay && window.mbwPlay.setMp) window.mbwPlay.setMp(false);
        flash(tr('mpplay_solo', 'The room closed: you keep playing on your own'));
    }
    // ¿los invitados pueden usar comandos? (por defecto NO: solo el anfitrión. Se cambia en el menú de pausa del anfitrión)
    function curTim() { try { return Number(mbwom.world.tim) || 0; } catch (e) { return 0; } }   // 🌙 la hora (la lleva quien lleva la partida)
    function allowCmds() { try { return !!(mbwom.world && mbwom.world.mbweAllowCmds); } catch (e) { return false; } }
    M.allowCmds = allowCmds;
    M.guestCmds = false;
    M.setAllowCmds = function (on) {
        if (!mbwom.world) return; mbwom.world.mbweAllowCmds = !!on;
        if (M.on && M.role === 'host') send({ tipo: 'juego_activo', autor: myName(), peerId: myPeer(), cmds: !!on });
        else if (amHost()) send({ tipo: 'juego_permisos', peerId: myPeer(), cmds: !!on });   // (la partida la lleva otro: se lo digo)
    };
    // 💾 los datos de MI Player en este mundo (invitado): posición, dimensión, inventario, armadura, vida, comida, experiencia...
    function myData() {
        const w = mbwom.world || {};
        return { x: Number(w.worldX), y: Number(w.worldY), s: curScene(), inv: JSON.parse(JSON.stringify(w.inventoryList || [])), armors: JSON.parse(JSON.stringify(w.armors || [])),
            health: Number(w.health), food: Number(w.food), th: isFinite(Number(w.mbweThirst)) ? Number(w.mbweThirst) : 1000, xp: Number(w.experience) || 0, sel: w.selectedInventoryItem | 0, gm: Number(w.gamemode) || 0,
            marks: (function () { try { return ((window.mbwBookmarks && window.mbwBookmarks.list()) || []).slice(0, 10).map(function (b) { return { id: String(b.id), name: String(b.name || '').slice(0, 40), x: Number(b.x), y: Number(b.y), dim: Number(b.dim) || 1 }; }); } catch (e) { return []; } })() };   // ⭐ (el anfitrión los puede ver)
    }
    M.lastSaveSent = 0; M.lastPing = 0; M.ping = 0;
    M.saveMine = function () {
        if (!M.on || M.roomHostAtStart) return;                          // (el anfitrión de la sala es el Player del mundo)
        M.lastSaveSent = Date.now();
        send({ tipo: 'juego_guardo', peerId: myPeer(), uid: myUid(), autor: myName(), data: myData() });
    };
    // (anfitrión) guarda en el mundo los datos del Player de cada invitado (se guardan con el mundo al hacer "Save and Quit")
    function storePlayer(uid, name, data, online) {
        if (!uid || !mbwom.world) return;
        const P = mbwom.world.mbwePlayers = (mbwom.world.mbwePlayers && typeof mbwom.world.mbwePlayers === 'object') ? mbwom.world.mbwePlayers : {};
        const cur = P[uid] || {};
        P[uid] = Object.assign(cur, data || {}, { name: String(name || cur.name || 'Player'), last: Date.now() });
    }
    M.storePlayer = storePlayer;
    function stopGame(msg, keep) {
        if (typeof window.mbwStopPlay === 'function') window.mbwStopPlay({ keep: keep !== false });
        if (msg) setTimeout(function () { notice(msg); }, 50);
    }

    // 🛡 la armadura que llevo puesta (los demás la ven): [id, color o tipo] de casco, peto, pantalón y botas
    function armorOf(w) {
        const a = Array.isArray(w.armors) ? w.armors : [];
        return [0, 1, 2, 3].map(function (i) { const q = a[i]; if (!Array.isArray(q) || !q[0] || q[0] === 'air') return null; const ex = (q[2] && typeof q[2] === 'object') ? q[2] : ((q[3] && typeof q[3] === 'object') ? q[3] : {}); return [String(q[0]), ex.type != null ? String(ex.type) : (ex.color != null ? String(ex.color) : null)]; });
    }
    // dónde estoy y cómo me veo (el cuadro del dibujo del Player)
    function sendMe() {
        if (typeof mbwom === 'undefined' || !mbwom.world) return;
        const w = mbwom.world, P = window.mbwPlay && window.mbwPlay.state;
        send({
            tipo: 'juego_jugador', peerId: myPeer(), autor: myName(),
            x: Math.round(Number(w.worldX) * 1000) / 1000, y: Math.round(Number(w.worldY) * 1000) / 1000,
            s: curScene(), f: (P && P.frankF) || 0, fl: (P && P.p && P.p.xScale < 0) ? 1 : 0,
            h: (P && P.p && P.p.hurt > 0) ? 1 : 0, d: (Number(w.dead) > 0) ? 1 : 0,
            gm: Number(w.gamemode) || 0, it: (window.mbwPlay.net ? window.mbwPlay.net.heldId() : ''),
            uid: myUid(), p: M.role === 'host' ? 0 : (M.ping | 0), sel: w.selectedInventoryItem | 0,
            hp: Math.max(0, Math.round(Number(w.health) || 0)), fd: Math.max(0, Math.round(Number(w.food) || 0)), sk: mySkin(),
            ar: armorOf(w), iv: (window.mbwPlay && window.mbwPlay.effect && window.mbwPlay.effect('invisibility')) ? 1 : 0, sw: P ? Math.round((P.swimming ? Math.max(.01, Number(P.swimT) || 1) : Number(P.swimT) || 0) * 100) / 100 : 0,
            mx: (window.mbwMMX && window.mbwMMX.netState) ? window.mbwMMX.netState() : undefined   // 🎮 (mod MegaMan X) soy X o Zero: qué cuadro
        });
    }

    // ------------------------------------------------------------------ bloques
    M.mark = function (x, y, s) {
        if (!M.on || M.applying) return;
        M.dirty.add((s || (mbwom.sceneIndex || curScene())) + '|' + x + '|' + y);
    };
    function stateIn(s, x, y) {
        const get = function () { const v = mbwom.getBlockState(x, y); return v ? JSON.parse(JSON.stringify(v)) : {}; };
        if (s === curScene() || typeof g('mpInScene') !== 'function') return get();
        let out = {}; g('mpInScene')(s, function () { out = get(); }); return out;
    }
    function flush() {
        if (!M.on || typeof mbwom === 'undefined' || !mbwom.scene) return;
        // el cofre o el horno que tengo abierto: se revisa cada vez (lo que se mueve adentro no pasa por setBlockState)
        const P = window.mbwPlay && window.mbwPlay.state;
        const modal = document.getElementById('inventory-modal');
        if (P && P.openBoxAt && modal && modal.style.display === 'block') M.dirty.add(curScene() + '|' + P.openBoxAt.x + '|' + P.openBoxAt.y);
        if (P && P.openBoxAt2 && modal && modal.style.display === 'block') M.dirty.add(curScene() + '|' + P.openBoxAt2.x + '|' + P.openBoxAt2.y);   // (📦 el otro cofre del cofre doble)
        if (!M.dirty.size) return;
        const by = {};
        M.dirty.forEach(function (k) {
            const p = k.split('|'), s = Number(p[0]), x = Number(p[1]), y = Number(p[2]);
            const st = stateIn(s, x, y), j = jsonOf(st);
            if (M.known.get(k) === j) return;
            M.known.set(k, j);
            if (M.role === 'host') M.changes.set(k, st);
            (by[s] = by[s] || []).push([x, y, st]);
        });
        M.dirty.clear();
        Object.keys(by).forEach(function (s) {
            const list = by[s];
            for (let i = 0; i < list.length; i += CHUNK) send({ tipo: 'juego_bloques', s: Number(s), c: list.slice(i, i + CHUNK) });
        });
    }
    function applyBlocks(s, list) {
        if (!Array.isArray(list) || typeof mbwom === 'undefined' || !mbwom.scene) return;
        const run = function () {
            list.forEach(function (c) {
                const x = Number(c[0]), y = Number(c[1]), st = c[2] || {};
                if (!(x >= 0 && y >= 0)) return;
                const k = s + '|' + x + '|' + y, j = jsonOf(st);
                M.known.set(k, j);
                if (M.role === 'host') M.changes.set(k, st);
                if (jsonOf(JSON.parse(JSON.stringify(mbwom.getBlockState(x, y) || {}))) === j) return;
                M.applying = true;
                try { mbwom.setBlockState(x, y, st); } finally { M.applying = false; }
                if (s === curScene() && typeof window.renderBlock === 'function') window.renderBlock(x, y);
            });
        };
        if (s === curScene() || typeof g('mpInScene') !== 'function') run();
        else { M.applying = true; try { g('mpInScene')(s, run); } finally { M.applying = false; } }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    // un mensaje solo para un jugador: si tengo su conexión directa (anfitrión de la sala), directo; si no, por la sala con "para"
    function sendTo(peerId, msg) {
        const conn = (g('misClientes') || []).find(function (c) { return c.peer === peerId; });
        if (conn && conn.open) { try { msg.retransmitido = true; conn.send(msg); } catch (e) { /* nada */ } return; }
        msg.para = peerId; msg.peerId = myPeer(); send(msg);
    }
    M.sendTo = sendTo;
    // (el que lleva la partida) a uno que entró tarde: todo lo que ya cambió en la partida, por partes
    function sendChangesTo(peerId) {
        const conn = { open: true, send: function (m) { delete m.retransmitido; sendTo(peerId, m); } };
        const by = {};
        M.changes.forEach(function (st, k) { const p = k.split('|'); (by[p[0]] = by[p[0]] || []).push([Number(p[1]), Number(p[2]), st]); });
        Object.keys(by).forEach(function (s) {
            const l = by[s];
            for (let i = 0; i < l.length; i += CHUNK) { try { conn.send({ tipo: 'juego_cambios', s: Number(s), c: l.slice(i, i + CHUNK), retransmitido: true }); } catch (e) { /* nada */ } }
        });
        // 👻 y los fantasmas de los que se desconectaron (para que también les funcione el /tp @nombre)
        const G = (typeof mbwom !== 'undefined' && mbwom.world && mbwom.world.mbweOffline) || {};
        Object.keys(G).forEach(function (k) { if (G[k] && G[k].n) sendTo(peerId, { tipo: 'juego_ghost', k: k, g: G[k] }); });
    }

    // ------------------------------------------------------------------ lo que llega de la red
    function onMessage(d) {
        const t = d.tipo;
        if (d.para && d.para !== myPeer()) return;                        // (un mensaje para otro jugador)
        if (t === 'juego_inicio' || t === 'juego_activo') {
            if (d.peerId === myPeer() || (M.on && M.role === 'host')) return;
            if (d.mods && !amHost()) applyMods(d.mods);                    // 🧩 (el anfitrión de la sala es quien manda en los mods)
            // (una conexión nueva con el anfitrión —volví a entrar al servidor— cuenta como partida nueva: entro solo otra vez)
            const conn = typeof miConexionAlHost !== 'undefined' ? miConexionAlHost : null;
            const newConn = !!conn && conn !== M.lastConn; if (newConn) M.lastConn = conn;
            const isNew = !M.session || t === 'juego_inicio' || newConn;
            M.leaderPeer = d.peerId || M.leaderPeer;
            const newHost = M.session && M.hostName && d.autor && d.autor !== M.hostName;
            M.session = true; M.hostName = d.autor || 'Host'; M.lastAlive = Date.now(); M.guestCmds = !!d.cmds;
            if (d.tim != null && M.on) { try { mbwom.world.tim = Number(d.tim) || 0; } catch (e) { /* nada */ } }
            // 🎮 cuando el anfitrión empieza a jugar (o entro a una sala donde ya se juega), todos entran solos a la partida
            if (isNew && !M.on) M.autoJoin = true;
            if (newHost && M.on) sysSay('👑 ' + tr('mpplay_new_host', '{name} is the host now').replace('{name}', String(d.autor)));
            if (!M.on && onServerTab() && (isNew || !M.banner) && !M.autoJoin) showBanner();
            if (M.autoJoin) setTimeout(tryAutoJoin, 0);
            return;
        }
        if (t === 'juego_fin') {
            M.session = false; M.autoJoin = false; hideBanner();
            M.leaderPeer = null;
            if (M.on && M.role === 'guest') stopGame(d.test ? tr('mpplay_ended_test', 'The host ended the test. Nothing was saved: the world is back to how it was.') : tr('mpplay_ended2', 'The host ended the game. Everything that happened was saved.'), !d.test);
            return;
        }
        // 🧩 el anfitrión instaló / quitó un mod
        if (t === 'juego_mods') {
            if (d.peerId !== myPeer() && (d.peerId === M.roomHostPeer() || d.peerId === M.leaderPeer)) {
                if (d.npc && typeof d.npc === 'object' && mbwom.world) mbwom.world.mbweNpcCfg = { n: Number(d.npc.n) | 0, diff: String(d.npc.diff || 'normal') };   // 🤖
                applyMods(d.m);
            }
            return;
        }
        // 🏠 el anfitrión de la sala cambió "los invitados pueden usar comandos" mientras la partida la llevo yo
        if (t === 'juego_permisos') {
            if (M.on && M.role === 'host' && d.peerId && d.peerId === M.roomHostPeer()) { try { mbwom.world.mbweAllowCmds = !!d.cmds; } catch (e) { /* nada */ } send({ tipo: 'juego_activo', autor: myName(), peerId: myPeer(), cmds: !!d.cmds, tim: curTim() }); }
            return;
        }
        // 👑 el que llevaba la partida salió y me la pasó (o se la pasó a otro)
        if (t === 'juego_lider') {
            M.leaderPeer = String(d.nuevo || ''); M.lastAlive = Date.now(); M.session = true;
            if (d.nuevo === myPeer() && M.on) becomeLeader(tr('mpplay_lead_given', '{name} left the game: you run it now').replace('{name}', String(d.autor || 'Player')));
            return;
        }
        if (t === 'juego_ghost') { if (d.peerId !== myPeer()) ghostNet(d); return; }   // 👻
        if (t === 'juego_salir') {
            const r = M.remotes[d.peerId];
            if (r && isFinite(Number(d.x)) && isFinite(Number(d.y))) { r.tx = Number(d.x); r.ty = Number(d.y); if (d.s) r.s = Number(d.s) || r.s; }   // (📍 su lugar justo al irse)
            if (!d.ed) ghostSave(r);                                     // 👻 (anfitrión) su skin se queda donde estaba (no si se fue a editar en vivo)
            if (M.on && r) sysSay('← ' + tr('mpplay_left', '{name} left the game').replace('{name}', r.name || 'Player'));
            delete M.remotes[d.peerId]; if (typeof worldDirty !== 'undefined') worldDirty = true; return;
        }
        // 💬 lo que dicen los comandos de otro jugador, su /say, cuando cambia de dimensión (mensajes del sistema para todos)
        if (t === 'juego_sys') {
            if (!M.on || d.peerId === myPeer()) return;
            const who = String(d.autor || 'Player');
            if (d.k === 'cmd') sysSay('[' + who + ': ' + String(d.t || '') + ']');
            else if (d.k === 'say') sysSay('[' + who + '] ' + String(d.t || ''));
            else if (d.k === 'npc') sysSay(String(d.t || '').slice(0, 200));   // 🤖 (mod NPCs) entró / salió / murió
            else if (d.k === 'dim') { const n = Number(d.n); const dn = [null, tr('dim_overworld', 'Overworld'), tr('dim_nether', 'Nether'), tr('dim_end', 'End')][n]; if (dn) sysSay('🌀 ' + tr('mpplay_went_dim', '{name} went to the {dim}').replace('{name}', who).replace('{dim}', dn)); }
            return;
        }
        // (anfitrión) los datos del Player de un invitado: se guardan aunque yo ya haya terminado (llegan justo al terminar)
        if (t === 'juego_guardo') { if ((amHost() || (M.on && M.role === 'host')) && d.uid) storePlayer(String(d.uid), d.autor, d.data); return; }
        // ✏ (Crystal editando en vivo) lo que pasa en la partida se ve en su editor: bloques, jugadores, mobs
        if (M.live && !M.on) {
            if (t === 'juego_bloques' || t === 'juego_cambios') { applyBlocks(Number(d.s) || 1, d.c); return; }
            if (t === 'juego_jugador') { onPlayer(d); return; }
            if (t === 'juego_mobs') { applyMobs(d); return; }
            return;
        }
        if (t === 'juego_live') { liveNotice(d); return; }               // ✏ "Crystal está editando el mundo"
        if (!M.on) return;                                            // (lo de abajo solo sirve jugando)
        if (t === 'juego_jugador') { onPlayer(d); return; }
        if (t === 'juego_inv_pedir' || t === 'juego_inv' || t === 'juego_inv_poner') { if (window.mbwMpInv) window.mbwMpInv.onNet(d); return; }   // 🎒
        if (t === 'juego_candado') { if (d.peerId !== myPeer() && window.mbwPlay.net && window.mbwPlay.net.lock) window.mbwPlay.net.lock(d); return; }   // 🔒
        if (t === 'juego_candados') { if (window.mbwPlay.net && window.mbwPlay.net.locks) window.mbwPlay.net.locks(d.t); return; }
        if (t === 'juego_zona') { if (d.peerId !== myPeer() && window.mbwPlay.net && window.mbwPlay.net.zone) window.mbwPlay.net.zone(d); return; }   // 🛡
        if (t === 'juego_shop') { if (d.peerId !== myPeer() && window.mbwPlay.shopNet) window.mbwPlay.shopNet(d); return; }   // 🛒 (mod Shop)
        if (t === 'juego_build') { if (d.peerId !== myPeer() && window.mbwPlay.buildNet) window.mbwPlay.buildNet(d); return; }   // 🏗 (mod Build This)
        if (t === 'juego_clear') { if (d.peerId !== myPeer() && window.mbwPlay.clearDrops) window.mbwPlay.clearDrops(true); return; }   // 🧹 /clear
        if (t === 'juego_zonas') { if (window.mbwPlay.net && window.mbwPlay.net.zones) window.mbwPlay.net.zones(d.t); return; }
        if (t === 'juego_tiro') { if (d.peerId !== myPeer() && window.mbwPlay && window.mbwPlay.net && window.mbwPlay.net.shot) window.mbwPlay.net.shot(d); return; }   // 🏹 lo que tiró otro (solo se ve)
        if (t === 'juego_emote') { const r = M.remotes[d.peerId]; if (r && window.customEmotes && window.customEmotes[d.e]) { r.emote = { e: String(d.e), t: Date.now() }; if (typeof worldDirty !== 'undefined') worldDirty = true; } return; }   // 😀
        if (t === 'juego_bloques' || t === 'juego_cambios') { applyBlocks(Number(d.s) || 1, d.c); return; }
        if (t === 'juego_pedir' && M.role === 'host') { if (window.mbwAch) { window.mbwAch.apply(d.uid, d.autor, null); sendTo(d.peerId, { tipo: 'juego_logros', t: window.mbwAch.table() }); } sendChangesTo(d.peerId); try { if (window.mbwPlay.net && window.mbwPlay.net.lockTable) sendTo(d.peerId, { tipo: 'juego_candados', t: window.mbwPlay.net.lockTable() }); if (window.mbwPlay.net && window.mbwPlay.net.zoneTable) sendTo(d.peerId, { tipo: 'juego_zonas', t: window.mbwPlay.net.zoneTable() }); if (mbwom.world && mbwom.world.mbweBuilds) sendTo(d.peerId, { tipo: 'juego_build', op: 'all', t: mbwom.world.mbweBuilds, peerId: myPeer() }); if (mbwom.world && mbwom.world.mbweShop) sendTo(d.peerId, { tipo: 'juego_shop', op: 'all', t: mbwom.world.mbweShop, peerId: myPeer() }); sendTo(d.peerId, { tipo: 'juego_mods', m: curMods(), npc: (mbwom.world && mbwom.world.mbweNpcCfg) || null, peerId: myPeer() }); } catch (e) { /* nada */ } sendMobListTo(d.peerId); sendDropsTo(d.peerId); sendPlayerTo(d.peerId, d.uid, d.autor); return; }
        if (t === 'juego_tuyo') { if (M.skipMine) M.skipMine = false; else if (M.role === 'guest' && !M.roomHostAtStart && window.mbwPlay.net && window.mbwPlay.net.loadMine) window.mbwPlay.net.loadMine(d.data, d.spawn, d.gm0); M.guestCmds = !!d.cmds; return; }
        if (t === 'juego_logro') { if (window.mbwAch) window.mbwAch.apply(d.uid, d.n, d.i, d.t); return; }                       // 🏆 otro jugador ganó un logro
        if (t === 'juego_logro_dar') { if (d.a === myPeer() && window.mbwAch) window.mbwAch.unlock(Number(d.i)); return; }         // 🏆 maté un mob del anfitrión
        if (t === 'juego_logros') { if (window.mbwAch) window.mbwAch.merge(d.t); return; }                                        // 🏆 la tabla entera (al entrar)
        if (t === 'juego_domar') { if (iMove(d) && mbwom.mobs && mbwom.mobs[d.id]) { mbwom.mobs[d.id].tamed = true; mbwom.mobs[d.id].tamedBy = 'player'; mbwom.mobs[d.id].target = null; } return; }
        if (t === 'juego_tiempo') { try { if (d.tim != null) mbwom.world.tim = Number(d.tim) || 0; } catch (e) { /* nada */ } return; }   // 🛏 alguien durmió: ya es de día
        if (t === 'juego_srvstat') { if (M.role !== 'host' && window.mbwSrvStat) window.mbwSrvStat.recv(d); return; }   // 🩺 Estado del servidor (lo manda el anfitrión)
        if (t === 'juego_mcm') { if (sceneOk(d) && d.peerId !== myPeer() && window.mbwMcm && window.mbwMcm.net) window.mbwMcm.net(d); return; }   // 🐈 (mod MC Mobs) pociones, tridentes, domar, trueque
        if (t === 'juego_bmob') { if (sceneOk(d) && d.peerId !== myPeer() && window.mbwBetterMobs && window.mbwBetterMobs.net) window.mbwBetterMobs.net(d); return; }   // 👾 (mod Better Mobs) agarrar, pegarse, aventar, explosiones
        if (t === 'juego_bg') { if (d.peerId !== myPeer() && window.mbwBgLayer && window.mbwBgLayer.net) window.mbwBgLayer.net(d); return; }   // 🖼 (mod Backgrounds) los bloques de la capa de fondo
        if (t === 'juego_mmx') { if (sceneOk(d) && d.peerId !== myPeer() && window.mbwMMX && window.mbwMMX.net) window.mbwMMX.net(d); return; }   // 🎮 (mod MegaMan X) los disparos y el sable de los demás
        if (t === 'juego_golem') { if (sceneOk(d) && window.mbwPlay && window.mbwPlay.golem) window.mbwPlay.golem.net(d); return; }   // 🛡 (mod Villagers) un invitado reparó al gólem
        if (t === 'juego_vill') { if (sceneOk(d) && d.peerId !== myPeer() && window.mbwPlay && window.mbwPlay.villNet) window.mbwPlay.villNet(d); return; }   // 🧑‍🌾 (mod Villagers) tradeos y curas
        if (t === 'juego_cria') { if (iMove(d) && window.mbwPlay && window.mbwPlay.feedMob) window.mbwPlay.feedMob(String(d.id), String(d.it)); return; }   // 🐄 un invitado le dio de comer a un mob
        if (t === 'juego_ping') { if (M.role === 'host') sendTo(d.peerId, { tipo: 'juego_pong', t: d.t }); return; }
        if (t === 'juego_pong') { if (M.role === 'guest' && d.t) M.ping = Math.max(0, Date.now() - Number(d.t)); return; }
        const N = window.mbwPlay && window.mbwPlay.net; if (!N) return;
        // objetos en el suelo
        if (t === 'juego_suelta') { if (d.peerId !== myPeer()) N.dropIn(d.d); return; }
        if (t === 'juego_suelos') { (d.l || []).forEach(function (o) { N.dropIn(o); }); return; }
        if (t === 'juego_toma') { if (iMove(d)) N.dropGrant(String(d.nid), d.peerId); return; }
        if (t === 'juego_tomado') { if (d.peerId !== myPeer()) N.dropTaken(d); return; }
        // pegarse entre jugadores / muertes
        if (t === 'juego_pvp') { if (d.a === myPeer()) N.pvp(d.dmg, d.kx, d.autor); return; }
        if (t === 'juego_cmd') { if (d.a === myPeer() && N.cmd) N.cmd(d); return; }   // 👑 el anfitrión (o Crystal) usó un comando sobre mí
        if (t === 'juego_muerte') {
            if (d.peerId === myPeer()) return;
            if (window.mbwPlay && window.mbwPlay.deathNet) window.mbwPlay.deathNet(d);   // 💀 (dónde murió: se guarda en el mundo)
            const msg = d.por ? tr('mpplay_death_by', '{name} was defeated by {by}').replace('{name}', String(d.autor || 'Player')).replace('{by}', String(d.por))
                : tr('mpplay_death', '{name} died').replace('{name}', String(d.autor || 'Player'));
            N.say('💀 ' + msg); N.flash('💀 ' + msg);
            return;
        }
        if (t === 'juego_mobs') { applyMobs(d); return; }
        if (t === 'juego_mob_fuera') { if (M.role === 'guest' && !M.sceneLead() && Number(d.s) === curScene() && typeof d.id === 'string' && mbwom.mobs) { delete mbwom.mobs[d.id]; if (M.mobT) M.mobT.delete(d.id); } return; }   // 👻 un mob lejano desapareció
        if (t === 'juego_mobs_lista') { if (M.role === 'guest' && !M.sceneLead() && Number(d.s) === curScene() && Array.isArray(d.ids)) { const keep = new Set(d.ids); Object.keys(mbwom.mobs || {}).forEach(function (id) { if (!keep.has(id)) { delete mbwom.mobs[id]; M.mobT.delete(id); N.forget(id); } }); } return; }
        if (t === 'juego_golpe') { if (d.a === myPeer()) N.hurtMe(d.dmg, d.causa, d.nm); return; }
        if (t === 'juego_botin') { if (d.a === myPeer()) N.loot(d.l); return; }
        if (t === 'juego_pega') { if (iMove(d) && d.peerId) N.hitMob(String(d.id), d.dmg, d.kx, d.ky, 'rp:' + d.peerId, d.loot); return; }
        if (t === 'juego_boom') { if (Number(d.s) === curScene() && d.peerId !== myPeer()) N.boom(d.x, d.y, d.c, d.peerId ? 'rp:' + d.peerId : null); return; }
        if (t === 'juego_mob_nuevo') { if (iMove(d)) N.newMob(d.m); return; }
    }

    // ------------------------------------------------------------------ 🐷 mobs (Etapa 2)
    const r3 = function (v) { return Math.round(Number(v) * 1000) / 1000; };
    // lo que NO cuenta para decidir si el mob cambió "en serio" (esto cambia todo el tiempo y va en los datos de posición)
    const VOLATILE = { x: 1, y: 1, speedX: 1, speedY: 1, direction: 1, falling: 1, wasFalling: 1, wasFallingSpeed: 1, hitCooldown: 1, attackCooldown: 1, aggressiveness: 1, target: 1, focus: 1, airTimer: 1, air: 1, startUnderwaterTimer: 1, fuse: 1, dead: 1, __id: 1, lastDamageID: 1, babyTimer: 1 };
    function sigOf(m) { const o = {}; Object.keys(m).forEach(function (k) { if (!VOLATILE[k]) o[k] = m[k]; }); return jsonOf(o); }
    // (anfitrión) los mobs que están cerca de algún jugador, 10 veces por segundo
    function sendMobs() {
        if (typeof mbwom === 'undefined' || !mbwom.mobs || !mbwom.world) return;
        const sc = curScene(), now = Date.now();
        const xs = [Number(mbwom.world.worldX)];
        Object.keys(M.remotes).forEach(function (k) { const r = M.remotes[k]; if (r.s === sc && now - r.t < STALE_MS) xs.push(r.tx); });
        const full = now - M.mobFullAt > 30000; if (full) M.mobFullAt = now;     // cada 30 s todo completo (por si alguien se perdió algo)
        // ⚡ OPTIMIZAR: la posición va siempre (10 veces por segundo) a los mobs cerca de alguien; a los que están lejos (a más de
        //    24 bloques de todos), 1 de cada 3 veces. Revisar si cambió "lo demás" (vida, equipo, nombre...) cuesta: se hace 1 de
        //    cada 4 veces por mob (cada uno en su turno), o enseguida si recibió un golpe o murió.
        M.mobN = (M.mobN || 0) + 1;
        const p = [], f = {}, g = [];
        let nf = 0, k = 0;
        Object.keys(mbwom.mobs).forEach(function (id) {
            const m = mbwom.mobs[id]; if (!m || !m.type) return;
            k++;
            const mx = Number(m.x); let near = 1e9;
            for (let i = 0; i < xs.length; i++) { const d = Math.abs(mx - xs[i]); if (d < near) near = d; }
            if (near >= 48) return;
            const known = M.mobSent.has(id);
            M.mobSent.add(id);
            const hp = (m.health | 0) + ':' + (m.dead | 0);
            const check = full || !known || (M.mobN + k) % 4 === 0 || M.mobHp.get(id) !== hp;
            if (check) {
                M.mobHp.set(id, hp);
                const sig = sigOf(m);
                if (full || M.mobSig.get(id) !== sig) { f[id] = JSON.parse(JSON.stringify(m)); M.mobSig.set(id, sig); nf++; return; }
            }
            if (near > 24 && (M.mobN + k) % 3 !== 0) return;                   // (lejos de todos: su posición, más de vez en cuando)
            p.push([id, r3(m.x), r3(m.y), m.direction | 0, m.dead | 0, m.fuse | 0]);
        });
        M.mobSent.forEach(function (id) { if (!mbwom.mobs[id]) { g.push(id); M.mobSent.delete(id); M.mobSig.delete(id); M.mobHp.delete(id); } });
        const N = window.mbwPlay.net, arr = N ? N.arrows() : [];
        const a = (arr || []).filter(function (r) { return !r.ghost && xs.some(function (q) { return Math.abs(r.x - q) < 48; }); }).map(function (r) { const q = [r3(r.x), r3(r.y), r3(r.vx), r3(r.vy)]; if (r.fb) q.push(r.fb); return q; });
        if (!p.length && !nf && !g.length && !a.length && !M.hadArrows) return;
        M.hadArrows = a.length > 0;
        send({ tipo: 'juego_mobs', s: sc, p: p, f: f, g: g, a: a });
    }
    function sendDropsTo(peerId) {
        const conn = { open: true, send: function (m) { delete m.retransmitido; sendTo(peerId, m); } };
        const N = window.mbwPlay && window.mbwPlay.net;
        if (!N) return;
        const l = N.dropsPack();
        for (let i = 0; i < l.length; i += CHUNK) { try { conn.send({ tipo: 'juego_suelos', l: l.slice(i, i + CHUNK), retransmitido: true }); } catch (e) { /* nada */ } }
    }
    // 🎮 el modo de juego de los jugadores NUEVOS (Pausa > Servidor). Si no se eligió: supervivencia (nunca el del anfitrión).
    function newGm() { const v = mbwom.world && mbwom.world.mbweNewGm; return isFinite(Number(v)) && v !== null && v !== '' ? Number(v) | 0 : 0; }
    M.newGm = newGm;
    M.setNewGm = function (g) { if (mbwom.world) { mbwom.world.mbweNewGm = Number(g) | 0; if (typeof worldDirty !== 'undefined') worldDirty = true; } };
    function sendPlayerTo(peerId, uid, name) {
        const conn = { open: true, send: function (m) { delete m.retransmitido; sendTo(peerId, m); } };
        if (!mbwom.world) return;
        const P = mbwom.world.mbwePlayers || {};
        const rec = uid && P[uid] ? P[uid] : null;
        if (uid && !rec) storePlayer(uid, name, {});                 // (queda en la lista de los que alguna vez entraron)
        // la primera vez aparece en el /home (spawn) del mundo; si no hay, donde está el Player del mundo
        const hs = window.mbwPlay && window.mbwPlay.spawnGet ? window.mbwPlay.spawnGet() : null;
        const sp = hs || { x: Number(mbwom.world.worldX), y: Number(mbwom.world.worldY) };
        try { conn.send({ tipo: 'juego_tuyo', data: rec && rec.inv ? rec : null, spawn: sp, cmds: allowCmds(), gm0: newGm(), retransmitido: true }); } catch (e) { /* nada */ }
    }
    // la lista de jugadores (menú de pausa / Tab): los conectados ahora y los que alguna vez entraron a jugar este mundo
    M.playerList = function () {
        const out = [], seen = {};
        const meUid = myUid();
        out.push({ name: myName(), uid: meUid, online: true, me: true, host: amHost() || !inMp(), ping: M.role === 'host' || !M.on ? 0 : M.ping, sk: mySkin() });
        seen[meUid] = 1;
        const rh = M.roomHostPeer();                               // (👑 = el anfitrión de la SALA, aunque la partida la lleve otro)
        Object.keys(M.remotes).forEach(function (k) { const r = M.remotes[k]; out.push({ name: r.name, uid: r.uid, online: true, host: rh ? k === rh : (M.role === 'guest' && r.name === M.hostName), ping: r.ping || 0, sk: r.sk || '' }); if (r.uid) seen[r.uid] = 1; });
        // (los que están en la sala pero no jugando: en el editor)
        (Array.isArray(window.roomPlayers) ? window.roomPlayers : []).forEach(function (p) { if (!p || !p.uid || seen[p.uid]) return; seen[p.uid] = 1; out.push({ name: p.name || p.username || 'Player', uid: p.uid, online: true, editing: true, ping: 0 }); });
        // 🤖 (mod NPCs) los que andan por aquí: como uno más (solo el anfitrión sabe que son NPCs)
        try { const NL = window.mbwPlay && window.mbwPlay.npc && window.mbwPlay.npc.on() ? window.mbwPlay.npc.list() : []; NL.forEach(function (q) { out.push({ name: q.name, uid: 'npc:' + q.key, online: true, npc: true, sk: q.sk || '', ping: 25 + (q.key.charCodeAt(q.key.length - 1) % 60) }); }); } catch (e) { /* nada */ }
        const P = (mbwom.world && mbwom.world.mbwePlayers) || {};
        Object.keys(P).forEach(function (u) { if (seen[u]) return; seen[u] = 1; const og = (mbwom.world && mbwom.world.mbweOffline) ? mbwom.world.mbweOffline[u] : null; out.push({ name: P[u].name || 'Player', uid: u, online: false, last: P[u].last || 0, sk: (og && og.sk) || '' }); });
        // 👥 servidor permanente: también los de su lista guardada en línea (todos los que alguna vez entraron)
        const RS = (window.mbwSavedServers && typeof window.mbwSavedServers.roster === 'function') ? window.mbwSavedServers.roster() : {};
        Object.keys(RS).forEach(function (u) { if (seen[u]) { const o = out.find(function (q) { return q.uid === u && !q.online; }); if (o && (RS[u].last || 0) > (o.last || 0)) o.last = RS[u].last; return; } seen[u] = 1; out.push({ name: RS[u].name || 'Player', uid: u, online: false, last: RS[u].last || 0 }); });
        return out;
    };
    function sendMobListTo(peerId) {
        M.mobFullAt = 0;                                           // al que entró tarde: todo completo en el siguiente envío
        const conn = { open: true, send: function (m) { delete m.retransmitido; sendTo(peerId, m); } };
        if (!mbwom.mobs) return;
        try { conn.send({ tipo: 'juego_mobs_lista', s: curScene(), ids: Object.keys(mbwom.mobs), retransmitido: true }); } catch (e) { /* nada */ }
    }
    // (invitado) los mobs que mandó el anfitrión
    function slideTo(id, m, x, y) {
        const now = Date.now(), t = M.mobT.get(id);
        const cur = t ? lerpPos(t, now) : { x: Number(m.x), y: Number(m.y) };
        const far = !isFinite(cur.x) || Math.abs(x - cur.x) > 6 || Math.abs(y - cur.y) > 6;
        M.mobT.set(id, { fx: far ? x : cur.x, fy: far ? y : cur.y, tx: x, ty: y, t0: now });
        m.x = far ? x : cur.x; m.y = far ? y : cur.y;
    }
    function applyMobs(d) {
        if (M.role !== 'guest' || Number(d.s) !== curScene() || !mbwom.mobs || M.sceneLead()) return;
        const N = window.mbwPlay.net;
        const f = d.f || {};
        Object.keys(f).forEach(function (id) {
            const o = f[id]; if (!o || !o.type) return;
            const old = mbwom.mobs[id];
            const x = Number(o.x), y = Number(o.y);
            if (old) { o.x = old.x; o.y = old.y; }
            mbwom.mobs[id] = o;
            slideTo(id, o, x, y);
        });
        (d.p || []).forEach(function (q) {
            const m = mbwom.mobs[q[0]]; if (!m) return;
            m.direction = q[3]; m.dead = q[4]; m.fuse = q[5];
            slideTo(q[0], m, q[1], q[2]);
        });
        (d.g || []).forEach(function (id) { delete mbwom.mobs[id]; M.mobT.delete(id); N.forget(id); });
        N.setArrows(d.a || []);
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    // (invitado) en cada paso del juego: los mobs se deslizan hacia donde dijo el anfitrión
    M.mobLerp = function () {
        if (!(M.on || M.live) || M.role !== 'guest' || !mbwom.mobs) return;
        const now = Date.now();
        M.mobT.forEach(function (t, id) {
            const m = mbwom.mobs[id]; if (!m) { M.mobT.delete(id); return; }
            const p = lerpPos(t, now); m.x = p.x; m.y = p.y;
        });
    };
    function onPlayer(d) {
        const id = d.peerId; if (!id || id === myPeer()) return;
        const now = Date.now();
        let r = M.remotes[id];
        if (!r) {
            r = M.remotes[id] = { x: d.x, y: d.y, fx: d.x, fy: d.y, tx: d.x, ty: d.y, t0: now };
            const jm = tr('mpplay_joined', '{name} joined the game').replace('{name}', String(d.autor || 'Player'));
            flash(jm); sysSay('→ ' + jm);
        } else {
            const cur = lerpPos(r, now);
            const far = Math.abs(d.x - cur.x) > 6 || Math.abs(d.y - cur.y) > 6;   // se teletransportó: sin deslizar
            r.fx = far ? d.x : cur.x; r.fy = far ? d.y : cur.y; r.tx = d.x; r.ty = d.y; r.t0 = now;
        }
        r.name = String(d.autor || 'Player'); r.s = Number(d.s) || 1; r.f = d.f | 0; r.fl = !!d.fl; r.h = !!d.h; r.d = !!d.d; r.t = now;
        r.gm = Number(d.gm) || 0; r.it = String(d.it || ''); r.uid = d.uid ? String(d.uid) : r.uid; r.ping = Number(d.p) || 0;
        r.hp = Number(d.hp); r.fd = Number(d.fd); r.sk = /^[0-9]{1,12}$/.test(String(d.sk || '')) ? String(d.sk) : '';
        r.ar = Array.isArray(d.ar) ? d.ar.slice(0, 4).map(function (q) { return Array.isArray(q) && typeof q[0] === 'string' ? [q[0].slice(0, 40), q[1] == null ? null : String(q[1]).slice(0, 40)] : null; }) : null;
        r.iv = !!d.iv; r.sw = Math.max(0, Math.min(1, Number(d.sw) || 0)); r.mx = (d.mx && typeof d.mx === 'object') ? d.mx : null;
        if (r.sel !== (d.sel | 0)) { r.selT = now; r.sel = d.sel | 0; }                  // (cambió de casilla: se muestra arriba de él un ratito)
        if (M.role === 'host' && r.uid && mbwom.world && mbwom.world.mbwePlayers && mbwom.world.mbwePlayers[r.uid]) {   // (dónde está, al momento)
            const rec = mbwom.world.mbwePlayers[r.uid];
            if (isFinite(Number(d.x)) && isFinite(Number(d.y)) && !d.d) { rec.x = Number(d.x); rec.y = Number(d.y); rec.s = r.s; }
            rec.last = now;
        }
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    M.posOf = function (id) { const r = M.remotes[id]; return r ? lerpPos(r, Date.now()) : null; };
    function lerpPos(r, now) {
        const k = Math.max(0, Math.min(1, (now - r.t0) / (SEND_MS * 1.2)));
        return { x: r.fx + (r.tx - r.fx) * k, y: r.fy + (r.ty - r.fy) * k };
    }

    // ------------------------------------------------------------------ dibujar a los demás (play-mode.js lo llama en cada cuadro)
    M.draw = function () {
        if (!M.on && !M.live) return;
        const frank = window.mbwPlay && window.mbwPlay.frank;
        const c2 = window.ctx || (typeof ctx !== 'undefined' ? ctx : null);
        if (!c2 || !frank || !(frank.complete && frank.naturalWidth >= 272)) return;
        try { drawGhosts(c2, frank); } catch (e) { /* nada */ }          // 👻 (anfitrión) los que se desconectaron
        const ids = Object.keys(M.remotes); if (!ids.length) return;
        const now = Date.now(), sc = curScene();
        const pw = tileSize * 16 / 11, ph = tileSize * 2;
        ids.forEach(function (id) {
            const r = M.remotes[id];
            if (r.s !== sc || r.d) return;
            const p = lerpPos(r, now);
            if (r.tx !== r.fx || r.ty !== r.fy) { if (typeof worldDirty !== 'undefined') worldDirty = true; }
            const sx = (p.x - camera.x) * tileSize, sy = canvas.height - (-p.y - camera.y) * tileSize;
            if (sx < -pw * 2 || sx > canvas.width + pw * 2 || sy < -ph || sy > canvas.height + ph * 2) return;
            c2.save();
            c2.imageSmoothingEnabled = false;
            c2.translate(sx, sy);
            c2.save();
            if (r.mx && !r.iv && window.mbwMMX && window.mbwMMX.drawRemote && window.mbwMMX.drawRemote(c2, r.mx, r.h)) { /* 🎮 X o Zero */ }
            else {
            r.swD = (Number(r.swD) || 0) + ((Number(r.sw) || 0) - (Number(r.swD) || 0)) * .25;   // (el giro, suavecito)
            if (r.swD > .02 && window.mbwPlay && window.mbwPlay.swimPose) window.mbwPlay.swimPose(c2, r.fl, ph, r.swD);   // 🏊 nadando (mod Let's Swim)
            else if (r.fl) c2.scale(-1, 1);
            if (r.h) c2.globalAlpha = 0.85;
            const sk = r.sk && window.mbwPlaySkinSheet ? window.mbwPlaySkinSheet(r.sk) : null, sheet = sk || frank;   // (su skin, si eligió una)
            const nf = Math.max(1, Math.floor((sheet.naturalWidth || sheet.width) / 16)), fi = Math.max(0, Math.min(16, r.f));
            if (r.iv) c2.globalAlpha = 0.18;                                // (invisible: apenas se ve)
            const ff = fi < nf ? fi : 0;
            if (window.mbwPlay && window.mbwPlay.frameOf) c2.drawImage(window.mbwPlay.frameOf(sheet, ff), 0, 0, 16, 22, -pw / 2, -ph, pw, ph); else c2.drawImage(sheet, ff * 16, 0, 16, 22, -pw / 2, -ph, pw, ph);
            // 🛡 su armadura (la misma que se dibuja en mi Player)
            if (r.ar && !r.iv && typeof drawMobArmorOverlay === 'function') {
                try {
                    const mob = { armor: r.ar.map(function (q) { if (!q) return ['air', 0, 0, {}]; const ex = {}; if (q[1] != null) { ex.type = q[1]; ex.color = q[1]; } return { id: q[0], extras: ex }; }) };
                    drawMobArmorOverlay(c2, mob, -pw / 2, -ph, pw, ph, fi === 8 ? 'all' : (fi >= 1 && fi <= 3) ? 1 : 0);
                } catch (e) { /* nada */ }
            }
            if (!r.iv && r.it && window.mbwPlay && window.mbwPlay.drawHeld) { try { window.mbwPlay.drawHeld(c2, r.it, fi, pw, ph); } catch (e) { /* nada */ } }   // 🪓 lo que trae en la mano
            if (r.h) { c2.globalCompositeOperation = 'source-atop'; c2.fillStyle = 'rgba(255,0,0,0.35)'; c2.fillRect(-pw / 2, -ph, pw, ph); }
            }
            c2.restore();
            if (r.iv) { c2.restore(); return; }                                // (invisible: sin nombre)
            // el nombre arriba de la cabeza
            const fs = Math.max(10, Math.round(tileSize * 0.42));
            c2.font = 'bold ' + fs + 'px Arial, sans-serif';
            c2.textAlign = 'center'; c2.textBaseline = 'bottom';
            const tw = c2.measureText(r.name).width;
            c2.fillStyle = 'rgba(0,0,0,0.45)';
            c2.fillRect(-tw / 2 - 4, -ph - fs - 8, tw + 8, fs + 5);
            c2.fillStyle = '#fff';
            c2.fillText(r.name, 0, -ph - 5);
            if (r.emote && window.mbwPlay && window.mbwPlay.drawEmote && !window.mbwPlay.drawEmote(c2, r.emote, 0, -ph - fs - 10)) r.emote = null;   // 😀 su emote
            c2.restore();
        });
    };

    // ------------------------------------------------------------------ aviso "hay partida: ▶ Join"
    function showBanner() {
        if (M.banner || M.on || M.live || (amHost() && !otherLeads())) return;
        const b = document.createElement('div');
        b.className = 'mpplay-banner';
        const t = document.createElement('span');
        t.textContent = '🎮 ' + tr('mpplay_banner', '{name} started a game in this world.').replace('{name}', M.hostName || 'Host');
        const join = document.createElement('button'); join.type = 'button'; join.className = 'mpplay-join';
        join.textContent = tr('mpplay_join', '▶ Join');
        join.addEventListener('click', function () { if (typeof window.mbwStartPlay === 'function') window.mbwStartPlay(); });
        const x = document.createElement('button'); x.type = 'button'; x.className = 'mpplay-x'; x.textContent = '✕';
        x.title = tr('mpplay_later', 'Not now');
        x.addEventListener('click', hideBanner);
        b.appendChild(t); b.appendChild(join); b.appendChild(x);
        document.body.appendChild(b);
        M.banner = b;
    }
    function hideBanner() { if (M.banner) { M.banner.remove(); M.banner = null; } }
    // una línea en el chat del juego (mensajes del sistema: quién entró, quién salió, comandos de los demás...)
    function sysSay(t) { try { if (window.mbwPlay && window.mbwPlay.net && window.mbwPlay.net.say) window.mbwPlay.net.say(String(t)); } catch (e) { /* nada */ } }
    M.sysSay = sysSay;
    // 🎮 entrar sola a la partida (cuando el anfitrión empieza, o al llegar a una sala donde ya se juega). Si sales con
    // "Save and Quit" ya no te mete otra vez: te queda el botón "Join".
    function tryAutoJoin() {
        if (!M.autoJoin) return;
        if (M.on || M.live || amHost() || !inMp()) { M.autoJoin = false; return; }   // (el anfitrión que salió de jugar: le queda el botón Join)
        if (!M.session || Date.now() - M.lastAlive > ALIVE_MS * 3) return;
        if (!onServerTab() || window.mpMapDownload || typeof mbwom === 'undefined' || !mbwom.scene) return;   // (espera a que termine de bajar el mapa / a volver a la pestaña del servidor)
        if (window.mpJoinAt && !(window.mpMapAt > window.mpJoinAt) && Date.now() - window.mpJoinAt < 30000) return;   // (recién entré: todavía no llega el mapa)
        M.autoJoin = false;
        hideBanner();
        if (typeof window.mbwStartPlay === 'function') window.mbwStartPlay();
        if (window.mbwPlay && window.mbwPlay.isPlaying()) flash(tr('mpplay_forced', '🎮 {name} started a game: you are playing now').replace('{name}', M.hostName || 'Host'));
    }
    M.tryAutoJoin = tryAutoJoin;
    function notice(msg) {
        const n = document.createElement('div');
        n.className = 'mpplay-banner mpplay-notice';
        n.textContent = msg;
        document.body.appendChild(n);
        setTimeout(function () { n.remove(); }, 4500);
    }
    // si el anfitrión se fue sin avisar, el aviso se quita solo
    setInterval(function () {
        if (M.autoJoin) tryAutoJoin();
        if (M.session && !(M.on && M.role === 'host') && Date.now() - M.lastAlive > ALIVE_MS * 3 + 4000) { M.session = false; M.autoJoin = false; M.leaderPeer = null; hideBanner(); }
        if (M.banner && (!inMp() || !onServerTab())) hideBanner();
    }, 1000);

    // ------------------------------------------------------------------ enganches
    function hook() {
        // 1) los mensajes de la partida + guardar para después lo que edita alguien mientras se juega
        if (!M.recvHooked && typeof window.recibirMensajeDeRed === 'function' && !window.recibirMensajeDeRed.__mpPlay) {
            M.recvHooked = true;            // (una sola vez: antes, con mp-host.js, se envolvían uno al otro y los mensajes salían 2 o 3 veces)
            const o = window.recibirMensajeDeRed;
            const nw = function (d) {
                if (d && typeof d.tipo === 'string' && d.tipo.indexOf('juego_') === 0) { try { onMessage(d); } catch (e) { console.error('mp-play', e); } return; }
                if (M.on && d && d.le && typeof g('mpIsWorldChange') === 'function' && g('mpIsWorldChange')(d)) { try { liveApply(d); } catch (e) { console.error('live edit', e); } return; }   // ✏ en vivo
                if (M.on && typeof g('mpIsWorldChange') === 'function' && g('mpIsWorldChange')(d)) { M.queue.push(JSON.parse(JSON.stringify(d))); return; }
                if (M.on && d && d.tipo === 'chat' && d.texto != null && window.mbwPlay && window.mbwPlay.net) {
                    try { window.mbwPlay.net.say((d.autor && d.autor !== 'System' ? '<' + d.autor + '> ' : '') + String(d.texto)); } catch (e) { /* nada */ }
                }
                return o.apply(this, arguments);
            };
            nw.__mpPlay = true;
            window.recibirMensajeDeRed = nw;
        }
        // 2) cada bloque que cambio yo jugando se apunta para mandarlo
        if (!M.sbsHooked && typeof mbwom !== 'undefined' && typeof mbwom.setBlockState === 'function' && !mbwom.setBlockState.__mpPlay) {
            M.sbsHooked = true;
            const o2 = mbwom.setBlockState;
            const nw2 = function (x, y) { const r = o2.apply(this, arguments); if (M.on && !M.applying) M.mark(x, y); return r; };
            nw2.__mpPlay = true;
            mbwom.setBlockState = nw2;
        }
    }
    hook();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
    setTimeout(hook, 1500);
    window.addEventListener('beforeunload', function () { if (M.on) { try { M.beforeStop(); } catch (e) { /* nada */ } } });
})();
