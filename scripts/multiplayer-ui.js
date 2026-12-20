// ==========================================
// MULTIPLAYER - INTERFAZ (LISTAS, CHAT PÚBLICO, NOTIFICACIONES, EMOTES)
// ==========================================
// Esto antes vivía mezclado dentro de scripts/multiplayer.js. Se separó
// para que multiplayer.js se quede con la conexión (PeerJS/Firebase) y
// este archivo con todo lo que "dibuja" cosas en pantalla: el chat
// público, la lista de servidores, la lista de gente en línea, las
// notificaciones y los emotes. (El chat PRIVADO, con su lista de chats y su
// panel de emojis, está en scripts/chat.js)
//
// Usa variables definidas en multiplayer.js (isMultiplayer, isHost, peer,
// database, etc.) y en otros archivos (database, firebase). Como los
// scripts clásicos comparten un mismo entorno global, esto funciona sin
// problema siempre que ambos archivos estén cargados en la página (así
// es como ya funcionaba el resto del proyecto antes de esta separación).

// ==========================================
// ✨ NOTIFICACIONES ESTILO ESCRITORIO
// ==========================================
window.showDesktopNotification = function(title, body, icon, onClickCallback) {
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed; bottom: 20px; right: -400px; width: 320px;
        background: #2c3e50; color: white; border-left: 5px solid #9b59b6;
        border-radius: 6px; padding: 15px; display: flex; gap: 15px; align-items: center;
        box-shadow: 0 4px 20px rgba(0,0,0,0.6); z-index: 9999999;
        font-family: 'Pixeltype', Arial, sans-serif; cursor: pointer;
        transition: right 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
    `;
    // (con textContent: un nombre de usuario con < o comillas ya no se puede colar como HTML en el aviso)
    const pic = document.createElement('div');
    pic.style.cssText = 'width: 45px; height: 45px; border-radius: 50%; background-size: cover; background-position: center; flex-shrink: 0; border: 2px solid white;';
    pic.style.backgroundImage = 'url("' + String(icon || 'assets/default pfp.png').replace(/["\\\n]/g, '') + '")';
    const txt = document.createElement('div'); txt.style.cssText = 'flex: 1; overflow: hidden;';
    const t1 = document.createElement('div'); t1.style.cssText = 'font-size: 26px; font-weight: bold; color: #9b59b6; margin-bottom: 2px; text-shadow: 1px 1px 0 #000;'; t1.textContent = String(title == null ? '' : title);
    const t2 = document.createElement('div'); t2.style.cssText = 'font-size: 18px; color: #ecf0f1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;'; t2.textContent = String(body == null ? '' : body);
    txt.appendChild(t1); txt.appendChild(t2); toast.appendChild(pic); toast.appendChild(txt);
    toast.onclick = () => {
        if(onClickCallback) onClickCallback();
        toast.style.right = '-400px';
        setTimeout(() => toast.remove(), 400);
    };
    document.body.appendChild(toast);
    setTimeout(() => toast.style.right = '20px', 100);
    setTimeout(() => { if (toast) { toast.style.right = '-400px'; setTimeout(() => toast.remove(), 400); } }, 6000);
};

// Aviso corto para acciones sociales ("Solicitud enviada", "Bloqueado"...).
window.mpToast = function(title, body, icon) {
    window.showDesktopNotification(title, body, icon || 'assets/default pfp.png');   // (el aviso ya pone el texto como texto)
};

// ==========================================
// ✨ RENDER DE AVATARES ESTILO GOOGLE DOCS
// ==========================================
window.renderLivePlayers = function() {
    const container = document.getElementById('mp-live-players');
    if (!container) return;
    
    if (!isMultiplayer && !isHost) {
        container.innerHTML = '';
        return; 
    }

    const myUID = localStorage.getItem('mbw_uid');
    let drawnCount = 0; 
    let htmlBuilder = ''; // ✨ FIX: Creamos el buffer en memoria

    window.roomPlayers.forEach((p) => {
        if (p.uid === myUID) return; 
        
        let marginLeft = drawnCount > 0 ? '-10px' : '0';
        let zIndex = 100 - drawnCount; 

        let isSpectating = (window.spectatingTargetId === p.peerId);
        let borderColor = isSpectating ? '#e74c3c' : 'var(--bg-header, #2b2d31)';
        let borderWidth = isSpectating ? '3px' : '2px';
        let scale = isSpectating ? 'scale(1.15)' : 'scale(1)';

        // Añadimos al buffer, NO al DOM
        // Clic = espectear (seguir su cámara) · clic derecho = ir a donde está mirando (scripts/mp-live.js)
        const esc = window.escapeHTML || function (x) { return String(x); };
        const tipTr = (k, fb, v) => (typeof window.tmsg === 'function' ? window.tmsg(k, fb, v) : fb.replace('{name}', v && v.name));
        let tip = tipTr('mp_avatar_tip', 'Click: spectate {name} · Right-click: go to {name}', { name: p.name });
        const isRoomHost = window.roomPlayers[0] && window.roomPlayers[0].uid === p.uid;
        if (!isRoomHost) tip += ' · ' + (!p.canEdit ? tipTr('mp_avatar_view', 'view only') : p.perm === 'editor' ? tipTr('mp_avatar_editor', 'Editor (can edit, remembered)') : p.perm === 'builder' ? tipTr('mp_avatar_builder', 'Builder (can edit until they leave)') : tipTr('mp_avatar_edit', 'can edit'));
        const pid = String(p.peerId || '').replace(/'/g, '');
        const pname = String(p.name || '').replace(/\\/g, '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
        htmlBuilder += `
            <div class="mp-live-av${p.canEdit && !isRoomHost ? ' can-edit' : ''}${isRoomHost ? ' is-host' : ''}" title="${esc(tip)}" 
                 onclick="toggleSpectatorMode('${pid}', '${pname}')"
                 oncontextmenu="event.preventDefault(); mpGoToPlayer('${pid}'); return false;"
                 style="
                width: 28px; height: 28px; border-radius: 50%; border: ${borderWidth} solid ${borderColor};
                background-color: #34495e; background-image: url('${p.pfp}'); background-size: cover; background-position: center; 
                margin-left: ${marginLeft}; z-index: ${zIndex}; cursor: pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.3); 
                transform: ${scale}; transition: 0.2s; position: relative; flex: none;" 
                 onmouseover="this.style.transform='translateY(-2px) ${scale}'" 
                 onmouseout="this.style.transform='translateY(0) ${scale}'">
            </div>
        `;
        drawnCount++;
    });
    
    // ✨ FIX: Inyectamos todo de un solo golpe
    container.innerHTML = htmlBuilder; 
};

// ==========================================
// LÓGICA DEL WIZARD (Asistente Visual)
// ==========================================

window.loadPublicServers = function() {
    const listDiv = document.getElementById('public-servers-list');
    if (!listDiv) return;
    listDiv.innerHTML = '<p style="text-align: center; color: #bdc3c7; font-size: 24px;">Searching for worlds...</p>';

    database.ref('servers').off('value');
    // 💾 los servidores guardados en línea (scripts/mp-saved.js) salen debajo de los que están abiertos ahora
    if (window.mbwSavedServers) window.mbwSavedServers.watch(() => render(window.__mbwLastServers || null));
    database.ref('servers').on('value', (snapshot) => { window.__mbwLastServers = snapshot.val(); render(window.__mbwLastServers); });
    function render(servers) {
        const savedHtml = window.mbwSavedServers ? window.mbwSavedServers.html(servers || {}) : '';

        if (!servers) {
            listDiv.innerHTML = (savedHtml ? '' : '<p style="text-align: center; color: #95a5a6; font-size: 24px; margin-top: 15px;">No public servers available right now.</p>') + savedHtml;
            if (window.mbwSavedServers) window.mbwSavedServers.bind(listDiv);
            return;
        }

        const myUID = localStorage.getItem('mbw_uid'); 
        let htmlBuilder = ''; // ✨ FIX: Buffer de memoria

        for (let id in servers) {
            let s = servers[id];
            if (!s || !s.hostName || s.hostName === 'undefined' || s.hostName === 'null') {
                database.ref('servers/' + id).remove(); 
                continue; 
            }

            if (s.access === 'private' && s.hostUid !== myUID) continue;   // sala creada para dejar entrar a alguien que lo pidió (scripts/mp-extras.js)
            if (s.access === 'friends_only' && s.hostUid !== myUID) {
                if (!misAmigosConfirmados.includes(s.hostUid)) continue; 
            }

            let isFull = s.currentPlayers >= s.maxPlayers;
            let isAlreadyJoined = false;
            if (isMultiplayer) {
                if (isHost && peer && peer.id === id) isAlreadyJoined = true;
                else if (!isHost && miConexionAlHost && miConexionAlHost.peer === id) isAlreadyJoined = true;
            }

            // (todo lo que viene de otras personas se limpia antes de ponerlo en la página: nombre, mapa, descripción, foto, id)
            const esc = (v) => String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
            const sid = esc(id);
            const tmsg2 = (k, fb) => (typeof window.tmsg === 'function' ? window.tmsg(k, fb) : fb);
            let buttonConfig = "";
            if (isAlreadyJoined) {
                buttonConfig = `<button class="srv-go srv-go-joined" disabled>${esc(tmsg2('srv_joined', 'JOINED'))}</button>`;
            } else if (isFull) {
                buttonConfig = `<button class="srv-go srv-go-full" disabled>${esc(tmsg2('srv_full', 'FULL'))}</button>`;
            } else {
                buttonConfig = `<button class="mp-join-btn srv-go srv-go-join" data-room="${sid}">${esc(tmsg2('srv_join', 'JOIN'))}</button>`;
            }

            const rawThumb = String(s.mapThumb || '');
            const thumbUrl = /^(assets\/[\w\- .\/]+\.(png|jpg|jpeg|gif|webp)|data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+)$/i.test(rawThumb) ? rawThumb : 'assets/Superflat World.png';
            const desc = s.desc ? `<span class="srv-desc">${esc(String(s.desc).slice(0, 120))}</span>` : '';
            const tt = (k, fb) => (typeof window.tmsg === 'function' ? window.tmsg(k, fb) : fb);
            // 🃏 tarjeta (style.css .srv-card): foto · nombre y mapa · jugadores y botón. En pantallas angostas los botones bajan a su fila.
            htmlBuilder += `
                <div class="srv-card srv-live">
                    <div class="srv-thumb" style="background-image: url(&quot;${esc(thumbUrl)}&quot;);">
                        <span class="srv-count${(isFull && !isAlreadyJoined) ? ' is-full' : ''}">👥 ${Math.min(Number(s.maxPlayers) | 0, (Number(s.currentPlayers) | 0) + (Number(s.npcs) | 0))}/${Number(s.maxPlayers) | 0}</span>
                        <span class="srv-badge srv-badge-live">● ${esc(tt('srv_live', 'ONLINE'))}</span>
                    </div>
                    <div class="srv-info">
                        <strong class="srv-name" title="${esc(s.hostName)}'s Room">${esc(s.hostName)}'s Room</strong>
                        <span class="srv-sub">${esc(tt('srv_map', 'Map') + ': ' + (s.mapName || ''))}</span>
                        ${desc}
                    </div>
                    <div class="srv-actions">
                        ${buttonConfig}
                    </div>
                </div>
            `;
        }
        
        // ✨ FIX: Inyección única
        listDiv.innerHTML = htmlBuilder + savedHtml; 
        listDiv.querySelectorAll('.mp-join-btn').forEach(b => b.addEventListener('click', () => joinMultiplayerSession(b.getAttribute('data-room'))));
        if (window.mbwSavedServers) window.mbwSavedServers.bind(listDiv);
    }
}

// ✨ FIX: FUNCIÓN RESTAURADA PARA MOSTRAR JUGADORES ONLINE Y ABRIR CHATS
window.renderPresenceList = function() {
    const users = window.lastKnownUsers;
    const listContainer = document.getElementById('mp-online-users-list');
    if (listContainer) listContainer.innerHTML = '';
    if (!users) return;

    const myUID = localStorage.getItem('mbw_uid');
    let htmlBuilder = '';
    const now = Date.now();

    for (let key in users) {
        const u = users[key];
        const isMe = (myUID && key === myUID);
        const isFriend = typeof misAmigosConfirmados !== 'undefined' && misAmigosConfirmados.includes(u.uid);
        const isBlockedUser = window.isBlocked(u.uid);
        
        let isInMyRoom = window.roomPlayers && window.roomPlayers.some(p => p.uid === u.uid);

        let actionBtn = '';
        if (isHost && window.currentRoomId && !isMe) {
            if (isInMyRoom) {
                const nmJs = String(u.username || 'Player').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/</g, '&lt;');
                const muted = typeof window.mpIsMuted === 'function' && window.mpIsMuted(u.uid);
                const tt = (k, fb) => (typeof window.tmsg === 'function' ? window.tmsg(k, fb) : fb);
                actionBtn = `<button onclick="kickPlayer('${u.uid}', '${nmJs}')" style="background: #e74c3c; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; color: white; font-size: 16px; transition: 0.2s;" onmouseover="this.style.background='#c0392b'" onmouseout="this.style.background='#e74c3c'" title="${tt('mp_kick_tip', 'Kick from the server')}">🥾 Kick</button>`
                    + `<button onclick="banPlayer('${u.uid}', '${nmJs}')" style="background: #8e1b10; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; color: white; font-size: 16px;" title="${tt('mp_ban_tip', 'Ban: cannot join this world again')}">🚫 Ban</button>`
                    + `<button onclick="mutePlayer('${u.uid}', '${nmJs}')" style="background: ${muted ? '#7f8c8d' : '#d35400'}; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; color: white; font-size: 16px;" title="${tt('mp_mute_tip', 'Mute / unmute in the chat')}">${muted ? '🔊 Unmute' : '🔇 Mute'}</button>`;
            } else if (typeof window.mbwCanInvite !== 'function' || window.mbwCanInvite()) {   // (✉ en un servidor de Crystal: solo ella)
                if (window.inviteCooldowns[u.uid] && now < window.inviteCooldowns[u.uid]) {
                    actionBtn = `<button style="background: #7f8c8d; border: none; padding: 6px 10px; border-radius: 4px; cursor: not-allowed; color: white; font-size: 16px;" disabled>⏳ Wait...</button>`;
                } else {
                    actionBtn = `<button onclick="sendServerInvite('${u.uid}', '${window.escapeHTML ? window.escapeHTML(u.username) : u.username}', event)" style="background: #9b59b6; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; color: white; font-size: 16px; transition: 0.2s;" onmouseover="this.style.background='#8e44ad'" onmouseout="this.style.background='#9b59b6'" title="Invitar al servidor">🎮 Invite</button>`;
                }
            }
        }

        const borderColor = (isMe || isFriend) ? '#1e293b' : '#34495e';
        const safeName = window.escapeHTML ? window.escapeHTML(u.username) : u.username;
        // ✨ Obtenemos el nombre del mundo, si no tiene, dice Unknown
        const safeWorld = window.escapeHTML ? window.escapeHTML(u.worldName || "Unknown") : (u.worldName || "Unknown");

        // ✨ Botones según la relación con esta persona. Van en una fila DEBAJO de la foto y el nombre
        // (antes iban a la derecha y, con varios botones, se aplastaba todo).
        let topRight = '', buttons = '';
        if (isMe) {
            topRight = '<span class="mp-user-tag" style="color: #2ecc71;">(You)</span>';
        } else if (isBlockedUser) {
            topRight = '<span class="mp-user-tag" title="Bloqueado" style="color: #e74c3c;">🚫 Bloqueado</span>';
            if (isInMyRoom) buttons = actionBtn;
        } else {
            const addBtn = isFriend
                ? `<span class="mp-user-friend" title="Ya son amigos">✔ Amigos</span>`
                : `<button onclick="sendFriendRequest('${u.uid}', '${safeName}')" style="background: #2ecc71; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; color: white; font-size: 16px; transition: 0.2s;" onmouseover="this.style.background='#27ae60'" onmouseout="this.style.background='#2ecc71'" title="Añadir amigo">➕ Add</button>`;
            // 🚪 Pedir entrar a su mundo (si no estoy ya en su sala y no soy yo el que tiene la sala)
            let joinBtn = '';
            if (!isInMyRoom && !(isHost && window.currentRoomId) && u.hasWorld !== false && typeof window.requestJoinWorld === 'function') {   // (sin mundo abierto no se ofrece entrar)
                const waiting = window.mbwJoinCooling && window.mbwJoinCooling(u.uid);
                joinBtn = waiting
                    ? `<button class="mp-join-req is-waiting" disabled style="background: #7f8c8d; border: none; padding: 6px 10px; border-radius: 4px; cursor: not-allowed; color: white; font-size: 16px;">⏳ ${window.tmsg ? window.tmsg('jr_waiting_btn', 'Asked') : 'Asked'}</button>`
                    : `<button class="mp-join-req" data-uid="${u.uid}" onclick="requestJoinWorld(this.dataset.uid)" style="background: #3498db; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; color: white; font-size: 16px; transition: 0.2s;" onmouseover="this.style.background='#2980b9'" onmouseout="this.style.background='#3498db'" title="${window.tmsg ? window.tmsg('jr_btn_tip', 'Ask to join the world they are editing') : 'Ask to join'}">🚪 ${window.tmsg ? window.tmsg('jr_btn', 'Join') : 'Join'}</button>`;
            }
            const msgLabel = window.tmsg ? window.tmsg('mp_msg_btn', 'Message') : 'Message';
            buttons = `${actionBtn}${joinBtn}${addBtn}<button class="mp-user-msg" onclick="openDirectMessage('${u.uid}', '${safeName}')" title="Enviar mensaje">💬 ${msgLabel}</button>`;
        }

        htmlBuilder += `
            <div class="mp-user-card" style="border-color: ${borderColor};">
                <div class="mp-user-top">
                    <div class="mp-user-pfp" style="background-image: url('${u.pfp}');"></div>
                    <div class="mp-user-info">
                        <span class="mp-user-name">${safeName}</span>
                        <span class="mp-user-world">Editing: ${safeWorld}</span>
                    </div>
                    ${topRight}
                </div>
                ${buttons ? `<div class="mp-user-actions">${buttons}</div>` : ''}
            </div>
        `;
    }

    if (htmlBuilder === '') {
        htmlBuilder = '<p style="color: #95a5a6; font-family: \'Pixeltype\', sans-serif; font-size: 20px; text-align: center;">No hay otros jugadores en línea.</p>';
    }

    if (listContainer) listContainer.innerHTML = htmlBuilder;
    // 📱 cuántos hay en línea (sin contarme), en la pestaña "Online" del celular
    const cnt = document.getElementById('mp-tab-count');
    if (cnt) { const n = Object.keys(users).filter(k => k !== myUID).length; cnt.textContent = n > 0 ? String(n) : ''; }
};

// 📱 pantalla angosta con dedo (celular acostado, o parado aunque cuente como tableta): Multijugador con pestañas (style.css .mp-compact)
(function () {
    const sync = () => { const b = document.body; if (!b) return; b.classList.toggle('mp-compact', b.classList.contains('is-phone') || (b.classList.contains('is-touch') && window.innerWidth < 1000)); };
    window.addEventListener('resize', sync); window.addEventListener('orientationchange', () => setTimeout(sync, 300));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(sync, 0)); else setTimeout(sync, 0);
    setInterval(sync, 2000);   // (is-phone / is-touch los pone scripts/mobile.js; por si cambian sin "resize")
})();
// 📱 pestañas del celular: "servers" (lista de servidores, crear) u "online" (quién está en línea)
window.mbwMpTab = function (tab) {
    const v = document.getElementById('mp-servers-view'); if (!v) return;
    tab = tab === 'online' ? 'online' : 'servers';
    v.setAttribute('data-tab', tab);
    document.querySelectorAll('#mp-tabs .mp-tab').forEach(b => b.classList.toggle('is-on', b.getAttribute('data-mptab') === tab));
};

// ==========================================
// 🔔 NOTIFICACIONES (invitaciones a servidores) y 👥 SOLICITUDES DE AMISTAD
// Se pintan con elementos de verdad (nada de onclick="..." armado con texto: un nombre o una sala con comillas
// rompía el botón), con textos traducidos y "hace cuánto". Se ven en una ventanita que se abre encima de cualquier
// pestaña (window.openSocialPop), sin cambiarte a Multiplayer.
// ==========================================
const socT = (k, fb, v) => (typeof tmsg === 'function' ? tmsg(k, fb, v) : fb);
function socAgo(ts) {
    const t = Number(ts) || 0; if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return socT('soc_ago_now', 'just now');
    if (s < 3600) return socT('soc_ago_min', '{n} min ago', { n: Math.floor(s / 60) });
    if (s < 86400) return socT('soc_ago_h', '{n} h ago', { n: Math.floor(s / 3600) });
    return socT('soc_ago_d', '{n} d ago', { n: Math.floor(s / 86400) });
}
function socEl(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function socBtn(label, kind, onClick, title) { const b = socEl('button', 'soc-btn soc-' + kind, label); b.type = 'button'; if (title) b.title = title; b.onclick = (e) => { e.stopPropagation(); onClick(b); }; return b; }
function socPfp(url) { const d = socEl('div', 'soc-pfp'); d.style.backgroundImage = 'url("' + String(window.isRealPfp && window.isRealPfp(url) ? url : 'assets/default pfp.png').replace(/["\\\n]/g, '') + '")'; return d; }
function socEmpty(container, text) { container.appendChild(socEl('div', 'soc-empty', text)); }
const SOC_OLD = 3 * 24 * 60 * 60 * 1000;                       // (una invitación de hace más de 3 días: la sala ya cerró casi seguro)

window.renderServerInvites = function(container) {
    const myUID = localStorage.getItem('mbw_uid'); if (!container || !myUID || typeof database === 'undefined') return;
    const token = container.__socTok = (container.__socTok || 0) + 1;    // (si se vuelve a pintar antes de que llegue, gana el último)
    database.ref('server_invites/' + myUID).once('value').then((snapshot) => {
        if (container.__socTok !== token) return;
        const invites = snapshot.val() || {};
        container.textContent = '';
        const ids = Object.keys(invites).filter(k => !window.isBlocked(k)).sort((a, b) => (Number(invites[b].timestamp) || 0) - (Number(invites[a].timestamp) || 0));
        if (!ids.length) { socEmpty(container, socT('soc_no_invites', 'No notifications yet.')); return; }
        ids.forEach(senderUid => {
            const inv = invites[senderUid] || {};
            const old = inv.timestamp && Date.now() - Number(inv.timestamp) > SOC_OLD;
            const card = socEl('div', 'soc-card soc-invite' + (old ? ' is-old' : ''));
            card.appendChild(socPfp(inv.hostPfp));
            const info = socEl('div', 'soc-info');
            const top = socEl('div', 'soc-top');
            top.appendChild(socEl('span', 'soc-name', String(inv.hostName || 'Player').slice(0, 40)));
            if (inv.timestamp) top.appendChild(socEl('span', 'soc-time', socAgo(inv.timestamp)));
            info.appendChild(top);
            info.appendChild(socEl('div', 'soc-sub', socT('soc_invited_to', 'Invited you to: {map}', { map: String(inv.mapName || '?').slice(0, 60) })));
            if (old) info.appendChild(socEl('div', 'soc-note', socT('soc_old_invite', 'Old invitation: the server may be closed.')));
            const row = socEl('div', 'soc-actions');
            const slot = /^slot\d$/.test(String(inv.slot || '')) ? inv.slot : '';
            row.appendChild(socBtn(socT('soc_join', 'Join'), 'go', () => { window.closeSocialPop(); window.acceptServerInvite(String(inv.roomId || ''), senderUid, slot); }));
            row.appendChild(socBtn(socT('soc_dismiss', 'Dismiss'), 'no', () => { window.declineServerInvite(senderUid); card.remove(); if (!container.querySelector('.soc-card')) socEmpty(container, socT('soc_no_invites', 'No notifications yet.')); }));
            info.appendChild(row);
            card.appendChild(info);
            container.appendChild(card);
        });
    }).catch((e) => console.warn('invites', e));
};

window.renderFriendRequests = function(container) {
    const myUID = localStorage.getItem('mbw_uid'); if (!container || !myUID || typeof database === 'undefined') return;
    const token = container.__socTok = (container.__socTok || 0) + 1;
    database.ref('friend_requests/' + myUID).once('value').then((snapshot) => {
        if (container.__socTok !== token) return;
        const requests = snapshot.val() || {};
        container.textContent = '';
        const t = (r) => Number(r && (r.timestamp || r.rejectedAt)) || 0;
        const senders = Object.keys(requests).filter(id => !window.isBlocked(id)).sort((a, b) => (!!requests[a].status - !!requests[b].status) || (t(requests[b]) - t(requests[a])));
        const pending = senders.filter(id => !requests[id].status), done = senders.filter(id => requests[id].status);
        if (!pending.length) socEmpty(container, socT('soc_no_requests', 'No friend requests.'));
        const card = (senderUid) => {
            const req = requests[senderUid] || {};
            const c = socEl('div', 'soc-card soc-req' + (req.status ? ' is-done' : ''));
            c.appendChild(socPfp(req.pfp));
            const info = socEl('div', 'soc-info');
            const top = socEl('div', 'soc-top');
            top.appendChild(socEl('span', 'soc-name', String(req.username || 'Player').slice(0, 40)));
            if (t(req)) top.appendChild(socEl('span', 'soc-time', socAgo(t(req))));
            info.appendChild(top);
            const row = socEl('div', 'soc-actions');
            if (req.status === 'accepted') row.appendChild(socEl('span', 'soc-state ok', '✔ ' + socT('soc_accepted', 'Accepted')));
            else if (req.status === 'rejected') row.appendChild(socEl('span', 'soc-state no', '✖ ' + socT('soc_declined', 'Declined')));
            else {
                info.appendChild(socEl('div', 'soc-sub', socT('soc_wants_friend', 'Wants to be your friend')));
                // (se vuelve a pintar sola cuando Firebase confirma el cambio)
                row.appendChild(socBtn(socT('soc_accept', 'Accept'), 'go', (b) => { b.disabled = true; window.acceptFriendRequest(senderUid); }));
                row.appendChild(socBtn(socT('soc_decline', 'Decline'), 'no', (b) => { b.disabled = true; window.declineFriendRequest(senderUid); }));
                row.appendChild(socBtn('🚫', 'block', () => window.blockUser(senderUid, req.username), socT('soc_block', 'Block')));
            }
            info.appendChild(row);
            c.appendChild(info);
            return c;
        };
        pending.forEach(id => container.appendChild(card(id)));
        if (done.length) {
            const det = socEl('details', 'soc-sec');
            det.appendChild(socEl('summary', null, socT('soc_answered', 'Answered ({n})', { n: done.length })));
            done.forEach(id => det.appendChild(card(id)));
            container.appendChild(det);
        }
        // ---- los bloqueados (para poder desbloquear) ----
        const blockedMap = window.getBlockedMap ? window.getBlockedMap() : {};
        const blockedIds = Object.keys(blockedMap);
        if (blockedIds.length) {
            const det = socEl('details', 'soc-sec');
            det.appendChild(socEl('summary', null, '🚫 ' + socT('soc_blocked', 'Blocked ({n})', { n: blockedIds.length })));
            blockedIds.forEach(uid => {
                const r = socEl('div', 'soc-card soc-blocked');
                r.appendChild(socEl('span', 'soc-name', String(blockedMap[uid] || 'Player').slice(0, 40)));
                r.appendChild(socBtn(socT('soc_unblock', 'Unblock'), 'mute', () => window.unblockUser(uid)));
                det.appendChild(r);
            });
            container.appendChild(det);
        }
        const badge = document.getElementById('badge-friends');
        if (badge) { badge.innerText = pending.length; badge.style.display = pending.length > 0 ? 'block' : 'none'; }
    }).catch((e) => console.warn('friend requests', e));
};

// 🪟 la ventanita de 🔔 / 👥: se abre debajo del ícono, encima de la pestaña que tengas abierta (no te cambia a Multiplayer)
window.socialPopMode = '';
window.openSocialPop = function (mode, anchor) {
    let pop = document.getElementById('social-pop');
    if (pop && window.socialPopMode === mode) { window.closeSocialPop(); return; }   // (tocar el mismo ícono lo cierra)
    if (!pop) {
        pop = socEl('div', 'social-pop'); pop.id = 'social-pop'; pop.setAttribute('role', 'dialog');
        const head = socEl('div', 'social-pop-head');
        head.appendChild(socEl('span', 'social-pop-title'));
        const x = socBtn('✕', 'x', () => window.closeSocialPop(), socT('soc_close', 'Close')); head.appendChild(x);
        pop.appendChild(head);
        const body = socEl('div', 'social-pop-body'); body.id = 'social-pop-body'; pop.appendChild(body);
        document.body.appendChild(pop);
        document.addEventListener('pointerdown', (e) => { const p = document.getElementById('social-pop'); if (p && !p.contains(e.target) && !(e.target.closest && e.target.closest('[data-social-btn]'))) window.closeSocialPop(); }, true);
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('social-pop')) window.closeSocialPop(); });
    }
    window.socialPopMode = mode;
    pop.querySelector('.social-pop-title').textContent = mode === 'friends' ? '👥 ' + socT('soc_friend_requests', 'Friend requests') : '🔔 ' + socT('soc_notifications', 'Notifications');
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { bottom: 56, right: window.innerWidth - 20 };
    pop.style.top = Math.round(r.bottom + 8) + 'px';
    pop.style.right = Math.max(8, Math.round(window.innerWidth - r.right - 12)) + 'px';
    pop.style.display = 'flex';
    window.refreshSocialPop();
    const badge = document.getElementById(mode === 'friends' ? 'badge-friends' : 'badge-invites');
    if (badge && mode === 'invites') badge.style.display = 'none';
};
window.closeSocialPop = function () { const p = document.getElementById('social-pop'); if (p) p.remove(); window.socialPopMode = ''; };
window.refreshSocialPop = function (only) {
    const body = document.getElementById('social-pop-body'), m = window.socialPopMode;
    if (!body || !m || (only && only !== m)) return;
    if (m === 'friends') window.renderFriendRequests(body); else window.renderServerInvites(body);
};

// (La lista de chats -window.renderChatList- vive ahora en scripts/chat.js)

// ==========================================
// ✨ CEREBRO DE EMOTES Y SEGURIDAD
// ==========================================

// 1. TUS EMOTES INTERNOS (Cambia las URLs por tus imágenes reales)
window.customEmotes = {
    "heart": "assets/UI/emotes/heart.png",
    "flushed": "assets/UI/emotes/flushed.png",
	"laughing": "assets/UI/emotes/laughing.png",
	"rage": "assets/UI/emotes/rage.png",
    "air": "assets/UI/emotes/air.png",
    "minifrank": "assets/UI/emotes/minifrank.png",
};

// 2. CATEGORÍAS DE EMOJIS ESTÁNDAR (ARSENAL COMPLETO)
window.emojiCategories = [
    { 
        id: "peo", icon: "😃", name: "People", 
        items: [
            // Caritas y Emociones
            "😀","😃","😄","😁","😆","😅","😂","🤣","🥲","☺️","😊","😇","🙂","🙃","😉","😌","😍","🥰","😘","😗","😙","😚","😋","😛","😝","😜","🤪","🤨","🧐","🤓","😎","🥸","🤩","🥳","😏","😒","😞","😔","😟","😕","🙁","☹️","😣","😖","😫","😩","🥺","😢","😭","😤","😠","😡","🤬","🤯","😳","🥵","🥶","😱","😨","😰","😥","😓","🤗","🤔","🫣","🤭","🤫","🤥","😶","😶‍🌫️","😐","😑","😬","🫨","🫠","🙄","😯","😦","😧","😮","😲","🥱","😴","🤤","😪","😵","😵‍💫","🤐","🥴","🤢","🤮","🤧","😷","🤒","🤕","🤑","🤠","😈","👿","👹","👺","🤡","💩","👻","💀","☠️","👽","👾","🤖","🎃",
            // Manos y Gestos
            "👐","🤲","🙌","👏","🤝","👍","👎","👊","✊","🤛","🤜","🤞","✌️","🫰","🤟","🤘","👌","🤌","🤏","🫳","🫴","👈","👉","👆","👇","☝️","✋","🤚","🖐️","🖖","👋","🤙","🫲","🫱","🫷","🫸","💪","🦾","🖕","✍️","🙏","🦶","🦵","🦿","💄","💋","👄","🦷","👅","👂","🦻","👃","👣","👁️","👀","🧠","🫀","🫁",
            // Personas y Profesiones
            "👶","👧","🧒","👦","👩","🧑","👨","👱‍♀️","👱","👱‍♂️","🧔‍♀️","🧔","🧔‍♂️","👵","🧓","👴","👲","👳‍♀️","👳","👳‍♂️","🧕","👮‍♀️","👮","👮‍♂️","👷‍♀️","👷","👷‍♂️","💂‍♀️","💂","💂‍♂️","🕵️‍♀️","🕵️","🕵️‍♂️","👩‍⚕️","🧑‍⚕️","👨‍⚕️","👩‍🌾","🧑‍🌾","👨‍🌾","👩‍🍳","🧑‍🍳","👨‍🍳","👩‍🎓","🧑‍🎓","👨‍🎓","👩‍🎤","🧑‍🎤","👨‍🎤","👩‍🏫","🧑‍🏫","👨‍🏫","👩‍🏭","🧑‍🏭","👨‍🏭","👩‍💻","🧑‍💻","👨‍💻","👩‍💼","🧑‍💼","👨‍💼","👩‍🔧","🧑‍🔧","👨‍🔧","👩‍🔬","🧑‍🔬","👨‍🔬","👩‍🎨","🧑‍🎨","👨‍🎨","👩‍🚒","🧑‍🚒","👨‍🚒","👩‍✈️","🧑‍✈️","👨‍✈️","👩‍🚀","🧑‍🚀","👨‍🚀","👩‍⚖️","🧑‍⚖️","👨‍⚖️","👰‍♀️","👰","👰‍♂️","🤵‍♀️","🤵","🤵‍♂️","👸","🫅","🤴","🥷","🦸‍♀️","🦸","🦸‍♂️","🦹‍♀️","🦹","🦹‍♂️","🤶","🧑‍🎄","🎅","🧙‍♀️","🧙","🧙‍♂️","🧝‍♀️","🧝","🧝‍♂️","🧛‍♀️","🧛","🧛‍♂️","🧟‍♀️","🧟","🧟‍♂️","🧞‍♀️","🧞","🧞‍♂️","🧜‍♀️","🧜","🧜‍♂️","🧚‍♀️","🧚","🧚‍♂️","👼","🤰","🫄","🫃","🤱","👩‍🍼","🧑‍🍼","👨‍🍼","🙇‍♀️","🙇","🙇‍♂️","💁‍♀️","💁","💁‍♂️","🙅‍♀️","🙅","🙅‍♂️","🙆‍♀️","🙆","🙆‍♂️","🙋‍♀️","🙋","🙋‍♂️","🧏‍♀️","🧏","🧏‍♂️","🤦‍♀️","🤦","🤦‍♂️","🤷‍♀️","🤷","🤷‍♂️","🙎‍♀️","🙎","🙎‍♂️","🙍‍♀️","🙍","🙍‍♂️","💇‍♀️","💇","💇‍♂️","💆‍♀️","💆","💆‍♂️","🧖‍♀️","🧖","🧖‍♂️","💅","🤳","💃","🕺","👯‍♀️","👯","👯‍♂️","🕴️","🚶‍♀️","🚶","🚶‍♂️","🧎‍♀️","🧎","🧎‍♂️","🏃‍♀️","🏃","🏃‍♂️","🧍‍♀️","🧍","🧍‍♂️","👭","🧑‍🤝‍🧑","👬","👫"
        ] 
    },
    { id: "nat", icon: "🌿", name: "Nature", items: ["🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐨","🐯","🦁","🐮","🐷","🐸","🐵","🐔","🐧","🐦","🐤","🦆","🦅","🦉","🦇","🐺","🐗","🐴","🦄","🐝","🐛","🦋","🐌","🐞","🐜","🦟","🐢","🐍","🦎","🦖","🦕","🐙","🦑","🦐","🦞","🦀","🐡","🐠","🐟","🐬","🐳","🐋","🦈","🐊","🐅","🐆","🦓","🦍","🦧","🐘","🦛","🦏","🐪","🐫","🦒","🦘","🐃","🐂","🐄","🐎","🐖","🐏","🐑","🦙","🐐","🦌","🐕","🐩","🦮","🐕‍🦺","🐈","🐈‍⬛","🪶","🐓","🦃","🦚","🦜","🦢","🦩","🕊️","🐇","🦝","🦨","🦡","🦦","🦥","🐁","🐀","🐿️","🦔","🐾","🐉","🐲","🌵","🎄","🌲","🌳","🌴","🪵","🌱","🌿","☘️","🍀","🎍","🪴","🎋","🍃","🍂","🍁","🍄","🌾","💐","🌷","🌹","🥀","🌺","🌸","🌼","🌻","🌞","🌝","🌛","🌜","🌚","🌕","🌖","🌗","🌘","🌑","🌒","🌓","🌔","🌙","🌎","🌍","🌏","🪐","💫","⭐️","🌟","✨","⚡️","☄️","💥","🔥","🌪️","🌈","☀️","🌤️","⛅️","🌥️","☁️","🌦️","🌧️","⛈️","🌩️","🌨️","❄️","☃️","⛄️","🌬️","💨","💧","💦","☔️","☂️","🌊","🌫️"] },
    { id: "foo", icon: "🍔", name: "Food", items: ["🍏","🍎","🍐","🍊","🍋","🍌","🍉","🍇","🍓","🫐","🍈","🍒","🍑","🥭","🍍","🥥","🥝","🍅","🍆","🥑","🥦","🥬","🥒","🌶️","🫑","🌽","🥕","🫒","🧄","🧅","🥔","🍠","🥐","🥯","🍞","🥖","🥨","🧀","🥚","🍳","🧈","🥞","🧇","🥓","🥩","🍗","🍖","🦴","🌭","🍔","🍟","🍕","🫓","🥪","🥙","🧆","🌮","🌯","🫔","🥗","🥘","🫕","🥫","🍝","🍜","🍲","🍛","🍣","🍱","🥟","🦪","🍤","🍙","🍚","🍘","🍥","🥠","🥮","🍢","🍡","🍧","🍨","🍦","🥧","🧁","🍰","🎂","🍮","🍭","🍬","🍫","🍿","🍩","🍪","🌰","🥜","🍯","🥛","🍼","🫖","☕️","🍵","🧃","🥤","🧋","🍶","🍺","🍻","🥂","🍷","🥃","🍸","🍹","🧉","🍾","🧊","🥄","🍴","🍽️","🥣","🥡","🥢","🧂"] },
    { id: "act", icon: "⚽", name: "Activities", items: ["⚽️","🏀","🏈","⚾️","🥎","🎾","🏐","🏉","🥏","🎱","🪀","🏓","🏸","🏒","🏑","🥍","🏏","🪃","🥅","⛳️","🪁","🏹","🎣","🤿","🥊","🥋","🎽","🛹","🛼","🛷","⛸️","🥌","🎿","⛷️","🏂","🪂","🏋️‍♀️","🏋️","🏋️‍♂️","🤼‍♀️","🤼","🤼‍♂️","🤸‍♀️","🤸","🤸‍♂️","⛹️‍♀️","⛹️","⛹️‍♂️","🤺","🤾‍♀️","🤾","🤾‍♂️","🏌️‍♀️","🏌️","🏌️‍♂️","🏇","🧘‍♀️","🧘","🧘‍♂️","🏄‍♀️","🏄","🏄‍♂️","🏊‍♀️","🏊","🏊‍♂️","🤽‍♀️","🤽","🤽‍♂️","🚣‍♀️","🚣","🚣‍♂️","🧗‍♀️","🧗","🧗‍♂️","🚵‍♀️","🚵","🚵‍♂️","🚴‍♀️","🚴","🚴‍♂️","🏆","🥇","🥈","🥉","🏅","🎖️","🏵️","🎗️","🎫","🎟️","🎪","🤹‍♀️","🤹","🤹‍♂️","🎭","🩰","🎨","🎬","🎤","🎧","🎼","🎹","🥁","🪘","🎷","🎺","🪗","🎸","🪕","🎻","🎲","♟️","🎯","🎳","🎮","🎰","🧩"] },
    { id: "tri", icon: "🚗", name: "Trips", items: ["🚗","🚕","🚙","🚌","🚎","🏎️","🚓","🚑","🚒","🚐","🛻","🚚","🚛","🚜","🦯","🦽","🦼","🛴","🚲","🛵","🏍️","🛺","🚨","🚔","🚍","🚘","🚖","🚡","🚠","🚟","🚃","🚋","🚞","🚝","🚄","🚅","🚈","🚂","🚆","🚇","🚊","🚉","✈️","🛫","🛬","🛩️","💺","🛰️","🚀","🛸","🚁","🛶","⛵️","🚤","🛥️","🛳️","⛴️","🚢","⚓️","🪝","⛽️","🚧","🚦","🚥","🚏","🗺️","🗿","🗽","🗼","🏰","🏯","🏟️","🎡","🎢","🎠","⛲️","⛱️","🏖️","🏝️","🏜️","🌋","⛰️","🏔️","🗻","🏕️","⛺️","🛖","🏠","🏡","🏘️","🏚️","🏗️","🏭","🏢","🏬","🏣","🏤","🏥","🏦","🏨","🏪","🏫","🏩","💒","🏛️","⛪️","🕌","🕍","🛕","🕋","⛩️","🛤️","🛣️","🗾","🎑","🏞️","🌅","🌄","🌠","🎇","🎆","🌇","🌆","🏙️","🌃","🌌","🌉","🌁"] },
    { id: "obj", icon: "💡", name: "Objects", items: ["⌚️","📱","📲","💻","⌨️","🖥️","🖨️","🖱️","🖲️","🕹️","🗜️","💽","💾","💿","📀","📼","📷","📸","📹","🎥","📽️","🎞️","📞","☎️","📟","📠","📺","📻","🎙️","🎚️","🎛️","🧭","⏱️","⏲️","⏰","🕰️","⌛️","⏳","📡","🔋","🔌","💡","🔦","🕯️","🪔","🧯","🛢️","💸","💵","💴","💶","💷","🪙","💰","💳","💎","⚖️","🪜","🧰","🪛","🔧","🔨","⚒️","🛠️","⛏️","🪚","🔩","⚙️","🪤","🧱","⛓️","🧲","🔫","💣","🧨","🪓","🔪","🗡️","⚔️","🛡️","🚬","⚰️","🪦","⚱️","🏺","🔮","📿","🧿","💈","⚗️","🔭","🔬","🕳️","🩹","🩺","💊","💉","🩸","🧬","🦠","🧫","🧪","🌡️","🧹","🪠","🧺","🧻","🚽","🚰","🚿","🛁","🛀","🧼","🪥","🪒","🧽","🪣","🧴","🛎️","🔑","🗝️","🚪","🪑","🛋️","🛏️","🛌","🧸","🪆","🖼️","🪞","🪟","🛍️","🛒","🎁","🎈","🎏","🎀","🪄","🪅","🎊","🎉","🎎","🏮","🎐","🧧","✉️","📩","📨","📧","💌","📥","📤","📦","🏷️","🪧","📪","📫","📬","📭","📮","📯","📜","📃","📄","📑","🧾","📊","📈","📉","🗒️","🗓️","📆","📅","🗑️","📇","🗃️","🗳️","🗄️","📋","📁","📂","🗂️","🗞️","📰","📓","📔","📒","📕","📗","📘","📙","📚","📖","🔖","🧷","🔗","📎","🖇️","📐","📏","🧮","📌","📍","✂️","🖊️","🖋️","✒️","🖌️","🖍️","📝","✏️","🔍","🔎","🔏","🔐","🔒","🔓"] },
    { id: "sym", icon: "❤️", name: "Symbols", items: ["❤️","🧡","💛","💚","💙","💜","🖤","🤍","🤎","💔","❣️","💕","💞","💓","💗","💖","💘","💝","💟","☮️","✝️","☪️","🕉️","☸️","✡️","🔯","🕎","☯️","☦️","🛐","⛎","♈️","♉️","♊️","♋️","♌️","♍️","♎️","♏️","♐️","♑️","♒️","♓️","🆔","⚛️","🉑","☢️","☣️","📴","📳","🈶","🈚️","🈸","🈺","🈷️","✴️","🆚","💮","🉐","㊙️","㊗️","🈴","🈵","🈹","🈲","🅰️","🅱️","🆎","🆑","🅾️","🆘","❌","⭕️","🛑","⛔️","📛","🚫","💯","💢","♨️","🚷","🚯","🚳","🚱","🔞","📵","🚭","❗️","❕","❓","❔","‼️","⁉️","🔅","🔆","〽️","⚠️","🚸","🔱","⚜️","🔰","♻️","✅","🈯️","💹","❇️","✳️","❎","🌐","💠","Ⓜ️","🌀","💤","🏧","🚾","♿️","🅿️","🛗","🈳","🈂️","🛂","🛃","🛄","🛅","🚹","🚺","🚼","⚧️","🚻","🚮","🎦","📶","🈁","🔣","ℹ️","🔤","🔡","🔠","🆖","🆗","🆙","🆒","🆕","🆓","0️⃣","1️⃣","2️⃣","3️⃣","4️⃣","5️⃣","6️⃣","7️⃣","8️⃣","9️⃣","🔟","🔢","#️⃣","*️⃣","⏏️","▶️","⏸️","⏯️","⏹️","⏺️","⏭️","⏮️","⏩","⏪","⏫","⏬","◀️","🔼","🔽","➡️","⬅️","⬆️","⬇️","↗️","↘️","↙️","↖️","↕️","↔️","↪️","↩️","⤴️","⤵️","🔀","🔁","🔂","🔄","🔃","🎵","🎶","➕","➖","➗","✖️","♾️","💲","💱","™️","©️","®️","〰️","➰","➿","🔚","🔙","🔛","🔝","🔜","✔️","☑️","🔘","🔴","🟠","🟡","🟢","🔵","🟣","⚫️","⚪️","🟤","🔺","🔻","🔸","🔹","🔶","🔷","🔳","🔲","▪️","▫️","◾️","◽️","◼️","◻️","🟥","🟧","🟨","🟩","🟦","🟪","⬛️","⬜️","🟫","🔈","🔇","🔉","🔊","🔔","🔕","📣","📢","👁‍🗨","💬","💭","🗯️","♠️","♣️","♥️","♦️","🃏","🎴","🀄️","🕐","🕑","🕒","🕓","🕔","🕕","🕖","🕗","🕘","🕙","🕚","🕛","🕜","🕝","🕞","🕟","🕠","🕡","🕢","🕣","🕤","🕥","🕦","🕧"] },
    { id: "fla", icon: "🏁", name: "Flags", items: ["🏁","🚩","🎌","🏴","🏳️","🏳️‍🌈","🏳️‍⚧️","🏴‍☠️","🇲🇽","🇪🇸","🇺🇸","🇨🇦","🇦🇷","🇨🇴","🇨🇱","🇵🇪","🇬🇧","🇫🇷","🇩🇪","🇮🇹","🇯🇵","🇰🇷","🇨🇳","🇧🇷","🇮🇳","🇷🇺","🇿🇦","🇦🇺","🇳🇿"] }
];

// 3. SEGURIDAD CONTRA HACKEOS (XSS)
window.escapeHTML = function(str) {
    return String(str || "").replace(/[&<>'"]/g, tag => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[tag] || tag));
};

// 4. EL CONVERTIDOR MÁGICO (Detecta si va solo para hacerlo 56x56 o 24x24)
window.parseEmotes = function(safeText) {
    let cleanText = safeText.trim();
    // Revisa si el mensaje son PURAS etiquetas de emotes separados por espacios
    let onlyEmotesRegex = /^(\s*:[a-zA-Z0-9_]+:\s*)+$/;
    let isOnlyEmotes = onlyEmotesRegex.test(cleanText);
    
    let size = isOnlyEmotes ? '56px' : '24px';
    
    // ✨ FIX: Truco CSS estilo Discord para centrar la imagen en medio del texto
    // Si va acompañado de texto, lo bajamos 6 pixeles para clavarlo en el centro de la letra
    let alignStyle = isOnlyEmotes ? 'vertical-align: middle;' : 'vertical-align: -6px; margin: 0 2px;';

    return cleanText.replace(/:([a-zA-Z0-9_]+):/g, (match, name) => {
        if (window.customEmotes[name]) {
            return `<img src="${window.customEmotes[name]}" style="width:${size}; height:${size}; ${alignStyle} display:inline-block;" alt="${name}" title=":${name}:" onerror="this.src='assets/default pfp.png';">`;
        }
        return match; 
    });
};

// 5. GUARDAR EMOTES RECIENTES
window.saveRecentEmote = function(emoteName) {
    let recents = JSON.parse(localStorage.getItem('mbw_recent_emotes') || "[]");
    recents = recents.filter(e => e !== emoteName); // Quita duplicados
    recents.unshift(emoteName); // Lo pone al inicio
    if(recents.length > 10) recents.pop(); // Máximo 10 recientes
    localStorage.setItem('mbw_recent_emotes', JSON.stringify(recents));
};

// ==========================================
// ✨ EL CHAT Y EL PANEL DISCORD (CONSOLIDADO)
// ==========================================

// ✨ NUEVO: Convertidor de tiempo extendido (Minutos, Horas, Días, Meses, Años)
window.formatTimeAgo = function(timestamp) {
    // (en el idioma del editor: "Active 2 hours ago" / "Activo hace 2 horas" / "Ativo há 2 horas")
    const T = function (k, fb, n) { let t = fb; try { t = (typeof tmsg === 'function' && tmsg(k, fb)) || fb; } catch (e) { t = fb; } return String(t).replace('{n}', n); };
    // Si el usuario nunca en su vida ha entrado desde que pusiste esta actualización
    if (!timestamp) return T('ago_offline', 'Offline');

    const diff = Date.now() - timestamp;
    const mins = Math.floor(diff / 60000);

    if (mins < 1) return T('ago_now', 'Active just now');
    if (mins < 60) return T('ago_min', 'Active {n} min ago', mins);

    const hours = Math.floor(mins / 60);
    if (hours < 24) return hours === 1 ? T('ago_hour', 'Active 1 hour ago', 1) : T('ago_hours', 'Active {n} hours ago', hours);

    const days = Math.floor(hours / 24);
    if (days === 1) return T('ago_yesterday', 'Active yesterday');
    if (days < 30) return T('ago_days', 'Active {n} days ago', days);

    const months = Math.floor(days / 30);
    if (months < 12) return months === 1 ? T('ago_month', 'Active 1 month ago', 1) : T('ago_months', 'Active {n} months ago', months);

    const years = Math.floor(days / 365);
    return years === 1 ? T('ago_year', 'Active 1 year ago', 1) : T('ago_years', 'Active {n} years ago', years);
};

// ==========================================
// ✨ CHAT PÚBLICO UNIVERSAL (ONLINE & OFFLINE)
// ==========================================
let chatFadeTimeout;

window.agregarMensajeChatPublico = function(autor, texto) {
    const container = document.getElementById('chat-container');
    const messagesDiv = document.getElementById('chat-messages');
    const input = document.getElementById('chat-input');
    if (!messagesDiv || !container) return;

    const msgDiv = document.createElement('div');
    // Le forzamos el estilo base para que no dependa de otras clases (letra: rainyhearts, la del chat de la sala)
    msgDiv.style.cssText = "margin-bottom: 4px; font-family: 'RainyHearts', 'Pixeltype', sans-serif; font-size: 16px; line-height: 1.15; text-shadow: 1px 1px 0 #000;";
    // 🔒 Todo lo que escribe la gente entra como TEXTO (nunca como HTML): así nadie puede meter código en el chat de los demás.
    const span = function (text, css) { const e = document.createElement('span'); e.style.cssText = css; e.textContent = text; return e; };

    // Limpiamos la palabra por si se coló un espacio en blanco ("Sistema " en vez de "Sistema")
    const cleanAutor = String(autor == null ? '' : autor).trim();
    texto = String(texto == null ? '' : texto);

    // Aceptamos "Sistema" y "System" (commands.js y los avisos del host usan "System")
    const autorLower = cleanAutor.toLowerCase();
    if (autorLower === "sistema" || autorLower === "system") {
        msgDiv.appendChild(span('[Sistema] ' + texto, 'color: gray !important; font-style: italic;'));
    } 
    else if (cleanAutor === "Error") {
        msgDiv.appendChild(span('[Error] ' + texto, 'color: #ff5555 !important; font-style: italic;'));
    } 
    else {
        // Mensajes de jugadores normales
        const isCommand = texto.startsWith('/');
        const textColor = isCommand ? '#f1c40f' : 'white'; 
        msgDiv.appendChild(span('<' + cleanAutor + '>', 'color: #4DA6FF !important; font-weight:bold;'));
        msgDiv.appendChild(document.createTextNode(' '));
        const body = span('', 'color: ' + textColor + ' !important;');
        // ✨ Los links (solo http / https) se pueden abrir; el resto es texto
        const re = /(https?:\/\/[^\s<]+)/g;
        let last = 0, m;
        while ((m = re.exec(texto))) {
            if (m.index > last) body.appendChild(document.createTextNode(texto.slice(last, m.index)));
            const a = document.createElement('a');
            a.href = m[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = m[1];
            a.style.cssText = 'color: #3498db; text-decoration: underline; cursor: pointer;';
            a.addEventListener('click', function (e) { e.stopPropagation(); });
            body.appendChild(a);
            last = m.index + m[1].length;
        }
        if (last < texto.length) body.appendChild(document.createTextNode(texto.slice(last)));
        msgDiv.appendChild(body);
    }

    messagesDiv.appendChild(msgDiv);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;

    // Mostrar el contenedor
    container.style.display = 'block';
    if (document.activeElement !== input) {
        input.style.display = 'none';
        
        clearTimeout(chatFadeTimeout);
        chatFadeTimeout = setTimeout(() => {
            container.style.display = 'none';
        }, 6000);
    }
};

// ==========================================
// El menú de clic derecho, el panel de emojis de la caja de escribir y todo lo demás
// del chat privado viven ahora en scripts/chat.js
// ==========================================
