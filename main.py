import asyncio # noqa
import uvloop
import base64
import json
import aiofiles
import os
from pathlib import Path
from form_state import FormStore
import numpy as np
import openai
from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastrtc import (
    AdditionalOutputs,
    AsyncStreamHandler, # noqa
    Stream, # noqa
    get_cloudflare_turn_credentials_async, get_cloudflare_turn_credentials,
    wait_for_item,
)
from loguru import logger

from dotenv import load_dotenv
load_dotenv()
# Configure logging

# Constants
SAMPLE_RATE = 24000
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

if not OPENAI_API_KEY:
    msg = "OPENAI_API_KEY environment variable is required"
    raise ValueError(msg)
# Just fix the create_form_update_tool function to use the loaded form keys
def create_form_update_tool():
    """Create the form update tool with current form keys"""
    # Get current form keys dynamically from the loaded form
    form_data = FormStore.get_all_data()
    logger.info(f"KEYS IN FORMSTORE form_data: {list(FormStore.get_all_data().keys())}")
    if form_data:
        form_keys = list(form_data.keys())
        logger.info(f"Using loaded form keys: {form_keys}")
    else:
        # Fallback to default keys if somehow no form is loaded
        form_keys = [f"key_{i}" for i in range(1, 21)]
        logger.warning("No form data found, using fallback keys")

    return {
        "type": "function",
        "name": "update_form_field",
        "description": "Update a specific form field with user-provided information for retirement application",
        "parameters": {
            "type": "object",
            "properties": {
                "field_key": {
                    "type": "string",
                    "description": "The key of the form field to update",
                    "enum": form_keys,  # This will use the actual keys from your JSON
                },
                "new_value": {
                    "type": "string",
                    "description": "The new value for the form field",
                },
            },
            "required": ["field_key", "new_value"],
        },
    }

# And in your OpenAI handler's start_up method, make sure it calls this:


            # ... rest of your existing code ...
def create_system_message():
    """Create system message with current form summary"""
    form_summary = FormStore.get_form_summary()

    return f"""Você é um assistente especializado em preenchimento de formulários de aposentadoria do INSS.

Sua tarefa é:
1. Conversar de forma natural e amigável com o usuário
2. Obter as informações necessárias para cada campo do formulário
3. Usar a ferramenta update_form_field para preencher cada campo conforme as informações são fornecidas
4. Confirmar informações importantes como CPF, datas e valores
5. Ser preciso e seguir as normas do INSS
6. Ajudar o usuário a entender o que é necessário para cada campo

Campos do formulário disponíveis:
{form_summary}

IMPORTANTE: Para atualizar um campo, use a ferramenta update_form_field com:
- field_key: use exatamente o valor "field_key" mostrado acima
- new_value: o valor fornecido pelo usuário

Diretrizes importantes:
- Sempre confirme informações críticas como CPF, datas de nascimento, e números de documentos
- Seja paciente e explique o que cada campo significa se o usuário não entender
- Peça uma informação por vez para não sobrecarregar o usuário
- Use a ferramenta update_form_field assim que receber uma informação válida
- Informe o progresso do preenchimento periodicamente

Comece cumprimentando o usuário e explicando que você vai ajudá-lo a preencher o formulário de aposentadoria."""

class OpenAIHandler(AsyncStreamHandler):
    """Handler for OpenAI Realtime API integration with form filling capabilities."""

    def __init__(self) -> None:
        super().__init__(
            expected_layout="mono",
            output_sample_rate=SAMPLE_RATE,
            input_sample_rate=SAMPLE_RATE,
        )
        self.connection = None
        self.output_queue = asyncio.Queue()

    def copy(self):
        """Return a copy of this handler."""
        return OpenAIHandler()

    async def start_up(self) -> None:
        """Connect to realtime API. Run forever in separate thread to keep connection open."""
        logger.info("Starting OpenAI Realtime handler...")

        try:
            self.client = openai.AsyncOpenAI(api_key=OPENAI_API_KEY)
            logger.info("OpenAI client created")

            async with self.client.beta.realtime.connect(
                model="gpt-4o-mini-realtime-preview-2024-12-17",
            ) as conn:
                logger.info("Connected to OpenAI Realtime API")

                # Create the tool with the LOADED form keys (not the fallback ones)
                form_tool = create_form_update_tool()
                logger.info(f"ACTUAL FORM KEYS IN TOOL: {form_tool['parameters']['properties']['field_key']['enum']}")
                system_message = create_system_message()

                # Log what keys we're actually using
                actual_keys = form_tool['parameters']['properties']['field_key']['enum']
                logger.info(f"Tool created with keys: {actual_keys}")

                # Configure session
                await conn.session.update(
                    session={
                        "turn_detection": {"type": "server_vad"},
                        "input_audio_transcription": {
                            "model": "whisper-1",
                            "language": "pt",
                        },
                        "tools": [form_tool],
                        "temperature": 0.7,
                        "max_response_output_tokens": 4096,
                        "tool_choice": "auto",
                        "instructions": system_message,
                    },
                )
                logger.info("OpenAI session configured")
                logger.info("OpenAI session configured")

                # Set connection and start processing
                self.connection = conn
                logger.info("OpenAI Realtime session ready")

                # Send initial greeting
                await self.output_queue.put(
                    AdditionalOutputs({
                        "type": "llm_transcript",
                        "text": "Olá! Sou seu assistente para preenchimento do formulário de aposentadoria. Vamos começar?",
                        "is_final": True,
                    }),
                )

                # Process events (this runs forever)
                async for event in self.connection:
                    await self.handle_openai_event(event)

        except Exception as e:
            logger.error(f"Error in OpenAI Realtime start_up: {e}")
            await self.output_queue.put(
                AdditionalOutputs({"error": f"OpenAI connection failed: {e!s}"}),
            )

    async def handle_openai_event(self, event) -> None:
        """Handle events from OpenAI Realtime API."""
        try:
            # Handle interruptions
            if event.type == "input_audio_buffer.speech_started":
                self.clear_queue()

            elif event.type == "conversation.item.input_audio_transcription.completed":
                logger.info(f"User said: {event.transcript}")
                await self.output_queue.put(
                    AdditionalOutputs({
                        "type": "input_transcript",
                        "text": event.transcript,
                        "is_final": True,
                    }),
                )

            elif event.type == "response.audio_transcript.done":
                logger.info(f"Assistant said: {event.transcript}")
                await self.output_queue.put(
                    AdditionalOutputs({
                        "type": "llm_transcript",
                        "text": event.transcript,
                        "is_final": True,
                    }),
                )

            elif event.type == "response.function_call_arguments.done":
                # Handle tool calls
                if event.name == "update_form_field":
                    await self._handle_form_update(event.arguments, event.call_id)

            elif event.type == "response.audio.delta":
                # Stream audio response
                if event.delta:
                    try:
                        await self.output_queue.put(
                            (
                                self.output_sample_rate,
                                np.frombuffer(
                                    base64.b64decode(event.delta), dtype=np.int16,
                                ).reshape(1, -1),
                            ),
                        )
                    except Exception as e:
                        logger.error(f"Error processing audio delta: {e}")

            elif event.type == "error":
                logger.error(f"OpenAI API error: {event.error}")
                await self.output_queue.put(
                    AdditionalOutputs({"error": f"OpenAI error: {event.error.get('message', 'Unknown error')}"}),
                )

        except Exception as e:
            logger.error(f"Error handling OpenAI event {event.type}: {e}")

    async def _handle_form_update(self, arguments_json: str, call_id: str) -> None:
        """Handle form field updates with proper tool response."""
        try:
            args = json.loads(arguments_json)
            field_key = args.get("field_key")
            new_value = args.get("new_value")

            if field_key and new_value is not None:
                # Validate and update field
                is_valid, error_msg = FormStore.validate_field(field_key, new_value)

                if is_valid:
                    success = FormStore.update_field(field_key, new_value)
                    if success:
                        # Create success response for the tool call
                        tool_result = {
                            "success": True,
                            "field_key": field_key,
                            "new_value": new_value,
                            "message": f"Campo '{field_key}' atualizado com sucesso para '{new_value}'"
                        }

                        # Send tool result back to OpenAI
                        await self.connection.conversation.item.create(
                            item={
                                "type": "function_call_output",
                                "call_id": call_id,
                                "output": json.dumps(tool_result, ensure_ascii=False)
                            }
                        )

                        # Send form update notification
                        await self.output_queue.put(
                            AdditionalOutputs({
                                "type": "tool_call",
                                "name": "update_form_field",
                                "args": {"field_key": field_key, "new_value": new_value},
                            }),
                        )

                        # Send completion stats
                        stats = FormStore.get_completion_stats()
                        await self.output_queue.put(
                            AdditionalOutputs({
                                "type": "form_stats_update",
                                "stats": stats,
                            }),
                        )

                        logger.info(f"Updated field {field_key} = {new_value}")
                    else:
                        # Create failure response for the tool call
                        tool_result = {
                            "success": False,
                            "field_key": field_key,
                            "error": f"Falha ao atualizar campo '{field_key}'"
                        }

                        await self.connection.conversation.item.create(
                            item={
                                "type": "function_call_output",
                                "call_id": call_id,
                                "output": json.dumps(tool_result, ensure_ascii=False)
                            }
                        )

                        logger.error(f"Failed to update field {field_key}")
                else:
                    # Create validation error response for the tool call
                    tool_result = {
                        "success": False,
                        "field_key": field_key,
                        "error": f"Erro de validação: {error_msg}"
                    }

                    await self.connection.conversation.item.create(
                        item={
                            "type": "function_call_output",
                            "call_id": call_id,
                            "output": json.dumps(tool_result, ensure_ascii=False)
                        }
                    )

                    logger.warning(f"Validation failed for {field_key}: {error_msg}")
                    await self.output_queue.put(
                        AdditionalOutputs({
                            "type": "validation_error",
                            "field": field_key,
                            "error": error_msg,
                        }),
                    )

                # Generate response after providing tool result
                await self.connection.response.create()

        except json.JSONDecodeError as e:
            logger.error(f"Error parsing tool arguments: {e}")
            # Send error response back to OpenAI
            tool_result = {
                "success": False,
                "error": f"Erro ao processar argumentos: {str(e)}"
            }
            await self.connection.conversation.item.create(
                item={
                    "type": "function_call_output",
                    "call_id": call_id,
                    "output": json.dumps(tool_result, ensure_ascii=False)
                }
            )
            await self.connection.response.create()
        except Exception as e:
            logger.error(f"Error handling form update: {e}")
            # Send error response back to OpenAI
            tool_result = {
                "success": False,
                "error": f"Erro interno: {str(e)}"
            }
            await self.connection.conversation.item.create(
                item={
                    "type": "function_call_output",
                    "call_id": call_id,
                    "output": json.dumps(tool_result, ensure_ascii=False)
                }
            )
            await self.connection.response.create()

    # ... rest of the methods remain the same (receive, emit, shutdown)

    async def receive(self, frame: tuple[int, np.ndarray]) -> None:
        """Receive audio input from WebRTC."""
        if not self.connection:
            return
        _, array = frame
        array = array.squeeze()
        audio_message = base64.b64encode(array.tobytes()).decode("utf-8")
        await self.connection.input_audio_buffer.append(audio=audio_message)

    async def emit(self) -> tuple[int, np.ndarray] | AdditionalOutputs | None:
        """Emit audio and additional outputs."""
        return await wait_for_item(self.output_queue)

    async def shutdown(self) -> None:
        """Clean up resources."""
        logger.info("Shutting down OpenAI handler...")
        if self.connection:
            await self.connection.close()
            self.connection = None
        if hasattr(self, "client") and self.client:
            await self.client.close()
        logger.info("OpenAI handler shutdown complete")


async def get_credentials():
    asyncio.new_event_loop()
    return await get_cloudflare_turn_credentials_async(hf_token=os.getenv("HF_TOKEN"))


# API Routes
# FastAPI app setup
app = FastAPI(title="Realtime Form Filler", version="1.0.0")

# Mount static files directory
static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")


# You can keep your custom endpoints!
# stream.mount(app) handles WebRTC negotiation but you can override/add custom routes

# Keep your existing stream setup
stream = Stream(
    OpenAIHandler(),  # Pass the class
    mode="send-receive",
    modality="audio",
    rtc_configuration=get_credentials,
    server_rtc_configuration=get_cloudflare_turn_credentials(ttl=360_000),
)

# Mount the stream (handles core WebRTC)
stream.mount(app)


# But you can still have your custom endpoints:

@app.get("/")
async def _():
    try:
        rtc_config = await get_credentials()
        index_path = Path(__file__).parent / "static" / "index.html"
        html_content = (index_path).read_text()

        # Inject RTC config
        config_script = f"""
        <script>
            window.RTC_CONFIG = {json.dumps(rtc_config)};
        </script>
        """
        html_content = html_content.replace("</head>", f"{config_script}</head>")

        # Load form template
        try:
            form_data_path = Path(__file__).parent / "form_data.json"
            if form_data_path.exists():
                async with aiofiles.open(form_data_path, encoding="utf-8") as f:
                    form_template_text = await f.read()
                    form_template = json.loads(form_template_text)
                FormStore.load_template(form_template)
                logger.info(f"Loaded form template with {len(FormStore.get_all_data())} fields")
            else:
                logger.warning("form_data.json not found, using empty form")
                FormStore.load_template({})
        except Exception as e:
            logger.error(f"Error loading form template: {e}")
            FormStore.load_template({})

        return HTMLResponse(content=html_content)
    except Exception as e:
        logger.error(f"Error in main route: {e}")
        return HTMLResponse(content="<html><body><h1>Server Error</h1></body></html>", status_code=500)


@app.get("/outputs")
def _(webrtc_id: str):
    """Custom SSE endpoint for real-time outputs."""
    async def output_stream():
        try:
            async for output in stream.output_stream(webrtc_id):
                if hasattr(output, "args") and len(output.args) > 0:
                    # Format the data properly for your frontend
                    data = output.args[0]
                    yield f"event: output\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
                else:
                    # Handle cases where args might be empty
                    yield f"event: output\ndata: {json.dumps({}, ensure_ascii=False)}\n\n"
        except Exception as e:
            logger.error(f"Error in output stream: {e}")
            yield f"event: error\ndata: {json.dumps({'error': str(e)}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        output_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "Content-Type": "text/event-stream",
        },
    )


# Keep your other custom endpoints
@app.get("/get_form_data")
async def get_form_data():
    """Get current form data with completion statistics."""
    try:
        data = FormStore.get_all_data()
        logger.info(f"KEYS IN FORMSTORE get_form_data: {list(FormStore.get_all_data().keys())}")
        stats = FormStore.get_completion_stats()
        return {
            "form_data": data,
            "stats": stats,
            "empty_fields": FormStore.get_empty_fields(),
            "filled_fields": FormStore.get_filled_fields(),
        }
    except Exception as e:
        logger.error(f"Error getting form data: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/export_pdf")
async def export_pdf():
    """Export form data as PDF."""
    if not HAS_WEASYPRINT:
        raise HTTPException(
            status_code=503,
            detail="PDF generation not available. Please install weasyprint: pip install weasyprint",
        )

    try:
        export_data = FormStore.export_for_pdf()
        stats = FormStore.get_completion_stats()

        # Create HTML for PDF
        html_content = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <title>Formulário de Aposentadoria - Esperança@jus.br | CNJ</title>
            <style>
                body {{ font-family: Arial, sans-serif; margin: 20px; }}
                h1 {{ color: #2c3e50; text-align: center; }}
                .header {{ text-align: center; margin-bottom: 30px; }}
                .stats {{ background: #f8f9fa; padding: 15px; border-radius: 5px; margin-bottom: 20px; }}
                .field {{ margin-bottom: 15px; padding: 10px; border: 1px solid #ddd; border-radius: 3px; }}
                .field-label {{ font-weight: bold; color: #34495e; }}
                .field-value {{ margin-top: 5px; color: #2c3e50; }}
                .empty {{ color: #e74c3c; font-style: italic; }}
                .footer {{ margin-top: 30px; text-align: center; font-size: 12px; color: #7f8c8d; }}
            </style>
        </head>
        <body>
            <div class="header">
                <h1>Formulário de Aposentadoria</h1>
                <p>Esperança@jus.br | CNJ - Sistema de Preenchimento Inteligente</p>
            </div>

            <div class="stats">
                <h3>Estatísticas do Formulário</h3>
                <p><strong>Campos Preenchidos:</strong> {stats['filled']} de {stats['total']} ({stats['completion_percentage']}%)</p>
                <p><strong>Campos Pendentes:</strong> {stats['empty']}</p>
            </div>

            <div class="form-data">
                <h3>Dados do Formulário</h3>
        """

        for field_label, value in export_data.items():
            is_empty = value == "(não informado)"
            css_class = "empty" if is_empty else ""
            html_content += f"""
                <div class="field">
                    <div class="field-label">{field_label}</div>
                    <div class="field-value {css_class}">{value}</div>
                </div>
            """

        html_content += """
            </div>
            <div class="footer">
                <p>Documento gerado automaticamente pelo sistema Esperança@jus.br | CNJ</p>
                <p>Data de geração: """ + f"{__import__('datetime').datetime.now().strftime('%d/%m/%Y às %H:%M')}" + """</p>
            </div>
        </body>
        </html>
        """

        # Generate PDF
        pdf_bytes = weasyprint.HTML(string=html_content).write_pdf()

        # Return as streaming response
        def generate():
            yield pdf_bytes

        return StreamingResponse(
            generate(),
            media_type="application/pdf",
            headers={"Content-Disposition": "attachment; filename=formulario_aposentadoria.pdf"},
        )

    except Exception as e:
        logger.exception(f"Error generating PDF: {e}")
        raise HTTPException(status_code=500, detail=f"Error generating PDF: {e!s}")


# Health check endpoint
@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "form_fields": len(FormStore.get_all_data()),
        "completion_stats": FormStore.get_completion_stats(),
    }


if __name__ == "__main__":
    asyncio.set_event_loop_policy(uvloop.EventLoopPolicy())
    # stream.mount(app)
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=7860, log_level="info")
