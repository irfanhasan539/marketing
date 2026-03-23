/* 
  GEN2K TACTICAL COMMAND SYSTEM [G2K-TCS]
  RENDERER LOGIC v12.1 [INTERACTION_LAYER_STABILIZATION]
  ARCH: ASYNCHRONOUS EVENT-DRIVEN COMMAND CENTER
*/

// --- STATE MANAGEMENT ---
let sessions = [];
let campaigns = [];
let currentCampaignId = null;
let currentVariationsMap = {}; 
let globalVaultKeys = [];
let lastKeysFound = [];
let editingVaultKeyId = null;
let previewDebounceTimer = null;
let variationInputTimer = null;
let statsDebounceTimer = null;

// Modal Navigation State
let currentModalStep = 1;
const TOTAL_MODAL_STEPS = 4;

// --- INITIALIZATION ---
window.onload = async () => {
    console.log('GEN2K_TCS::SYSTEM_BOOT_SEQUENCE_INITIATED');
    
    // Initial Data Sync
    await Promise.all([
        loadSessions(),
        loadCampaigns(),
        loadVault()
    ]);
    
    setupEventListeners();

    // Command Sync Subsystem (Event-Driven - Primary Source of Truth)
    window.electronAPI.onSessionUpdate((updatedSessions) => {
        if (JSON.stringify(sessions) === JSON.stringify(updatedSessions)) return;
        sessions = updatedSessions || [];
        renderSessions();
        updateDeviceSelector();
    });

    window.electronAPI.onCampaignUpdate((updatedCampaigns) => {
        if (JSON.stringify(campaigns) === JSON.stringify(updatedCampaigns)) return;
        campaigns = updatedCampaigns || [];
        renderCampaigns();
        if (currentCampaignId) {
            const active = campaigns.find(c => c.id === currentCampaignId);
            if (active) updateCampaignDetailUI(active);
        }
    });
};

// --- BRIDGE PROTOCOL (ELECTRON INTERFACE) ---
function setupEventListeners() {
    const attach = (id, fn, useHandleAction = false) => {
        const el = document.getElementById(id);
        if (el) {
            el.onclick = async (e) => {
                e.preventDefault();
                if (useHandleAction) {
                    await handleAction(fn, id);
                } else {
                    await fn();
                }
            };
        } else {
            console.warn(`MISSING_UI_ELEMENT: ${id}`);
        }
    };

    /* 
       [UI_AUDIT_LOG :: WINDOW_CONTROLS]
       - minimize-btn                       :: Native window reduction
       - maximize-btn                       :: Native window expansion
       - close-btn                          :: System termination
       - fullscreen-op-btn                  :: Tactical immersion toggle
    */
    attach('minimize-btn', () => window.electronAPI.winMinimize());
    attach('maximize-btn', () => window.electronAPI.winMaximize());
    attach('close-btn', () => window.electronAPI.winClose());
    attach('fullscreen-op-btn', () => window.electronAPI.winToggleFullscreen());

    /* 
       [UI_AUDIT_LOG :: NAVIGATION]
       - nav-item (Tab Selector)            :: Viewport context switching
    */
    document.querySelectorAll('.nav-item').forEach(btn => {
        if (btn.dataset.tab) {
            btn.onclick = (e) => {
                e.preventDefault();
                switchTab(btn.dataset.tab);
            };
        }
    });

    /* 
       [UI_AUDIT_LOG :: OPERATIONS_CENTER]
       - vault-access-btn (Action)          :: Resource management uplink
       - add-device-btn (Action)            :: Node cluster expansion
       - create-campaign-btn (Action)       :: Mission initialization
    */
    attach('vault-access-btn', showVaultManager);
    attach('add-device-btn', addDevice, true);
    attach('create-campaign-btn', showCampaignModal);
    
    // Mission Payload Monitoring
    const msgInput = document.getElementById('campaign-message');
    if (msgInput) {
        msgInput.addEventListener('input', () => {
            if (variationInputTimer) clearTimeout(variationInputTimer);
            variationInputTimer = setTimeout(handleMessageInput, 300);
        });
    }

    /* 
       [UI_AUDIT_LOG :: MISSION_DETAIL]
       - modal-next-btn (Action)            :: Wizard progression
       - modal-prev-btn (Action)            :: Wizard regression
       - back-to-campaigns-btn (Action)     :: Escape detail view
       - start/pause/resume/stop-campaign-ctrl (Actions) :: Mission lifecycle
    */
    attach('modal-next-btn', () => navigateModalStep(1));
    attach('modal-prev-btn', () => navigateModalStep(-1));

    attach('back-to-campaigns-btn', () => {
        currentCampaignId = null;
        switchTab('operations-view');
    });
    
    attach('start-campaign-ctrl', () => executeMissionAction('start', 'start-campaign-ctrl'), true);
    attach('pause-campaign-ctrl', () => executeMissionAction('pause', 'pause-campaign-ctrl'), true);
    attach('resume-campaign-ctrl', () => executeMissionAction('resume', 'resume-campaign-ctrl'), true);
    attach('stop-campaign-ctrl', () => executeMissionAction('stop', 'stop-campaign-ctrl'), true);
    attach('delete-campaign-ctrl', () => executeMissionAction('delete', 'delete-campaign-ctrl'), true);

    /* 
       [UI_AUDIT_LOG :: TELEMETRY_CENTER]
       - log-refresh-btn (Action)           :: Pull latest stream
       - clear-logs-btn (Action)            :: Purge current logs
       - cleanup-logs-btn (Action)          :: Maintenance cleanup
       - export-logs-json (Action)          :: Extract JSON data
       - export-logs-csv (Action)           :: Extract CSV data
    */
    attach('log-refresh-btn', loadSystemLogs, true);
    attach('clear-logs-btn', clearGlobalLogs, true);
    attach('cleanup-logs-btn', cleanupOldLogsUI, true);
    attach('export-logs-json-btn', () => exportLogsUI('json'), true);
    attach('export-logs-csv-btn', () => exportLogsUI('csv'), true);
    attach('log-refresh-btn', loadSystemLogs, true);
    attach('log-force-refresh', loadSystemLogs, true);
    
    attach('copy-terminal-btn', copyTerminalContent);
    attach('close-resource-manager', hideVaultManager);

    // Telemetry Filtering Subsystem
    ['log-level-filter', 'log-component-filter'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.onchange = () => loadSystemLogs();
    });

    const searchInput = document.getElementById('log-search-input');
    if (searchInput) {
        searchInput.oninput = () => {
            if (variationInputTimer) clearTimeout(variationInputTimer);
            variationInputTimer = setTimeout(loadSystemLogs, 400);
        };
    }

    /* 
       [UI_AUDIT_LOG :: TERMINAL_FOOTER]
       - auto-scroll-terminal (Toggle)      :: ✅ WORKING [Fixed buffer sync]
       - copy-terminal-btn (Action)         :: ✅ WORKING [Logic verified]
       - fullscreen-op-btn (Action)         :: ✅ WORKING [Backend connected]
    */
    const termScroll = document.getElementById('auto-scroll-terminal');
    if (termScroll) {
        termScroll.onchange = (e) => {
            if (e.target.checked) {
                const stream = document.getElementById('terminal-stream');
                if (stream) stream.scrollTop = stream.scrollHeight;
            }
        };
    }

    /* 
       [UI_AUDIT_LOG :: RESOURCE_VAULT]
       - v-key-name (Input)                 :: Resource identifier alias
       - v-key-mode (Dropdown)              :: Selection strategy (RANDOM/SEQ)
       - add-variation-btn (Action)         :: Payload entry expansion
       - vault-commit-btn (Action)          :: Persistence of variations
       - vault-purge-btn (Action)           :: Deletion of resource key
       - v-text / v-weight (Inputs)         :: Variation-specific metadata
    */

    /* 
       [UI_AUDIT_LOG :: ASYNC_UPLINK]
       - onEnhancedLogUpdate (Event)        :: Real-time telemetry feed
    */
    window.electronAPI.onEnhancedLogUpdate((logs) => {
        // High-Performance Stream Update
        if (logs.length > 0) {
            appendTerminalStream(logs[0]);
            
            // Statistics are debounced to prevent telemetry saturation
            if (statsDebounceTimer) clearTimeout(statsDebounceTimer);
            statsDebounceTimer = setTimeout(updateLogStats, 500);
            
            // Note: We only re-render the full log list manually or on tab switch
            // to preserve CPU/Main-thread resources
        }
    });
}

// --- ACTION WRAPPER (FOR LOADING STATES) ---
async function handleAction(fn, btnId) {
    const btn = typeof btnId === 'string' ? document.getElementById(btnId) : btnId;
    
    const originalText = btn ? btn.innerHTML : null;
    if (btn) {
        btn.disabled = true;
        btn.classList.add('loading');
        // We don't clear innerHTML anymore to avoid layout shift, 
        // the pseudo-element covers it or the user can see both if styled that way.
        // Actually, user wants it "minimal", so let's use a standard pattern.
    }
    
    try {
        await fn();
    } catch (err) {
        console.error('SYSTEM_ACTION_FAILURE:', err);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.classList.remove('loading');
            if (originalText !== null) btn.innerHTML = originalText;
        }
    }
}

// --- DATA ACCESS LAYER ---
async function loadSessions() {
    const result = await window.electronAPI.listSessions();
    if (result?.success) { 
        sessions = result.data || []; 
        renderSessions(); 
        updateDeviceSelector();
    }
}

async function loadCampaigns() {
    const result = await window.electronAPI.listCampaigns();
    if (result?.success) { 
        campaigns = result.data || []; 
        renderCampaigns(); 
        if (currentCampaignId) {
            const active = campaigns.find(c => c.id === currentCampaignId);
            if (active) updateCampaignDetailUI(active);
        }
    }
}

async function loadVault() {
    const result = await window.electronAPI.listTemplates();
    if (result?.success) globalVaultKeys = result.data || [];
}

// --- UI RENDER ENGINE: SESSIONS ---
function renderSessions() {
    const container = document.getElementById('sessions-container');
    if (!container) return;
    
    container.innerHTML = sessions.length ? '' : `
        <div class="panel" style="grid-column: 1/-1; border-style: dashed; text-align: center; color: var(--text-disabled); padding: var(--s-32);">
            -- AWAITING_NODE_UPLINK --
        </div>
    `;

    sessions.forEach(node => {
        const isActive = node.status === 'ACTIVE';
        const card = document.createElement('div');
        card.className = `card ${isActive ? 'active' : ''}`;
        
        const displayName = node.name || `NODE_0x${node.id.substring(0,8).toUpperCase()}`;
        
        card.innerHTML = `
            <div class="flex justify-between align-center">
                <div class="flex align-center gap-8">
                    <span class="label" style="font-size: 13px; color: var(--text-primary); font-weight: 800;">${displayName}</span>
                    <button class="btn btn-ghost btn-xs rename-node-trigger" style="padding: 0; min-width: auto;">✎</button>
                </div>
                <span class="label status-label" style="color: ${isActive ? 'var(--ui-green)' : 'var(--red-accent)'}">${node.status}</span>
            </div>
            <div style="font-family: var(--f-mono); font-size: 9px; color: var(--text-disabled); margin-top: 4px;">
                UPLINK_ID: ${node.id.substring(0, 16)}...
            </div>
            <div class="flex gap-8 mt-16">
                <button class="btn btn-secondary btn-xs open-chat-trigger" style="flex: 1;">ACCESS</button>
                <button class="btn btn-ghost btn-xs refresh-node-trigger" title="RESYNC_NODE">⟳</button>
                <button class="btn btn-destructive btn-xs delete-node-trigger">✕</button>
            </div>
        `;

        // Direct Attachments for better reliability
        card.querySelector('.rename-node-trigger').onclick = (e) => { e.stopPropagation(); renameNodePrompt(node.id, displayName); };
        card.querySelector('.open-chat-trigger').onclick = (e) => { e.stopPropagation(); window.electronAPI.openChat(node.id); };
        card.querySelector('.refresh-node-trigger').onclick = (e) => { e.stopPropagation(); handleAction(() => window.electronAPI.refreshSession(node.id), e.target); };
        card.querySelector('.delete-node-trigger').onclick = (e) => { e.stopPropagation(); handleAction(() => deleteNode(node.id), e.target); };

        container.appendChild(card);
    });
}

async function renameNodePrompt(id, currentName) {
    console.log(`GEN2K_TCS::INITIATING_RENAME_SEQUENCE [ID: ${id}]`);
    const newName = prompt('Enter tactical node alias:', currentName);
    if (newName !== null && newName.trim() !== '' && newName !== currentName) {
        const result = await window.electronAPI.renameSession(id, newName.trim());
        if (result?.success) {
            console.log('GEN2K_TCS::RENAME_SUCCESSFUL');
            await loadSessions();
        } else {
            console.error('GEN2K_TCS::RENAME_FAILURE', result?.error);
        }
    }
}

// --- UI RENDER ENGINE: CAMPAIGNS ---
function renderCampaigns() {
    const container = document.getElementById('campaigns-container');
    if (!container) return;
    
    container.innerHTML = campaigns.length ? '' : `
        <div class="panel" style="grid-column: 1/-1; border-style: dashed; text-align: center; color: var(--text-disabled); padding: var(--s-32);">
            -- NO_ACTIVE_MISSIONS_DETECTED --
        </div>
    `;

    campaigns.forEach(mission => {
        const isRunning = mission.status === 'RUNNING';
        const card = document.createElement('div');
        card.className = `card ${isRunning ? 'active' : ''}`;
        card.onclick = () => viewCampaignDetail(mission.id);
        
        const completion = mission.stats.total > 0 ? Math.round((mission.stats.sent + mission.stats.failed) / mission.stats.total * 100) : 0;
        
        card.innerHTML = `
            <div class="flex justify-between align-center">
                <span class="panel-title" style="font-size: 13px;">${mission.name}</span>
                <span class="label" style="color: ${isRunning ? 'var(--ui-green)' : 'var(--text-secondary)'}">${mission.status}</span>
            </div>
            <div class="flex justify-between align-center" style="margin-top: 8px;">
                <span class="label">PROGRESS_TELEMETRY</span>
                <span class="label" style="font-family: var(--f-mono);">${completion}%</span>
            </div>
            <div style="background: var(--bg-primary); height: 2px; margin-top: 4px;">
                <div style="width: ${completion}%; height: 100%; background: ${isRunning ? 'var(--red-accent)' : 'var(--text-disabled)'}; transition: width 0.3s ease;"></div>
            </div>
        `;
        container.appendChild(card);
    });
}

// --- TELEMETRY & LOG MAINTENANCE ---
const MAX_LOG_DISPLAY = 500;

function appendTerminalStream(log) {
    const container = document.getElementById('terminal-stream');
    if (!container || !log) return;
    
    container.appendChild(createLogRow(log));
    
    // Prune buffer for performance
    while (container.childNodes.length > MAX_LOG_DISPLAY) {
        container.removeChild(container.firstChild);
    }
    
    if (document.getElementById('auto-scroll-terminal').checked) {
        container.scrollTop = container.scrollHeight;
    }
}

async function updateLogStats() {
    try {
        const stats = await window.electronAPI.getLogStats();
        const totalEl = document.getElementById('log-stat-total');
        const errorRateEl = document.getElementById('log-stat-error-rate');
        const criticalEl = document.getElementById('log-stat-critical');
        const healthEl = document.getElementById('log-stat-health');

        if (totalEl) totalEl.innerText = stats.total.toString().padStart(4, '0');
        if (errorRateEl) errorRateEl.innerText = stats.errorRate.toFixed(1) + '%';
        if (criticalEl) criticalEl.innerText = stats.criticalCount.toString().padStart(2, '0');
        
        if (healthEl) {
            const health = Math.max(0, 100 - (stats.errorRate * 2));
            healthEl.innerText = Math.round(health) + '%';
            healthEl.style.color = health > 80 ? 'var(--ui-green)' : (health > 50 ? 'var(--ui-amber)' : 'var(--red-accent)');
        }
    } catch (err) {
        console.error('GEN2K_TCS::STATS_REFRESH_FAILED');
    }
}

async function clearGlobalLogs() {
    if (confirm('PROTOCOL_VERIFICATION: EXECUTE_GLOBAL_LOG_PURGE?')) {
        await window.electronAPI.clearLogs();
        await loadSystemLogs();
        clearLogStatsUI(); // Ensure UI state syncs with empty backend
        console.log('GEN2K_TCS::LOGS_PURGED');
    }
}

async function cleanupOldLogsUI() {
    if (confirm('PROTOCOL_VERIFICATION: DELETE_LOGS_OLDER_THAN_7_DAYS?')) {
        await window.electronAPI.cleanupOldLogs(7);
        await loadSystemLogs();
        await updateLogStats();
        console.log('GEN2K_TCS::MAINTENANCE_CLEANUP_COMPLETE');
    }
}

async function exportLogsUI(format) {
    try {
        const content = await window.electronAPI.exportLogs(format);
        const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `g2k_telemetry_${Date.now()}.${format === 'json' ? 'json' : 'csv'}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        console.log(`GEN2K_TCS::EXPORT_SUCCESSFUL_AS_${format.toUpperCase()}`);
    } catch (err) {
        console.error('GEN2K_TCS::EXPORT_FAILED', err);
    }
}

async function loadSystemLogs() {
    const filters = {
        level: document.getElementById('log-level-filter')?.value,
        component: document.getElementById('log-component-filter')?.value,
        searchText: document.getElementById('log-search-input')?.value
    };
    const logs = await window.electronAPI.getEnhancedLogs(filters);
    renderSystemLogs(logs);
    updateLogStats();
}

function renderSystemLogs(logs) {
    const container = document.getElementById('system-logs-container');
    if (!container) return;
    
    container.innerHTML = '';
    if (!logs || logs.length === 0) {
        container.innerHTML = '<div class="label" style="opacity: 0.3; padding: 48px; text-align: center;">-- NO_TELEMETRY_FOUND_FOR_CURRENT_THROTTLE --</div>';
        return;
    }

    const displayLogs = logs.slice(-200); // UI Performance Cap
    displayLogs.forEach(log => {
        const div = document.createElement('div');
        div.className = `log-entry level-${log.level.toLowerCase()}`;
        
        const timestamp = new Date(log.timestamp).toLocaleTimeString();
        const repeatCount = log.metadata?.repeatCount || 0;
        
        div.innerHTML = `
            <div class="log-entry-header" onclick="this.nextElementSibling.classList.toggle('hidden')">
                <div class="icon"></div>
                <span class="log-time" style="min-width: 60px;">${timestamp}</span>
                <span class="log-level" style="min-width: 70px;">${log.level}</span>
                <span class="log-msg" style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">[${log.component}] ${log.message}</span>
                ${repeatCount > 1 ? `<span class="repeat-badge">REPEATED ${repeatCount} TIMES</span>` : ''}
                <span style="opacity: 0.3; font-size: 8px;">UPLINK_0x${log.id.substring(0,6)}</span>
            </div>
            <div class="log-entry-content hidden">
                <div style="font-weight: 800; color: var(--red-accent); margin-bottom: 8px;">TRANSMISSION_DETAILS [${log.correlationId}]</div>
                <div class="flex gap-24 mb-12">
                   <div><span class="label">NODE:</span> ${log.deviceId || 'SYSTEM_LOCAL'}</div>
                   <div><span class="label">MISSION:</span> ${log.campaignId || 'STANDBY'}</div>
                </div>
                <div><span class="label">FULL_PAYLOAD_CARGO:</span></div>
                <div class="log-payload">${JSON.stringify(log.metadata, null, 2)}</div>
                ${log.error ? `
                    <div class="mt-16"><span class="label" style="color: var(--ui-error);">EXCEPTION_STACK:</span></div>
                    <div class="log-stack">${log.error.stack}</div>
                ` : ''}
                ${log.stackTrace ? `<div class="log-stack mt-16">${log.stackTrace}</div>` : ''}
            </div>
        `;
        container.appendChild(div);
    });
    
    container.scrollTop = container.scrollHeight;
}


function copyTerminalContent() {
    const text = document.getElementById('terminal-stream').innerText;
    navigator.clipboard.writeText(text).then(() => {
        console.log('GEN2K_TCS::TELEMETRY_LOGS_COPIED');
    });
}

// --- MISSION INITIALIZATION (MODAL) ---
function showCampaignModal() {
    clearFormErrors();
    currentModalStep = 1;
    updateModalView();
    document.getElementById('campaign-modal').classList.add('open');
    updateDeviceSelector();
}

function clearFormErrors() {
    document.querySelectorAll('.input, .textarea, .select').forEach(el => el.classList.remove('error'));
}

function markError(el) {
    if (!el) return;
    el.classList.add('error');
    el.focus();
}

function navigateModalStep(delta) {
    const nextStep = currentModalStep + delta;
    if (nextStep < 1 || nextStep > TOTAL_MODAL_STEPS) return;

    // Validation checks for progression
    if (delta > 0) {
        clearFormErrors();
        if (currentModalStep === 1) {
            const nameEl = document.getElementById('campaign-name');
            const contactsEl = document.getElementById('campaign-contacts');
            const devices = document.querySelectorAll('.device-checkbox:checked').length;
            let valid = true;
            if (!nameEl.value) { markError(nameEl); valid = false; }
            if (!contactsEl.value) { markError(contactsEl); valid = false; }
            if (devices === 0) { alert('NODE_ASSIGNMENT_REQUIRED'); valid = false; }
            if (!valid) return;
        }
        if (currentModalStep === 2) {
            const msgEl = document.getElementById('campaign-message');
            if (!msgEl.value) { markError(msgEl); return; }
        }
        if (currentModalStep === 3) {
            const minEl = document.getElementById('campaign-min-delay');
            const maxEl = document.getElementById('campaign-max-delay');
            const codeEl = document.getElementById('campaign-country-code');
            let valid = true;
            if (isNaN(parseInt(minEl.value)) || parseInt(minEl.value) < 1) { markError(minEl); valid = false; }
            if (isNaN(parseInt(maxEl.value)) || parseInt(maxEl.value) < parseInt(minEl.value)) { markError(maxEl); valid = false; }
            if (!codeEl.value) { markError(codeEl); valid = false; }
            if (!valid) return;
        }
    }

    currentModalStep = nextStep;
    updateModalView();
}

function updateModalView() {
    document.querySelectorAll('.step-content').forEach(el => el.classList.add('hidden'));
    const currentView = document.querySelector(`.step-content[data-step="${currentModalStep}"]`);
    if (currentView) currentView.classList.remove('hidden');

    document.querySelectorAll('.step-dot').forEach(dot => {
        const step = parseInt(dot.dataset.step);
        dot.classList.toggle('active', step === currentModalStep);
        dot.classList.toggle('completed', step < currentModalStep);
    });

    // Auto-focus first input in the new step
    const firstInput = currentView.querySelector('input, textarea');
    if (firstInput) firstInput.focus();

    const prevBtn = document.getElementById('modal-prev-btn');
    const nextBtn = document.getElementById('modal-next-btn');
    const deployBtn = document.getElementById('execute-deployment-btn');

    if (prevBtn) prevBtn.style.visibility = currentModalStep === 1 ? 'hidden' : 'visible';
    const isLast = currentModalStep === TOTAL_MODAL_STEPS;
    if (nextBtn) nextBtn.classList.toggle('hidden', isLast);
    if (deployBtn) deployBtn.classList.toggle('hidden', !isLast);
}

function hideCampaignModal() { 
    document.getElementById('campaign-modal').classList.remove('open');
    document.getElementById('campaign-form').reset();
    currentVariationsMap = {}; 
    lastKeysFound = [];
    document.getElementById('variation-engine-section').classList.add('hidden');
}

// --- VARIATION ENGINE DYNAMICS ---
function handleMessageInput() {
    const text = document.getElementById('campaign-message').value;
    const engineSection = document.getElementById('variation-engine-section');
    
    const foundKeys = [...new Set(text.match(/\{(\w+)\}/g) || [])]
        .map(k => k.replace(/[{}]/g, ''))
        .filter(k => k !== 'name');

    if (foundKeys.length > 0) {
        if (engineSection) engineSection.classList.remove('hidden');
        renderVariationChecklist(foundKeys);
    } else {
        if (engineSection) engineSection.classList.add('hidden');
        lastKeysFound = [];
    }

    if (previewDebounceTimer) clearTimeout(previewDebounceTimer);
    previewDebounceTimer = setTimeout(generateLivePreviews, 400);
}

function renderVariationChecklist(keys) {
    const container = document.getElementById('key-variation-manager');
    if (!container) return;
    
    const keysKey = keys.sort().join(',');
    const lastKeysKey = (lastKeysFound || []).sort().join(',');
    
    if (keysKey === lastKeysKey) return;
    
    container.innerHTML = '';
    keys.forEach(key => {
        const vSet = globalVaultKeys.find(v => v.key === key);
        const card = document.createElement('div');
        card.className = 'card';
        card.style.padding = 'var(--s-12)';
        
        const isMatched = !!vSet;
        if (isMatched) currentVariationsMap[key] = vSet;
        
        card.innerHTML = `
            <div class="flex justify-between align-center">
                <span class="label" style="font-size: 10px; color: ${isMatched ? 'var(--ui-green)' : 'var(--red-accent)'}">
                    ${isMatched ? 'VAULT_SYNCED' : 'MISSING_RESOURCE'}: {${key.toUpperCase()}}
                </span>
                <span class="label" style="opacity: 0.5; font-size: 10px;">${isMatched ? vSet.variations.length + ' VARS' : 'ACTION REQUIRED'}</span>
            </div>
        `;
        container.appendChild(card);
    });
    
    lastKeysFound = [...keys];
}

function generateLivePreviews() {
    const templateInput = document.getElementById('campaign-message');
    if (!templateInput) return;
    const template = templateInput.value;
    const container = document.getElementById('live-preview-container');
    if (!container) return;
    
    container.innerHTML = '';
    
    for (let i = 0; i < 3; i++) {
        let msg = template.split('{{name}}').join('(TARGET_NAME)');
        
        lastKeysFound.forEach(key => {
            const vSet = globalVaultKeys.find(v => v.key === key);
            let selected = `[UNDEFINED:${key}]`;
            
            if (vSet && vSet.variations.length > 0) {
                const idx = Math.floor(Math.random() * vSet.variations.length);
                selected = vSet.variations[idx].text;
            }
            msg = msg.split(`{${key}}`).join(selected);
        });
        
        const line = document.createElement('div');
        line.className = 'log-line';
        line.style.fontSize = '12px';
        line.style.borderBottom = '1px solid var(--bg-tertiary)';
        line.innerHTML = `<span class="log-time" style="min-width: 40px;">#0${i+1}</span><span class="log-msg">${msg}</span>`;
        container.appendChild(line);
    }
}

// --- MISSION CONTROL HUB (DETAIL VIEW) ---
function viewCampaignDetail(id) {
    currentCampaignId = id;
    switchTab('campaign-detail-view');
    const mission = campaigns.find(c => c.id === id);
    if (mission) updateCampaignDetailUI(mission);
}

function updateCampaignDetailUI(mission) {
    const pct = mission.stats.total > 0 ? Math.round((mission.stats.sent + mission.stats.failed) / mission.stats.total * 100) : 0;
    
    document.getElementById('detail-campaign-name').textContent = mission.name;
    document.getElementById('stat-total').textContent = String(mission.stats.total).padStart(2, '0');
    document.getElementById('stat-sent').textContent = String(mission.stats.sent).padStart(2, '0');
    document.getElementById('stat-failed').textContent = String(mission.stats.failed).padStart(2, '0');
    document.getElementById('stat-pending').textContent = String(mission.stats.total - (mission.stats.sent + mission.stats.failed)).padStart(2, '0');
    
    document.getElementById('progress-percent').textContent = `${pct}%`;
    document.getElementById('progress-fill').style.width = `${pct}%`;

    const s = mission.status;
    document.getElementById('start-campaign-ctrl').classList.toggle('hidden', s !== 'DRAFT' && s !== 'STOPPED');
    document.getElementById('pause-campaign-ctrl').classList.toggle('hidden', s !== 'RUNNING');
    document.getElementById('resume-campaign-ctrl').classList.toggle('hidden', s !== 'PAUSED');
    document.getElementById('stop-campaign-ctrl').classList.toggle('hidden', s !== 'RUNNING' && s !== 'PAUSED');

    const logCont = document.getElementById('log-content');
    if (logCont) {
        logCont.innerHTML = '<div class="label" style="opacity: 0.3; padding: 12px; text-align: center;">-- RECOVERING_ACTIVITY_STREAM --</div>';
        
        // Connect Backend Logic: Targeted Telemetry Retrieval
        window.electronAPI.getEnhancedLogs({ campaignId: mission.id }).then(logs => {
            logCont.innerHTML = '';
            if (!logs || logs.length === 0) {
                logCont.innerHTML = '<div class="label" style="opacity: 0.3; padding: 12px; text-align: center;">-- NO_ACTIVITY_DETECTED --</div>';
                return;
            }
            const recentLogs = logs.slice(-30).reverse();
            recentLogs.forEach(entry => {
                const row = document.createElement('div');
                row.className = 'log-line';
                row.innerHTML = `
                    <span class="log-time">${new Date(entry.timestamp).toLocaleTimeString()}</span>
                    <span class="log-msg" style="color: ${entry.level === 'ERROR' ? 'var(--red-accent)' : 'var(--text-secondary)'}">${entry.message}</span>
                `;
                logCont.appendChild(row);
            });
        });
    }
}

async function executeMissionAction(action, btnId) {
    if (action === 'delete') {
        if (!confirm('CAUTION: Execute hard purge of mission data?')) return;
        await window.electronAPI.deleteCampaign(currentCampaignId);
        currentCampaignId = null;
        switchTab('operations-view');
        return;
    }
    
    if (action === 'start') await window.electronAPI.startCampaign(currentCampaignId);
    else if (action === 'pause') await window.electronAPI.pauseCampaign(currentCampaignId);
    else if (action === 'resume') await window.electronAPI.resumeCampaign(currentCampaignId);
    else if (action === 'stop') await window.electronAPI.stopCampaign(currentCampaignId);
    await loadCampaigns();
}

// --- NAVIGATION UTILS ---
function switchTab(tabId) {
    document.querySelectorAll('.view-content').forEach(p => p.classList.add('hidden'));
    const target = document.getElementById(tabId);
    if (target) {
        target.classList.remove('hidden');
        // Initial data sync for specific views
        if (tabId === 'telemetry-view') loadSystemLogs();
    }
    
    document.querySelectorAll('.nav-item').forEach(n => {
        const isActive = n.dataset.tab === tabId || (tabId === 'campaign-detail-view' && n.dataset.tab === 'operations-view');
        n.classList.toggle('active', isActive);
    });
}

function insertNewKey() {
    const t = document.getElementById('campaign-message');
    if (!t) return;
    const start = t.selectionStart, end = t.selectionEnd;
    const val = t.value;
    t.value = val.substring(0, start) + '{key}' + val.substring(end);
    t.focus();
    t.setSelectionRange(start + 1, start + 4);
    handleMessageInput();
}

async function handleCampaignSubmit(e) {
    e.preventDefault();
    const deviceIds = Array.from(document.querySelectorAll('.device-checkbox:checked')).map(cb => cb.value);
    
    await handleAction(async () => {
        const data = {
            name: document.getElementById('campaign-name').value,
            message: document.getElementById('campaign-message').value,
            contacts: document.getElementById('campaign-contacts').value.split('\n').map(c => c.trim()).filter(c => c),
            countryCode: document.getElementById('campaign-country-code').value,
            minDelay: parseInt(document.getElementById('campaign-min-delay').value),
            maxDelay: parseInt(document.getElementById('campaign-max-delay').value),
            selectedDevices: deviceIds
        };
        
        console.log('GEN2K_TCS::INITIATING_DEPLOYMENT', data.name);
        const res = await window.electronAPI.createCampaign(data);
        if (res?.success) { 
            // Audit Log: Sync Variation Usage with Resource Vault
            const usedKeys = lastKeysFound || [];
            for (const key of usedKeys) {
                const vaultItem = globalVaultKeys.find(v => v.key === key);
                if (vaultItem) await window.electronAPI.markTemplateUsed(vaultItem.id);
            }
            
            hideCampaignModal(); 
            await loadCampaigns(); 
            switchTab('operations-view'); 
        } else {
            console.error('GEN2K_TCS::DEPLOYMENT_ABORTED', res.error);
            alert('DEPLOYMENT_ERROR: ' + res.error);
        }
    }, 'execute-deployment-btn');
}

// --- RESOURCE VAULT LOGIC ---
function showVaultManager() {
    document.getElementById('resource-manager-modal').classList.add('open');
    loadVault().then(renderVaultList);
}

function hideVaultManager() {
    document.getElementById('resource-manager-modal').classList.remove('open');
    editingVaultKeyId = null;
}

function renderVaultList() {
    const container = document.getElementById('vault-keys-container');
    if (!container) return;
    container.innerHTML = '';
    if (globalVaultKeys.length === 0) {
        container.innerHTML = '<div class="label" style="opacity: 0.3; padding: 24px; text-align: center;">-- NO_RESOURCES_FOUND --</div>';
        return;
    }
    globalVaultKeys.forEach(vKey => {
        const isActive = editingVaultKeyId === vKey.id;
        const card = document.createElement('div');
        card.className = `card ${isActive ? 'active' : ''}`;
        card.style.padding = 'var(--s-16)';
        card.onclick = () => editVaultKey(vKey.id);
        card.innerHTML = `
            <div class="flex justify-between align-center">
                <span class="label" style="color: var(--text-primary);">{${vKey.key}}</span>
                <span class="label" style="opacity: 0.5;">${vKey.variations.length} VARS</span>
            </div>
        `;
        container.appendChild(card);
    });
}

async function editVaultKey(id) {
    editingVaultKeyId = id;
    renderVaultList();
    const vKey = globalVaultKeys.find(v => v.id === id);
    const editor = document.getElementById('vault-key-editor');
    if (!editor) return;
    editor.classList.remove('hidden');
    
    editor.innerHTML = `
        <div class="panel-header" style="margin-bottom: var(--s-24);">
            <h2 class="panel-title">{${vKey.key}}</h2>
            <div class="flex gap-8">
                <button class="btn btn-primary btn-xs" id="vault-commit-btn">COMMIT</button>
                <button class="btn btn-destructive btn-xs" id="vault-purge-btn">PURGE</button>
            </div>
        </div>
        <div class="field">
            <label class="label">RESOURCE_ALIAS</label>
            <input type="text" id="v-key-name" class="input" value="${vKey.key}">
        </div>
        <div class="field">
            <label class="label">STRATEGY</label>
            <select id="v-key-mode" class="select">
                <option value="random" ${vKey.selectionMode === 'random' ? 'selected' : ''}>RANDOM</option>
                <option value="sequential" ${vKey.selectionMode === 'sequential' ? 'selected' : ''}>SEQUENTIAL</option>
                <option value="fixed" ${vKey.selectionMode === 'fixed' ? 'selected' : ''}>FIXED</option>
            </select>
        </div>
        <div class="flex justify-between align-center mb-8">
            <label class="label">PAYLOAD_ENTRIES</label>
            <button class="btn btn-ghost btn-xs" id="add-variation-btn">+ ADD</button>
        </div>
        <div id="v-items-list" class="flex flex-direction-column gap-8 mb-16" style="max-height: 240px; overflow-y: auto;"></div>
    `;
    
    // Modern listener attachment
    document.getElementById('vault-commit-btn').onclick = () => handleAction(saveVaultKey, 'vault-commit-btn');
    document.getElementById('vault-purge-btn').onclick = () => deleteVaultKey(id);
    document.getElementById('add-variation-btn').onclick = () => addVariationRow();

    vKey.variations.forEach(v => addVariationRow(v));
}

function addVariationRow(data = {}) {
    const container = document.getElementById('v-items-list');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'flex gap-8';
    div.innerHTML = `
        <input type="text" class="input v-text" value="${data.text || ''}" style="flex: 1; height: 32px; font-size: 11px;">
        <input type="number" class="input v-weight" value="${data.weight || 1}" style="width: 50px; height: 32px; text-align: center;">
        <button class="btn btn-ghost btn-xs remove-var-btn">✕</button>
    `;
    div.querySelector('.remove-var-btn').onclick = () => div.remove();
    container.appendChild(div);
}

async function saveVaultKey() {
    const key = document.getElementById('v-key-name').value;
    const mode = document.getElementById('v-key-mode').value;
    const variants = [];
    document.querySelectorAll('#v-items-list > div').forEach(row => {
        const text = row.querySelector('.v-text').value;
        if (text) variants.push({ id: Math.random().toString(36).substr(2, 9), text, weight: parseInt(row.querySelector('.v-weight').value || 1), enabled: true });
    });
    const result = await window.electronAPI.saveTemplate({ id: editingVaultKeyId, key, variations: variants, selectionMode: mode });
    if (result?.success) { 
        await loadVault(); 
        renderVaultList(); 
        await editVaultKey(result.data.id); 
    }
}

async function createNewVaultKey() {
    const result = await window.electronAPI.saveTemplate({ key: 'new_key', variations: [{ text: 'Payload', weight: 1, enabled: true }], selectionMode: 'random' });
    if (result?.success) { 
        await loadVault(); 
        renderVaultList(); 
        await editVaultKey(result.data.id); 
    }
}

async function deleteVaultKey(id) {
    if (confirm('Execute Resource Purge?')) { 
        await window.electronAPI.deleteTemplate(id); 
        await loadVault(); 
        renderVaultList(); 
        const editor = document.getElementById('vault-key-editor');
        if (editor) editor.classList.add('hidden'); 
    }
}

// --- SYSTEM UTILS ---
async function clearLogStatsUI() {
    document.getElementById('log-stat-total').innerText = '0000';
    document.getElementById('log-stat-error-rate').innerText = '0.0%';
    document.getElementById('log-stat-critical').innerText = '00';
    document.getElementById('log-stat-health').innerText = '100%';
}

function updateDeviceSelector() {
    const c = document.getElementById('device-selector');
    if (!c) return;
    c.innerHTML = sessions.length ? '' : `<div class="label" style="opacity: 0.3; text-align: center; padding: 12px;">-- NO_NODES_FOUND --</div>`;
    sessions.forEach(s => {
        const div = document.createElement('div');
        div.style.marginBottom = '8px';
        const displayName = s.name || `NODE_0x${s.id.substring(0,8)}`;
        div.innerHTML = `
            <label class="flex align-center gap-8" style="cursor: pointer; opacity: ${s.status === 'ACTIVE' ? 1 : 0.5}">
                <input type="checkbox" class="device-checkbox" value="${s.id}" ${s.status === 'ACTIVE' ? 'checked' : ''}>
                <span class="label" style="color: var(--text-primary); font-weight: 700;">${displayName}</span>
                <span class="label" style="font-size: 9px; opacity: 0.5;">[${s.status}]</span>
            </label>
        `;
        c.appendChild(div);
    });
}

async function deleteNode(id) { 
    if (confirm('Execute Node Purge?')) { 
        await window.electronAPI.deleteSession(id); 
        // Logic sync: Rely on onSessionUpdate event for UI refresh
    } 
}

async function addDevice() { 
    await handleAction(async () => {
        await window.electronAPI.addSession(); 
        // Logic sync: Rely on onSessionUpdate event for UI refresh
    }, 'add-device-btn');
}

// EXPOSE TO GLOBAL FOR ONCLICK
window.createNewVaultKey = createNewVaultKey;
window.deleteVaultKey = deleteVaultKey;
window.handleCampaignSubmit = handleCampaignSubmit;
window.insertNewKey = insertNewKey;
window.hideVaultManager = hideVaultManager;
window.addVariationRow = addVariationRow;
window.hideCampaignModal = hideCampaignModal;
window.renameNodePrompt = renameNodePrompt;
