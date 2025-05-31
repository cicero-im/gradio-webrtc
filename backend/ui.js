// ui.js - Form UI Management and SSE handling for Esperança@jus.br | CNJ
console.log("[UI] Loading Form UI Management module");

// Form state management
let activeFormData = {};
let formUpdateQueue = [];
let isProcessingUpdates = false;
let formStateVersion = 0;
let eventSource = null;

// DOM elements
const formFieldsContainer = document.getElementById('form-fields-container');
const exportPdfButton = document.getElementById('exportPdfButton');
const totalFieldsEl = document.getElementById('totalFields');
const filledFieldsEl = document.getElementById('filledFields');
const emptyFieldsEl = document.getElementById('emptyFields');

// Initialize UI when DOM is ready
document.addEventListener('DOMContentLoaded', function() {
    console.log("[UI] DOM loaded, initializing form UI");
    initializeFormUI();
    // Don't setup SSE connection on load - wait for WebRTC
    // setupSSEConnection();
    loadSavedFormState();
});

/**
 * Initialize form UI components
 */
function initializeFormUI() {
    // Setup export button
    if (exportPdfButton) {
        exportPdfButton.addEventListener('click', exportFormToPdf);
    }
    
    // Load initial form data
    fetchAndRenderForm();
    
    console.log("[UI] Form UI initialized");
}

/**
 * Setup Server-Sent Events connection for real-time updates
 */
function setupSSEConnection() {
    console.log("[SSE] setupSSEConnection called, stack trace:");
    console.trace();
    
    try {
        // Close existing connection if any
        if (eventSource) {
            eventSource.close();
        }
        
        console.log("[SSE] Connecting to event stream...");
        // Don't connect to outputs stream yet - wait for WebRTC connection
        // For now, just send initial form data message
        if (!window.webrtc_id) {
            console.log("[SSE] No WebRTC ID yet, skipping SSE connection");
            // Send form loaded event manually
            handleSSEMessage({
                type: 'form_loaded',
                payload: activeFormData
            });
            return;
        }
        const webrtc_id = window.webrtc_id;
        eventSource = new EventSource(`/outputs?webrtc_id=${webrtc_id}`);
        
        eventSource.onopen = function(event) {
            console.log("[SSE] Connection opened");
        };
        
        eventSource.addEventListener('message', function(event) {
            try {
                const data = JSON.parse(event.data);
                handleSSEMessage(data);
            } catch (e) {
                console.error("[SSE] Error parsing message:", e, event.data);
            }
        });
        
        eventSource.onerror = function(event) {
            console.error("[SSE] Connection error:", event);
            // Only attempt to reconnect if we have a webrtc_id
            if (window.webrtc_id) {
                setTimeout(() => {
                    console.log("[SSE] Attempting to reconnect...");
                    setupSSEConnection();
                }, 5000);
            } else {
                console.log("[SSE] No WebRTC connection, not reconnecting");
                eventSource.close();
                eventSource = null;
            }
        };
        
    } catch (error) {
        console.error("[SSE] Error setting up connection:", error);
    }
}

/**
 * Handle incoming SSE messages
 */
function handleSSEMessage(data) {
    console.log("[SSE] Received message:", data.type);
    
    switch (data.type) {
        case 'form_loaded':
            if (data.payload) {
                console.log("[SSE] Form structure loaded");
                renderForm(data.payload);
            }
            if (data.stats) {
                updateFormStats(data.stats);
            }
            break;
            
        case 'tool_call':
            if (data.name === 'update_form_field' && data.args) {
                console.log("[SSE] Form field update:", data.args.field_key, "=", data.args.new_value);
                queueFormUpdate(() => updateSingleField(data.args), `field_${data.args.field_key}`);
            }
            break;
            
        case 'form_stats_update':
            if (data.stats) {
                updateFormStats(data.stats);
            }
            break;
            
        case 'user_message':
            addChatMessage('user', data.content);
            break;
            
        case 'assistant_message':
            addChatMessage('assistant', data.content);
            break;
            
        case 'validation_error':
            showValidationError(data.field, data.error);
            break;
            
        case 'keepalive':
            // Just to keep connection alive
            break;
            
        default:
            console.log("[SSE] Unknown message type:", data.type);
    }
}

/**
 * Update a single form field with animation and validation
 */
function updateSingleField({field_key, new_value}) {
    const startTime = performance.now();
    
    try {
        const valueEl = document.getElementById(`value-${field_key}`);
        if (!valueEl) {
            console.error(`[FORM] Element not found for field: ${field_key}`);
            return false;
        }
        
        const card = valueEl.closest('.form-card');
        if (!card) {
            console.error(`[FORM] Card not found for field: ${field_key}`);
            return false;
        }
        
        // Store previous value for rollback if needed
        const previousValue = valueEl.textContent;
        
        // Add updating animation
        card.classList.add('updating');
        
        // Update the display value
        const displayValue = new_value || "(vazio)";
        valueEl.textContent = displayValue;
        
        // Update visual state
        const isEmpty = !new_value || String(new_value).trim() === "" || String(new_value).trim() === "(vazio)";
        card.classList.toggle('empty', isEmpty);
        card.classList.toggle('filled', !isEmpty);
        
        // Update local state
        if (activeFormData[field_key]) {
            activeFormData[field_key].value = new_value;
            formStateVersion++;
            
            // Save state
            saveFormState();
            
            // Show success animation
            setTimeout(() => {
                card.classList.remove('updating');
                card.classList.add('updated');
                setTimeout(() => card.classList.remove('updated'), 1000);
            }, 200);
            
            console.log(`[FORM] Field ${field_key} updated in ${(performance.now() - startTime).toFixed(2)}ms`);
            return true;
        } else {
            console.error(`[FORM] Field ${field_key} not found in activeFormData`);
            // Rollback
            valueEl.textContent = previousValue;
            card.classList.remove('updating');
            return false;
        }
        
    } catch (error) {
        console.error(`[FORM] Error updating field ${field_key}:`, error);
        
        // Show error state
        const card = document.querySelector(`[data-key="${field_key}"]`);
        if (card) {
            card.classList.remove('updating');
            card.classList.add('update-error');
            setTimeout(() => card.classList.remove('update-error'), 2000);
        }
        return false;
    }
}

/**
 * Render the complete form structure
 */
function renderForm(formData) {
    if (!formFieldsContainer) {
        console.error("[FORM] Form container not found");
        return;
    }
    
    // Show loading state
    formFieldsContainer.classList.add('loading');
    
    try {
        activeFormData = {...formData};
        formFieldsContainer.innerHTML = "";
        
        if (Object.keys(formData).length === 0) {
            formFieldsContainer.innerHTML = 
                '<p style="color: var(--secondary-text); opacity: 0.8; text-align: center;">Nenhum campo de formulário carregado.</p>';
            if (exportPdfButton) exportPdfButton.style.display = "none";
            updateFormStats({total: 0, filled: 0, empty: 0, completion_percentage: 0});
            return;
        }
        
        // Create document fragment for efficient DOM manipulation
        const fragment = document.createDocumentFragment();
        
        Object.keys(formData).forEach((key, index) => {
            const item = formData[key];
            const card = createFormCard(key, item, index);
            fragment.appendChild(card);
        });
        
        formFieldsContainer.appendChild(fragment);
        
        // Update stats and show export button
        updateFormStats();
        if (exportPdfButton) exportPdfButton.style.display = "block";
        
        formStateVersion++;
        saveFormState();
        
        console.log(`[FORM] Rendered ${Object.keys(formData).length} form fields`);
        
    } catch (error) {
        console.error("[FORM] Error rendering form:", error);
        formFieldsContainer.innerHTML = 
            '<p style="color: var(--jus-error);">Erro ao renderizar formulário.</p>';
    } finally {
        formFieldsContainer.classList.remove('loading');
    }
}

/**
 * Create a form card element
 */
function createFormCard(key, item, index) {
    const card = document.createElement('div');
    card.className = 'form-card';
    card.setAttribute('data-key', key);
    card.addEventListener('click', () => handleFormCardClick(key));
    
    const isEmpty = !item.value || String(item.value).trim() === "" || String(item.value).trim() === "(vazio)";
    card.classList.toggle('empty', isEmpty);
    card.classList.toggle('filled', !isEmpty);
    
    card.innerHTML = `
        <h4>${item.descricao || "Sem descrição"}</h4>
        <div class="value-container">
            <span class="value-label">Valor:</span>
            <span class="value-text" id="value-${key}">${item.value || "(vazio)"}</span>
        </div>
        ${item.text_precedente ? `<div class="precedent">${item.text_precedente}</div>` : ""}
    `;
    
    // Add staggered animation
    card.style.animationDelay = `${index * 50}ms`;
    card.classList.add('card-enter');
    
    return card;
}

/**
 * Handle form card click for manual corrections
 */
function handleFormCardClick(key) {
    // Remove previous selections
    document.querySelectorAll('.form-card').forEach(card => 
        card.classList.remove('selected'));
    
    // Select clicked card
    const clickedCard = document.querySelector(`[data-key="${key}"]`);
    if (clickedCard) {
        clickedCard.classList.add('selected');
    }
    
    // Show field info (you could expand this to show edit modal, etc.)
    const field = activeFormData[key];
    if (field) {
        console.log(`[FORM] Selected field: ${field.descricao}`);
        // You could show a tooltip or modal here for manual editing
    }
}

/**
 * Update form completion statistics
 */
function updateFormStats(stats = null) {
    if (!stats) {
        // Calculate stats from current form data
        const total = Object.keys(activeFormData).length;
        const filled = Object.values(activeFormData).filter(
            item => item.value && String(item.value).trim() !== "" && String(item.value).trim() !== "(vazio)"
        ).length;
        stats = {
            total: total,
            filled: filled,
            empty: total - filled,
            completion_percentage: total > 0 ? Math.round((filled / total) * 100) : 0
        };
    }
    
    // Update DOM elements
    if (totalFieldsEl) totalFieldsEl.textContent = stats.total;
    if (filledFieldsEl) filledFieldsEl.textContent = stats.filled;
    if (emptyFieldsEl) emptyFieldsEl.textContent = stats.empty;
    
    // Update completion percentage if element exists
    const completionEl = document.getElementById('completionPercentage');
    if (completionEl) {
        completionEl.textContent = `${stats.completion_percentage}%`;
        completionEl.className = `completion-badge ${
            stats.completion_percentage === 100 ? 'complete' : 
            stats.completion_percentage > 70 ? 'high' : 
            stats.completion_percentage > 30 ? 'medium' : 'low'
        }`;
    }
    
    console.log(`[FORM] Stats updated: ${stats.filled}/${stats.total} (${stats.completion_percentage}%)`);
}

/**
 * Add message to chat (if chat container exists)
 */
function addChatMessage(role, text) {
    const chatContainer = document.getElementById('chat-container');
    if (!chatContainer || !text) return;
    
    const messageEl = document.createElement('div');
    messageEl.className = `message ${role}-message`;
    messageEl.dataset.role = role === 'user' ? 'Você' : 'Assistente';
    messageEl.textContent = text;
    
    chatContainer.appendChild(messageEl);
    messageEl.scrollIntoView({ behavior: 'smooth' });
    
    // Hide welcome state if it exists
    const welcomeState = document.getElementById('welcome-state');
    if (welcomeState) {
        welcomeState.style.display = 'none';
    }
}

/**
 * Show validation error for a field
 */
function showValidationError(fieldKey, errorMessage) {
    const card = document.querySelector(`[data-key="${fieldKey}"]`);
    if (card) {
        card.classList.add('validation-error');
        
        // Show error message (you could create a tooltip or modal)
        console.error(`[VALIDATION] ${fieldKey}: ${errorMessage}`);
        
        // Remove error state after 3 seconds
        setTimeout(() => {
            card.classList.remove('validation-error');
        }, 3000);
    }
}

/**
 * Queue form updates to prevent race conditions
 */
function queueFormUpdate(updateFunction, updateId) {
    const update = {
        id: updateId,
        function: updateFunction,
        timestamp: Date.now(),
        retries: 0
    };
    
    formUpdateQueue.push(update);
    
    if (!isProcessingUpdates) {
        processFormUpdateQueue();
    }
}

/**
 * Process queued form updates
 */
async function processFormUpdateQueue() {
    if (isProcessingUpdates || formUpdateQueue.length === 0) return;
    
    isProcessingUpdates = true;
    
    while (formUpdateQueue.length > 0) {
        const update = formUpdateQueue.shift();
        
        try {
            const success = await update.function();
            
            if (!success && update.retries < 3) {
                // Retry failed updates
                update.retries++;
                formUpdateQueue.unshift(update);
                await new Promise(resolve => setTimeout(resolve, 100 * update.retries));
            } else if (!success) {
                console.error(`[FORM] Failed to process update ${update.id} after 3 retries`);
            }
        } catch (error) {
            console.error(`[FORM] Error processing update ${update.id}:`, error);
        }
        
        // Small delay to prevent blocking
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    
    isProcessingUpdates = false;
}

/**
 * Fetch form data from server
 */
async function fetchAndRenderForm() {
    try {
        const response = await fetch('/get_form_data');
        if (response.ok) {
            const data = await response.json();
            renderForm(data.form_data || data);
            if (data.stats) {
                updateFormStats(data.stats);
            }
            console.log("[FORM] Form data fetched and rendered successfully");
        } else {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
    } catch (error) {
        console.error("[FORM] Error fetching form data:", error);
        if (formFieldsContainer) {
            formFieldsContainer.innerHTML = 
                `<p style="color: var(--jus-error);">Erro ao carregar dados do formulário: ${error.message}</p>`;
        }
    }
}

/**
 * Export form data as PDF
 */
async function exportFormToPdf() {
    if (Object.keys(activeFormData).length === 0) {
        alert("Nenhum dado de formulário para exportar.");
        return;
    }
    
    try {
        console.log("[EXPORT] Starting PDF export...");
        
        const response = await fetch('/export_pdf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(activeFormData)
        });
        
        if (response.ok) {
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = 'formulario_aposentadoria.pdf';
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            a.remove();
            
            console.log("[EXPORT] PDF exported successfully");
            
            // Show success message
            showToast("PDF exportado com sucesso!", "success");
        } else {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
    } catch (error) {
        console.error("[EXPORT] Error exporting PDF:", error);
        showToast(`Erro ao exportar PDF: ${error.message}`, "error");
    }
}

/**
 * Save form state to localStorage
 */
function saveFormState() {
    try {
        const formState = {
            data: activeFormData,
            version: formStateVersion,
            timestamp: Date.now()
        };
        localStorage.setItem('jusbrFormState', JSON.stringify(formState));
    } catch (e) {
        console.error("[STORAGE] Error saving form state:", e);
    }
}

/**
 * Load saved form state from localStorage
 */
function loadSavedFormState() {
    try {
        const savedState = localStorage.getItem('jusbrFormState');
        if (savedState) {
            const state = JSON.parse(savedState);
            // Only restore if saved within last hour
            if (Date.now() - state.timestamp < 3600000) {
                activeFormData = state.data;
                formStateVersion = state.version;
                console.log("[STORAGE] Restored form state from localStorage");
                return true;
            }
        }
    } catch (e) {
        console.error("[STORAGE] Error loading form state:", e);
    }
    return false;
}

/**
 * Show toast notification
 */
function showToast(message, type = 'info') {
    // Create toast element
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    
    // Style the toast
    Object.assign(toast.style, {
        position: 'fixed',
        top: '20px',
        right: '20px',
        background: type === 'success' ? '#4CAF50' : type === 'error' ? '#f44336' : '#2196F3',
        color: 'white',
        padding: '12px 20px',
        borderRadius: '4px',
        zIndex: '10000',
        opacity: '0',
        transition: 'opacity 0.3s ease'
    });
    
    document.body.appendChild(toast);
    
    // Animate in
    requestAnimationFrame(() => {
        toast.style.opacity = '1';
    });
    
    // Remove after 3 seconds
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 300);
    }, 3000);
}

// Auto-save form state periodically
setInterval(saveFormState, 30000); // Every 30 seconds

// Listen for WebRTC connection to setup SSE
window.addEventListener('webrtc_connected', function(event) {
    console.log("[UI] WebRTC connected, setting up SSE with ID:", event.detail);
    window.webrtc_id = event.detail;
    setupSSEConnection();
});

console.log("[UI] Form UI module loaded successfully");