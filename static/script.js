// Global variables
let peerConnection;
let webrtc_id;
let isMuted = false;
let isConnecting = false;
let audioLevel = 0;
let animationFrame;
let audioContext;
let analyser;
let audioSource;

// DOM elements
const audioOutput = document.getElementById("audio-output");
const startButton = document.getElementById("connectButton");

// SVG Icons
const micIconSVG = `
    <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
        <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
        <line x1="12" y1="19" x2="12" y2="23"></line>
        <line x1="8" y1="23" x2="16" y2="23"></line>
    </svg>`;

const micMutedIconSVG = `
    <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
        <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
        <line x1="12" y1="19" x2="12" y2="23"></line>
        <line x1="8" y1="23" x2="16" y2="23"></line>
        <line x1="1" y1="1" x2="23" y2="23"></line>
    </svg>`;

// Utility functions
function showError(message) {
  console.error("Error:", message);

  const toast = document.getElementById("error-toast");
  if (!toast) {
    // Create toast if it doesn't exist
    const newToast = document.createElement("div");
    newToast.id = "error-toast";
    newToast.className = "toast";
    newToast.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #f44336;
            color: white;
            padding: 16px;
            border-radius: 4px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            z-index: 1000;
            max-width: 300px;
            font-size: 14px;
            transition: opacity 0.3s ease;
            display: none;
        `;
    document.body.appendChild(newToast);

    newToast.textContent = message;
    newToast.style.display = "block";

    setTimeout(() => {
      newToast.style.display = "none";
    }, 5000);
    return;
  }

  toast.textContent = message;
  toast.style.display = "block";

  setTimeout(() => {
    toast.style.display = "none";
  }, 5000);
}

function addMessage(role, content) {
  let chatMessages = document.getElementById("chat-messages");
  const welcomeState = document.getElementById("welcome-state");

  if (!chatMessages) {
    // Create chat messages container if it doesn't exist
    chatMessages = document.createElement("div");
    chatMessages.id = "chat-messages";
    chatMessages.className = "chat-messages";
    chatMessages.style.cssText = `
            max-height: 400px;
            overflow-y: auto;
            padding: 16px;
            background: #f8f9fa;
            border-radius: 8px;
            margin-top: 16px;
            display: none;
        `;

    const chatContainer = document.getElementById("chat-container") || document.getElementById("app-container");
    if (chatContainer) {
      chatContainer.appendChild(chatMessages);
    }
  }

  // Show chat messages and hide welcome state on first message
  if (chatMessages.style.display === "none") {
    chatMessages.style.display = "block";
    if (welcomeState) {
      welcomeState.style.display = "none";
    }
  }

  const messageDiv = document.createElement("div");
  messageDiv.className = `message ${role}`;
  messageDiv.textContent = content;
  messageDiv.style.cssText = `
        margin-bottom: 12px;
        padding: 8px 12px;
        border-radius: 8px;
        max-width: 80%;
        ${role === "user" ? "background: #007bff; color: white; margin-left: auto; text-align: right;" : "background: #e9ecef; color: #333; margin-right: auto;"}
    `;

  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;

  console.log(`[CHAT] ${role}: ${content}`);
}

function updateButtonState() {
  const button = document.getElementById("connectButton");
  const buttonText = document.getElementById("connectButtonText");

  if (!button) return;

  // Clear previous content
  button.innerHTML = "";

  if (peerConnection && (peerConnection.connectionState === "connecting" || peerConnection.connectionState === "new")) {
    const spinner = document.createElement("div");
    spinner.className = "spinner";
    spinner.style.cssText = `
            width: 20px;
            height: 20px;
            border: 2px solid #f3f3f3;
            border-top: 2px solid #3498db;
            border-radius: 50%;
            animation: spin 1s linear infinite;
            margin-right: 8px;
        `;

    const text = document.createElement("span");
    text.textContent = "Conectando...";

    button.appendChild(spinner);
    button.appendChild(text);
    button.disabled = true;
  } else if (peerConnection && peerConnection.connectionState === "connected") {
    // Create pulse circle for audio visualization
    const pulseCircle = document.createElement("div");
    pulseCircle.className = "pulse-circle";
    pulseCircle.style.cssText = `
            width: 20px;
            height: 20px;
            border-radius: 50%;
            background: #4CAF50;
            margin-right: 8px;
            animation: pulse 2s infinite;
        `;

    // Create mic icon
    const micIcon = document.createElement("div");
    micIcon.className = "mute-toggle";
    micIcon.innerHTML = isMuted ? micMutedIconSVG : micIconSVG;
    micIcon.style.cssText = `
            width: 20px;
            height: 20px;
            margin-right: 8px;
            cursor: pointer;
            color: ${isMuted ? "#f44336" : "#4CAF50"};
        `;
    micIcon.addEventListener("click", toggleMute);

    // Create text
    const text = document.createElement("span");
    text.textContent = "Desconectar";

    button.appendChild(pulseCircle);
    button.appendChild(micIcon);
    button.appendChild(text);
    button.disabled = false;
    button.classList.add("connected");
  } else {
    const text = document.createElement("span");
    text.textContent = "Conectar";
    button.appendChild(text);
    button.disabled = false;
    button.classList.remove("connected");
  }

  // Update connection status
  const statusText = document.getElementById("statusText");
  const statusDot = document.querySelector(".status-dot");

  if (statusText) {
    if (peerConnection && peerConnection.connectionState === "connected") {
      statusText.textContent = "Conectado";
      if (statusDot) statusDot.classList.add("connected");
    } else if (peerConnection && (peerConnection.connectionState === "connecting" || peerConnection.connectionState === "new")) {
      statusText.textContent = "Conectando...";
      if (statusDot) statusDot.classList.remove("connected");
    } else {
      statusText.textContent = "Desconectado";
      if (statusDot) statusDot.classList.remove("connected");
    }
  }
}

function toggleMute(event) {
  event.stopPropagation();
  if (!peerConnection || peerConnection.connectionState !== "connected") return;

  isMuted = !isMuted;
  console.log("Mute toggled:", isMuted);

  peerConnection.getSenders().forEach((sender) => {
    if (sender.track && sender.track.kind === "audio") {
      sender.track.enabled = !isMuted;
      console.log(`Audio track ${sender.track.id} enabled: ${!isMuted}`);
    }
  });

  updateButtonState();
}

function setupAudioVisualization(stream) {
  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  analyser = audioContext.createAnalyser();
  audioSource = audioContext.createMediaStreamSource(stream);
  audioSource.connect(analyser);
  analyser.fftSize = 64;

  const dataArray = new Uint8Array(analyser.frequencyBinCount);

  function updateAudioLevel() {
    analyser.getByteFrequencyData(dataArray);
    const average = Array.from(dataArray).reduce((a, b) => a + b, 0) / dataArray.length;
    audioLevel = average / 255;

    // Update pulse circle animation
    const pulseCircle = document.querySelector(".pulse-circle");
    if (pulseCircle) {
      const scale = 1 + audioLevel;
      pulseCircle.style.transform = `scale(${scale})`;
    }

    animationFrame = requestAnimationFrame(updateAudioLevel);
  }

  updateAudioLevel();
}

async function setupWebRTC() {
  if (isConnecting) {
    console.log("Already connecting, ignoring duplicate request");
    return;
  }

  isConnecting = true;
  updateButtonState();

  // Check if RTC configuration is available
  if (!window.RTC_CONFIG) {
    console.error("RTC configuration not available");
    showError("Configuration error. Please refresh the page.");
    isConnecting = false;
    return;
  }

  const config = window.RTC_CONFIG;
  peerConnection = new RTCPeerConnection(config);

  const timeoutId = setTimeout(() => {
    showError("Connection is taking longer than usual. Are you on a VPN?");
  }, 10000);

  try {
    // Generate WebRTC ID FIRST
    webrtc_id = Math.random().toString(36).substring(7);
    console.log("Generated WebRTC ID:", webrtc_id);

    // Get audio stream
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    setupAudioVisualization(stream);

    // Add tracks to peer connection
    stream.getTracks().forEach((track) => {
      peerConnection.addTrack(track, stream);
    });

    // Handle incoming audio
    peerConnection.addEventListener("track", (evt) => {
      console.log("Received remote track");
      if (audioOutput && audioOutput.srcObject !== evt.streams[0]) {
        audioOutput.srcObject = evt.streams[0];
        audioOutput.play().catch((e) => console.error("Error playing audio:", e));
      }
    });

    // Create data channel (required by FastRTC)
    const dataChannel = peerConnection.createDataChannel("text");
    dataChannel.onmessage = (event) => {
      try {
        const eventJson = JSON.parse(event.data);
        if (eventJson.type === "error") {
          showError(eventJson.message);
        }
      } catch (e) {
        console.error("Error parsing data channel message:", e);
      }
    };

    // Create and set local description
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    // Send the initial offer to FastRTC
    console.log("Sending initial offer with WebRTC ID:", webrtc_id);
    const response = await fetch("/webrtc/offer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sdp: peerConnection.localDescription.sdp,
        type: peerConnection.localDescription.type,
        webrtc_id: webrtc_id,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const serverResponse = await response.json();

    // Handle FastRTC error responses
    if (serverResponse.status === "failed") {
      showError(
        serverResponse.meta?.error === "concurrency_limit_reached"
          ? `Too many connections. Maximum limit is ${serverResponse.meta.limit}`
          : serverResponse.meta?.error || "Connection failed",
      );
      stop();
      return;
    }

    // Set remote description BEFORE setting up ICE candidate handler
    await peerConnection.setRemoteDescription(serverResponse);
    console.log("Remote description set, now setting up ICE candidate handler");

    // NOW set up ICE candidate handler (after remote description is set)
    peerConnection.onicecandidate = ({ candidate }) => {
      if (candidate) {
        console.debug("Sending ICE candidate for connection:", webrtc_id);
        fetch("/webrtc/offer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            candidate: candidate.toJSON(),
            webrtc_id: webrtc_id,
            type: "ice-candidate",
          }),
        }).catch((err) => {
          console.error("Failed to send ICE candidate:", err);
        });
      }
    };

    // Monitor connection state
    peerConnection.addEventListener("connectionstatechange", () => {
      console.log("Connection state changed:", peerConnection.connectionState);

      if (peerConnection.connectionState === "connected") {
        clearTimeout(timeoutId);
        console.log("WebRTC connection established successfully");
        isConnecting = false;

        // Start the output stream listener
        startOutputListener();

        // Send initial message
        addMessage("assistant", "Olá! Sou seu assistente para preenchimento do formulário de aposentadoria. Vamos começar?");
      } else if (peerConnection.connectionState === "failed" || peerConnection.connectionState === "disconnected") {
        console.log("WebRTC connection failed or disconnected");
        isConnecting = false;
        showError("Connection lost. Please try again.");
        stop();
      }

      updateButtonState();
    });

    // Handle ICE connection state
    peerConnection.addEventListener("iceconnectionstatechange", () => {
      console.log("ICE connection state:", peerConnection.iceConnectionState);
    });
  } catch (err) {
    clearTimeout(timeoutId);
    isConnecting = false;
    console.error("Error setting up WebRTC:", err);
    showError("Failed to establish connection. Please try again.");
    stop();
  }
}

function startOutputListener() {
  if (!webrtc_id) {
    console.error("Cannot start output listener: no webrtc_id");
    return;
  }

  console.log("Starting output listener for WebRTC ID:", webrtc_id);

  // Connect to FastRTC's output stream
  const eventSource = new EventSource(`/outputs?webrtc_id=${webrtc_id}`);

  eventSource.addEventListener("output", (event) => {
    try {
      const eventJson = JSON.parse(event.data);
      console.log("Received output:", eventJson);

      // Handle different types of outputs
      if (eventJson.type === "input_transcript") {
        addMessage("user", eventJson.text);
      } else if (eventJson.type === "llm_transcript") {
        addMessage("assistant", eventJson.text);
      } else if (eventJson.type === "tool_call") {
        console.log("Form field updated:", eventJson.args);
        // Refresh form data
        fetchAndRenderFormData();
      } else if (eventJson.type === "form_stats_update") {
        updateFormStats(eventJson.stats);
      } else if (eventJson.type === "validation_error") {
        showError(`Validation error for ${eventJson.field}: ${eventJson.error}`);
      }
    } catch (e) {
      console.error("Error parsing SSE message:", e, event.data);
    }
  });

  eventSource.addEventListener("error", (event) => {
    console.error("SSE connection error:", event);
    if (peerConnection && peerConnection.connectionState === "connected") {
      showError("Lost connection to server. Please refresh the page.");
    }
  });

  // Store reference for cleanup
  if (peerConnection) {
    peerConnection._eventSource = eventSource;
  }
}

function stop() {
  console.log("Stopping WebRTC connection...");

  isConnecting = false;

  // Stop animation frame
  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }

  // Close audio context
  if (audioContext) {
    audioContext.close();
    audioContext = null;
    analyser = null;
    audioSource = null;
  }

  // Close EventSource connection
  if (peerConnection && peerConnection._eventSource) {
    console.log("Closing EventSource connection");
    peerConnection._eventSource.close();
    peerConnection._eventSource = null;
  }

  // Close peer connection
  if (peerConnection) {
    console.log("Closing peer connection");

    // Stop transceivers
    if (peerConnection.getTransceivers) {
      peerConnection.getTransceivers().forEach((transceiver) => {
        if (transceiver.stop) {
          transceiver.stop();
        }
      });
    }

    // Stop and remove tracks
    if (peerConnection.getSenders) {
      peerConnection.getSenders().forEach((sender) => {
        if (sender.track && sender.track.stop) {
          sender.track.stop();
        }
      });
    }

    // Close the connection
    peerConnection.close();
    peerConnection = null;
  }

  // Reset state
  webrtc_id = null;
  isMuted = false;
  audioLevel = 0;

  // Update UI
  updateButtonState();

  // Hide chat messages and show welcome state
  const chatMessages = document.getElementById("chat-messages");
  const welcomeState = document.getElementById("welcome-state");

  if (chatMessages) {
    chatMessages.style.display = "none";
  }

  if (welcomeState) {
    welcomeState.style.display = "block";
  }

  console.log("WebRTC connection stopped");
}

// Form data functions
async function fetchAndRenderFormData() {
  try {
    console.log("[FORM] Fetching form data...");
    const response = await fetch("/get_form_data");

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    renderFormFields(data.form_data);
    updateFormStats(data.stats);

    console.log("[FORM] Form data fetched and rendered successfully");
  } catch (error) {
    console.error("[FORM] Error fetching form data:", error);
    showError("Failed to load form data");
  }
}

function renderFormFields(formData) {
  const container = document.getElementById("form-fields-container");
  if (!container) {
    console.warn("[FORM] Form fields container not found");
    return;
  }

  // Clear existing content
  container.innerHTML = "";

  if (!formData || Object.keys(formData).length === 0) {
    container.innerHTML = '<p class="placeholder-text">Nenhum campo de formulário disponível.</p>';
    return;
  }

  // Create form fields
  Object.entries(formData).forEach(([key, field]) => {
    const fieldDiv = document.createElement("div");
    fieldDiv.className = `form-field ${field.value ? "filled" : "empty"}`;
    fieldDiv.style.cssText = `
            margin-bottom: 16px;
            padding: 12px;
            border: 1px solid ${field.value ? "#4CAF50" : "#ddd"};
            border-radius: 8px;
            background: ${field.value ? "#f8fff8" : "#fff"};
        `;

    const label = document.createElement("div");
    label.className = "field-label";
    label.textContent = field.descricao || key;
    label.style.cssText = `
            font-weight: bold;
            color: #333;
            margin-bottom: 4px;
        `;

    const value = document.createElement("div");
    value.className = "field-value";
    value.textContent = field.value || "(não preenchido)";
    value.style.cssText = `
            color: ${field.value ? "#333" : "#888"};
            font-style: ${field.value ? "normal" : "italic"};
        `;

    if (field.text_precedente) {
      const hint = document.createElement("div");
      hint.className = "field-hint";
      hint.textContent = field.text_precedente;
      hint.style.cssText = `
                font-size: 12px;
                color: #666;
                margin-top: 4px;
            `;
      fieldDiv.appendChild(hint);
    }

    fieldDiv.appendChild(label);
    fieldDiv.appendChild(value);
    container.appendChild(fieldDiv);
  });

  console.log(`[FORM] Rendered ${Object.keys(formData).length} form fields`);
}

function updateFormStats(stats) {
  if (!stats) return;

  const totalElement = document.getElementById("totalFields");
  const filledElement = document.getElementById("filledFields");
  const emptyElement = document.getElementById("emptyFields");

  if (totalElement) totalElement.textContent = stats.total || 0;
  if (filledElement) filledElement.textContent = stats.filled || 0;
  if (emptyElement) emptyElement.textContent = stats.empty || 0;

  console.log(`[FORM] Stats updated: ${stats.filled}/${stats.total} (${stats.completion_percentage}%)`);
}

// Event listeners
if (startButton) {
  startButton.addEventListener("click", (event) => {
    // Skip if clicking the mute toggle
    if (event.target.closest(".mute-toggle")) {
      return;
    }

    console.log("Connect button clicked");

    if (!peerConnection || peerConnection.connectionState !== "connected") {
      setupWebRTC();
    } else {
      console.log("Stopping connection");
      stop();
    }
  });
}

// PDF export
const exportPdfButton = document.getElementById("exportPdfButton");
if (exportPdfButton) {
  exportPdfButton.addEventListener("click", async () => {
    try {
      console.log("[PDF] Starting PDF export...");

      const response = await fetch("/export_pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "formulario_aposentadoria.pdf";
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      console.log("[PDF] PDF exported successfully");
    } catch (error) {
      console.error("[PDF] Error exporting PDF:", error);
      showError("Failed to export PDF");
    }
  });
}

// Initialize
document.addEventListener("DOMContentLoaded", () => {
  console.log("[INIT] Script loaded, initializing...");

  // Add CSS animations
  const style = document.createElement("style");
  style.textContent = `
        @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }

        @keyframes pulse {
            0% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.7; transform: scale(1.1); }
            100% { opacity: 1; transform: scale(1); }
        }

        .status-dot.connected {
            background: #4CAF50 !important;
        }

        .control-button.connected {
            background: #4CAF50 !important;
            border-color: #4CAF50 !important;
        }
    `;
  document.head.appendChild(style);

  // Load form data
  fetchAndRenderFormData();

  console.log("[INIT] Initialization complete");
});
