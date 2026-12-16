// =========================================================
// 📂 FILE MENU (FULLSCREEN DYNAMIC THEMES) - CÓDIGO UNIFICADO
// =========================================================

const projectTemplates = [
    {
        filename: 'Superflat World.mbw',
        name: 'Superflat World',
        version: '1.27.1',
        seed: '153366',
        author: 'Carlos Petit',
        image: 'assets/Superflat World.png'
    },
    {
        filename: 'Biomes 1.2 - QoL Update.mbw',
        name: 'Biomes 1.2 - QoL Update',
        version: '1.31.1',
        seed: 'Crystal',
        author: 'Crystal',
        image: 'assets/Biomes 1_1 - Nether Update.png'
    },
    {
        filename: '1.31.2 - All block tiles test.mbw',
        name: '1.31.2 - All block tiles test',
        version: '1.31.2',
        seed: '150167',
        author: 'WSDguy2014',
        image: 'assets/All block tiles test.png'
    },
    {
        filename: 'empty world.mbw',
        name: 'Empty World',
        version: '1.29.2',
        seed: '0',
        author: '',
        image: ''
    },
];

function initBackstageMenu() {
    if (document.getElementById('backstage-menu')) return;

    const style = document.createElement('style');
    style.innerHTML = `
        #backstage-menu {
            position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
            background-color: var(--bg-panel); color: var(--text);
            z-index: 999999; display: none; flex-direction: row; 
            font-family: inherit;
        }

        .backstage-sidebar {
            width: 232px; background-color: var(--bg-header);
            display: flex; flex-direction: column;
            box-shadow: 2px 0 10px rgba(0,0,0,0.5);
            z-index: 2;
        }

        .backstage-back-btn {
  background: transparent;
  color: var(--text);
  border: none;
  font-size: 22px;
  text-align: left;
  padding: 10px 20px;
  cursor: pointer;
  font-weight: bold;
  margin-bottom: 20px;
  display: flex;
  align-items: center;
  gap: 10px;
}
        .backstage-back-btn:hover { background-color: var(--input-bg); }

        .backstage-nav-btn {
            background: transparent; color: var(--text); border: none; font-size: 16px; font-weight: normal;
            text-align: left; padding: 15px 25px; cursor: pointer; transition: background 0.2s;
            border-left: 5px solid transparent; display: flex; align-items: center; gap: 10px;
        }
        .backstage-nav-btn:hover { background-color: var(--input-bg); font-weight: bold;}
        .backstage-nav-btn.active { 
            background-color: var(--bg-panel); font-weight: bold;
            border-left: 5px solid #4DA6FF; 
            color: #4DA6FF; 
        }

        .backstage-content {
            flex: 1; 
            /* ✨ FIX: Imagen de fondo de los árboles con capa de oscurecimiento */
            background-color: var(--bg-panel);
            background-image: linear-gradient(rgba(0, 0, 0, 0.46), rgba(0, 0, 0, 0.03)), url('assets/UI/background_trees.png');
            background-size: cover;
            background-position: top;
            background-repeat: no-repeat;
            image-rendering: pixelated; /* Mantiene el estilo Minecraft nítido */
            
            color: var(--text);
            display: flex; 
            flex-direction: column; 
            overflow: hidden;
        }

        .backstage-panel { 
            display: none; animation: fadeIn 0.3s ease; 
            flex: 1; overflow-y: auto; flex-direction: column;
        }
        .backstage-panel.active { display: flex; }
        
        #panel-my-worlds, #panel-templates { padding: 16px 64px; }
        #panel-multiplayer { padding: 0; background: #2c3e50; }

        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }

        .template-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 20px; margin-top: 30px; }
        .template-card {
            background-color: var(--bg-dark); border: 2px solid var(--border); border-radius: 6px;
            display: flex; flex-direction: column; cursor: pointer; overflow: hidden; height: auto; min-height: 310px;
            transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
            box-shadow: 0 4px 10px rgba(0,0,0,0.3);
        }
        .template-card:hover { transform: translateY(-5px); border-color: #4DA6FF; box-shadow: 0 8px 20px rgba(0,0,0,0.5); }
        .template-thumb {
            width: 100%; height: 200px; background-color: var(--input-bg); background-size: cover; background-position: center; 
            image-rendering: pixelated; border-bottom: 2px solid var(--border); display: flex; justify-content: center; align-items: center;
        }
        .template-info { padding: 15px; display: flex; flex-direction: column; gap: 5px; text-align: left; }
        .t-name { font-size: 18px; font-weight: bold; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .t-meta { font-size: 13px; color: var(--text); opacity: 0.7; }
    `;
    document.head.appendChild(style);

    const backstageHTML = `
        <div class="backstage-sidebar">
            <button class="backstage-back-btn" onclick="closeFileMenu()"><span>⬅️</span> <span data-i18n="menu_back">Back</span></button>
            <button id="nav-btn-my-worlds" class="backstage-nav-btn active" onclick="switchBackstageTab('my-worlds')">🌍 <span data-i18n="menu_my_worlds">My Worlds</span></button>
            <button id="nav-btn-templates" class="backstage-nav-btn" onclick="switchBackstageTab('templates')"><svg class="mbw-ic" aria-hidden="true" focusable="false"><use href="#ic-layout"></use></svg> <span data-i18n="menu_templates">Templates</span></button>
            
            <div style="height: 1px; background: var(--border); margin: 1px 25px; opacity: 0.5;"></div>
            <button id="nav-btn-multiplayer" class="backstage-nav-btn" onclick="switchBackstageTab('multiplayer')">🌐 <span data-i18n="menu_multiplayer">Multiplayer</span></button>
            
            <div style="height: 1px; background: var(--border); margin: 1px 25px; opacity: 0.5;"></div>
            <button class="backstage-nav-btn" onclick="document.getElementById('file-input').click(); closeFileMenu();">📂 <span data-i18n="menu_load_world">Load World</span></button>
            <button class="backstage-nav-btn" onclick="if(typeof fileManager !== 'undefined') fileManager.export(); closeFileMenu();">💾 <span data-i18n="menu_export">Export</span></button>
            <button class="backstage-nav-btn" onclick="openModal('settings-modal'); closeFileMenu();" style="margin-top: auto;">⚙️ <span data-i18n="menu_configuration">Configuration</span></button>
        </div>
        
        <div class="backstage-content">
            
            <div style="display: flex; justify-content: flex-end; align-items: center; padding: 4px 30px; background: var(--bg-header); border-bottom: 2px solid var(--border); gap: 8px; z-index: 10; box-shadow: 0 2px 5px rgba(0,0,0,0.2);">
                <div style="position: relative; cursor: pointer; font-size: 28px;" onclick="openMpSidebar('chats')">
                    💬
                    <span id="badge-messages" style="display: none; position: absolute; top: -5px; right: -10px; background: #e74c3c; color: white; font-size: 14px; font-weight: bold; font-family: Arial; padding: 2px 6px; border-radius: 50%; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">0</span>
                </div>
                <div style="position: relative; cursor: pointer; font-size: 28px;" data-social-btn="friends" onclick="openSocialPop('friends', this)">
                    👥
                    <span id="badge-friends" style="display: none; position: absolute; top: -5px; right: -10px; background: #e74c3c; color: white; font-size: 14px; font-weight: bold; font-family: Arial; padding: 2px 6px; border-radius: 50%; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">0</span>
                </div>
                <div style="position: relative; cursor: pointer; font-size: 28px;" data-social-btn="invites" onclick="openSocialPop('invites', this)">
                    🔔
                    <span id="badge-invites" style="display: none; position: absolute; top: -5px; right: -10px; background: #e74c3c; color: white; font-size: 14px; font-weight: bold; font-family: Arial; padding: 2px 6px; border-radius: 50%; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">0</span>
                </div>
                <div id="mp-pfp-preview" onclick="document.getElementById('profile-upload').click()" data-i18n-title="tooltip_change_pfp" title="Click to change picture" style="width: 36px; height: 36px; border-radius: 50%; background-size: cover; background-position: center; border: 2px solid var(--border); cursor: pointer; background-color: var(--input-bg); image-rendering: auto; transition: 0.2s;" onmouseover="this.style.borderColor='#4DA6FF'" onmouseout="this.style.borderColor='var(--border)'"></div>
            </div>

            <div id="panel-my-worlds" class="backstage-panel active">
                <div class="mw-head">
                    <h2 style="margin: 0; color: white; font-family: 'Pixeltype', sans-serif; font-size: 32px; text-shadow: 2px 2px 0 #000;" data-i18n="lbl_my_worlds">My Worlds</h2>
                    <label class="mw-search"><span aria-hidden="true">🔍</span><input id="mw-search" type="search" autocomplete="off" spellcheck="false" data-i18n-placeholder="mw_search_ph" placeholder="Search a world…" oninput="mbwFilterWorlds(this.value)"></label>
                    <div style="display: flex; gap: 10px;">
    <button onclick="document.getElementById('backup-upload-input').click()" 
            onmouseover="this.style.backgroundColor='#41b3ff'" 
            onmouseout="this.style.backgroundColor='#3498db'" 
            style="background: #3498db; color: white; border: 2px solid #2980b9; padding: 6px 12px; font-family: 'Pixeltype', sans-serif; font-size: 20px; font-weight: bold; cursor: pointer; border-radius: 4px; display: flex; align-items: center; gap: 5px; box-shadow: 2px 2px 0 rgba(0,0,0,0.5);">
        <span style="font-size: 24px; line-height: 1;">📂</span> <span data-i18n="btn_backup_import">Import</span>
    </button>
    
    <button onclick="backupAllWorlds()" 
            onmouseover="this.style.backgroundColor='#36ff8b'" 
            onmouseout="this.style.backgroundColor='#2ecc71'" 
            style="background: #2ecc71; color: white; border: 2px solid #27ae60; padding: 6px 12px; font-family: 'Pixeltype', sans-serif; font-size: 20px; font-weight: bold; cursor: pointer; border-radius: 4px; display: flex; align-items: center; gap: 5px; box-shadow: 2px 2px 0 rgba(0,0,0,0.5);">
        <span style="font-size: 24px; line-height: 1;">💾</span> <span data-i18n="btn_backup_all">Backup All</span>
    </button>
</div>
                </div>
                <div id="fs-local-worlds-list" class="mw-grid"></div>
                
                <input type="file" id="backup-upload-input" accept=".zip,.mbw" multiple style="display: none;" onchange="importBackupFiles(event)">
            </div>
            
            <div id="panel-templates" class="backstage-panel">
                <div id="template-grid-container" class="template-grid"></div>
            </div>

            <div id="panel-multiplayer" class="backstage-panel">
                <div style="flex: 1; display: flex; overflow: hidden; position: relative; width: 100%;">
                    
                    <div id="mp-servers-view" style="flex: 1; display: flex; flex-direction: row; padding: 0px; gap: 20px; width: 100%;">
                        <!-- 📱 en el celular: dos pestañas (servidores / en línea) para que cada lista tenga toda la pantalla -->
                        <div id="mp-tabs" class="mp-tabs" role="tablist">
                            <button type="button" class="mp-tab is-on" data-mptab="servers" onclick="mbwMpTab('servers')">🌐 <span data-i18n="mp_public_servers">Public Servers</span></button>
                            <button type="button" class="mp-tab" data-mptab="online" onclick="mbwMpTab('online')">🟢 <span data-i18n="mp_online">Online</span> <b id="mp-tab-count" class="mp-tab-count"></b></button>
                        </div>
                        <div id="mp-main-wizard" style="flex: 1; padding: 0px; overflow-y: auto; display: flex; flex-direction: column; align-items: center; color: white; font-family: 'Pixeltype', sans-serif;">
                            
                            <div id="mp-view-join" style="display: block; width: 100%; max-width: 500px; margin-top: 20px; text-align: left;">
                                <h2 style="margin: 0px; color: #f1c40f; font-size: 48px; text-shadow: 2px 2px 0 #000; text-align: center; margin-bottom: 20px;">🌐 <span data-i18n="mp_public_servers">Public Servers</span></h2>
                                
                                <div id="public-servers-list" style="height: 250px; overflow-y: auto; background: rgba(0,0,0,0.3); border-radius: 5px; padding: 10px; margin-bottom: 15px; display: flex; flex-direction: column; gap: 8px; border: 2px solid #34495e;">
                                    <p style="text-align: center; color: #bdc3c7; font-size: 24px;" data-i18n="mp_searching_worlds">Searching for worlds...</p>
                                </div>

                                <button type="button" id="mp-create-btn" class="sw-create-btn" onclick="mbwServerWizard.openCreate()"><span data-i18n="mp_create_server">Create Server</span></button>
                                <!-- (sin códigos: estos dos quedan escondidos solo para el código que todavía los usa por dentro) -->
                                <input type="hidden" id="join-peer-id"><input type="hidden" id="my-peer-id">
                            </div>

                            <!-- 🖥️ Crear servidor · paso 1: elegir el mundo (los abiertos arriba) — scripts/server-wizard.js -->
                            <div id="mp-view-create-world" class="sw-view" style="display: none;">
                                <h2 class="sw-title" data-i18n="sw_title">Create a server</h2>
                                <p class="sw-sub" data-i18n="sw_pick">Choose the world you want to play with others</p>
                                <div id="sw-world-list" class="sw-world-list"></div>
                                <button type="button" class="sw-btn sw-btn-gray" onclick="setMpView('join')">⬅ <span data-i18n="sw_back">Back</span></button>
                            </div>

                            <!-- 🖥️ paso 2: vista previa a la izquierda, opciones a la derecha (y, ya iniciado, a quién invitar) -->
                            <div id="mp-view-create-setup" class="sw-view sw-view-wide" style="display: none;">
                                <div class="sw-setup">
                                    <div class="sw-left">
                                        <div id="sw-preview" class="sw-preview"></div>
                                        <div id="sw-world-name" class="sw-world-name"></div>
                                        <div id="sw-world-meta" class="sw-world-meta"></div>
                                        <button type="button" id="sw-change" class="sw-btn sw-btn-gray sw-btn-small" onclick="mbwServerWizard.openCreate()">↩ <span data-i18n="sw_change_world">Change world</span></button>
                                    </div>
                                    <div class="sw-right" id="sw-right"></div>
                                </div>
                            </div>

                            <p id="multiplayer-status" style="display: none; margin-top: 25px; font-weight: bold; font-size: 28px; color: #bdc3c7;" data-i18n="mp_status_not_connected">Status: Not Connected</p>
                        </div>
                        <div id="mp-online-col" style="width: 364px; padding: 20px; display: flex; flex-direction: column; align-items: center; font-family: 'Pixeltype', sans-serif; border-left: 2px solid #34495e;">
                            <h2 style="margin-top: 0; color: #2ecc71; font-size: 44px; text-shadow: 2px 2px 0 #000; margin-bottom: 15px;" data-i18n="mp_online">Online</h2>
                            <div id="mp-online-users-list" style="width: 100%; flex: 1; overflow-y: auto; background: rgba(0,0,0,0.2); border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 8px; border: 2px solid #34495e;">
                                <p style="text-align: center; color: #bdc3c7; font-size: 24px;" data-i18n="mp_loading_players">Cargando jugadores...</p>
                            </div>
                        </div>
                    </div>

                    <div id="mp-full-chat-view" class="dc-app" style="display: none;">
                        <aside class="dc-sidebar">
                            <div class="dc-sidebar-top">
                                <input id="dc-chat-search" class="dc-search" type="text" autocomplete="off" data-i18n-placeholder="dm_search" placeholder="Buscar o iniciar una conversación">
                            </div>
                            <div class="dc-sidebar-label" data-i18n="dm_section">Mensajes directos</div>
                            <div id="full-chat-list-container" class="dc-chat-list"></div>
                            <div class="dc-userpanel">
                                <img id="dc-me-pfp" class="dc-avatar dc-avatar-sm" alt="" src="assets/default pfp.png">
                                <div class="dc-userpanel-text">
                                    <div id="dc-me-name" class="dc-userpanel-name">Player</div>
                                    <div class="dc-userpanel-status" data-i18n="dm_online">En línea</div>
                                </div>
                            </div>
                        </aside>

                        <main class="dc-main">
                            <div id="full-chat-placeholder" class="dc-empty">
                                <div class="dc-empty-icon">💬</div>
                                <h2 class="dc-empty-title" data-i18n="mp_select_chat">Selecciona un chat para iniciar</h2>
                            </div>

                            <div id="full-chat-active" class="dc-chat" style="display: none;">
                                <header class="dc-chat-header">
                                    <div class="dc-header-avatar">
                                        <img id="full-chat-header-pfp" class="dc-avatar dc-avatar-xs" alt="" src="assets/default pfp.png">
                                        <span id="chat-status-dot" class="dc-status-dot"></span>
                                    </div>
                                    <h4 id="full-chat-header-name" class="dc-header-name"></h4>
                                    <span class="dc-header-sep"></span>
                                    <span id="chat-header-status-text" class="dc-header-status"></span>
                                    <div class="dc-header-actions">
                                        <button type="button" id="dm-mute-btn" class="dc-icon-btn"></button>
                                        <button type="button" id="chat-header-menu-btn" class="dc-icon-btn" data-i18n-title="dm_options" title="Opciones"></button>
                                    </div>
                                </header>

                                <div class="dc-scroll-wrap">
                                    <div id="full-dm-messages" class="dc-messages"></div>
                                    <button type="button" id="chat-scroll-bottom-btn" class="dc-pill" style="display: none;"></button>
                                </div>

                                <div id="dm-typing-indicator" class="dc-typing">
                                    <span class="dc-typing-dots"><i></i><i></i><i></i></span>
                                    <span><strong class="dc-typing-name"></strong> <span data-i18n="dm_typing">está escribiendo…</span></span>
                                </div>

                                <div id="dc-composer" class="dc-composer">
                                    <div id="full-chat-reply-preview" class="dc-composer-bar" hidden></div>
                                    <div id="dm-edit-bar" class="dc-composer-bar" hidden></div>
                                    <div class="dc-input-wrap">
                                        <textarea id="full-dm-input" data-i18n-placeholder="mp_send_message" placeholder="Send a message..." rows="1"></textarea>
                                        <div class="dc-input-actions">
                                            <button type="button" id="btn-dm-emoji" class="dc-icon-btn" data-i18n-title="dm_emoji" title="Emojis"></button>
                                            <button type="button" id="btn-dm-send" class="dc-icon-btn dc-send" data-i18n-title="dm_send" title="Enviar"></button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </main>
                    </div>

                    <div id="mp-right-sidebar" style="position: absolute; top: 0; right: 0; bottom: 0; width: 350px; background: #34495e; border-left: 2px solid #1a252f; display: none; flex-direction: column; box-shadow: -10px 0 25px rgba(0,0,0,0.6); font-family: 'Pixeltype', sans-serif; z-index: 20; animation: slideIn 0.3s ease-out;">
                        <style>
                            @keyframes slideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
                        </style>
                        <div id="sidebar-list-view" style="flex: 1; display: flex; flex-direction: column; height: 100%;">
                            <div style="background: #2c3e50; padding: 15px; display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1a252f;">
                                <h3 id="sidebar-title" style="margin: 0; color: white; font-size: 32px;" data-i18n="mp_inbox">Bandeja</h3>
                                <span onclick="closeMpSidebar()" style="color: white; cursor: pointer; font-size: 28px;">&times;</span>
                            </div>
                            <div id="sidebar-content" style="flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px;"></div>
                        </div>
                    </div>

                </div>
            </div>

        </div>
    `;
    const container = document.createElement('div');
    container.id = 'backstage-menu';
    container.innerHTML = backstageHTML;
    document.body.appendChild(container);

    generateTemplateCards();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initBackstageMenu);
} else {
    initBackstageMenu();
}

function createUnifiedWorldCard(data) {
    let imageStyle = data.image ? `background-image: url('${data.image}');` : '';
    let fallbackIcon = data.image ? '' : '<span style="font-size:60px; opacity:0.3; color: var(--text);">🌍</span>';
    
    // Protegemos el nombre por si tiene comillas
    let safeName = data.name.replace(/'/g, "\\'");

    // Botón de Borrar (Rojo) -> Derecha: 10px
    let deleteBtnHTML = !data.isTemplate ? `<button class="delete-btn" onclick="event.stopPropagation(); deleteSavedLocalWorld('${safeName}');" style="position: absolute; top: 10px; right: 10px; background: rgba(231, 76, 60, 0.9); color: white; border: 2px solid #c0392b; border-radius: 4px; width: 34px; height: 34px; font-size: 18px; cursor: pointer; display: flex; justify-content: center; align-items: center; z-index: 10; box-shadow: 0 2px 4px rgba(0,0,0,0.5);" title="Delete World">🗑️</button>` : '';
    
    // Botón de Historial (Azul) -> Derecha: 50px
    let historyBtnHTML = !data.isTemplate ? `<button class="history-btn delete-btn" onclick="event.stopPropagation(); openBackupsModal('${safeName}');" style="position: absolute; top: 10px; right: 50px; background: rgba(52, 152, 219, 0.9); color: white; border: 2px solid #2980b9; border-radius: 4px; width: 34px; height: 34px; font-size: 18px; cursor: pointer; display: flex; justify-content: center; align-items: center; z-index: 10; box-shadow: 0 2px 4px rgba(0,0,0,0.5);" title="Restore Version">🕒</button>` : '';

    // Botón de Fijar -> Izquierda: 10px (Adentro del Thumb)
    let isPinned = data.isPinned || false;
    let pinIcon = isPinned ? '📌' : '📍'; 
    let pinBg = isPinned ? 'rgba(241, 196, 15, 0.9)' : 'rgba(127, 140, 141, 0.9)';
    let pinBorder = isPinned ? '#f39c12' : '#95a5a6';
    
    // Si no está fijado, opacidad 0 (invisible). Si está fijado, opacidad 1.
    let initialOpacity = isPinned ? '1' : '0'; 
    
    let pinBtnHTML = !data.isTemplate ? `<button class="pin-btn" onclick="event.stopPropagation(); togglePinWorld('${safeName}');" style="position: absolute; top: 10px; left: 10px; background: ${pinBg}; color: white; border: 2px solid ${pinBorder}; border-radius: 4px; width: 34px; height: 34px; font-size: 18px; cursor: pointer; display: flex; justify-content: center; align-items: center; z-index: 10; box-shadow: 0 2px 4px rgba(0,0,0,0.5); opacity: ${initialOpacity}; transition: opacity 0.2s, transform 0.1s;" title="${isPinned ? 'Unpin World' : 'Pin World'}" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'">${pinIcon}</button>` : '';
    
    // Borde amarillo si está fijado (El prefijo del título fue eliminado)
    let cardStyle = isPinned ? 'border-color: #f1c40f;' : '';

    // Magia Hover para mostrar el pin transparente al pasar el ratón
    let hoverEvents = !data.isTemplate ? `onmouseenter="let p = this.querySelector('.pin-btn'); if(p) p.style.opacity='1';" onmouseleave="let p = this.querySelector('.pin-btn'); if(p && !${isPinned}) p.style.opacity='0';"` : '';

    return `<div class="template-card" style="position: relative; ${cardStyle}" ${hoverEvents}>${deleteBtnHTML}${historyBtnHTML}<div class="template-thumb" style="${imageStyle} position: relative;" onclick="${data.onClick}">${pinBtnHTML}${fallbackIcon}</div><div class="template-info" onclick="${data.onClick}"><div class="t-name" title="${data.name}">${data.name}</div><div class="t-meta"><b><span data-i18n="side_info_version">Version:</span></b> ${data.version || ""}</div><div class="t-meta"><b><span data-i18n="side_info_author">Author:</span></b> ${data.author || ""}</div>${data.dateStr ? `<div class="t-meta">📆 ${data.dateStr}</div>` : ''}${data.sizeStr ? `<div class="t-meta">📄 ${data.sizeStr}</div>` : ''}</div></div>`;
}

// Cuenta cada cambio de pestaña del menú File. Sirve para que la decisión "¿a qué pestaña abro?" (que tarda un poquito)
// NO pise una pestaña que la persona (o otro botón, como 🌐 Multiplayer) ya eligió mientras tanto.
window.__backstageTabSeq = 0;

// openFileMenu()            -> abre el menú y elige sola la pestaña (Mis Mundos, o Plantillas si no hay mundos guardados).
// openFileMenu('multiplayer') -> abre el menú DIRECTO en esa pestaña, sin mirar la configuración de inicio ni los mundos guardados.
window.openFileMenu = async function(tab) {
    const menu = document.getElementById('backstage-menu');
    if (menu) menu.style.display = 'flex';
    
    const savedPic = localStorage.getItem('mbw_profile_pic');
    const lobbyPfp = document.getElementById('mp-pfp-preview');
    if (lobbyPfp) lobbyPfp.style.backgroundImage = savedPic ? `url('${savedPic}')` : `url('assets/default pfp.png')`;
    
    // Una pestaña pedida a propósito (por ejemplo desde el botón 🌐 Multiplayer): se va directo, sin esperar nada.
    if (typeof tab === 'string' && tab) {
        switchBackstageTab(tab);
        return;
    }
    
    // Apuntamos cuántos cambios de pestaña van hasta ahora: si cambia mientras revisamos, la persona ya eligió y no tocamos nada.
    const seqAtOpen = window.__backstageTabSeq;
    let target = 'my-worlds';
    
    // ✨ Revisamos si tiene mundos guardados antes de decidir a qué pestaña llevarlo.
    // (Solo se CUENTAN: antes se leían enteros, con todos sus respaldos, y a veces tardaba más de un segundo.)
    if (typeof localDB !== 'undefined') {
        try {
            const total = localDB.countWorlds ? await localDB.countWorlds() : (await localDB.getWorlds()).length;
            // Es un usuario nuevo o sin mapas → plantillas. Si ya tiene mapas → "Mis Mundos" como siempre.
            if (total === 0) target = 'templates';
        } catch (error) {
            // Si la base de datos falla, por defecto va a Mis Mundos
        }
    }
    
    // Si mientras tanto la persona (o otro botón) ya cambió de pestaña, respetamos su elección.
    if (window.__backstageTabSeq !== seqAtOpen) return;
    switchBackstageTab(target);
};

window.closeFileMenu = function() {
    const menu = document.getElementById('backstage-menu');
    if (menu) menu.style.display = 'none';
};

window.switchBackstageTab = function(tabName) {
    window.__backstageTabSeq++;   // alguien cambió de pestaña (la persona o un botón): las decisiones automáticas pendientes ya no deben pisarla
    document.querySelectorAll('.backstage-panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.backstage-nav-btn').forEach(b => b.classList.remove('active'));
    const targetPanel = document.getElementById('panel-' + tabName);
    const targetBtn = document.getElementById('nav-btn-' + tabName);
    if (targetPanel) targetPanel.classList.add('active');
    if (targetBtn) targetBtn.classList.add('active');
    
    if (tabName === 'my-worlds') renderFullscreenWorldsList(); 
    else if (tabName === 'multiplayer') {
        const savedPic = localStorage.getItem('mbw_profile_pic');
        const lobbyPfp = document.getElementById('mp-pfp-preview');
        if (lobbyPfp) lobbyPfp.style.backgroundImage = savedPic ? `url('${savedPic}')` : `url('assets/default pfp.png')`;
        
        // ✨ Al cliquear el botón "🌐 Multiplayer" reseteamos a la vista normal de Servidores
        const serversView = document.getElementById('mp-servers-view');
        const fullChatView = document.getElementById('mp-full-chat-view');
        const sidebar = document.getElementById('mp-right-sidebar');
        if (serversView) serversView.style.display = 'flex';
        if (fullChatView) fullChatView.style.display = 'none';
        if (sidebar) sidebar.style.display = 'none';
    }
};

function generateTemplateCards() {
    const grid = document.getElementById('template-grid-container');
    if (!grid) return;
    let cardsHTML = '';
    for (let t of projectTemplates) cardsHTML += createUnifiedWorldCard({ isTemplate: true, name: t.name, author: t.author, version: t.version, image: t.image, onClick: `loadTemplate('${t.filename}')` });
    grid.innerHTML = cardsHTML;
}

window.loadTemplate = function(filename) {
    fetch('dev-maps/' + filename).then(r => r.blob()).then(blob => {
        const file = new File([blob], filename, { type: "application/octet-stream" });
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        const fileInput = document.getElementById('file-input');
        if (fileInput) { fileInput.files = dataTransfer.files; fileInput.dispatchEvent(new Event('change')); }
        closeFileMenu(); 
    });
};

// 🌱 Mundo de bienvenida para quien abre el editor por primera vez (sin nombre de usuario): "Superflat World".
// Si mientras tanto se abre otro mundo (doble clic en un .mbw en la versión de PC, soltar un archivo...), no se pone.
window.openStarterWorld = function () {
    const tpl = projectTemplates.find(t => /superflat/i.test(t.filename)) || projectTemplates[0];
    if (!tpl || typeof fileManager === 'undefined') return;
    const startLoad = fileManager._loadId || 0;
    window.mbwStarterLoading = true;
    fetch('dev-maps/' + encodeURIComponent(tpl.filename)).then(r => r.ok ? r.blob() : null).then(blob => {
        window.mbwStarterLoading = false;
        if (!blob) return;
        if ((fileManager._loadId || 0) !== startLoad) return;   // ya se está abriendo otro mundo
        if (typeof WorldTabsManager !== 'undefined' && !(WorldTabsManager.openWorlds.length === 1 && WorldTabsManager.openWorlds[0].filename === 'world.mbw')) return;
        const file = new File([blob], tpl.filename, { type: 'application/octet-stream' });
        fileManager.file = file;
        window.mbwStarterPending = file;
        readWorldFile(file);
    }).catch(() => { window.mbwStarterLoading = false; });
};

// ✨ NUEVO: Función unificada para formatear el peso de los archivos
window.formatBytes = function(bytes) {
    if (bytes === 0) return '0 KB';
    const k = 1024;
    if (bytes < k * k) {
        return (bytes / k).toFixed(1) + ' KB';
    } else {
        return (bytes / (k * k)).toFixed(2) + ' MB';
    }
};

// Calcula el peso (en bytes) que tendría el archivo .mbw de un mundo guardado.
window.computeWorldFileBytes = function(data) {
    let encodedData = data || "";
    if (typeof mbwAlgorithm !== 'undefined' && data) {
        try {
            const parsedData = JSON.parse(data);
            const stringified = JSON.stringify(parsedData);
            encodedData = mbwAlgorithm.encode(stringified);
        } catch(e) {}
    }
    return new Blob([encodedData]).size;
};

window.__worldsListToken = 0;   // cada vez que se dibuja la lista sube; así un dibujo viejo que termina tarde no pisa al nuevo

// 🗓 "hoy, 4:12 PM", "ayer", "hace 3 días" o la fecha
function mwWhen(t) {
    const d = new Date(Number(t) || 0); if (!t || isNaN(d)) return '';
    const day = (x) => { const c = new Date(x); c.setHours(0, 0, 0, 0); return c.getTime(); };
    const days = Math.round((day(Date.now()) - day(d)) / 86400000);
    const hm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (days <= 0) return tmsg('mw_today', 'today, {t}', { t: hm });
    if (days === 1) return tmsg('mw_yesterday', 'yesterday, {t}', { t: hm });
    if (days < 7) return tmsg('mw_days_ago', '{n} days ago', { n: days });
    return d.toLocaleDateString();
}
// 🌍 una tarjeta de My Worlds: foto, nombre, cuándo y cuánto pesa; 📌 fijar, 🕒 historial y 🗑 borrar al pasar el mouse
function mwCard(w, index, pinned) {
    const card = document.createElement('div');
    card.className = 'mw-card' + (pinned ? ' is-pinned' : '');
    card.tabIndex = 0; card.setAttribute('role', 'button');
    card.dataset.name = String(w.name).toLowerCase();
    const open = () => { loadSavedLocalWorld(w.name); closeFileMenu(); };
    card.onclick = open;
    card.onkeydown = (e) => { if (e.key === 'Enter' && e.target === card) open(); };
    const th = document.createElement('div'); th.className = 'mw-thumb';
    if (w.thumb) { const im = document.createElement('img'); im.src = w.thumb; im.alt = ''; im.loading = 'lazy'; th.appendChild(im); }
    else th.innerHTML = '<span class="mw-noimg" aria-hidden="true">🌍</span>';
    const tool = (cls, icon, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mw-tool ' + cls; b.textContent = icon; b.title = title; b.setAttribute('aria-label', title); b.onclick = (e) => { e.stopPropagation(); fn(); }; return b; };
    th.appendChild(tool('mw-pin' + (pinned ? ' on' : ''), '📌', pinned ? tmsg('mw_unpin', 'Unpin') : tmsg('mw_pin', 'Pin to the top'), () => togglePinWorld(w.name)));
    const right = document.createElement('div'); right.className = 'mw-tools';
    right.appendChild(tool('mw-hist', '🕒', tmsg('mw_history', 'Version history'), () => openBackupsModal(w.name)));
    right.appendChild(tool('mw-del', '🗑', tmsg('mw_delete', 'Delete world'), () => deleteSavedLocalWorld(w.name)));
    th.appendChild(right);
    card.appendChild(th);
    const body = document.createElement('div'); body.className = 'mw-body';
    const nm = document.createElement('div'); nm.className = 'mw-name'; nm.textContent = w.name; nm.title = w.name; body.appendChild(nm);
    const meta = document.createElement('div'); meta.className = 'mw-meta';
    if (pinned) { const pb = document.createElement('span'); pb.className = 'mw-badge'; pb.textContent = tmsg('mw_pinned', 'Pinned'); meta.appendChild(pb); }
    meta.appendChild(document.createTextNode(mwWhen(w.date) + ' · '));
    const sz = document.createElement('span'); sz.id = 'size-calc-' + index;
    if (w.size != null && w.data === undefined) sz.textContent = window.formatBytes ? window.formatBytes(w.size) : (w.size / 1024).toFixed(1) + ' KB';
    else { sz.textContent = '…'; sz.style.opacity = '0.5'; sz.setAttribute('data-pending', '1'); }
    meta.appendChild(sz);
    body.appendChild(meta);
    const fi = w.fileInfo || {};
    if (fi.author || fi.version) { const au = document.createElement('div'); au.className = 'mw-sub'; au.textContent = [fi.author ? tmsg('mw_by', 'by {name}', { name: fi.author }) : '', fi.version ? 'v' + fi.version : ''].filter(Boolean).join(' · '); body.appendChild(au); }
    card.appendChild(body);
    return card;
}
// 🔍 el buscador de My Worlds (solo esconde las tarjetas que no coinciden)
window.mbwFilterWorlds = function (q) {
    const list = document.getElementById('fs-local-worlds-list'); if (!list) return;
    const t = String(q || '').trim().toLowerCase(); let shown = 0;
    list.querySelectorAll('.mw-card:not(.mw-skel)').forEach(c => { const ok = !t || c.dataset.name.includes(t); c.style.display = ok ? '' : 'none'; if (ok) shown++; });
    const nw = list.querySelector('.mw-new'); if (nw) nw.style.display = t ? 'none' : '';
    const none = document.getElementById('mw-none'); if (none) none.style.display = t && !shown ? 'block' : 'none';
};

window.renderFullscreenWorldsList = async function() {
    const listDiv = document.getElementById("fs-local-worlds-list");
    if(!listDiv || typeof localDB === 'undefined') return;
    const myToken = ++window.__worldsListToken;
    
    // 1. TARJETAS FANTASMA mientras se leen los mundos (con la misma forma que las de verdad)
    listDiv.style.cssText = "";
    listDiv.className = "mw-grid";
    let skeletonsHTML = '';
    for (let i = 0; i < 6; i++) skeletonsHTML += '<div class="mw-card mw-skel"><div class="mw-thumb"></div><div class="mw-body"><div class="mw-bar" style="width:70%"></div><div class="mw-bar" style="width:45%"></div></div></div>';
    listDiv.innerHTML = skeletonsHTML;
    
    // 2. Esperamos 50ms para que el navegador pinte los esqueletos y luego cargamos la DB
    setTimeout(async () => {
        try {
            // ⚡ Solo lo que necesita la lista (nombre, fecha, foto, info y peso recordado): sin leer los mundos enteros
            const worlds = localDB.getWorldsLight ? await localDB.getWorldsLight() : await localDB.getWorlds();
            if (myToken !== window.__worldsListToken) return;   // mientras tanto se pidió dibujar la lista otra vez: esta ya no sirve
            
            if(worlds.length === 0) {
                listDiv.style.cssText = "display: flex; flex-direction: column; max-width: 900px;";
                listDiv.className = "";
                listDiv.innerHTML = `<div style="text-align: center; padding: 60px; background: var(--bg-dark); border-radius: 12px; border: 2px dashed var(--border);"><div style="font-size: 60px; opacity: 0.3; margin-bottom: 15px;">📭</div><h3 style="color: var(--text); font-size: 24px; margin: 0 0 10px 0;" data-i18n="fs_no_saved_worlds">No saved worlds yet</h3><button onclick="switchBackstageTab('templates')" style="margin-top: 25px; padding: 10px 30px; background: #4DA6FF; color: #FFF; border: none; font-weight: bold; cursor: pointer; font-size: 16px; border-radius: 4px;" data-i18n="fs_start_template">Start from a Template</button></div>`;
                return;
            }
            
            // ✨ Leemos cuáles mundos están fijados de la memoria local
            const pinnedWorlds = JSON.parse(localStorage.getItem('mbw_pinned_worlds') || "[]");

            // ✨ ORDEN MÁGICO: Primero los Fijados (📌), luego los más recientes
            worlds.sort((a, b) => {
                let aPinned = pinnedWorlds.includes(a.name);
                let bPinned = pinnedWorlds.includes(b.name);
                
                if (aPinned && !bPinned) return -1; // A sube
                if (!aPinned && bPinned) return 1;  // B sube
                return b.date - a.date; // Si empatan (ambos fijados o ninguno), gana el más reciente
            });
            
            // 3. LAS TARJETAS DE VERDAD (hechas con elementos, no con texto: un nombre con comillas o < ya no rompe nada)
            listDiv.textContent = '';
            worlds.forEach((w, index) => {
                listDiv.appendChild(mwCard(w, index, pinnedWorlds.includes(w.name)));
            });
            const nw = document.createElement('button');
            nw.type = 'button'; nw.className = 'mw-new';
            nw.innerHTML = '<b aria-hidden="true">+</b><span></span>';
            nw.querySelector('span').textContent = tmsg('mw_new_world', 'New world');
            nw.onclick = () => switchBackstageTab('templates');
            listDiv.appendChild(nw);
            const none = document.createElement('div'); none.className = 'mw-none'; none.id = 'mw-none';
            none.textContent = tmsg('mw_no_match', 'No world has that name.');
            listDiv.appendChild(none);
            const q = document.getElementById('mw-search');
            if (q && q.value) window.mbwFilterWorlds(q.value);

            // 4. CALCULAR LOS PESOS SIN LAG (solo los que todavía no se conocen; el resultado se recuerda)
            let index = 0;
            async function processNextWorld() {
                if (myToken !== window.__worldsListToken) return;   // la lista se volvió a dibujar: este trabajo ya no hace falta
                if (index >= worlds.length) return; 
                
                const i = index++;
                const w = worlds[i];
                const spanCalc = document.getElementById(`size-calc-${i}`);
                
                if (spanCalc && spanCalc.getAttribute('data-pending') === '1') {
                    let data = w.data;
                    if (data === undefined) {
                        // Ficha ligera: el mundo se lee solo ahora, uno por uno, y el peso queda guardado para la próxima vez
                        try { data = await localDB.loadWorld(w.name); } catch (e) { data = ""; }
                        if (myToken !== window.__worldsListToken) return;
                    }
                    const bytes = window.computeWorldFileBytes(data);
                    
                    spanCalc.textContent = window.formatBytes ? window.formatBytes(bytes) : (bytes / 1024).toFixed(1) + ' KB';
                    spanCalc.style.opacity = "1"; 
                    spanCalc.removeAttribute('data-pending');
                    if (w.data === undefined && localDB.metaSetSize) localDB.metaSetSize(w.name, w.date, bytes);
                }
                
                requestAnimationFrame(processNextWorld);
            }
            requestAnimationFrame(processNextWorld);

        } catch (error) {
            console.error("Error al cargar los mundos:", error);
            listDiv.innerHTML = `<div style="color: #ff6b6b; text-align: center; padding: 20px;">Error loading worlds.</div>`;
        }
    }, 50);
};

window.togglePinWorld = function(worldName) {
    // Leemos la lista de mundos fijados desde la memoria del navegador
    let pinnedWorlds = JSON.parse(localStorage.getItem('mbw_pinned_worlds') || "[]");
    
    if (pinnedWorlds.includes(worldName)) {
        // Si ya estaba fijado, lo quitamos
        pinnedWorlds = pinnedWorlds.filter(name => name !== worldName);
    } else {
        // Si no estaba fijado, lo agregamos a la lista
        pinnedWorlds.push(worldName);
    }
    
    // Guardamos la nueva lista y refrescamos la pantalla
    localStorage.setItem('mbw_pinned_worlds', JSON.stringify(pinnedWorlds));
    if (typeof renderFullscreenWorldsList === 'function') renderFullscreenWorldsList();
};

window.deleteSavedLocalWorld = async function(name) {
    if(confirm(tmsg('msg_confirm_sure', 'Are you sure?'))) { await localDB.deleteWorld(name); renderFullscreenWorldsList(); }
};