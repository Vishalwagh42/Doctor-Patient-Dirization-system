import os
import traceback
import json
import subprocess
import sys
from typing import List, Dict, Any
from pathlib import Path

# Load environment variables from backend/.env
dotenv_path = Path(__file__).resolve().parent.parent / 'backend' / '.env'
if dotenv_path.exists():
    try:
        from dotenv import load_dotenv
        load_dotenv(dotenv_path=dotenv_path)
    except Exception:
        with open(dotenv_path, 'r') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    k, v = line.split('=', 1)
                    os.environ[k.strip()] = v.strip().strip("'").strip('"')

try:
    from openai_client import openai_client
except ImportError:
    from services.openai_client import openai_client

try:
    import whisper
    HAS_WHISPER = True
except Exception:
    HAS_WHISPER = False

try:
    import spacy
    HAS_SPACY = True
except Exception:
    HAS_SPACY = False

try:
    from pyannote.audio import Pipeline
    HAS_PYANNO = True
except Exception:
    HAS_PYANNO = False

spacy_nlp = None

def get_spacy_nlp():
    global spacy_nlp
    if not HAS_SPACY:
        raise RuntimeError("spaCy is not installed.")
    if spacy_nlp is None:
        try:
            spacy_nlp = spacy.load("en_core_web_sm")
        except OSError:
            print("spaCy model 'en_core_web_sm' not found. Downloading on the fly...")
            try:
                subprocess.run([sys.executable, "-m", "spacy", "download", "en_core_web_sm"], check=True)
                spacy_nlp = spacy.load("en_core_web_sm")
            except Exception as e:
                print(f"Failed to auto-download spaCy model: {e}. Falling back to default blank English model.")
                spacy_nlp = spacy.blank("en")
    return spacy_nlp

KNOWN_SYMPTOMS = ["headache", "dizziness", "fever", "cough", "nausea", "vomiting", "chest pain", "shortness of breath", "pain", "fatigue", "numbness"]
KNOWN_MEDS = ["paracetamol", "ibuprofen", "aspirin", "amoxicillin", "metformin", "lisinopril", "atorvastatin", "metoprolol", "omeprazole"]

def transcribe_audio_file(path: str) -> Dict[str, Any]:
    """Transcribe an audio file using Whisper (if available)."""
    if not HAS_WHISPER:
        return {
            'text': '[Placeholder Audio Transcript] Hello Doctor. I\'ve been feeling extremely dizzy and having a severe headache since yesterday. Let\'s see, I took Ibuprofen and Paracetamol, but it\'s not going away.',
            'segments': [
                {'start': 0, 'end': 3.5, 'text': 'Hello Doctor. I\'ve been feeling extremely dizzy and having a severe headache since yesterday.'},
                {'start': 3.6, 'end': 7.8, 'text': 'Let\'s see, I took Ibuprofen and Paracetamol, but it\'s not going away.'}
            ],
        }

    try:
        model = whisper.load_model('base')
        result = model.transcribe(path)
        segments = []
        for seg in result.get('segments', []):
            segments.append({
                'start': seg['start'],
                'end': seg['end'],
                'text': seg['text'].strip(),
            })
        return {'text': result.get('text', ''), 'segments': segments}
    except Exception as e:
        return {'text': '', 'segments': [], 'error': str(e), 'trace': traceback.format_exc()}


def diarize_audio_file(path: str) -> List[Dict[str, Any]]:
    """Run speaker diarization using pyannote.audio Pipeline."""
    if not HAS_PYANNO:
        return []

    try:
        pipeline = Pipeline.from_pretrained('pyannote/speaker-diarization')
        diarization = pipeline(path)
        segments = []
        for turn, _, speaker in diarization.itertracks(yield_label=True):
            segments.append({'start': float(turn.start), 'end': float(turn.end), 'speaker': speaker})
        return segments
    except Exception as e:
        print(f"Diarization error: {e}")
        return []


def analyze_text_with_openai(text: str) -> Dict[str, Any]:
    """Call OpenAI or Ollama to extract medical information as structured JSON."""
    text_l = text.lower()
    
    # Run spaCy or heuristic extraction
    symptoms = []
    medicines = []
    
    if HAS_SPACY:
        try:
            nlp = get_spacy_nlp()
            doc = nlp(text)
            for chunk in doc.noun_chunks:
                chk_lower = chunk.text.lower()
                for sym in KNOWN_SYMPTOMS:
                    if sym in chk_lower and sym.capitalize() not in symptoms:
                        symptoms.append(sym.capitalize())
                for med in KNOWN_MEDS:
                    if med in chk_lower and med.capitalize() not in medicines:
                        medicines.append(med.capitalize())
        except Exception:
            pass

    for sym in KNOWN_SYMPTOMS:
        if sym in text_l and sym.capitalize() not in symptoms:
            symptoms.append(sym.capitalize())
    for med in KNOWN_MEDS:
        if med in text_l and med.capitalize() not in medicines:
            medicines.append(med.capitalize())

    # Call LLM SOAP summary via openai_client
    dialogue_context = {"turns": [{"speaker": "Doctor-Patient Dialogue", "text": text}]}
    soap_data = openai_client.generate_soap(dialogue_context)
    summary_text = soap_data.get("subjective", "")

    urgency_level = "Normal"
    if any(w in text_l for w in ["chest pain", "breathing", "severe"]):
        urgency_level = "High"
    elif any(w in text_l for w in ["dizzy", "headache", "fever"]):
        urgency_level = "Medium"

    return {
        'summary': summary_text, 
        'soap_note': soap_data,
        'extractedSymptoms': symptoms, 
        'extractedMedicines': medicines, 
        'followUpNotes': ['Follow-up as requested'],
        'urgencyLevel': urgency_level
    }


def process_conversation_audio(path: str) -> Dict[str, Any]:
    """Orchestrate transcription, diarization, and analysis."""
    transcription = transcribe_audio_file(path)
    diarization = diarize_audio_file(path)

    # Align segments
    segments = []
    for t_seg in transcription.get('segments', []):
        start = t_seg['start']
        end = t_seg['end']
        text = t_seg['text']
        speaker_label = 'Unknown'
        for d in diarization:
            if d['start'] <= start < d['end'] or (start <= d['start'] < end):
                speaker_label = d.get('speaker', 'Speaker')
                break
        segments.append({'speaker': speaker_label, 'start': start, 'end': end, 'text': text})

    analysis = analyze_text_with_openai(transcription.get('text', ''))
    return {'transcription': transcription, 'diarization': diarization, 'segments': segments, 'analysis': analysis}
