from fastapi import FastAPI, UploadFile, File, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from typing import List, Any, Dict
import os
from pathlib import Path

# Load environment variables from backend/.env
dotenv_path = Path(__file__).resolve().parent.parent / 'backend' / '.env'
if dotenv_path.exists():
    try:
        from dotenv import load_dotenv
        load_dotenv(dotenv_path=dotenv_path)
        print(f'✅ Loaded .env from {dotenv_path}')
    except Exception:
        with open(dotenv_path, 'r') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    k, v = line.split('=', 1)
                    os.environ[k.strip()] = v.strip().strip("'").strip('"')
        print(f'✅ Manually loaded .env from {dotenv_path}')

# Verify API key is loaded
if os.environ.get('OPENAI_API_KEY'):
    print(f'✅ OPENAI_API_KEY loaded successfully (length: {len(os.environ.get("OPENAI_API_KEY"))})')
else:
    print('⚠️  OPENAI_API_KEY is NOT configured in environment')

from ai_pipeline import process_conversation_audio

app = FastAPI(title='Doctor Conversation AI Service')
app.add_middleware(
    CORSMiddleware,
    allow_origins=['*'],
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)

UPLOAD_DIR = Path(os.getenv('AUDIO_UPLOAD_PATH', '../backend/uploads/audio'))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


class ConversationPayload(BaseModel):
    conversation: Dict[str, Any]


class SOAPNote(BaseModel):
    subjective: str = ""
    objective: str = ""
    assessment: str = ""
    plan: str = ""


class AIAnalysisResponse(BaseModel):
    summary: str | None = None
    soap_note: SOAPNote | None = None
    extractedSymptoms: List[str] = Field(default_factory=list)
    extractedMedicines: List[str] = Field(default_factory=list)
    followUpNotes: List[str] = Field(default_factory=list)
    urgencyLevel: str = "Normal"


@app.post('/process-audio')
async def process_audio(file: UploadFile = File(...), background_tasks: BackgroundTasks = None):
    """Accepts an audio file, saves it, and runs transcription + diarization + analysis.
    Returns the combined analysis. Heavy work runs in background if provided."""
    try:
        filename = f"{int(os.times()[4]*1000)}_{file.filename}"
        dest = UPLOAD_DIR / filename
        with open(dest, 'wb') as f:
            content = await file.read()
            f.write(content)

        # Run processing synchronously here and return results (or schedule background task)
        result = process_conversation_audio(str(dest))
        return {
            'success': True,
            'file': str(dest),
            'result': result,
        }
    except Exception as e:
        return {'success': False, 'error': str(e)}


@app.post('/analyze', response_model=AIAnalysisResponse)
async def analyze_conversation(payload: ConversationPayload):
    convo = payload.conversation
    transcript_text = ' '.join([seg.get('text', '') for seg in convo.get('segments', [])])
    # Delegate to ai_pipeline analyze_text_with_openai for rich analysis
    from ai_pipeline import analyze_text_with_openai
    analysis = analyze_text_with_openai(transcript_text)
    return {
        'summary': analysis.get('summary'),
        'soap_note': analysis.get('soap_note') or {},
        'extractedSymptoms': analysis.get('extractedSymptoms') or analysis.get('extracted_symptoms') or [],
        'extractedMedicines': analysis.get('extractedMedicines') or analysis.get('extracted_medicines') or [],
        'followUpNotes': analysis.get('followUpNotes') or analysis.get('follow_up') or [],
        'urgencyLevel': analysis.get('urgencyLevel') or 'Normal',
    }


@app.get('/health')
async def health_check():
    return {'status': 'healthy'}


@app.get('/', response_class=HTMLResponse)
async def root():
    html_content = """
    <html>
        <head>
            <title>MediVoice AI Microservice</title>
            <style>
                body {
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                    background-color: #f8fafc;
                    color: #334155;
                    margin: 0;
                    padding: 40px;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    min-height: 80vh;
                }
                .card {
                    background: white;
                    padding: 40px;
                    border-radius: 24px;
                    box-shadow: 0 10px 30px -5px rgba(0,0,0,0.05);
                    max-w: 480px;
                    width: 100%;
                    text-align: center;
                    border: 1px solid #e2e8f0;
                }
                .indicator {
                    width: 12px;
                    height: 12px;
                    background-color: #10b981;
                    border-radius: 50%;
                    display: inline-block;
                    margin-right: 8px;
                    animation: pulse 2s infinite;
                }
                .title {
                    font-size: 26px;
                    font-weight: 800;
                    color: #0f172a;
                    margin-bottom: 6px;
                    letter-spacing: -0.5px;
                }
                .status-box {
                    background-color: #f0fdf4;
                    border: 1px solid #bbf7d0;
                    color: #166534;
                    padding: 10px 20px;
                    border-radius: 100px;
                    font-size: 13px;
                    font-weight: 700;
                    display: inline-flex;
                    align-items: center;
                    margin: 20px 0;
                }
                .features {
                    text-align: left;
                    margin-top: 28px;
                    font-size: 14px;
                    color: #64748b;
                    line-height: 1.6;
                    border-t: 1px solid #f1f5f9;
                    padding-top: 20px;
                }
                .feature-item {
                    margin-bottom: 10px;
                    display: flex;
                    align-items: center;
                    font-weight: 600;
                }
                .feature-item::before {
                    content: '✓';
                    color: #0d9488;
                    font-weight: 900;
                    margin-right: 10px;
                }
                @keyframes pulse {
                    0%, 100% { transform: scale(1); opacity: 1; }
                    50% { transform: scale(1.3); opacity: 0.5; }
                }
            </style>
        </head>
        <body>
            <div class="card">
                <div class="title">MediVoice AI Service</div>
                <div class="status-box">
                    <span class="indicator"></span> SYSTEM ACTIVE
                </div>
                <p style="font-size: 14px; color: #64748b; margin: 0; font-weight: 500;">
                    Clinical audio diarization, speech transcription, and medical SOAP synthesis pipeline microservice.
                </p>
                <div class="features">
                    <div class="feature-item">FastAPI active on port 8001</div>
                    <div class="feature-item">spaCy clinical entity extraction active</div>
                    <div class="feature-item">OpenAI / local Ollama proxy loaded</div>
                    <div class="feature-item">Offline deep-learning Whisper loader ready</div>
                </div>
            </div>
        </body>
    </html>
    """
    return HTMLResponse(content=html_content, status_code=200)

