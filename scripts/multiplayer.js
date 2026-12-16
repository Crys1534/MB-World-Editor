window.spectatingTargetId = null; // Rastrea a quién vemos
window.mpWithServerTab = window.mpWithServerTab || function (fn) { return fn(); };   // (la de verdad está en scripts/mp-live.js)
window.mySpectators = new Set(); // Rastrea quién NOS está viendo a nosotros

// Función para activar/desactivar el espectador
window.toggleSpectatorMode = function(targetPeerId, targetName) {
    const myName = localStorage.getItem('mbw_username') || "Player";

    // ✨ NUEVO: Escudo Anti-Bucle (Inception)
    // Si intentamos encender la cámara hacia alguien que YA nos está viendo...
    if (window.spectatingTargetId !== targetPeerId && window.mySpectators && window.mySpectators.has(targetName)) {
        if (typeof showDesktopNotification === 'function') {
            showDesktopNotification("🚫 No puedes", targetName + " ya te está especteando a ti.", "assets/default pfp.png");
        }
        return; // 🛑 Detenemos la función aquí, no hace nada más.
    }

    if (window.spectatingTargetId === targetPeerId) {
        // 🔴 APAGAR: Le avisamos al objetivo que ya no lo vemos
        if (typeof enviarMensajeEnRed === 'function') {
            enviarMensajeEnRed({ tipo: "spectator_update", targetPeer: window.spectatingTargetId, spectatorName: myName, spectating: false });
        }
        
        window.spectatingTargetId = null; 
        
        // ✨ FIX: REINICIO Y ALINEACIÓN DE CÁMARA
        if (typeof camera !== 'undefined' && typeof mbwom !== 'undefined' && mbwom.world) {
            let miX = Number(mbwom.world.worldX);
            let miY = -Number(mbwom.world.worldY);
            
            if (typeof grid !== 'undefined') {
                camera.x = miX - (grid.width / 2);
                camera.y = miY - (grid.height / 2);
            }
            camera.x = Math.round(camera.x);
            camera.y = Math.round(camera.y);
        }
        
        if (typeof worldDirty !== 'undefined') worldDirty = true;
        if (typeof showDesktopNotification === 'function') showDesktopNotification("Spectator Mode!", "Camera reset.", "assets/default pfp.png");
        
    } else {
        // 🟢 ENCENDER: Si ya veíamos a alguien más, le avisamos que nos fuimos
        if (window.spectatingTargetId && typeof enviarMensajeEnRed === 'function') {
            enviarMensajeEnRed({ tipo: "spectator_update", targetPeer: window.spectatingTargetId, spectatorName: myName, spectating: false });
        }

        window.spectatingTargetId = targetPeerId; 
        
        // Le avisamos al NUEVO objetivo que lo estamos viendo
        if (typeof enviarMensajeEnRed === 'function') {
            enviarMensajeEnRed({ tipo: "spectator_update", targetPeer: targetPeerId, spectatorName: myName, spectating: true });
        }

        if (typeof showDesktopNotification === 'function') showDesktopNotification("Spectator Mode", "You're following " + targetName, "assets/default pfp.png");
    }
    
    if (typeof window.renderLivePlayers === 'function') window.renderLivePlayers();
};

// ==========================================
// ✨ MOTOR MULTIJUGADOR P2P + FIREBASE (SERVIDORES PÚBLICOS)
// ==========================================

const firebaseConfig = {
    apiKey: "AIzaSyDawixERthu8gHpy-ckb8PMNVOMhlBEQMs",
    authDomain: "mbwe-multiplayer.firebaseapp.com",
    databaseURL: "https://mbwe-multiplayer-default-rtdb.firebaseio.com",
    projectId: "mbwe-multiplayer",
    storageBucket: "mbwe-multiplayer.firebasestorage.app",
    messagingSenderId: "257037230459",
    appId: "1:257037230459:web:cb96f22f7a5c1629fa5dde"
};
firebase.initializeApp(firebaseConfig);
const database = firebase.database();

let peer = null;
let isMultiplayer = false;
let isHost = false; 
let misClientes = []; 
let miConexionAlHost = null; 
window.networkCursors = {};
window.myRoomRef = null; 
window.multiplayerPlayerLimit = 2; 

// Variables Maestras
window.roomPlayers = [];
window.currentRoomId = null; 
window.lastKnownUsers = null; 
window.multiplayerAccess = 'public'; 
window.inviteCooldowns = window.inviteCooldowns || {};

// Almacenaje temporal del mapa a hostear
window.mpSelectedMapName = null;
window.mpSelectedMapData = null;
window.mpSelectedMapThumb = null;

// ✨ Sistema de Respuestas
let replyingTo = null; 


// ==========================================
// ✨ AYUDAS: NOMBRES/FOTOS, BLOQUEADOS, FOTO SINCRONIZADA, REINICIO DEL CHAT
// ==========================================
const MP_DEFAULT_PFP = "assets/default pfp.png";
const MP_FRIEND_RETRY_MS = 7 * 24 * 60 * 60 * 1000; // tras un rechazo, se puede volver a intentar en 7 días
window.friendProfiles = {}; // nombre/foto guardados de mis amigos (se llena desde Firebase)

// ¿Es un nombre "de verdad"? (no vacío ni valores de relleno como "Unknown User" o "undefined")
window.isRealName = function(n) {
    return typeof n === 'string' && n.trim() !== '' && n !== 'Unknown User' && n !== 'User' && n !== 'undefined' && n !== 'null';
};
// ¿Es una foto "de verdad"? (no vacía, ni "undefined", ni la foto por defecto)
window.isRealPfp = function(p) {
    return typeof p === 'string' && p.trim() !== '' && p !== 'undefined' && p !== 'null' && p !== MP_DEFAULT_PFP;
};
// Busca el mejor nombre/foto de una persona: primero si está en línea, luego el registro del chat,
// luego el registro de amigo. Nunca devuelve "undefined": como mínimo "Unknown User" + foto por defecto.
window.resolveChatInfo = function(uid, rec, friendRec) {
    const online = window.lastKnownUsers && window.lastKnownUsers[uid];
    rec = rec || {};
    const f = (friendRec !== undefined) ? friendRec : window.friendProfiles[uid];
    const fr = (f && typeof f === 'object') ? f : {};
    const names = [online && online.username, rec.name, fr.name];
    const pfps = [online && online.pfp, rec.pfp, fr.pfp];
    const anyName = (n) => typeof n === 'string' && n.trim() !== '' && n !== 'undefined' && n !== 'null';
    return {
        name: names.find(window.isRealName) || names.find(anyName) || 'Unknown User',
        pfp: pfps.find(window.isRealPfp) || MP_DEFAULT_PFP,
        online: !!online
    };
};

// --- Bloqueados: se guardan solo en este navegador (uid -> nombre) ---
window.getBlockedMap = function() {
    try {
        const m = JSON.parse(localStorage.getItem('mbw_blocked') || '{}');
        return (m && typeof m === 'object') ? m : {};
    } catch (e) { return {}; }
};
window.isBlocked = function(uid) {
    return !!uid && Object.prototype.hasOwnProperty.call(window.getBlockedMap(), uid);
};
function saveBlockedMap(map) {
    try { localStorage.setItem('mbw_blocked', JSON.stringify(map)); } catch (e) {}
}

// --- Foto de perfil: solo se vuelve a subir si cambió desde la última vez ---
function _pfpTag(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) { h = ((h << 5) + h + str.charCodeAt(i)) | 0; }
    return str.length + ':' + h;
}
function _getPfpSyncMap() {
    try {
        const m = JSON.parse(localStorage.getItem('mbw_pfp_sync') || '{}');
        return (m && typeof m === 'object') ? m : {};
    } catch (e) { return {}; }
}
window.pfpNeedsSync = function(key, pfp) {
    return _getPfpSyncMap()[key] !== _pfpTag(String(pfp || ''));
};
window.markPfpSynced = function(key, pfp) {
    try {
        const m = _getPfpSyncMap();
        m[key] = _pfpTag(String(pfp || ''));
        localStorage.setItem('mbw_pfp_sync', JSON.stringify(m));
    } catch (e) {}
};

// (resetChatComposer, setReply, cancelReply y todo lo que dibuja el chat privado
//  ahora viven en scripts/chat.js)

window.setMpLimit = function(limit) {
    window.multiplayerPlayerLimit = limit;
	// ✨ FIX: Si por alguna razón intentan poner 1, lo forzamos a ser 2 mínimo
    if (limit < 2) limit = 2;
	
    const buttons = document.querySelectorAll('.mp-limit-btn');
    buttons.forEach(btn => btn.classList.toggle('selected-limit', parseInt(btn.innerText) === limit));
};

window.toggleMpAccess = function(checkbox) {
    window.multiplayerAccess = checkbox.checked ? 'friends_only' : 'public';
    const label = document.getElementById('mp-access-label');
    if (label) {
        label.innerText = checkbox.checked ? 'Friends Only' : 'Public';
        label.style.color = checkbox.checked ? '#f1c40f' : '#2ecc71';
    }
};

window.setMpView = function(viewId) {
    // (ronda 52: el asistente nuevo de "Create Server" está en scripts/server-wizard.js; los nombres viejos llevan a sus pasos nuevos)
    const ALIAS = { 'create-1': 'create-world', 'create-map': 'create-world', 'create-2': 'create-setup' };
    const wasOld = !!ALIAS[viewId];
    viewId = ALIAS[viewId] || viewId;
    const views = ['home', 'join', 'create-world', 'create-setup'];
    views.forEach(v => {
        const el = document.getElementById('mp-view-' + v);
        if (el) el.style.display = 'none';
    });
    
    const target = document.getElementById('mp-view-' + viewId);
    if (target) target.style.display = 'block';
    
    if (viewId === 'join') window.loadPublicServers();
    if (window.mbwServerWizard) window.mbwServerWizard.onView(viewId);

    // volver al principio del asistente (o a "home") con una sala abierta = se cierra la sala
    if ((viewId === 'home' || viewId === 'create-world' || (wasOld && viewId !== 'create-setup')) && isHost) {
        if (peer) { peer.destroy(); peer = null; }
        if (window.myRoomRef) { window.myRoomRef.remove(); window.myRoomRef = null; }
        isHost = false;
        isMultiplayer = false;
        window.currentRoomId = null;
        window.roomPlayers = [];
        window.mpSelectedMapData = null;
        renderLivePlayers(); 
        if (typeof window.renderPresenceList === 'function') window.renderPresenceList(); 
        const statusText = document.getElementById('multiplayer-status');
        if (statusText) statusText.style.display = 'none';
        
        window.multiplayerAccess = 'public';
        const accessToggle = document.getElementById('mp-access-toggle');
        if (accessToggle) accessToggle.checked = false;
        const accessLabel = document.getElementById('mp-access-label');
        if (accessLabel) { accessLabel.innerText = 'Public'; accessLabel.style.color = '#2ecc71'; }
    }
};

window.copyRoomId = function() {
    const copyText = document.getElementById("my-peer-id");
    if (!copyText || !copyText.value) return;
    copyText.select();
    navigator.clipboard.writeText(copyText.value).then(() => {
        const hint = document.getElementById("copy-hint");
        if (hint) { hint.style.visibility = "visible"; setTimeout(() => hint.style.visibility = "hidden", 2000); }
    });
};

// ==========================================
// ✨ SELECTOR DE MAPA Y FILTRO DE PESO
// ==========================================
window.mpAvailableWorlds = []; 

window.renderMpMapSelection = async function() {
    const listDiv = document.getElementById('mp-map-list');
    const nextBtn = document.getElementById('btn-next-to-id');
    if (!listDiv) return;

    // ✨ FIX: Restaurar la vista por si había una tarjeta gigante abierta
    listDiv.style.display = 'block';
    const detailDiv = document.getElementById('mp-map-detail');
    if (detailDiv) detailDiv.style.display = 'none';

    listDiv.innerHTML = '<p style="text-align: center; color: #bdc3c7; font-size: 24px; margin-top: 15px;">Loading saved worlds...</p>';
    if (nextBtn) { nextBtn.disabled = true; nextBtn.style.opacity = '0.5'; nextBtn.style.cursor = 'not-allowed'; }
    window.mpSelectedMapData = null; 

    if (typeof localDB === 'undefined') {
        listDiv.innerHTML = '<p style="text-align: center; color: #e74c3c;">Error: localDB is missing.</p>';
        return;
    }

    const worlds = await localDB.getWorlds();
    window.mpAvailableWorlds = worlds; 

    if (worlds.length === 0) {
        listDiv.innerHTML = '<p style="text-align: center; color: #bdc3c7; font-size: 20px; margin-top: 15px;">You have no saved worlds.<br>Save a map first!</p>';
        return;
    }

    worlds.sort((a, b) => b.date - a.date);
    listDiv.innerHTML = '';

    worlds.forEach(w => {
        const bytes = new Blob([w.data]).size;
        const sizeFormatted = window.formatBytes(bytes);
        
        // Si no tiene miniatura, le ponemos la de Superflat por defecto
        let thumbUrl = w.thumb || 'assets/Superflat World.png';
        const safeId = 'mp-map-card-' + w.name.replace(/[^a-zA-Z0-9]/g, '-');
        const safeName = w.name.replace(/'/g, "\\'"); 

        // ✨ MAGIA: Aplicamos la miniatura como fondo con un degradado oscuro encima
        const bgStyle = `background-image: linear-gradient(rgba(0,0,0,0.5), rgba(0,0,0,0.8)), url('${thumbUrl}'); background-size: cover; background-position: center; image-rendering: pixelated;`;

        listDiv.innerHTML += `
            <div id="${safeId}" 
                 style="${bgStyle} padding: 15px; border-radius: 6px; display: flex; flex-direction: column; justify-content: flex-end; min-height: 80px; border: 2px solid #7f8c8d; cursor: pointer; transition: 0.2s; position: relative; overflow: hidden;"
                 onclick="selectMpMapForServer('${safeName}')"
                 onmouseover="if(window.mpSelectedMapName !== '${safeName}') this.style.borderColor='#3498db'"
                 onmouseout="if(window.mpSelectedMapName !== '${safeName}') this.style.borderColor='#7f8c8d'">
                
                <div style="color: white; font-size: 28px; font-family: 'Pixeltype', sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1; text-shadow: 1px 1px 3px black; z-index: 2;">
                    ${w.name}
                </div>
                <div style="color: #bdc3c7; font-size: 14px; font-family: Arial; text-shadow: 1px 1px 2px black; z-index: 2; margin-top: 5px;">
                    📄 ️ ${sizeFormatted}
                </div>
            </div>
        `;
    });
};

window.selectMpMapForServer = function(mapName) {
    const w = window.mpAvailableWorlds.find(x => x.name === mapName);
    if(!w) return;

    const sizeBytes = new Blob([w.data]).size;
    const sizeMB = sizeBytes / (1024 * 1024);

    // Límite de seguridad
    if (sizeMB > 25.0) {
        alert(tmsg('msg_map_heavy', "⚠️ Map is too heavy!", { name: mapName, mb: sizeMB.toFixed(2) }));
        window.mpSelectedMapData = null;
        window.mpSelectedMapName = null;
        const nextBtn = document.getElementById('btn-next-to-id');
        if(nextBtn) { nextBtn.disabled = true; nextBtn.style.opacity = '0.5'; nextBtn.style.cursor = 'not-allowed'; }
        return;
    }

    // Guardar los datos temporalmente
    window.mpSelectedMapName = w.name;
    window.mpSelectedMapData = w.data;
    window.mpSelectedMapThumb = w.thumb;

    // Habilitar botón "Next"
    const nextBtn = document.getElementById('btn-next-to-id');
    if (nextBtn) { nextBtn.disabled = false; nextBtn.style.opacity = '1'; nextBtn.style.cursor = 'pointer'; }

    // ✨ NUEVO: Ocultamos la lista y mostramos el detalle gigante
    const listDiv = document.getElementById('mp-map-list');
    listDiv.style.display = 'none';

    let detailDiv = document.getElementById('mp-map-detail');
    if (!detailDiv) {
        detailDiv = document.createElement('div');
        detailDiv.id = 'mp-map-detail';
        listDiv.parentNode.insertBefore(detailDiv, listDiv.nextSibling);
    }
    
    detailDiv.style.display = 'block';
    
    // Formateo del tamaño y de la imagen
    const sizeFormatted = typeof window.formatBytes === 'function' ? window.formatBytes(sizeBytes) : sizeMB.toFixed(2) + ' MB';
    let thumbUrl = w.thumb || 'assets/Superflat World.png';

    // ✨ Inyectamos el HTML de la tarjeta gigante
    detailDiv.innerHTML = `
        <div style="background: rgba(0,0,0,0.5); border: 2px solid #2ecc71; border-radius: 8px; padding: 20px; margin-top: 15px; display: flex; flex-direction: column; align-items: center; position: relative;">
            <button onclick="cancelMpMapSelection()" style="position: absolute; top: 10px; left: 10px; background: #7f8c8d; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-weight: bold; font-family: Arial; transition: 0.2s;" onmouseover="this.style.background='#95a5a6'" onmouseout="this.style.background='#7f8c8d'">↩️ Change Map</button>
            
            <div style="width: 260px; height: 160px; background-image: url('${thumbUrl}'); background-size: cover; background-position: center; border: 4px solid #fff; border-radius: 6px; image-rendering: pixelated; margin-bottom: 15px; margin-top: 25px; box-shadow: 0 4px 10px rgba(0,0,0,0.6);"></div>
            
            <div style="color: white; font-size: 40px; font-family: 'Pixeltype', sans-serif; margin-bottom: 5px; text-shadow: 2px 2px 0 #000; text-align: center;">${mapName}</div>
            <div style="color: #bdc3c7; font-size: 16px; font-family: Arial; font-weight: bold;">📄 File Size: ${sizeFormatted}</div>
        </div>
    `;
};

// ✨ NUEVO: Función para arrepentirse y volver a la lista
window.cancelMpMapSelection = function() {
    window.mpSelectedMapData = null;
    window.mpSelectedMapName = null;
    window.mpSelectedMapThumb = null;

    const nextBtn = document.getElementById('btn-next-to-id');
    if (nextBtn) { nextBtn.disabled = true; nextBtn.style.opacity = '0.5'; nextBtn.style.cursor = 'not-allowed'; }

    const listDiv = document.getElementById('mp-map-list');
    const detailDiv = document.getElementById('mp-map-detail');
    
    if (detailDiv) detailDiv.style.display = 'none';
    if (listDiv) listDiv.style.display = 'block';
};

window.prepareServerMap = async function() {
    if (!window.mpSelectedMapName) { alert(tmsg('msg_no_map_selected', "Error: No map selected.")); return; }
    if (typeof loadSavedLocalWorld === 'function') {
        await loadSavedLocalWorld(window.mpSelectedMapName);
    } else {
        console.error("Error: loadSavedLocalWorld no existe.");
    }
    setMpView('create-2');
};

// ==========================================
// ✨ CONEXIÓN DE SERVIDORES (HOST/CLIENTE)
// ==========================================
// 🌐 Servidores para que dos computadoras se encuentren por internet (WebRTC). Varios STUN por si uno falla, y los TURN de PeerJS
// (un "puente" para cuando la red de alguno no deja conexiones directas). window.MBW_TURN = [{ urls, username, credential }] agrega más.
window.mbwIceServers = function () {
    const list = [
        { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }
    ];
    return Array.isArray(window.MBW_TURN) ? list.concat(window.MBW_TURN) : list;
};
// 🌉 Puente propio de Cloudflare (Claude outputs/turn-worker.js): al abrir el editor se piden usuario y contraseña de TURN
// (duran 24 h; se guardan para no pedirlos a cada rato). Si el Worker todavía no existe o falla, se sigue sin él.
window.MBW_TURN_URL = window.MBW_TURN_URL || 'https://mbwe-turn.crystalsnow1534.workers.dev/ice';
(function loadTurn() {
    const KEY = 'mbw_turn_cache';
    const use = function (list) { if (Array.isArray(list) && list.length) window.MBW_TURN = list.filter(s => s && s.urls); };
    try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.exp > Date.now() + 2 * 3600000 && Array.isArray(c.list)) { use(c.list); return; } } catch (e) { /* nada */ }
    if (typeof fetch !== 'function' || !window.MBW_TURN_URL) return;
    window.mbwTurnLoading = fetch(window.MBW_TURN_URL, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(function (d) {
        if (!d || !Array.isArray(d.iceServers)) return;
        use(d.iceServers);
        try { localStorage.setItem(KEY, JSON.stringify({ list: window.MBW_TURN, exp: Date.now() + (Number(d.ttl) || 86400) * 1000 })); } catch (e) { /* nada */ }
    }).catch(function () { /* sin puente propio */ });
})();
window.mbwNewPeer = function (id) {
    const opts = { config: { iceServers: window.mbwIceServers(), sdpSemantics: 'unified-plan' } };
    return id ? new Peer(id, opts) : new Peer(opts);
};

window.hostMultiplayerSession = function(opts) {
    opts = opts || {};
    if (peer) peer.destroy();
    if (window.myRoomRef) window.myRoomRef.remove();

    const statusText = document.getElementById('multiplayer-status');
    if (statusText) {
        statusText.style.display = 'block';
        statusText.innerText = "Status: Creating Server...";
        statusText.style.color = "#f1c40f";
    }

    isHost = true;
    misClientes = []; 
    window.mpGen = Number(opts.gen) || 0;
    window.mpEditPerms = Object.assign({}, opts.perms || {});      // quién puede editar el mundo (por defecto nadie: solo ver; los "Editor" guardados de este mundo, al entrar)
    window.mpPermLevels = Object.assign({}, opts.levels || {});    // View / Editor / Builder de cada uno en esta sesión (scripts/mp-live.js)
    // 💾 servidor permanente (scripts/mp-saved.js): en qué lugar se guarda y de quién es · 🔒 servidor = mapa para jugar (scripts/mp-extras.js)
    window.mpSlot = opts.slot || null;
    window.mpSlotOwner = opts.slotOwner || null;
    window.mpServerKind = !!opts.server;
    window.mpRoomDesc = typeof opts.desc === 'string' ? opts.desc : '';
    window.mpPermWorldKey = window.mpSelectedMapName || ((document.getElementById('filename-display') || {}).value) || 'world';
    if (typeof window.mpMarkServerTab === 'function') window.mpMarkServerTab();   // la pestaña de este mundo es la del servidor
    
    // ✨ MAGIA: Generamos una ID de exactamente 8 caracteres (mayúsculas, minúsculas y números)
    const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let miIdPersonalizada = '';
    for (let i = 0; i < 8; i++) {
        miIdPersonalizada += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
    }

    // Le pasamos tu nueva ID aleatoria de 8 caracteres al motor
    peer = window.mbwNewPeer(miIdPersonalizada); 

    peer.on('open', function(id) {
        const peerInput = document.getElementById('my-peer-id');
        if (peerInput) peerInput.value = id;
        if (statusText) statusText.innerText = `Status: Waiting for players (1/${window.multiplayerPlayerLimit})`;
        
        const hostName = localStorage.getItem('mbw_username') || "Player";
        const myPfp = localStorage.getItem('mbw_profile_pic') || "assets/default pfp.png";
        const myUID = localStorage.getItem('mbw_uid');
        
        window.roomPlayers = [{ uid: myUID, name: hostName, pfp: myPfp, peerId: id }];
        window.currentRoomId = id; 
        isMultiplayer = true;
        
        renderLivePlayers();
        if (typeof window.renderPresenceList === 'function') window.renderPresenceList(); 

        window.myRoomRef = database.ref('servers/' + id);
        window.myRoomRef.set({
            hostName: hostName, hostUid: myUID, 
            mapName: window.mpSelectedMapName, mapThumb: window.mpSelectedMapThumb,
            access: window.multiplayerAccess, currentPlayers: 1, maxPlayers: window.multiplayerPlayerLimit,
            desc: window.mpRoomDesc || '', slot: window.mpSlot || null, server: window.mpServerKind ? true : null,
            timestamp: firebase.database.ServerValue.TIMESTAMP
        });
        window.myRoomRef.onDisconnect().remove();
    });

    peer.on('connection', function(conn) {
        if (misClientes.length >= window.multiplayerPlayerLimit - 1) {
            conn.on('open', () => { conn.send({ tipo: "error_conexion", mensaje: "Server is full." }); setTimeout(() => conn.close(), 500); });
            return;
        }
        setupHostConnection(conn);
    });
    
    // Si la ID por casualidad ya existe, PeerJS tirará este error
    peer.on('error', function(err) {
        if (err.type === 'unavailable-id') {
            alert(tmsg('msg_id_in_use', "Vaya, esa ID ya estaba en uso. Intenta crear el servidor de nuevo."));
            setMpView('create-1');
        }
    });
};

// ✨ Variable global para el candado anti-spam
window.isConnecting = false; 

window.joinMultiplayerSession = function(directId = null, skipHostConfirm = false) {
    // 🔒 1. Candado Anti-Spam: Si ya está conectando, ignoramos el clic
    if (window.isConnecting) {
        console.log("Ya hay una conexión en proceso, ignorando clic...");
        return; 
    }

    const inputEl = document.getElementById('join-peer-id');
    const hostId = directId || (inputEl ? inputEl.value.trim() : null);
    if (!hostId) { alert(tmsg('msg_enter_room_id', "Please enter a Room ID!")); return; }

    // ⚠️ Si somos anfitriones de una sala activa, avisamos: unirse a otra la cierra
    if (isHost && isMultiplayer && !skipHostConfirm) {
        if (!confirm(tmsg('msg_host_leave_confirm', "You are the host of a room. Continue?"))) return;
    }

    // 🔒 2. Activamos el candado
    window.isConnecting = true; 
    window.mpJoinAt = Date.now();   // (el Modo Jugar automático espera a que llegue el mapa: scripts/mp-play.js)

    // Limpieza de seguridad: Si ya estábamos en un server, nos desconectamos limpiamente
    // (Como jugador O como anfitrión.) La desconexión limpia también borra nuestra sala de
    // Firebase si éramos host, para que no quede una sala "fantasma" en la lista pública.
    if (isMultiplayer) {
        window.disconnectFromMultiplayer(true);
    }
    if (window.myRoomRef) { window.myRoomRef.remove(); window.myRoomRef = null; }

    const statusText = document.getElementById('multiplayer-status');
    if (statusText) {
        statusText.style.display = 'block';
        statusText.innerText = "Status: Connecting...";
        statusText.style.color = "#f1c40f";
    }

    isHost = false;
    
    // Destruimos cualquier peer viejo que se haya quedado atascado
    if (peer) peer.destroy(); 
    peer = window.mbwNewPeer(); 

    peer.on('open', function() {
        window.isConnecting = false; // 🔓 Quitamos el candado
        miConexionAlHost = peer.connect(hostId, { reliable: true });
        setupClientConnection(miConexionAlHost);
        mpJoinWatchdog(miConexionAlHost, hostId);
    });

    peer.on('error', function(err) {
        if (window.mpMigrating) return;   // 👑 buscando al anfitrión nuevo: los intentos fallidos no son un error
        window.isConnecting = false; // 🔓 Quitamos el candado si hay error
        if (statusText) { statusText.innerText = "Status: Connection Error"; statusText.style.color = "#e74c3c"; }
        alert(tmsg('msg_could_not_connect', "Could not connect. The room might be closed or full."));
        console.error("Error de PeerJS:", err);
    });
};

// ✨ FIX FASE 5: DESCONEXIÓN TOTAL Y LIMPIEZA DE MEMORIA
window.disconnectFromMultiplayer = function(silent) {
    console.log("Iniciando protocolo de desconexión limpia...");

    // 1. Apagar conexiones P2P (PeerJS)
    if (miConexionAlHost) {
        miConexionAlHost.__byMe = true;   // (al cerrarla yo, no sale el aviso de "Desconectado del servidor")
        miConexionAlHost.close();
        miConexionAlHost = null;
    }
    
    if (misClientes && misClientes.length > 0) {
        // 👑 si quedan jugadores, el servidor sigue con otro anfitrión (scripts/mp-extras.js); si no, se cierra
        const migra = isHost && typeof window.mpHostLeaving === 'function' && window.mpHostLeaving();
        // 👥 grupo del mundo: me fui (si la sala sigue con otro anfitrión) o fui el último (se cierra)
        try { if (isHost) { if (migra) { if (typeof window.mbwWorldGroupLeft === 'function') window.mbwWorldGroupLeft(localStorage.getItem('mbw_uid'), localStorage.getItem('mbw_username') || 'Player', false); } else if (typeof window.mbwWorldGroupClosing === 'function') window.mbwWorldGroupClosing(); } } catch (e) { /* nada */ }
        if (!migra) misClientes.forEach(c => { try { c.send({ tipo: "servidor_cerrado" }); } catch (e) { /* nada */ } });
        const cs = misClientes;
        setTimeout(() => cs.forEach(c => { try { c.close(); } catch (e) { /* nada */ } }), 150);
        misClientes = [];
    } else if (isHost && window.currentRoomId && typeof window.mbwWorldGroupClosing === 'function') {
        try { window.mbwWorldGroupClosing(); } catch (e) { /* nada */ }   // 👥 ya no quedaba nadie: el anfitrión fue el último
    }

    if (peer) {
        const old = peer;
        peer = null;
        setTimeout(() => { try { old.destroy(); } catch (e) { /* nada */ } }, 200);
    }

    // 2. Borrar mi sala de Firebase si yo era el Host
    if (isHost && window.myRoomRef) {
        window.myRoomRef.remove();
        window.myRoomRef = null;
    }

    // 3. Limpiar variables globales (Basura en RAM)
    isMultiplayer = false;
    isHost = false;
    window.currentRoomId = null;
    window.roomPlayers = [];
    window.networkCursors = {}; // ¡Matamos los cursores fantasmas!
    window.spectatingTargetId = null;
    window.mySpectators.clear();
    if (typeof window.mpLiveReset === 'function') window.mpLiveReset();   // cámaras, selecciones y pestaña del servidor (scripts/mp-live.js)

    // 4. Limpiar la Interfaz Visual
    window.renderLivePlayers(); 
    if (typeof window.renderPresenceList === 'function') window.renderPresenceList(); 
    
    const statusText = document.getElementById('multiplayer-status');
    if (statusText) {
        statusText.style.display = 'none';
        statusText.innerText = "";
    }

    // 5. Regresar al jugador a su mundo local (opcional)
    // if (typeof loadLocalWorld === 'function') loadLocalWorld();

    if (!silent && typeof showDesktopNotification === 'function') {
        showDesktopNotification("Desconectado", "Has salido del servidor de forma segura.", "assets/default pfp.png");
    }
};

// mensajes que solo puede mandar el anfitrión (si llegan de un jugador, se tiran)
const MP_HOST_ONLY = { kicked: 1, silenciado: 1, error_conexion: 1, servidor_cerrado: 1, host_migra: 1, room_cfg: 1, sync_players: 1, sync_mundo: 1, solo_ver: 1 };
function setupHostConnection(conn) {
    conn.on('open', function() {
        misClientes.push(conn);
        isMultiplayer = true;
        const statusText = document.getElementById('multiplayer-status');
        if (statusText) { statusText.innerText = `Status: ${misClientes.length + 1}/${window.multiplayerPlayerLimit} Players 🟢`; statusText.style.color = "#4CAF50"; }
        if (window.myRoomRef) window.myRoomRef.update({ currentPlayers: misClientes.length + 1 });
        
        // El mapa se manda cuando el jugador dice quién es (player_info): así sabemos si lo puede recibir
        // comprimido y por partes (versión nueva). Si en unos segundos no dice nada, se manda como antes.
        conn.__mapSent = false;
        setTimeout(function () { if (!conn.__mapSent && conn.open) { conn.__mapSent = true; mpSendWorldLegacy(conn); } }, 6000);
        avisarEnChatDeSala("Un jugador se ha unido y está descargando el mapa.");
    });

    conn.on('data', function(data) {
        if (!data || typeof data !== 'object') return;
        conn.__lastSeen = Date.now();
        if (data.tipo === 'hb') { conn.__hb = true; return; }   // 💓 "sigo aquí" (scripts/mp-extras.js): no se pasa a nadie
        if (MP_HOST_ONLY[data.tipo] || conn.__banned) return;   // (un jugador no puede mandar "te expulsaron", "se cerró el servidor"...)
        if (data.tipo === "player_info" && typeof window.mpModOnJoin === 'function' && window.mpModOnJoin(conn, data)) return;   // 🚫 baneado
        if (typeof window.mpModDropChat === 'function' && window.mpModDropChat(conn, data)) return;   // 🔇 silenciado: su mensaje no se pasa
        if (data.tipo === "player_info" && !conn.__mapSent) {
            conn.__mapSent = true;
            conn.__gz = !!data.gz;
            if (data.migrated) { /* 👑 viene de otro anfitrión que se fue: ya tiene el mundo */ }
            else if (data.mapV >= 2) mpSendWorld(conn, !!data.gz); else mpSendWorldLegacy(conn);
        }
        // 🔒 Permisos: un jugador que solo puede VER no cambia el mundo. Si de todos modos llega un cambio suyo,
        // no se aplica ni se pasa a los demás, y a él se le regresa cómo está de verdad (su editor queda igual que el del anfitrión).
        if (mpIsWorldChange(data) && !mpPeerCanEdit(conn.peer) && !(data.le && mpPeerIsAdmin(conn.peer))) {   // (✏ Crystal editando en vivo: siempre)
            mpCorrectGuest(conn, data);
            return;
        }
        recibirMensajeDeRed(data);
        if (!data.retransmitido) {
            data.retransmitido = true;
            misClientes.forEach(cliente => { if (cliente.peer !== conn.peer && cliente.open) cliente.send(data); });
        }
    });

    conn.on('close', function() {
        // ✨ FIX FASE 5: Borrar de las listas y limpiar memoria del cursor
        misClientes = misClientes.filter(c => c.peer !== conn.peer);
        if (conn.__banned || conn.__replaced) return;   // (un baneado que intentó entrar / la conexión vieja de alguien que ya volvió)
        // un "Builder" que se va pierde el permiso: si vuelve, entra como View (los "Editor" lo conservan)
        const gone = window.roomPlayers.find(p => p.peerId === conn.peer);
        if (gone && typeof window.mpPermOnLeave === 'function') window.mpPermOnLeave(gone.uid);
        window.roomPlayers = window.roomPlayers.filter(p => p.peerId !== conn.peer);
        
        // 🗑️ ¡Eliminar el cursor fantasma! (y su cámara y su selección)
        if (window.networkCursors && window.networkCursors[conn.peer]) {
            delete window.networkCursors[conn.peer];
        }
        if (typeof window.mpForgetPeer === 'function') window.mpForgetPeer(conn.peer);

        renderLivePlayers();
        enviarMensajeEnRed({ tipo: "sync_players", players: window.roomPlayers });

        const statusText = document.getElementById('multiplayer-status');
        if (statusText) statusText.innerText = `Status: ${misClientes.length + 1}/${window.multiplayerPlayerLimit} Players 🟢`;
        if (window.myRoomRef) window.myRoomRef.update({ currentPlayers: misClientes.length + 1 });
        avisarEnChatDeSala("Un jugador se desconectó.");
        if (gone && typeof window.mbwWorldGroupLeft === 'function') { try { window.mbwWorldGroupLeft(gone.uid, gone.name, false); } catch (e) { /* nada */ } }   // 👥 aviso en el grupo
    });
}

// ==========================================
// 🗺️ MANDAR EL MAPA A UN JUGADOR QUE ENTRA
// Antes el mundo se mandaba de un jalón como objeto, y con mapas grandes la librería de conexión
// se rompía ("Maximum call stack size exceeded") y el jugador se quedaba sin mapa.
// Ahora: el mundo va como texto, comprimido (gzip, unas 6 veces más chico) y en pedacitos de 16 KB,
// sin llenar de más la conexión, y el jugador ve una barra con el avance.
// ==========================================
const MP_CHUNK = 16000;
const mpSleep = (ms) => new Promise(r => setTimeout(r, ms));
async function mpGzip(bytes) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')));
    return new Uint8Array(await out.arrayBuffer());
}
async function mpGunzip(bytes) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
    return new Uint8Array(await out.arrayBuffer());
}
function mpSendWorldLegacy(conn) {
    window.mpWithServerTab(function () {
        if (typeof mbwom !== 'undefined' && mbwom.world) conn.send({ tipo: "sync_mundo", mundo: mbwom.world });
    });
}
async function mpSendWorld(conn, canGzip, opts) {
    try {
        if (typeof mbwom === 'undefined' || !mbwom.world || typeof fileManager === 'undefined') return;
        // (si el anfitrión está viendo otro mundo en otra pestaña, se manda el del servidor, no ese)
        const prepared = window.mpWithServerTab(() => fileManager.prepareNetworkJson());   // el mundo de ahora (últimos cambios y ajustes; mobs con sus nombres de siempre)
        if (!prepared || !prepared.json) { mpSendWorldLegacy(conn); return; }
        let bytes = new TextEncoder().encode(prepared.json);
        const raw = bytes.length;
        let enc = 'none';
        if (canGzip && typeof CompressionStream === 'function') {
            try { bytes = await mpGzip(bytes); enc = 'gzip'; } catch (e) { enc = 'none'; bytes = new TextEncoder().encode(prepared.json); }
        }
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const total = Math.ceil(bytes.length / MP_CHUNK);
        if (!conn.open) return;
        conn.send({ tipo: "map_start", id: id, name: prepared.name || "Multiplayer World", enc: enc, size: bytes.length, raw: raw, chunks: total, q: (opts && opts.quiet) ? 1 : 0 });
        for (let i = 0; i < total; i++) {
            const dc = conn.dataChannel;
            // sin llenar de más la conexión (y dejando respirar al editor del anfitrión)
            while (conn.open && dc && dc.bufferedAmount > 1048576) await mpSleep(20);
            if (!conn.open) return;
            conn.send({ tipo: "map_chunk", id: id, i: i, data: bytes.subarray(i * MP_CHUNK, Math.min(bytes.length, (i + 1) * MP_CHUNK)) });
            if (i % 24 === 23) await mpSleep(0);
        }
        conn.send({ tipo: "map_end", id: id });
    } catch (e) {
        console.error("No se pudo mandar el mapa:", e);
    }
}

// Jugador: recibe el mapa por partes, con barra de avance
const MP_LIVE_WHILE_LOADING = { chat: 1, sync_players: 1, kicked: 1, error_conexion: 1 };
function mpClientData(conn, data) {
    if (!data || typeof data !== 'object') return false;
    // (si la conexión entrega las cosas en otro orden —pasaba en redes lentas—, las partes que llegan antes de "map_start" se
    //  guardan, y "map_end" espera a que lleguen todas en vez de fallar)
    if (data.tipo === "map_start") {
        window.mpMapDownload = { id: data.id, name: data.name, enc: data.enc, size: data.size, chunks: data.chunks, got: 0, parts: new Array(data.chunks), queue: [], q: !!data.q };
        const early = window.mpEarlyChunks && window.mpEarlyChunks[data.id];
        if (early) { Object.keys(early).forEach(i => { if (!window.mpMapDownload.parts[i]) { window.mpMapDownload.parts[i] = early[i]; window.mpMapDownload.got++; } }); }
        window.mpEarlyChunks = null;
        if (typeof updateLoadingBar === 'function') updateLoadingBar(0, "Downloading map... 0%");
        return true;
    }
    const dl = window.mpMapDownload;
    if (data.tipo === "map_chunk") {
        if (!dl || dl.id !== data.id) {
            const E = window.mpEarlyChunks = window.mpEarlyChunks || {};
            (E[data.id] = E[data.id] || {})[data.i] = new Uint8Array(data.data);
            return true;
        }
        if (!dl.parts[data.i]) { dl.parts[data.i] = new Uint8Array(data.data); dl.got++; }
        const pct = Math.floor(dl.got / dl.chunks * 100);
        if (typeof updateLoadingBar === 'function' && (dl.got % 4 === 0 || dl.got === dl.chunks)) updateLoadingBar(Math.round(pct * 0.2), "Downloading map... " + pct + "%");
        if (dl.ended && dl.got === dl.chunks && !dl.finishing) { dl.finishing = true; mpFinishMap(dl); }
        return true;
    }
    if (data.tipo === "map_end") {
        if (!dl || dl.id !== data.id) return true;
        if (dl.got < dl.chunks) { dl.ended = true; return true; }   // (todavía faltan partes en camino)
        if (!dl.finishing) { dl.finishing = true; mpFinishMap(dl); }
        return true;
    }
    // mientras baja y se arma el mapa, los cambios que llegan se guardan y se aplican al final (para no perder ninguno)
    if (dl && !MP_LIVE_WHILE_LOADING[data.tipo]) { dl.queue.push(data); return true; }
    return false;
}
async function mpFinishMap(dl) {
    try {
        if (dl.got !== dl.chunks) throw new Error('faltan ' + (dl.chunks - dl.got) + ' partes');
        const all = new Uint8Array(dl.size);
        let off = 0;
        for (const p of dl.parts) { all.set(p, off); off += p.length; }
        dl.parts = null;
        const bytes = dl.enc === 'gzip' ? await mpGunzip(all) : all;
        const json = new TextDecoder().decode(bytes);
        await window.loadWorldFromJson(json, (dl.name || 'Multiplayer World') + '.mbw', { fromServer: true, reuseTab: window.mpWorldTabId || null });
        if (typeof window.mpMarkServerTab === 'function') window.mpMarkServerTab();   // esta pestaña es la del servidor
        window.mpMapDownload = null;
        window.mpMapAt = Date.now();
        dl.queue.forEach(d => { try { recibirMensajeDeRed(d); } catch (e) { /* nada */ } });
        if (typeof window.mpResetWorldWatch === 'function') window.mpResetWorldWatch();
        // (ya no sale la ventana de "mapa descargado": el mundo simplemente aparece)
        if (!dl.q && typeof closeFileMenu === 'function') closeFileMenu();
    } catch (e) {
        window.mpMapDownload = null;
        console.error("No se pudo abrir el mapa del servidor:", e);
        const overlay = document.getElementById('loading-overlay');
        if (overlay) overlay.style.display = 'none';
        alert(tmsg('msg_file_load_error', "Error al cargar el archivo."));
    }
}

// ==========================================
// 🔄 AJUSTES DEL MUNDO EN MULTIJUGADOR
// Lo que no son bloques ni mobs también es parte del mundo: modo de juego, hora, clima, reglas,
// vida/hambre/XP y posición del Player, su inventario, los logros, autor/versión/semilla...
// Cada pocos instantes se revisa si algo cambió y se manda a los demás (y lo que llega se aplica).
// ==========================================
const MP_CONTROLS = ['gamemode', 'gr-difficulty', 'cheats', 'hardcore', 'gr-day', 'gr-time', 'gr-weather', 'gr-keepinventory', 'gr-dodaylightcycle', 'gr-mobgriefing', 'gr-domobloot', 'gr-dofiretick', 'gr-passivemobs', 'gr-sendcommandfeedback', 'player-health', 'player-hunger', 'player-xp', 'sidebar-world-author', 'sidebar-world-version', 'sidebar-world-seed'];
const MP_FIELDS = ['worldX', 'worldY', 'fly', 'inventoryList', 'armors', 'selectedInventoryItem', 'achieve', 'spawnPoint1', 'spawnPoint2', 'spawnPoint3', 'defeatedEnder'];
let mpSnap = null;
function mpControlValue(el) { return el.type === 'checkbox' ? !!el.checked : String(el.value); }
function mpTakeSnap() {
    const snap = { c: {}, f: {} };
    MP_CONTROLS.forEach(id => { const el = document.getElementById(id); if (el) snap.c[id] = mpControlValue(el); });
    if (typeof mbwom !== 'undefined' && mbwom.world) {
        const cs = mbwom.currentScene || 1;
        if (mbwom.spawnPoint !== undefined) mbwom.world['spawnPoint' + cs] = mbwom.spawnPoint;
        MP_FIELDS.forEach(k => { try { snap.f[k] = JSON.stringify(mbwom.world[k] === undefined ? null : mbwom.world[k]); } catch (e) { /* nada */ } });
    }
    return snap;
}
window.mpResetWorldWatch = function () { mpSnap = mpTakeSnap(); };
function mpApplyControl(id, value) {
    const el = document.getElementById(id);
    if (!el || MP_CONTROLS.indexOf(id) < 0) return;
    if (el.type === 'checkbox') el.checked = !!value; else el.value = value;
    if (mpSnap) mpSnap.c[id] = mpControlValue(el);
    try { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { /* nada */ }
    if (mpSnap) mpSnap.c[id] = mpControlValue(el);
    if (typeof worldDirty !== 'undefined') worldDirty = true;
}
function mpApplyWorldFields(campos) {
    if (typeof mbwom === 'undefined' || !mbwom.world) return;
    const cs = mbwom.currentScene || 1;
    Object.keys(campos).forEach(k => {
        if (MP_FIELDS.indexOf(k) < 0) return;
        mbwom.world[k] = campos[k];
        if (k === 'spawnPoint' + cs) mbwom.spawnPoint = campos[k];
        if (mpSnap) { try { mpSnap.f[k] = JSON.stringify(campos[k] === undefined ? null : campos[k]); } catch (e) { /* nada */ } }
    });
    if (campos.defeatedEnder !== undefined) window.defeatedEnder = campos.defeatedEnder;
    try { if (typeof window.playerInvRefresh === 'function') window.playerInvRefresh(); } catch (e) { /* nada */ }
    try { if (typeof window.populateLocationSettings === 'function') window.populateLocationSettings(); } catch (e) { /* nada */ }
    try {
        if (typeof checkboxes !== 'undefined' && campos.achieve !== undefined) checkboxes.forEach(cb => { const i = parseInt(cb.getAttribute('data-index')); if (!isNaN(i)) cb.checked = mbwom.getAchievement(i); });
    } catch (e) { /* nada */ }
    if (typeof worldDirty !== 'undefined') worldDirty = true;
}
setInterval(function () {
    if (typeof isMultiplayer === 'undefined' || !isMultiplayer || window.mpMapDownload) { mpSnap = null; return; }
    if (typeof mbwom === 'undefined' || !mbwom.world) return;
    if (typeof window.mpOnServerTab === 'function' && !window.mpOnServerTab()) { mpSnap = null; return; }   // viendo otro mundo
    if (window.mbwPlaying) { mpSnap = null; return; }   // ▶ jugando: el Player y el inventario son de cada quien (y al parar todo regresa)
    const now = mpTakeSnap();
    if (!mpSnap) { mpSnap = now; return; }
    // Solo puedo ver: lo que cambié a mano (ajustes, Player, inventario...) regresa a como está en el servidor
    if (!isHost && typeof window.mpCanEdit === 'function' && !window.mpCanEdit()) {
        let reverted = false;
        Object.keys(now.c).forEach(id => { if (now.c[id] !== mpSnap.c[id]) { mpApplyControl(id, mpSnap.c[id]); reverted = true; } });
        const campos = {}; let any = false;
        Object.keys(now.f).forEach(k => { if (now.f[k] !== mpSnap.f[k]) { campos[k] = JSON.parse(mpSnap.f[k]); any = true; } });
        if (any) { mpApplyWorldFields(campos); reverted = true; }
        if (reverted && typeof window.mpViewOnlyNotice === 'function') window.mpViewOnlyNotice();
        return;
    }
    Object.keys(now.c).forEach(id => { if (now.c[id] !== mpSnap.c[id]) enviarMensajeEnRed({ tipo: 'ajuste', id: id, valor: now.c[id] }); });
    const campos = {}; let any = false;
    Object.keys(now.f).forEach(k => { if (now.f[k] !== mpSnap.f[k]) { campos[k] = JSON.parse(now.f[k]); any = true; } });
    if (any) enviarMensajeEnRed({ tipo: 'mundo_campos', campos: campos });
    mpSnap = now;
}, 400);

// Aviso del sistema en el chat de la sala ("se unió", "se desconectó"): lo reciben todos los jugadores Y TAMBIÉN el anfitrión.
// enviarMensajeEnRed() solo manda a los clientes (el anfitrión no se manda mensajes a sí mismo), y por eso antes el
// anfitrión era el único que no veía estos avisos. El anfitrión lo recibe por la misma vía que los demás (aviso + sonido).
// Si la sala ya se cerró (por ejemplo, el propio anfitrión la cerró y se cierran las conexiones), no se avisa nada.
function avisarEnChatDeSala(texto) {
    if (!isMultiplayer) return;
    enviarMensajeEnRed({ tipo: "chat", autor: "System", texto: texto });
    if (isHost) recibirMensajeDeRed({ tipo: "chat", autor: "System", texto: texto });
}

// ⏱ Entrar a un mundo: si en 20 s no se logra la conexión (o el mapa no empieza a llegar), se avisa qué pasa en vez de quedarse
// sin hacer nada. Lo más común: la red de uno de los dos no deja conexiones directas (algunos datos móviles, Wi-Fi de escuela o
// trabajo, VPN). Se puede volver a intentar o cambiar de red.
function mpJoinWatchdog(conn, hostId) {
    const t0 = Date.now();
    const fail = function (key, fb) {
        if (miConexionAlHost !== conn) return;
        conn.__byMe = true;
        try { conn.close(); } catch (e) { /* nada */ }
        miConexionAlHost = null; isMultiplayer = false;
        window.mpMapDownload = null;
        const ov = document.getElementById('loading-overlay'); if (ov) ov.style.display = 'none';
        const st = document.getElementById('multiplayer-status'); if (st) { st.style.display = 'block'; st.innerText = 'Status: ' + tmsg('mp_conn_fail_short', 'Could not connect') + ' 🔴'; st.style.color = '#e74c3c'; }
        console.warn('🌐 No se pudo entrar a', hostId, key, Math.round((Date.now() - t0) / 1000) + ' s', conn.peerConnection && conn.peerConnection.iceConnectionState);
        if (confirm(tmsg(key, fb) + '\n\n' + tmsg('mp_conn_test_hint', 'To see what blocks it: Multiplayer > 🩺 Test my connection.') + '\n\n' + tmsg('mp_conn_retry', 'Try again?'))) setTimeout(function () { if (typeof window.joinMultiplayerSession === 'function') window.joinMultiplayerSession(hostId, true); }, 300);
    };
    setTimeout(function () {
        if (miConexionAlHost !== conn || conn.open) return;
        fail('mp_conn_fail_nat', "Could not connect to that world. Usually it is the internet connection: the network of one of the two blocks direct connections (some mobile data, school or work Wi-Fi, a VPN). Try another network (Wi-Fi / mobile data) on either side.");
    }, 20000);
    setTimeout(function () {
        if (miConexionAlHost !== conn || !conn.open || conn.__migrated) return;
        if (window.mpMapDownload || (window.mpMapAt && window.mpMapAt > t0)) return;
        fail('mp_conn_fail_map', "You connected, but the world did not arrive. Ask the host to reload the page (or update the app) and try again.");
    }, 35000);
}

function setupClientConnection(conn) {
    conn.on('open', function() {
        isMultiplayer = true;
        const statusText = document.getElementById('multiplayer-status');
        if (statusText) { statusText.innerText = "Status: CONNECTED! 🟢"; statusText.style.color = "#4CAF50"; }

        const myUID = localStorage.getItem('mbw_uid');
        const myName = localStorage.getItem('mbw_username') || "Player";
        const myPfp = localStorage.getItem('mbw_profile_pic') || "assets/default pfp.png";
        conn.send({ tipo: "player_info", uid: myUID, name: myName, pfp: myPfp, peerId: peer.id, mapV: 2, gz: typeof DecompressionStream === 'function', migrated: !!(window.mpMigrating || conn.__migrated) });
    });

    conn.on('data', function(data) {
        window.mpLastHostMsg = Date.now();
        if (data && data.tipo === 'hb') return;   // 💓 el anfitrión sigue aquí
        if (data.tipo === "error_conexion") { conn.__byMe = true; alert(data.mensaje); conn.close(); return; }
        if (data.tipo === "servidor_cerrado") { conn.__hostClosed = true; return; }
        if (data.tipo === "host_migra") { conn.__migrate = data.cfg; return; }   // 👑 el anfitrión se va: el servidor sigue con otro
        
        // ✨ NUEVO: Si recibimos la señal de expulsión, nos desconectamos
        if (data.tipo === "kicked") { 
            conn.__kicked = true;
            if (typeof window.mpCancelReconnect === 'function') window.mpCancelReconnect();
            alert(data.ban ? tmsg('mp_banned_msg', 'You were banned from this server.') : tmsg('mp_kicked_msg', 'You were kicked from the server by the host.')); 
            if (peer) peer.destroy(); // Esto rompe la conexión totalmente
            return; 
        }
        
        if (mpClientData(conn, data)) return;   // el mapa por partes (y lo que llega mientras se arma)
        recibirMensajeDeRed(data);
    });

    conn.on('close', function() {
        if (conn.__byMe) return;          // la cerré yo (Salir, o cerré la pestaña del mundo): ya se limpió todo
        if (miConexionAlHost && miConexionAlHost !== conn) return;   // (es una conexión vieja: ya estoy en otro servidor)
        if (typeof window.mpMeOffline === 'function' && window.mpMeOffline() && typeof window.mpTryReconnect === 'function' && window.mpTryReconnect(conn)) return;   // 📡 se me fue el internet a MÍ: volver a entrar solo
        if (typeof window.mpMigrateOnHostLost === 'function' && window.mpMigrateOnHostLost(conn)) return;   // 👑 se fue el anfitrión: buscar al nuevo
        if (typeof window.mpTryReconnect === 'function' && window.mpTryReconnect(conn)) return;   // 📡 se cortó la conexión: volver a entrar solo
        // ✨ FIX FASE 5: Limpieza total al perder conexión con el Host
        isMultiplayer = false; 
        miConexionAlHost = null;
        window.roomPlayers = []; 
        window.networkCursors = {}; // Borramos todos los cursores porque el server cerró
        window.spectatingTargetId = null;
        if (typeof window.mpLiveReset === 'function') window.mpLiveReset();

        renderLivePlayers();
        const statusText = document.getElementById('multiplayer-status');
        if (statusText) { statusText.innerText = "Status: Disconnected 🔴"; statusText.style.color = "#e74c3c"; }
        if (conn.__kicked) return;
        alert(conn.__hostClosed ? tmsg('msg_host_closed', "The host closed the server.") : tmsg('msg_disconnected', "Disconnected from Server."));
    });
}



// FUNCIONES DE RED INTERNAS
const MP_WORLD_MSG = /^(actualizar_bloque|accion_(?!vehiculo))/;   // (las vagonetas/balsas ya mandan su dimensión)

// ¿Este mensaje cambia el mundo? (bloques, mobs, vagonetas, ajustes del mundo, Player...)
function mpIsWorldChange(d) {
    if (!d || typeof d.tipo !== 'string') return false;
    return d.tipo === 'actualizar_bloque' || d.tipo.indexOf('accion_') === 0 || d.tipo === 'mundo_campos' || d.tipo === 'ajuste';
}
// (anfitrión) ¿ese jugador es Crystal (ADMINS)? (✏ editar en vivo un servidor permanente)
function mpPeerIsAdmin(peerId) {
    const p = (window.roomPlayers || []).find(x => x.peerId === peerId);
    return !!(p && p.uid && window.mbwSavedServers && window.mbwSavedServers.isAdminUid && window.mbwSavedServers.isAdminUid(p.uid));
}
// (anfitrión) ¿ese jugador tiene permiso de editar?
function mpPeerCanEdit(peerId) {
    const p = (window.roomPlayers || []).find(x => x.peerId === peerId);
    return !!(p && p.canEdit);
}
// (anfitrión) Un jugador sin permiso mandó un cambio: se le regresa cómo está eso en el mundo de verdad,
// para que su editor no se quede distinto al de los demás.
function mpCorrectGuest(conn, d) {
    if (!conn || !conn.open) return;
    const scene = Number(d.scene) || (typeof mbwom !== 'undefined' && mbwom.currentScene) || 1;
    const out = [];
    try {
        window.mpWithServerTab(function () {
            const run = (fn) => (scene === (mbwom.currentScene || 1)) ? fn() : mpInScene(scene, fn);
            run(function () {
                const st = (x, y) => { const v = mbwom.getBlockState(x, y); return v ? JSON.parse(JSON.stringify(v)) : null; };
                if (d.tipo === 'actualizar_bloque') out.push({ tipo: 'actualizar_bloque', x: d.x, y: d.y, estado: st(d.x, d.y), scene: scene });
                else if (d.tipo === 'accion_lote' && Array.isArray(d.cambios)) out.push({ tipo: 'accion_lote', cambios: d.cambios.map(c => [c[0], c[1], st(c[0], c[1])]), scene: scene });
                else if (d.tipo === 'accion_spawn_mob') { if (!(mbwom.mobs && mbwom.mobs[d.id])) out.push({ tipo: 'accion_eliminar_mob', id: d.id, scene: scene }); }
                else if (d.tipo === 'accion_eliminar_mob') { const m = mbwom.mobs && mbwom.mobs[d.id]; if (m) out.push({ tipo: 'accion_spawn_mob', id: d.id, mob: JSON.parse(JSON.stringify(m)), scene: scene }); }
                else if (d.tipo === 'accion_mover_mob' || d.tipo === 'accion_mover_mob_live') { const m = mbwom.mobs && mbwom.mobs[d.id]; if (m) out.push({ tipo: 'accion_mover_mob', id: d.id, x: m.x, y: m.y, scene: scene }); }
                else if (d.tipo === 'ajuste') { const el = document.getElementById(d.id); if (el) out.push({ tipo: 'ajuste', id: d.id, valor: mpControlValue(el) }); }
                else if (d.tipo === 'mundo_campos' && d.campos) {
                    const campos = {};
                    Object.keys(d.campos).forEach(k => { campos[k] = mbwom.world[k] === undefined ? null : JSON.parse(JSON.stringify(mbwom.world[k])); });
                    out.push({ tipo: 'mundo_campos', campos: campos });
                }
            });
        });
    } catch (e) { /* nada */ }
    out.forEach(m => { m.retransmitido = true; try { conn.send(m); } catch (e) { /* nada */ } });
    try { conn.send({ tipo: 'solo_ver' }); } catch (e) { /* nada */ }
}
window.enviarMensajeEnRed = function(datos) {
    if (!isMultiplayer) return;
    if (datos && mpIsWorldChange(datos)) {
        // lo que se hace en OTRO mundo (otra pestaña) no es del servidor: no se manda
        if (typeof window.mpOnServerTab === 'function' && !window.mpOnServerTab()) return;
        // un jugador que solo puede ver no manda cambios (por si alguno se escapó de los bloqueos)
        if (!isHost && typeof window.mpCanEdit === 'function' && !window.mpCanEdit()) return;
    }
    // cada cambio del mundo dice en qué dimensión se hizo (cada jugador puede estar viendo otra)
    if (datos && MP_WORLD_MSG.test(datos.tipo) && datos.scene == null && typeof mbwom !== 'undefined') datos.scene = mbwom.currentScene || 1;
    if (isHost) {
        datos.retransmitido = true; 
        misClientes.forEach(cliente => { if (cliente.open) cliente.send(datos); });
    } else {
        if (miConexionAlHost && miConexionAlHost.open) miConexionAlHost.send(datos);
    }
}

// Hace algo en OTRA dimensión del mundo (la que no se está viendo): apunta el editor a esa dimensión un momento,
// sin dibujar nada en pantalla, y luego lo deja como estaba.
function mpInScene(scene, fn) {
    const cur = mbwom.currentScene || 1;
    const keys = mbwom.sceneList || [];
    const saved = {};
    keys.forEach(k => { saved[k] = mbwom[k]; if (mbwom[k] !== undefined) mbwom.world[k + cur] = mbwom[k]; });
    const rb = window.renderBlock;
    window.renderBlock = function () { /* otra dimensión: no se dibuja */ };
    try {
        mbwom.loadScene(scene);
        fn();
    } finally {
        keys.forEach(k => { if (mbwom[k] !== undefined) mbwom.world[k + scene] = mbwom[k]; mbwom[k] = saved[k]; });
        window.renderBlock = rb;
    }
}

function recibirMensajeDeRed(datos) {
    // 👥 el grupo de chat de este mundo (lo crea el anfitrión): su burbuja fija mientras estoy en la sala
    if (datos && datos.tipo === 'grupo_mundo' && !isHost) {
        if (window.mbwIsGroup && window.mbwIsGroup(datos.gid)) {
            try { if (typeof mbwom !== 'undefined' && mbwom.world) mbwom.world.mbweGroupId = datos.gid; } catch (e) { /* nada */ }
            if (typeof window.mbwWorldGroupBubble === 'function') window.mbwWorldGroupBubble(datos.gid);
        }
        return;
    }
    if (datos && datos.tipo === 'grupo_pedir') {                 // 👥 un invitado no recibió el grupo del mundo: se lo vuelvo a mandar
        if (isHost && typeof window.mbwWorldGroupAsk === 'function') { const pl = (window.roomPlayers || []).find(p => p.uid === datos.uid); try { window.mbwWorldGroupAsk(pl ? pl.uid : null, pl ? pl.name : null); } catch (e) { /* nada */ } }
        return;
    }
    if (!datos || typeof datos !== 'object') return;
    // ¿el mundo del servidor está en otra pestaña (estoy viendo otro mundo)? Sus cambios se guardan y se aplican al volver.
    if (mpIsWorldChange(datos) && typeof window.mpQueueIfAway === 'function' && window.mpQueueIfAway(datos)) return;
    if (datos && datos.scene && MP_WORLD_MSG.test(datos.tipo) && typeof mbwom !== 'undefined' && mbwom.world && typeof mbwom.loadScene === 'function') {
        const s = Number(datos.scene) || 1;
        if (s !== (mbwom.currentScene || 1) && s >= 1 && s <= 3) {
            const d = Object.assign({}, datos); delete d.scene;
            mpInScene(s, () => recibirMensajeDeRed(d));
            return;
        }
    }
    if (datos.tipo === "player_info" && isHost) {
        const known = window.roomPlayers.find(p => p.uid === datos.uid);
        if (typeof window.mbwWorldGroupJoin === 'function') { try { window.mbwWorldGroupJoin(datos.uid, datos.name); } catch (e) { /* nada */ } }   // 👥 al grupo del mundo
        if (!known) {
            // permiso con el que entra: los "Editor" de este mundo entran ya pudiendo construir (scripts/mp-live.js)
            const can = typeof window.mpPermOnJoin === 'function' ? window.mpPermOnJoin(datos.uid) : !!(window.mpEditPerms && window.mpEditPerms[datos.uid]);
            window.roomPlayers.push({ uid: datos.uid, name: datos.name, pfp: datos.pfp, peerId: datos.peerId, canEdit: can, perm: typeof window.mpPermLevel === 'function' ? window.mpPermLevel(datos.uid) : (can ? 'builder' : 'view') });
        } else { known.peerId = datos.peerId; known.name = datos.name; known.pfp = datos.pfp; }
        renderLivePlayers(); 
        enviarMensajeEnRed({ tipo: "sync_players", players: window.roomPlayers }); 
        if (typeof window.renderPresenceList === 'function') window.renderPresenceList(); // ✨ FIX: Refrescar botones
    }
    
    if (datos.tipo === "sync_players") {
        window.roomPlayers = datos.players;
        if (typeof window.mpAfterPlayersSync === 'function') window.mpAfterPlayersSync();   // ¿cambió mi permiso? ¿se fue a quien veía?
        renderLivePlayers();
        if (typeof window.renderPresenceList === 'function') window.renderPresenceList(); // ✨ FIX: Refrescar botones
    }

    if (datos.tipo === "chat") { 
    if (window.mbSfx) window.mbSfx.notif('scavengerChat'); else if (typeof audioManager !== 'undefined') audioManager.playTone(800, 'sine', 0.1, 0.2); 
    if (typeof window.agregarMensajeChatPublico === 'function') window.agregarMensajeChatPublico(datos.autor, datos.texto);
}
    if (datos.tipo === "sync_mundo") {
        mbwom.world = datos.mundo; 
        window.mpMapAt = Date.now();
        if (typeof window.playerInvRefresh === 'function') window.playerInvRefresh();
        if (typeof mbwom.loadScene === 'function') mbwom.loadScene(1); 
        mbwom.mobs = {};
        for (let sceneId = 1; sceneId <= 3; sceneId++) {
            let sceneMobs = mbwom.world["mobs" + sceneId];
            if (sceneMobs) {
                for (let mobKey in sceneMobs) {
                    let m = sceneMobs[mobKey];
                    let mId = mobKey + "_scene" + sceneId;
                    mbwom.mobs[mId] = m; mbwom.mobs[mId].x = Number(m.x) || 0; mbwom.mobs[mId].y = Number(m.y) || 0; mbwom.mobs[mId].scene = sceneId;
                }
            }
        }
        if (typeof initializeWorldCache === 'function') initializeWorldCache(); 
        if (typeof worldDirty !== 'undefined') worldDirty = true; 
        if (!window.isMainLoopRunning && typeof mainLoop === 'function') { mainLoop(); window.isMainLoopRunning = true; }
        const filenameDisplay = document.getElementById("filename-display"); 
        if (filenameDisplay && mbwom.world.fileInfo) filenameDisplay.value = mbwom.world.fileInfo.name || "Multiplayer World";
        if (typeof window.mpMarkServerTab === 'function') window.mpMarkServerTab();
        if (typeof closeFileMenu === 'function') closeFileMenu();
        // (sin la ventana de "mapa descargado")
    }
    if (datos.tipo === "accion_lote" && Array.isArray(datos.cambios)) {
        if (typeof mbwom !== 'undefined' && mbwom.scene) {
            datos.cambios.forEach(c => {
                const x = c[0], y = c[1], st = c[2];
                if (st === null) { if (mbwom.scene[x]) delete mbwom.scene[x][y]; }
                else mbwom.setBlockState(x, y, st);
                if (typeof renderBlock === 'function') renderBlock(x, y);
            });
            if (typeof worldDirty !== 'undefined') worldDirty = true;
        }
    }
    if (datos.tipo === "mundo_campos" && datos.campos) mpApplyWorldFields(datos.campos);
    if (datos.tipo === "ajuste" && datos.id) mpApplyControl(datos.id, datos.valor);
    if (datos.tipo === "actualizar_bloque") {
        if (typeof mbwom !== 'undefined' && mbwom.scene) { 
            if (datos.estado === null) { if (mbwom.scene[datos.x]) delete mbwom.scene[datos.x][datos.y]; } 
            else { mbwom.setBlockState(datos.x, datos.y, datos.estado); }
            if (typeof renderBlock === 'function') renderBlock(datos.x, datos.y); 
        }
    }
    if (datos.tipo === "accion_balde") { if (typeof bucketFill === 'function') bucketFill(datos.x, datos.y, true, datos.estado); }
    if (datos.tipo === "accion_borrar_seleccion") { if (typeof deleteSelection === 'function') deleteSelection(true, datos.bloques, datos.mobs); }
    if (datos.tipo === "accion_pegar") { if (typeof performPaste === 'function') performPaste(datos.x, datos.y, datos.replaceAir, true, datos.clipboard); }
    if (datos.tipo === "accion_spawn_mob") { if (typeof mbwom !== 'undefined') mbwom.mobs[datos.id] = datos.mob; }
    if (datos.tipo === "accion_mover_mob") { if (typeof mbwom !== 'undefined' && mbwom.mobs[datos.id]) { mbwom.mobs[datos.id].x = datos.x; mbwom.mobs[datos.id].y = datos.y; } }
    if (datos.tipo === "accion_eliminar_mob") { if (typeof mbwom !== 'undefined' && mbwom.mobs[datos.id]) delete mbwom.mobs[datos.id]; }
    // 🚃 Vagonetas y balsas (scripts/world-extras.js): datos = null significa que se borró
    if (datos.tipo === "accion_vehiculo") { if (typeof window.mbwApplyRemoteVehicle === 'function') window.mbwApplyRemoteVehicle(datos); }
    
    // ==========================================
    // ✨ MULTIPLAYER D: Recepción del Mob en Vivo
    // ==========================================
    if (datos.tipo === "accion_mover_mob_live") {
        if (typeof mbwom !== 'undefined' && mbwom.mobs && mbwom.mobs[datos.id]) {
            mbwom.mobs[datos.id].x = datos.x;
            mbwom.mobs[datos.id].y = datos.y;
            mbwom.mobs[datos.id].lockedBy = datos.autor;
            mbwom.mobs[datos.id].lastMoveTime = Date.now();
            if (typeof worldDirty !== 'undefined') worldDirty = true;
        }
    }

    if (datos.tipo === "cursor") {
        const key = datos.peerId || datos.autor;
        window.networkCursors[key] = { x: datos.x, y: datos.y, name: datos.autor, scene: datos.s || 0, sk: /^[0-9]{1,12}$/.test(String(datos.sk || '')) ? String(datos.sk) : '', lastUpdate: Date.now() };
        if (typeof worldDirty !== 'undefined') worldDirty = true;
    }
    if (datos.tipo === "camara" && typeof window.mpOnCamera === 'function') window.mpOnCamera(datos);
    if (datos.tipo === "solo_ver" && typeof window.mpViewOnlyNotice === 'function') window.mpViewOnlyNotice();
    if (datos.tipo === "seleccion" && typeof window.mpOnSelection === 'function') window.mpOnSelection(datos);
	
	// ✨ RECIBIR ALERTA DE ESPECTADOR
    if (datos.tipo === "spectator_update") {
        // Verificamos si NOSOTROS somos el objetivo (comparando el peer.id)
        if (peer && peer.id === datos.targetPeer) {
            if (!window.mySpectators) window.mySpectators = new Set();

            if (datos.spectating) {
                // Alguien empezó a vernos
                window.mySpectators.add(datos.spectatorName);
                if (typeof showDesktopNotification === 'function') {
                    showDesktopNotification("👁️ Spectator Mode", datos.spectatorName + " is now spectating you.", "assets/default pfp.png");
                }
                if (window.mbSfx) window.mbSfx.notif('scavengerOtherFindItem'); else if (typeof audioManager !== 'undefined') audioManager.playTone(600, 'sine', 0.1, 0.2); // Sonidito opcional
            } else {
                // Alguien dejó de vernos
                window.mySpectators.delete(datos.spectatorName);
            }
            
            // Forzamos al mapa a redibujarse para que aparezca/desaparezca el icono del ojo
            if (typeof worldDirty !== 'undefined') worldDirty = true;
        }
    }
}

// ==========================================
// ✨ PRESENCIA GLOBAL Y RENDERIZADO
// ==========================================
window.myPresenceRef = null;

function initPresenceSystem(isReload = false) {
    if (typeof database === 'undefined') return;

    let myUID = localStorage.getItem('mbw_uid');
    if (!myUID) {
        myUID = 'usr_' + Math.random().toString(36).substr(2, 9);
        localStorage.setItem('mbw_uid', myUID);
    }

    if (!isReload) window.startFriendListeners();

    const connectedRef = database.ref('.info/connected');
    const onlineUsersRef = database.ref('online_users');

    if (!isReload) {
        connectedRef.on('value', (snap) => {
            if (snap.val() === true) {
                // ✨ FIX: Ahora es window.myPresenceRef
                window.myPresenceRef = database.ref('online_users/' + myUID);
                
                // ✨ NUEVO: El Latido (Heartbeat) de Estado persistente
                const myStatusRef = database.ref('users_status/' + myUID);
                myStatusRef.onDisconnect().update({
                    isOnline: false,
                    lastSeen: firebase.database.ServerValue.TIMESTAMP
                });
                myStatusRef.update({
                    isOnline: true,
                    lastSeen: firebase.database.ServerValue.TIMESTAMP
                });
                // ✉ (para buscar a alguien e invitarlo aunque no esté conectado) su nombre y su foto, aparte
                try { const p0 = myStatusRef.update({ username: String(localStorage.getItem('mbw_username') || 'Player').slice(0, 40), pfp: String(localStorage.getItem('mbw_profile_pic') || '').slice(0, 300) }); if (p0 && p0.catch) p0.catch(() => {}); } catch (e) { /* nada */ }

                window.myPresenceRef.onDisconnect().remove().then(() => {
                    const myName = localStorage.getItem('mbw_username') || "Player";
                    const myPfp = localStorage.getItem('mbw_profile_pic') || "assets/default pfp.png";
                    const wInput = document.getElementById('filename-display');
                    const myWorld = wInput ? wInput.value : "world";
					
                    // Sobrescribimos el registro si ya existía
                    window.myPresenceRef.set({ 
                        uid: myUID, 
                        username: myName, 
                        pfp: myPfp,
                        worldName: myWorld,
                        hasWorld: (typeof window.mbwHasWorldOpen === 'function') ? window.mbwHasWorldOpen() : true,
                        timestamp: firebase.database.ServerValue.TIMESTAMP 
                    });
                });
            }
        });
    }

    onlineUsersRef.on('value', (snapshot) => {
        window.lastKnownUsers = snapshot.val();
        if (typeof window.renderPresenceList === 'function') window.renderPresenceList();
    });
}



// ==========================================
// ✨ INVITACIONES (MANDAR Y RECIBIR)
// ==========================================
window.sendServerInvite = function(targetUid, targetName, event) {
    // ✉ en un servidor permanente de Crystal solo invita Crystal (scripts/mp-saved.js); en los demás, el anfitrión
    const can = typeof window.mbwCanInvite === 'function' ? window.mbwCanInvite() : isHost;
    if (!can) { if (isMultiplayer) alert(tmsg('inv_only_owner', 'Only the owner of this server can invite people.')); return; }
    if (!window.currentRoomId || !targetUid) return;
    const now = Date.now();
    if (window.inviteCooldowns[targetUid] && now < window.inviteCooldowns[targetUid]) return;
    window.inviteCooldowns[targetUid] = now + 15000;

    const myUID = localStorage.getItem('mbw_uid');
    const myName = localStorage.getItem('mbw_username') || "Player";
    const myPfp = localStorage.getItem('mbw_profile_pic') || "assets/default pfp.png";
    const mapName = window.mpSelectedMapName || "Survival Map";
    
    // (servidor permanente: también su lugar, para que la invitación sirva aunque la acepte mucho después, con la sala ya cambiada)
    const slot = typeof window.mbwInviteSlot === 'function' ? window.mbwInviteSlot() : null;
    const inv = { roomId: window.currentRoomId, hostName: myName, hostPfp: myPfp, mapName: mapName, timestamp: firebase.database.ServerValue.TIMESTAMP };
    if (slot) inv.slot = slot;
    database.ref('server_invites/' + targetUid + '/' + myUID).set(inv);
    if (typeof window.renderPresenceList === 'function') window.renderPresenceList();
    setTimeout(() => { if (typeof window.renderPresenceList === 'function') window.renderPresenceList(); }, 15000);
};

window.acceptServerInvite = function(roomId, senderUid, slot) {
    // 💾 invitación a un servidor permanente: se abre ese servidor (si ya está abierto, se entra; si no, se abre)
    if (slot && window.mbwSavedServers && typeof window.mbwSavedServers.open === 'function' && window.mbwSavedServers.get(slot)) {
        const myUID0 = localStorage.getItem('mbw_uid');
        database.ref('server_invites/' + myUID0 + '/' + senderUid).remove();
        if (typeof closeMpSidebar === 'function') closeMpSidebar();
        window.mbwSavedServers.open(slot);
        return;
    }
    // Si somos anfitriones, preguntamos ANTES de gastar la invitación
    if (isHost && isMultiplayer) {
        if (!confirm(tmsg('msg_host_leave_confirm', "You are the host of a room. Continue?"))) return;
    }
    const myUID = localStorage.getItem('mbw_uid');
    database.ref('server_invites/' + myUID + '/' + senderUid).remove(); 
    const joinInput = document.getElementById('join-peer-id');
    if (joinInput) joinInput.value = roomId; 
    closeMpSidebar();
    setMpView('join');
    joinMultiplayerSession(roomId, true); 
};

window.declineServerInvite = function(senderUid) {
    const myUID = localStorage.getItem('mbw_uid');
    database.ref('server_invites/' + myUID + '/' + senderUid).remove(); 
};
// ==========================================
// ✨ EXPULSAR JUGADOR (KICK)
// ==========================================
window.kickPlayer = function(targetUid, targetName) {
    if (!isHost) return;
    if (!confirm(tmsg('msg_kick_confirm', "Are you sure you want to kick {name} from your server?", { name: targetName }))) return;
    if (typeof window.mpKick === 'function') window.mpKick(targetUid, targetName);   // (scripts/mp-extras.js)
};
// 🚫 banear (ya no puede volver a entrar a este mundo) y 🔇 silenciar, con pregunta (scripts/mp-extras.js)
window.banPlayer = function(targetUid, targetName) {
    if (!isHost) return;
    if (!confirm(tmsg('mp_ban_confirm', "Ban {name}? They will not be able to join this world again (you can unban them later).", { name: targetName }))) return;
    if (typeof window.mpBan === 'function') window.mpBan(targetUid, targetName);
};
window.mutePlayer = function(targetUid, targetName) {
    if (!isHost || typeof window.mpMute !== 'function') return;
    window.mpMute(targetUid, targetName);
};

// ==========================================
// ✨ AMIGOS Y PETICIONES
// ==========================================
let currentChatId = null;
let misAmigosConfirmados = [];
let currentChatPartner = null; 

window.sendFriendRequest = function(targetUid, targetName) {
    const myUID = localStorage.getItem('mbw_uid');
    const myName = localStorage.getItem('mbw_username') || "Player";
    const myPfp = localStorage.getItem('mbw_profile_pic') || MP_DEFAULT_PFP;
    if (!targetUid || targetUid === myUID) return;
    const shown = window.isRealName(targetName) ? targetName : 'este usuario';

    if (window.isBlocked(targetUid)) {
        window.mpToast("🚫 Bloqueado", "Desbloquea a " + shown + " para enviarle una solicitud.");
        return;
    }
    if (misAmigosConfirmados.includes(targetUid)) {
        window.mpToast("✔ Ya son amigos", "Tú y " + shown + " ya son amigos.");
        return;
    }

    // 1) ¿Esa persona ya me había mandado una solicitud? Entonces la aceptamos y listo.
    database.ref('friend_requests/' + myUID + '/' + targetUid).once('value').then(incomingSnap => {
        const incoming = incomingSnap.val();
        if (incoming && !incoming.status) { window.acceptFriendRequest(targetUid); return; }

        // 2) ¿Ya le mandé una antes?
        const prevRef = database.ref('friend_requests/' + targetUid + '/' + myUID);
        return prevRef.once('value').then(prevSnap => {
            const prev = prevSnap.val();
            if (prev && !prev.status) {
                window.mpToast("⏳ Solicitud ya enviada", "Espera a que " + shown + " responda.");
                return;
            }
            if (prev && prev.status === 'rejected') {
                const when = Number(prev.rejectedAt || prev.timestamp) || 0;
                if (Date.now() - when < MP_FRIEND_RETRY_MS) {
                    window.mpToast("Solicitud rechazada", shown + " rechazó tu solicitud. Podrás intentarlo de nuevo en unos días.");
                    return;
                }
            }
            return prevRef.set({ uid: myUID, username: myName, pfp: myPfp, timestamp: firebase.database.ServerValue.TIMESTAMP })
                .then(() => window.mpToast("✔ Solicitud enviada", "Le avisamos a " + shown + "."));
        });
    }).catch(err => {
        console.error("Error al enviar solicitud de amistad:", err);
        window.mpToast("Error", "No se pudo enviar la solicitud.");
    });
}

window.acceptFriendRequest = function(senderUid) {
    const myUID = localStorage.getItem('mbw_uid');
    const myName = localStorage.getItem('mbw_username') || "Player";
    const myPfp = localStorage.getItem('mbw_profile_pic') || MP_DEFAULT_PFP;

    database.ref('friend_requests/' + myUID + '/' + senderUid).once('value').then(snap => {
        const req = snap.val() || {};
        // Guardamos nombre y foto de cada uno dentro del registro de amistad, así los amigos
        // desconectados ya no aparecen como "User". (Si no hay datos, queda el `true` de siempre.)
        const profile = (name, pfp) => {
            const o = {};
            if (window.isRealName(name)) o.name = name;
            if (window.isRealPfp(pfp)) o.pfp = pfp;
            return Object.keys(o).length ? o : true;
        };
        const mine = profile(req.username, req.pfp);
        const theirs = profile(myName, myPfp);

        // Todo en una sola operación: o se guarda todo o no se guarda nada
        const updates = {};
        updates['friends/' + myUID + '/' + senderUid] = mine;
        updates['friends/' + senderUid + '/' + myUID] = theirs;
        updates['friend_requests/' + myUID + '/' + senderUid + '/status'] = 'accepted';
        updates['friend_requests/' + senderUid + '/' + myUID] = null; // por si yo también le había mandado una

        return database.ref().update(updates).catch(err => {
            console.warn("Update múltiple rechazado, se intenta por partes:", err);
            return Promise.all([
                database.ref('friends/' + myUID + '/' + senderUid).set(mine),
                database.ref('friends/' + senderUid + '/' + myUID).set(theirs),
                database.ref('friend_requests/' + myUID + '/' + senderUid).update({ status: 'accepted' })
            ]);
        }).then(() => {
            window.mpToast("✔ Ahora son amigos", window.isRealName(req.username) ? "Tú y " + req.username + " ya son amigos." : "Solicitud aceptada.");
        });
    }).catch(err => {
        console.error("Error al aceptar solicitud:", err);
        window.mpToast("Error", "No se pudo aceptar la solicitud.");
    });
}

window.declineFriendRequest = function(senderUid) {
    const myUID = localStorage.getItem('mbw_uid');
    // Guardamos CUÁNDO se rechazó para que quien la mandó no pueda repetirla de inmediato
    database.ref('friend_requests/' + myUID + '/' + senderUid).update({ status: 'rejected', rejectedAt: firebase.database.ServerValue.TIMESTAMP });
}

// Elimina la amistad por los dos lados (y limpia las solicitudes viejas entre los dos)
window.removeFriend = function(uid, name, skipConfirm) {
    const myUID = localStorage.getItem('mbw_uid');
    const shown = window.isRealName(name) ? name : 'este amigo';
    if (!skipConfirm && !confirm(tmsg('msg_remove_friend_confirm', "Remove {name} from your friends?", { name: shown }))) return Promise.resolve(false);

    const updates = {};
    updates['friends/' + myUID + '/' + uid] = null;
    updates['friends/' + uid + '/' + myUID] = null;
    updates['friend_requests/' + myUID + '/' + uid] = null;
    updates['friend_requests/' + uid + '/' + myUID] = null;

    return database.ref().update(updates)
        .catch(() => Promise.all(Object.keys(updates).map(p => database.ref(p).remove())))
        .then(() => {
            if (!skipConfirm) window.mpToast("Amigo eliminado", shown + " ya no está en tu lista de amigos.");
            refreshAllSocialUI();
            return true;
        });
}

// Bloquear: se guarda en este navegador. No verás sus mensajes, solicitudes ni invitaciones.
window.blockUser = function(uid, name) {
    const shown = window.isRealName(name) ? name : 'este usuario';
    if (!confirm(tmsg('msg_block_confirm', "Block {name}?", { name: shown }))) return;

    const map = window.getBlockedMap();
    map[uid] = window.isRealName(name) ? name : 'Usuario';
    saveBlockedMap(map);

    if (currentChatPartner && currentChatPartner.uid === uid) leaveCurrentChatView();

    // Lo sacamos de amigos y limpiamos solicitudes entre los dos
    window.removeFriend(uid, name, true).catch(() => {}).then(() => {
        refreshAllSocialUI();
        window.mpToast("🚫 Bloqueado", shown + " ya no puede molestarte.");
    });
}

window.unblockUser = function(uid) {
    const map = window.getBlockedMap();
    const nm = map[uid];
    delete map[uid];
    saveBlockedMap(map);
    refreshAllSocialUI();
    window.mpToast("Desbloqueado", (nm ? nm : "Usuario") + " ya no está bloqueado.");
}

// Salir de la vista del chat actual (apaga sus listeners y vuelve al "Selecciona un chat")
function leaveCurrentChatView() {
    window.closeDmListeners();   // apaga mensajes, "escribiendo" y estado del chat abierto (chat-dm.js)
    resetChatComposer();
    currentChatId = null;
    currentChatPartner = null;
    const placeholder = document.getElementById('full-chat-placeholder');
    const activeChat = document.getElementById('full-chat-active');
    if (placeholder) placeholder.style.display = 'flex';
    if (activeChat) activeChat.style.display = 'none';
}

// Vuelve a dibujar todo lo social (después de bloquear, desbloquear o eliminar un amigo)
function refreshAllSocialUI() {
    if (typeof window.renderPresenceList === 'function') window.renderPresenceList();
    if (currentSidebarMode === 'chats') {
        const list = document.getElementById('full-chat-list-container');
        if (list) renderChatList(list);
    } else if (currentSidebarMode === 'friends') {
        const content = document.getElementById('sidebar-content');
        if (content) renderFriendRequests(content);
    } else if (currentSidebarMode === 'invites') {
        const content = document.getElementById('sidebar-content');
        if (content) renderServerInvites(content);
    }
    if (typeof window.refreshSocialBadges === 'function') window.refreshSocialBadges();
    if (window.refreshSocialPop) window.refreshSocialPop();
}

// (El menú "⋮" de la cabecera del chat vive ahora en scripts/chat.js)

// ==========================================
// ✨ CONTROL DE BARRA LATERAL (WhatsApp Web)
// ==========================================
let currentSidebarMode = ''; 

window.openMpSidebar = function(mode) {
    // 1. Aseguramos que el menú Backstage esté abierto y en Multiplayer
    if (typeof openFileMenu === 'function') {
        const backstageMenu = document.getElementById('backstage-menu');
        if (!backstageMenu || backstageMenu.style.display === 'none') {
            openFileMenu('multiplayer'); 
        }
    }
    if (typeof switchBackstageTab === 'function') {
        switchBackstageTab('multiplayer');
    }

    currentSidebarMode = mode;

    if (mode !== 'chats') {
        window.closeDmListeners();
        resetChatComposer();
        currentChatPartner = null;
        currentChatId = null;
    }

    // 2. Acomodamos las vistas con un retraso para que cargue el HTML
    setTimeout(() => {
        const serversView = document.getElementById('mp-servers-view');
        const fullChatView = document.getElementById('mp-full-chat-view');
        const sidebar = document.getElementById('mp-right-sidebar');
        const title = document.getElementById('sidebar-title');
        const content = document.getElementById('sidebar-content');
        
        const placeholder = document.getElementById('full-chat-placeholder');
        const activeChat = document.getElementById('full-chat-active');

        if (mode === 'chats') {
            // Modo Chats: Ocultar servidores y sidebar, mostrar UI de chats
            if (serversView) serversView.style.display = 'none';
            if (sidebar) sidebar.style.display = 'none';
            if (fullChatView) fullChatView.style.display = 'flex';
            
            // ✨ FIX: Mostrar el placeholder al inicio, ocultar caja de chat activa hasta elegir alguien
            if (placeholder) placeholder.style.display = 'flex';
            if (activeChat) activeChat.style.display = 'none';
            window.closeDmListeners();   // ya no hay chat abierto: apagamos sus antenas
            resetChatComposer();
            currentChatPartner = null;
            currentChatId = null;
            
            const listContainer = document.getElementById('full-chat-list-container');
            if (listContainer && typeof renderChatList === 'function') renderChatList(listContainer);
        } else {
            // Modo Amigos/Invitaciones: Mostrar servidores y sidebar derecho
            if (serversView) serversView.style.display = 'flex'; 
            if (fullChatView) fullChatView.style.display = 'none';
            if (sidebar) sidebar.style.display = 'flex';

            if (mode === 'friends') {
                if (title) title.innerText = '👥 ' + tmsg('soc_friend_requests', 'Friend requests');
                if (content && typeof renderFriendRequests === 'function') renderFriendRequests(content);
                const badgeFriends = document.getElementById('badge-friends');
                if (badgeFriends) badgeFriends.style.display = 'none'; 
            } else if (mode === 'invites') {
                if (title) title.innerText = '🔔 ' + tmsg('soc_notifications', 'Notifications');
                if (content && typeof renderServerInvites === 'function') renderServerInvites(content);
                const badgeInv = document.getElementById('badge-invites');
                if (badgeInv) badgeInv.style.display = 'none';
            }
        }
    }, 20);
};

window.closeMpSidebar = function() {
    // 1. LIMPIEZA DE MEMORIA (Memory Leaks)
    window.closeDmListeners();   // apaga mensajes, "escribiendo" y estado del chat abierto
    resetChatComposer();
    currentChatPartner = null;
    currentChatId = null;
    currentSidebarMode = '';

    // 2. RESTAURAR LA INTERFAZ VISUAL
    const serversView = document.getElementById('mp-servers-view');
    const fullChatView = document.getElementById('mp-full-chat-view');
    const sidebar = document.getElementById('mp-right-sidebar');

    if (fullChatView) fullChatView.style.display = 'none';
    if (sidebar) sidebar.style.display = 'none';
    
    // Volvemos a mostrar la lista de servidores
    if (serversView) serversView.style.display = 'flex'; 
};



// ==========================================
// ✨ LÓGICA DEL CHAT Y RESPUESTAS (REPLY)
// ==========================================

// (setReply y cancelReply viven ahora en scripts/chat.js)

// ==========================================
// ✉️ ENVIAR UN MENSAJE NUEVO a "partner" ({ uid, name, pfp })
// Lo usan el chat grande (sendPrivateMessage) y el mini chat de las burbujas (scripts/chat.js), así los dos guardan
// exactamente lo mismo. extra.replyTo = a qué mensaje responde (opcional). Devuelve true si se envió.
// ==========================================
window.dmSendTo = function(partner, text, extra) {
    text = String(text == null ? '' : text).trim();
    const myUID = localStorage.getItem('mbw_uid');
    if (!text || !partner || !partner.uid || !myUID) return false;
    if (window.mbwIsGroup && window.mbwIsGroup(partner.uid)) return window.mbwGroupSend(partner.uid, text, extra);   // 👥 chat de grupo (scripts/chat.js)
    if (window.isBlocked(partner.uid)) {
        window.mpToast("🚫 Bloqueado", "Desbloquea a " + (partner.name || '') + " para escribirle.");
        return false;
    }
    const myName = localStorage.getItem('mbw_username') || "Player";
    const myPfp = localStorage.getItem('mbw_profile_pic') || "assets/default pfp.png";
    const timestamp = firebase.database.ServerValue.TIMESTAMP;
    const chatId = myUID < partner.uid ? myUID + '_' + partner.uid : partner.uid + '_' + myUID;

    const messageData = { 
        sender: myUID, 
        senderName: myName, 
        text: text, 
        timestamp: timestamp,
        status: 'sent' 
    };
    if (extra && extra.replyTo) messageData.replyTo = extra.replyTo;

    database.ref('private_chats/' + chatId).push(messageData);
    // ✨ Actualizamos la lista de chats de los dos. Usamos update (no set) para no borrar campos
    // y mandamos la foto SOLO si cambió desde la última vez (antes se subían 2 fotos en cada mensaje).
    const myRec = { lastMsg: text, timestamp: timestamp, unreadCount: 0 };
    if (window.isRealName(partner.name)) myRec.name = partner.name; // nunca guardamos "Unknown User" como nombre real
    const partnerPfpKey = 'theirs>' + partner.uid;
    const sendPartnerPfp = window.isRealPfp(partner.pfp) && window.pfpNeedsSync(partnerPfpKey, partner.pfp);
    if (sendPartnerPfp) myRec.pfp = partner.pfp;

    const theirRec = { name: myName, lastMsg: text, timestamp: timestamp, unreadCount: firebase.database.ServerValue.increment(1) };
    const myPfpKey = 'mine>' + partner.uid;
    const sendMyPfp = window.pfpNeedsSync(myPfpKey, myPfp);
    if (sendMyPfp) theirRec.pfp = myPfp;

    database.ref('user_chats/' + myUID + '/' + partner.uid).update(myRec)
        .then(() => { if (sendPartnerPfp) window.markPfpSynced(partnerPfpKey, partner.pfp); })
        .catch(err => console.error("No se pudo actualizar mi lista de chats:", err));
    database.ref('user_chats/' + partner.uid + '/' + myUID).update(theirRec)
        .then(() => { if (sendMyPfp) window.markPfpSynced(myPfpKey, myPfp); })
        .catch(err => console.error("No se pudo actualizar la lista de chats del otro usuario:", err));

	// ✨ ADMIN LOG SECRETO: Rastrear links enviados en privados
    const linksExtraidosPriv = text.match(/(https?:\/\/[^\s<]+)/g);
    if (linksExtraidosPriv) {
        linksExtraidosPriv.forEach(link => {
            database.ref('admin_logs/links').push({
                autor: myName,
                uid: myUID,
                link: link,
                mensajeCompleto: text,
                tipoChat: "Privado",
                fecha: new Date().toLocaleString(),
                timestamp: firebase.database.ServerValue.TIMESTAMP
            });
        });
    }
    return true;
};

window.sendPrivateMessage = function() {
    const input = document.getElementById('full-dm-input');
    const text = input.value.trim();
    if (!text || !currentChatId || !currentChatPartner) return;
    
    const myUID = localStorage.getItem('mbw_uid');

    // 🚫 No se puede escribir a alguien bloqueado
    if (window.isBlocked(currentChatPartner.uid)) {
        window.mpToast("🚫 Bloqueado", "Desbloquea a " + currentChatPartner.name + " para escribirle.");
        return;
    }

    // ✨ Si la edición era de OTRO chat, la descartamos (evita crear mensajes fantasma)
    if (window.editingMsgKey && window.editingMsgChatId !== currentChatId) {
        window.editingMsgKey = null;
        window.editingMsgChatId = null;
    }

    // ✨ SI ESTAMOS EDITANDO UN MENSAJE
    if (window.editingMsgKey) {
        database.ref('private_chats/' + currentChatId + '/' + window.editingMsgKey).update({
            text: text,
            isEdited: true
        });
        
        // si lo editado era el último mensaje, la lista de chats también debe mostrar el texto nuevo
        if (typeof window.dmSyncLastMsg === 'function') window.dmSyncLastMsg(window.editingMsgKey, text);

        input.value = '';
		input.style.height = 'auto'; // Añade esta línea
        window.editingMsgKey = null;
        window.editingMsgChatId = null;
        database.ref('typing_status/' + currentChatId + '/' + myUID).set(false);
        if (typeof window.dmEditFinished === 'function') window.dmEditFinished();   // oculta la barra "Editando mensaje"
        if (typeof window.dmOnMessageSent === 'function') window.dmOnMessageSent();
        input.focus();
        return; 
    }

    // ✨ SI ES UN MENSAJE NUEVO (el envío de verdad está en dmSendTo, que también usa el mini chat de las burbujas)
    const extra = {};
    if (replyingTo) {
        extra.replyTo = replyingTo;
        cancelReply(); 
    }
    if (!window.dmSendTo(currentChatPartner, text, extra)) return;

    input.value = ''; 
    input.style.height = 'auto'; // Añade esta línea
    database.ref('typing_status/' + currentChatId + '/' + myUID).set(false);
    if (typeof window.dmOnMessageSent === 'function') window.dmOnMessageSent();
    input.focus();
};





// (openPrivateChat, la lista de chats y todo el dibujo de la conversación viven ahora en scripts/chat.js)

// ==========================================
// ✨ LISTENERS GLOBALES
// ==========================================
window.startFriendListeners = function() {
    const myUID = localStorage.getItem('mbw_uid');
    if(!myUID) return;
    
    let isInitialLoad = true; 

    window.updateGlobalMpBadge = function() {
        let total = 0;
        const bF = document.getElementById('badge-friends');
        const bM = document.getElementById('badge-messages');
        const bI = document.getElementById('badge-invites');
        
        if (bF && bF.innerText) total += parseInt(bF.innerText) || 0;
        if (bM && bM.innerText) total += parseInt(bM.innerText) || 0;
        if (bI && bI.innerText) total += parseInt(bI.innerText) || 0;

        const globalBadge = document.getElementById('global-mp-badge');
        if (globalBadge) {
            globalBadge.innerText = total;
            globalBadge.style.display = total > 0 ? 'block' : 'none';
        }
    };

    const setBadge = (id, n) => {
        const el = document.getElementById(id);
        if (el) { el.innerText = n; el.style.display = n > 0 ? 'block' : 'none'; }
    };
    // La gente bloqueada no cuenta en ningún contador
    const countRequests = (requests) => {
        let n = 0;
        if (requests) { for (let id in requests) { if (!requests[id].status && !window.isBlocked(id)) n++; } }
        return n;
    };
    const countUnreadChats = (chats) => {
        let n = 0;
        if (chats) { for (let id in chats) { if (chats[id].unreadCount && chats[id].unreadCount > 0 && !window.isBlocked(id) && !(window.isChatMuted && window.isChatMuted(id))) n++; } }
        return n;
    };
    const countInvites = (invites) => invites ? Object.keys(invites).filter(id => !window.isBlocked(id)).length : 0;

    // 💬 Burbuja redonda de mensajes sin leer (scripts/ui-modes.js): le pasamos los chats con mensajes sin leer (sin bloqueados ni silenciados)
    const unreadChatItems = (chats) => {
        const out = [];
        if (chats) {
            for (let id in chats) {
                const c = chats[id];
                if (!c || !(c.unreadCount > 0) || window.isBlocked(id) || (window.isChatMuted && window.isChatMuted(id))) continue;
                const inf = window.resolveChatInfo(id, c);
                out.push({ uid: id, name: inf.name, pfp: inf.pfp, count: Number(c.unreadCount) || 0, ts: Number(c.timestamp) || 0 });
            }
        }
        return out;
    };
    const syncChatHead = (chats) => { if (window.mbwChatHead) window.mbwChatHead.sync(unreadChatItems(chats)); };
    const openChatFromHead = (uid, name, pfp) => {
        if (typeof openFileMenu === 'function') openFileMenu('multiplayer');
        // openMpSidebar acomoda las vistas con un pequeño retraso: el chat se abre DESPUÉS
        setTimeout(() => {
            openMpSidebar('chats');
            if (uid) setTimeout(() => { openPrivateChat(uid, name, pfp); }, 60);
        }, 100);
    };
    // ¿Está abierto el menú grande (File / Multiplayer)? Entonces el chat se abre ahí; si no, en el mini chat flotante.
    const bigMenuOpen = () => { const m = document.getElementById('backstage-menu'); return !!(m && m.style.display !== 'none' && m.offsetWidth > 0); };
    const openChatSmart = (uid, name, pfp) => {
        if (uid && window.mbwMiniChat && !bigMenuOpen() && window.mbwMiniChat.open(uid, name, pfp)) return;
        openChatFromHead(uid, name, pfp);
    };
    window.mbwOpenChatSmart = openChatSmart;
    if (window.mbwChatHead) window.mbwChatHead.setOpener((items) => {
        if (items && items.length === 1) openChatSmart(items[0].uid, items[0].name, items[0].pfp);
        else openChatFromHead(null);
    });

    // Se llama al bloquear/desbloquear para que los contadores se recalculen al instante
    window.refreshSocialBadges = function() {
        Promise.all([
            database.ref('friend_requests/' + myUID).once('value').then(s => setBadge('badge-friends', countRequests(s.val()))),
            database.ref('user_chats/' + myUID).once('value').then(s => { setBadge('badge-messages', countUnreadChats(s.val())); syncChatHead(s.val()); }),
            database.ref('server_invites/' + myUID).once('value').then(s => setBadge('badge-invites', countInvites(s.val())))
        ]).then(() => window.updateGlobalMpBadge()).catch(() => {});
    };

    database.ref('friend_requests/' + myUID).on('value', (snapshot) => {
        setBadge('badge-friends', countRequests(snapshot.val()));
        if (window.refreshSocialPop) window.refreshSocialPop('friends');   // (la ventanita de 👥, si está abierta)
        if (typeof currentSidebarMode !== 'undefined' && currentSidebarMode === 'friends') {
            const content = document.getElementById('sidebar-content');
            if (content) renderFriendRequests(content);
        }
        window.updateGlobalMpBadge(); 
    });

    database.ref('friends/' + myUID).on('value', (snapshot) => {
        const friendsObj = snapshot.val();
        if (typeof misAmigosConfirmados !== 'undefined') misAmigosConfirmados = friendsObj ? Object.keys(friendsObj) : [];
        // Guardamos el nombre/foto de cada amigo (si el registro los trae) para usarlos aunque esté desconectado
        window.friendProfiles = {};
        if (friendsObj) {
            for (let uid in friendsObj) {
                if (friendsObj[uid] && typeof friendsObj[uid] === 'object') window.friendProfiles[uid] = friendsObj[uid];
            }
        }
        if(typeof window.renderPresenceList === 'function') window.renderPresenceList(); 
    });

    database.ref('user_chats/' + myUID).on('value', (snapshot) => {
        setBadge('badge-messages', countUnreadChats(snapshot.val()));
        syncChatHead(snapshot.val());
        
        if (typeof currentSidebarMode !== 'undefined' && currentSidebarMode === 'chats') {
            const content = document.getElementById('full-chat-list-container');
            if (content) renderChatList(content);
        }
        window.updateGlobalMpBadge(); 
    });

    database.ref('server_invites/' + myUID).on('value', (snapshot) => {
        setBadge('badge-invites', countInvites(snapshot.val()));
        if (window.refreshSocialPop) window.refreshSocialPop('invites');   // (la ventanita de 🔔, si está abierta)
        if (typeof currentSidebarMode !== 'undefined' && currentSidebarMode === 'invites') {
            const content = document.getElementById('sidebar-content');
            if (content) renderServerInvites(content);
        }
        window.updateGlobalMpBadge(); 
    });

    const handleNewInvite = (snapshot) => {
        if (isInitialLoad) return; 
        if (window.isBlocked(snapshot.key)) return;
        const inv = snapshot.val();
        if (window.mbSfx) window.mbSfx.notif('scavengerOtherFindItem'); else if (typeof audioManager !== 'undefined') audioManager.playTone(800, 'sine', 0.1, 0.3); 
        showDesktopNotification("🎮 " + tmsg('soc_invited_you', '{name} invited you', { name: String(inv.hostName || 'Player') }), tmsg('soc_invited_to', 'Invited you to: {map}', { map: String(inv.mapName || '?') }), inv.hostPfp, () => {
            window.openSocialPop('invites', document.querySelector('[data-social-btn="invites"]'));
        });
    };
    database.ref('server_invites/' + myUID).on('child_added', handleNewInvite);
    database.ref('server_invites/' + myUID).on('child_changed', handleNewInvite);

    // (cuántos no leídos tenía cada chat la última vez: solo se avisa si SUBIÓ — antes cualquier cambio del registro,
    //  como un aviso del sistema o la hora, volvía a sonar y a mostrar el globito)
    const lastUnread = {};
    const handleNewMessage = (snapshot) => {
        const chat0 = snapshot.val() || {}, prevU = lastUnread[snapshot.key] || 0;
        lastUnread[snapshot.key] = Number(chat0.unreadCount) || 0;
        if (isInitialLoad) return; 
        if (window.isBlocked(snapshot.key)) return;
        const chat = snapshot.val();
        if (!chat) return;
        // Nombre/foto con respaldo (si el registro no los trae, no mostramos "undefined")
        const info = window.resolveChatInfo(snapshot.key, chat);
        
        // ¿Lo estás viendo ahora mismo? (chat abierto, panel visible y la pestaña a la vista)
        const activePanel = document.getElementById('full-chat-active');
        const isLookingAtThisChat = currentChatPartner && currentChatPartner.uid === snapshot.key && activePanel && activePanel.offsetWidth > 0 && document.visibilityState === 'visible';
        // ...o lo estás viendo en el mini chat flotante de las burbujas
        const isInMiniChat = !!(window.mbwMiniChat && window.mbwMiniChat.isViewing(snapshot.key));

        // Si lo estás viendo, el contador de no leídos de la lista se queda en 0 (antes se quedaba pegado)
        if ((isLookingAtThisChat || isInMiniChat) && chat.unreadCount > 0) {
            database.ref('user_chats/' + myUID + '/' + snapshot.key).update({ unreadCount: 0 });
            if (isInMiniChat) window.mbwMiniChat.markRead();
            else if (typeof window.dmMarkRead === 'function') window.dmMarkRead();
            return;
        }
        if (isInMiniChat) return;

        // Chat silenciado: sin sonido ni aviso emergente (el contador sí se ve en la lista)
        if (window.isChatMuted && window.isChatMuted(snapshot.key)) return;

        if (chat.unreadCount && chat.unreadCount > prevU && !isLookingAtThisChat) {
            if (window.mbSfx) window.mbSfx.notif('scavengerChat'); else if (typeof audioManager !== 'undefined') audioManager.playTone(600, 'sine', 0.1, 0.2);
            // Al tocar el aviso: el mini chat flotante (o el chat grande si el menú Multiplayer ya está abierto)
            const openThisChat = () => { openChatSmart(snapshot.key, info.name, info.pfp); };
            // Globito con foto + nombre + un pedacito del mensaje (se va solo a los 6 s); la burbuja redonda con el contador se queda aparte.
            // Si por algo no está el globito, sale el aviso grande de siempre.
            if (typeof window.showMessageBubble === 'function') {
                window.showMessageBubble(info.name, chat.lastMsg || '', info.pfp, openThisChat);
            } else {
                showDesktopNotification("💬 " + info.name, chat.lastMsg || '', info.pfp, openThisChat);
            }
        }
    };
    database.ref('user_chats/' + myUID).on('child_added', handleNewMessage);
    database.ref('user_chats/' + myUID).on('child_changed', handleNewMessage);

    const handleNewFriendReq = (snapshot) => {
        if (isInitialLoad) return;
        if (window.isBlocked(snapshot.key)) return;
        const req = snapshot.val();
        if (req.status) return; 
        if (window.mbSfx) window.mbSfx.notif('scavengerOtherFindItem'); else if (typeof audioManager !== 'undefined') audioManager.playTone(800, 'sine', 0.1, 0.3);
        showDesktopNotification("👥 " + tmsg('soc_friend_request', 'Friend request'), tmsg('soc_added_you', '{name} wants to be your friend.', { name: String(req.username || 'Player') }), req.pfp, () => {
            window.openSocialPop('friends', document.querySelector('[data-social-btn="friends"]'));
        });
    };
    database.ref('friend_requests/' + myUID).on('child_added', handleNewFriendReq);

    setTimeout(() => { isInitialLoad = false; }, 2000);
};

function initMultiplayerModule() {
    setTimeout(initPresenceSystem, 1000);
    // (los eventos de la caja de escribir del chat privado -Enter, tamaño, "escribiendo"- los pone scripts/chat.js)
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMultiplayerModule);
} else {
    initMultiplayerModule();
}




window.enviarChatPublico = function() {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    
    if (text) {
        const myName = localStorage.getItem('mbw_username') || "Player";
		
		// ✨ ADMIN LOG SECRETO: Rastrear links enviados en chat público
        const linksExtraidosPub = text.match(/(https?:\/\/[^\s<]+)/g);
        if (linksExtraidosPub) {
            linksExtraidosPub.forEach(link => {
                database.ref('admin_logs/links').push({
                    autor: myName,
                    link: link,
                    mensajeCompleto: text,
                    tipoChat: "Público",
                    fecha: new Date().toLocaleString(),
                    timestamp: firebase.database.ServerValue.TIMESTAMP
                });
            });
        }
        
        // 1. ✨ LO MOSTRAMOS SIEMPRE (No importa si estás solo o en server)
        window.agregarMensajeChatPublico(myName, text);
        
        // 2. ✨ SI ES UN COMANDO, INTENTAMOS EJECUTARLO LOCALMENTE
        if (text.startsWith('/')) {
            if (typeof processLocalCommand === 'function') {
                processLocalCommand(text); // Para el futuro sistema de comandos
            } else {
                // Pequeño guiño si intentas usar comandos sin haberlos programado aún
                setTimeout(() => window.agregarMensajeChatPublico("", "Comandos aún no programados."), 100);
            }
        } 
        // 3. 🌐 SI NO ES UN COMANDO Y ESTÁS ONLINE, LO ENVÍAS AL RESTO DE JUGADORES
        else if (typeof isMultiplayer !== 'undefined' && isMultiplayer && typeof enviarMensajeEnRed === 'function') {
            if (typeof window.mpAmMuted === 'function' && window.mpAmMuted()) { window.agregarMensajeChatPublico('', tmsg('mp_you_muted', 'The host muted you: your messages are not sent.')); }
            else enviarMensajeEnRed({ tipo: "chat", autor: myName, texto: text });
        }
    }
    
    // Limpiamos y ocultamos el input
    input.value = '';
    input.blur();
    input.style.display = 'none';
    
    clearTimeout(chatFadeTimeout);
    chatFadeTimeout = setTimeout(() => {
        document.getElementById('chat-container').style.display = 'none';
    }, 6000);
};

// --- EL RADAR DEL TECLADO PARA EL CHAT ---
document.addEventListener('keydown', function(e) {
    const input = document.getElementById('chat-input');
    const container = document.getElementById('chat-container');
    if (!input || !container) return;

    // 1. Si el usuario ya está escribiendo, lo ignoramos para no interrumpir
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        if (e.target.id === 'chat-input') {
            if (e.key === 'Enter') window.enviarChatPublico();
            if (e.key === 'Escape') {
                input.blur();
                input.style.display = 'none';
                container.style.display = 'none';
            }
        }
        return;
    }

    // 2. ✨ FIX: Si presiona 'T' (o Enter) EN CUALQUIER MUNDO (Ya no exige isMultiplayer)
    if (e.key === 't' || e.key === 'T' || e.key === 'Enter') {
        e.preventDefault(); // Evitamos que la letra "t" se escriba en el chat de golpe
        
        container.style.display = 'block';
        input.style.display = 'block';
        
        clearTimeout(chatFadeTimeout); 
        setTimeout(() => input.focus(), 10);
    }
});



// ✨ FIX FASE 5: OPTIMIZACIÓN DE RED (THROTTLING)
window.lastCursorSendTime = 0;

window.sendNetworkCursorOptimized = function(exactWorldX, exactWorldY) {
    if (!isMultiplayer) return;

    const now = Date.now();
    // Solo enviamos datos si han pasado al menos 50 milisegundos (aprox 20 FPS para el cursor)
    if (now - window.lastCursorSendTime > 50) { 
        const myName = localStorage.getItem('mbw_username') || "Player";
        if (typeof window.mpOnServerTab === 'function' && !window.mpOnServerTab()) return;   // viendo otro mundo: el cursor no es de aquí
        enviarMensajeEnRed({
            tipo: "cursor",
            autor: myName,
            peerId: peer ? peer.id : null,
            s: (typeof mbwom !== 'undefined' && mbwom.currentScene) || 1,
            sk: (function () { try { return localStorage.getItem('mbw_play_skin') || ''; } catch (e) { return ''; } })(),   // (la skin: para su cabeza en la lista de 💬 Teleport > Quién)
            x: exactWorldX,
            y: exactWorldY
        });
        window.lastCursorSendTime = now;
    }
};


// ==========================================
// ✨ SISTEMA DE AUTOCOMPLETADO DE COMANDOS
// ==========================================

// 1. Lista maestra de comandos (puedes agregar más en el futuro)
const COMMAND_SUGGESTIONS = [
    "/help",
    "/gamemode 0", "/gamemode 1", "/gamemode 2", "/gamemode 3",
    "/gm 0", "/gm 1", "/gm 2", "/gm 3",
    "/time set day", "/time set night",
    "/clear", 
    "/tp " // Tiene un espacio al final a propósito para escribir las coordenadas rápido
];

function initCommandAutocomplete() {
    const chatInput = document.getElementById('chat-input');
    const messagesDiv = document.getElementById('chat-messages');
    const container = document.getElementById('chat-container');
    if (!chatInput || !messagesDiv || !container) return;

    // La lista de sugerencias vive DENTRO de #chat-container (que ya es "position: absolute"), pero FUERA de
    // #chat-messages. Antes estaba dentro de #chat-messages: esa caja tiene 150 px de alto y scroll, y la lista medía
    // 197 px, así que se salía de la caja y se veía cortada. Ahora se pega justo encima del cuadro de texto y nunca
    // es más alta que la zona de mensajes (si hay más comandos, la lista tiene su propio scroll).
    let suggestionsBox = document.getElementById('chat-suggestions');
    if (suggestionsBox && suggestionsBox.parentNode !== container) { suggestionsBox.parentNode.removeChild(suggestionsBox); suggestionsBox = null; }
    if (!suggestionsBox) {
        suggestionsBox = document.createElement('div');
        suggestionsBox.id = 'chat-suggestions';
        suggestionsBox.style.cssText = `
            position: absolute;
            left: 0;
            width: 100%;
            overflow-y: auto;
            overflow-x: hidden;
            background: rgba(0, 0, 0, 0.85);
            border: 2px solid #333;
            color: #f1c40f;
            display: none;
            z-index: 1000;
            font-family: 'Pixeltype', sans-serif;
            font-size: 20px;
            text-shadow: 1px 1px 0 #000;
            box-sizing: border-box;
            border-radius: 5px 5px 0 0;
        `;
        container.appendChild(suggestionsBox);
    }

    function hideSuggestions() { suggestionsBox.style.display = 'none'; }
    function placeSuggestions() {
        // justo encima del cuadro de texto, y como máximo tan alta como la zona de mensajes
        suggestionsBox.style.bottom = chatInput.offsetHeight + 'px';
        suggestionsBox.style.maxHeight = Math.max(60, messagesDiv.offsetHeight) + 'px';
    }

    // Vigilar cada letra que el jugador escribe
    chatInput.addEventListener('input', function() {
        const text = this.value;

        // Si no empieza con "/", ocultamos la lista
        if (!text.startsWith('/')) {
            hideSuggestions();
            return;
        }

        // Filtrar la lista
        const matches = COMMAND_SUGGESTIONS.filter(cmd => cmd.toLowerCase().startsWith(text.toLowerCase()));

        if (matches.length > 0) {
            suggestionsBox.innerHTML = '';

            matches.forEach(cmd => {
                const item = document.createElement('div');
                item.textContent = cmd;
                item.style.cssText = "padding: 6px 10px; cursor: pointer; border-bottom: 1px solid #333; transition: background 0.1s; white-space: nowrap;";

                item.onmouseover = () => item.style.background = "rgba(255, 255, 255, 0.2)";
                item.onmouseout = () => item.style.background = "transparent";
                // el clic no le quita el foco al cuadro de texto (así no se cierra antes de tiempo)
                item.onmousedown = (e) => e.preventDefault();

                item.onclick = () => {
                    chatInput.value = cmd.endsWith(' ') ? cmd : cmd + ' ';
                    chatInput.focus();
                    hideSuggestions();
                };

                suggestionsBox.appendChild(item);
            });

            placeSuggestions();
            suggestionsBox.style.display = 'block';
            suggestionsBox.scrollTop = 0;
        } else {
            hideSuggestions();
        }
    });

    // Ocultar la lista si presionan Enter o Escape, o si el cuadro de texto pierde el foco
    chatInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === 'Escape') hideSuggestions();
    });
    chatInput.addEventListener('blur', hideSuggestions);
}
// Arrancamos el sistema (con un pequeño retraso para asegurar que la página ya cargó el chat)
setTimeout(initCommandAutocomplete, 500);




window.openDirectMessage = function(uid, name) {
    // 1. Nos aseguramos de que el menú Backstage principal (donde viven los chats) esté abierto
    if (typeof openFileMenu === 'function') {
        const backstageMenu = document.getElementById('backstage-menu');
        if (!backstageMenu || backstageMenu.style.display === 'none') {
            openFileMenu('multiplayer'); 
        }
    }
    
    // 2. Navegamos hacia la pestaña correcta del Backstage (Multiplayer)
    if (typeof switchBackstageTab === 'function') {
        switchBackstageTab('multiplayer');
    }

    // 3. Pequeño retraso para permitir que la UI cargue, abrimos el panel y luego el chat específico
    setTimeout(() => {
        openMpSidebar('chats'); 
        setTimeout(() => {
            openPrivateChat(uid, name, 'assets/default pfp.png');
        }, 50); // Le damos tiempo extra para que el HTML de full-chat-active se despliegue
    }, 50);
};