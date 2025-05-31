# REALTIME Form Filler Implementation Plan

## Overview
Transform existing HTML/JS into a production-ready voice form filler using OpenAI Realtime API with FastRTC integration.

**Goal**: Replace existing WebRTC implementation with official FastRTC demo patterns while preserving UI/UX and adding AI form-filling capabilities.

## Current Assets
- ✅ Polished index.html with Esperança branding (~1600 lines with embedded WebRTC JS)
- ✅ Working form_data.json with 20 retirement form fields
- ✅ Basic main.py structure

## Project Structure

```
/
├── main.py              ← FastAPI server with OpenAI Realtime integration
├── form_state.py        ← In-memory form data management
├── static/
│   ├── index.html       ← Clean HTML without embedded scripts
│   ├── styles.css       ← Extracted CSS from original HTML
│   ├── script.js        ← FastRTC WebRTC client (from examples)
│   └── ui.js            ← Form UI management and SSE handlers
├── form_data.json       ← Form template (existing)
├── requirements.txt     ← Dependencies
└── .env                 ← Environment variables (OPENAI_API_KEY)
```

## Implementation Steps

### 1. Backend Components

#### 1.1 form_state.py - Form Data Manager
```python
import json
from typing import Dict, Any, Optional

class FormStore:
    """Thread-safe in-memory form data store"""
    _data: Dict[str, Any] = {}
    _template: Dict[str, Any] = {}
    
    @classmethod
    def load_template(cls, template: dict) -> None:
        """Load form template structure"""
        cls._template = template.copy()
        cls._data = {k: {**v, "value": ""} for k, v in template.items()}
    
    @classmethod
    def update_field(cls, field_key: str, new_value: str) -> bool:
        """Update a specific field value with validation"""
        if field_key not in cls._data:
            return False
        cls._data[field_key]["value"] = new_value
        return True
    
    @classmethod
    def get_field(cls, field_key: str) -> Optional[Dict[str, Any]]:
        """Get specific field data"""
        return cls._data.get(field_key)
    
    @classmethod
    def get_all_data(cls) -> Dict[str, Any]:
        """Get complete form data"""
        return cls._data.copy()
    
    @classmethod
    def get_form_summary(cls) -> str:
        """Get JSON summary for AI context"""
        return json.dumps(cls._data, ensure_ascii=False, indent=2)
    
    @classmethod
    def get_completion_stats(cls) -> Dict[str, int]:
        """Get form completion statistics"""
        total = len(cls._data)
        filled = sum(1 for item in cls._data.values() 
                    if item.get("value") and str(item["value"]).strip())
        return {"total": total, "filled": filled, "empty": total - filled}
```

#### 1.2 main.py - FastAPI Server with OpenAI Realtime
Key components:
- OpenAI Realtime API integration via FastRTC
- Form field update tool schema
- Static file serving
- WebSocket connection handling
- SSE for real-time form updates

### 2. Frontend Components

#### 2.1 static/script.js
**Source**: Copy directly from `gradio-webrtc/examples/openai-realtime/public/script.js`
- Handles WebRTC negotiation
- Captures microphone input (PCM frames)
- Plays assistant audio output
- Manages EventSource for SSE messages
- **NO MODIFICATIONS** - use as-is

#### 2.2 static/ui.js - Form UI Management
```javascript
// Form field update handler
function updateSingleField({field_key, new_value}) {
    const valueEl = document.getElementById(`value-${field_key}`);
    if (valueEl) {
        valueEl.textContent = new_value || "(vazio)";
        updateFormStats();
        animateFieldUpdate(field_key);
    }
}

// SSE connection for real-time updates
const eventSource = new EventSource('/outputs?stream_id=form_updates');
eventSource.addEventListener('output', event => {
    const data = JSON.parse(event.data);
    if (data.type === 'tool_call' && data.name === 'update_form_field') {
        updateSingleField(data.args);
    } else if (data.type === 'form_complete') {
        showFormCompletionModal();
    }
});

// Form statistics and progress tracking
function updateFormStats() {
    // Update completion counters
    // Show progress indicators
    // Enable/disable export button
}
```

#### 2.3 static/index.html - Clean Structure
- Remove embedded `<script>` block (~1000 lines)
- Keep all existing CSS and markup
- Add script references:
```html
<script src="script.js"></script>
<script src="ui.js"></script>
<script>
  window.__RTC_CONFIGURATION__ = null; // Local development
</script>
```

#### 2.4 static/styles.css - Extracted Styles
- Move all CSS from `<style>` tags to external file
- Add form update animations
- Ensure responsive design maintained

### 3. OpenAI Integration

#### 3.1 Tool Schema
```python
FORM_UPDATE_TOOL = {
    "name": "update_form_field",
    "description": "Update a specific form field with user-provided information",
    "parameters": {
        "type": "object",
        "properties": {
            "field_key": {
                "type": "string",
                "description": "The key of the form field to update (e.g., 'key_1', 'key_2')",
                "enum": ["key_1", "key_2", "key_3", "key_4", "key_5", 
                        "key_6", "key_7", "key_8", "key_9", "key_10",
                        "key_11", "key_12", "key_13", "key_14", "key_15",
                        "key_16", "key_17", "key_18", "key_19", "key_20"]
            },
            "new_value": {
                "type": "string",
                "description": "The new value for the form field"
            }
        },
        "required": ["field_key", "new_value"]
    }
}
```

#### 3.2 System Prompt
```
Você é um assistente especializado em preenchimento de formulários de aposentadoria do INSS.

Sua tarefa é:
1. Conversar com o usuário para obter as informações necessárias
2. Usar a ferramenta update_form_field para preencher cada campo
3. Confirmar informações quando necessário
4. Ser preciso e seguir as normas do INSS

Campos do formulário disponíveis:
{form_summary}

Sempre confirme informações importantes como CPF, datas e valores monetários.
```

### 4. API Endpoints

```python
@app.get("/")
async def serve_index():
    """Serve main application page"""

@app.get("/static/{filename}")  
async def serve_static(filename: str):
    """Serve static files"""

@app.get("/get_form_data")
async def get_form_data():
    """Get current form data"""
    return FormStore.get_all_data()

@app.post("/export_pdf")
async def export_pdf():
    """Export form data as PDF"""

@app.websocket("/ws")
async def websocket_endpoint():
    """WebSocket for OpenAI Realtime API"""

@app.get("/outputs")
async def stream_outputs():
    """SSE endpoint for form updates"""
```

### 5. Development Setup

```bash
# Install dependencies
pip install fastapi uvicorn fastrtc openai python-dotenv weasyprint

# Set environment variables
echo "OPENAI_API_KEY=your_key_here" > .env

# Run development server
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### 6. Testing Checklist

- [ ] WebSocket connection established
- [ ] Microphone access granted
- [ ] Audio streaming to OpenAI works
- [ ] Assistant audio playback works
- [ ] Form fields update in real-time
- [ ] SSE events properly handled
- [ ] PDF export functionality
- [ ] Mobile compatibility
- [ ] Error handling and reconnection
- [ ] Form validation and completion stats

### 7. Deployment Notes

- Configure TURN servers for production WebRTC
- Set proper CORS headers
- Add rate limiting for API calls
- Implement proper error logging
- Add health check endpoints
- Configure SSL/TLS certificates

---

**Status**: Ready for implementation - all components planned and specified.