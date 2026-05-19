import os
from typing import List, Dict, Any
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, Form, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Load environment variables
from dotenv import load_dotenv
load_dotenv()

# Import processing functions
from processing import process_conversation, extract_medicine, analyze_clinical_completeness, check_drug_safety_alerts, HAS_WHISPER
try:
    from backend.services.openai_client import openai_client
except ImportError:
    from services.openai_client import openai_client

# Initialize FastAPI App with premium documentation settings
app = FastAPI(
    title="MediTalk Clinical AI Gateway",
    description="Enterprise-grade Doctor-Patient Conversation processing, speaker diarization, biomedical NER, and clinical SOAP synthesis system.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

# Enable CORS for frontend and Node.js integrations
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure Audio Storage
UPLOAD_DIR = Path(os.getenv("AUDIO_STORAGE_PATH", "./uploads/audio"))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


# --- Pydantic Data Schemas ---

class SegmentInput(BaseModel):
    speaker: str = Field(..., description="Role of the speaker: Doctor or Patient", example="Doctor")
    text: str = Field(..., description="The spoken dialogue text", example="How have you been feeling today?")
    timestamp: Any = Field(None, description="Optional timestamp string or Date object")
    duration: Any = Field(None, description="Duration in seconds")
    sessionIndex: Any = Field(None, description="Sequential dialogue index")

class ConversationInput(BaseModel):
    id: str | None = Field(None, alias="_id", description="Session ID from database")
    doctorId: str | None = Field(None, description="Unique identifier of the doctor")
    doctorName: str | None = Field(None, description="Name of the treating physician")
    patientId: str | None = Field(None, description="Unique patient identifier")
    patientName: str | None = Field(None, description="Name of the patient")
    consentStatus: bool | None = Field(None, description="Patient consent to recording")
    sessionStatus: str | None = Field(None, description="Status of the session (active/completed)")
    segments: List[SegmentInput] = Field(default=[], description="List of raw dialogue turns between doctor and patient")

class ConversationPayload(BaseModel):
    conversation: ConversationInput = Field(..., description="The clinical conversation dataset")

class ClinicalAlert(BaseModel):
    severity: str = Field(..., description="Severity level: Critical, High, Medium, Low", example="High")
    category: str = Field(..., description="Alert category: Interaction, Duplication, Dosage", example="Drug Interaction")
    message: str = Field(..., description="Detailed safety advisory message", example="Concomitant use of multiple NSAIDs detected.")

class ClinicalChecklist(BaseModel):
    history_of_present_illness: str = Field(..., description="HPI assessment status", example="Met")
    allergies_reviewed: str = Field(..., description="Allergy verification status", example="Met")
    current_medications_reviewed: str = Field(..., description="Current medications check", example="Unmet")
    family_social_history_reviewed: str = Field(..., description="Social history status", example="Met")

class CompletenessReport(BaseModel):
    completeness_score: str = Field(..., description="Score ratio of clinical requirements met", example="3/4")
    score_percentage: int = Field(..., description="Score percentage met", example=75)
    checklist: ClinicalChecklist = Field(..., description="Completeness checklist details")

class AIAnalysisResponse(BaseModel):
    summary: str | None = Field(None, description="SOAP subjective text or overall summary")
    soap_note: Dict[str, str] = Field(
        default={},
        description="Structured SOAP Note: subjective, objective, assessment, plan",
        example={
            "subjective": "Patient reports severe headache and dizziness over 2 days.",
            "objective": "No physical exams noted.",
            "assessment": "Acute tension headache.",
            "plan": "Advise rest, presribe analgesics, follow up in 1 week."
        }
    )
    extractedSymptoms: List[str] = Field(default=[], description="Extracted clinical symptoms")
    extractedMedicines: List[str] = Field(default=[], description="Extracted medications or chemicals")
    followUpNotes: List[str] = Field(default=[], description="Discharge or follow-up directions")
    urgencyLevel: str = Field("Low", description="Clinical urgency level: Critical, High, Medium, Low")
    clinicalChecklist: CompletenessReport | None = Field(None, description="Checklist completeness tracking report")
    drugSafetyAlerts: List[ClinicalAlert] = Field(default=[], description="Drug interaction, duplication and dosage warning logs")


# --- Endpoints ---

@app.post("/process-audio", summary="Transcribe, diarize, and analyze medical audio")
async def process_audio(
    file: UploadFile = File(..., description="The doctor-patient conversation audio file (WAV/MP3/M4A)"),
    doctor_name: str | None = Form(None, description="Name of the physician"),
    patient_id: str | None = Form(None, description="ID of the patient")
):
    """Processes uploaded audio file, transcribes it, runs diarization/speaker separation,

    performs NER extraction and safety analysis, and generates a structured SOAP note.
    """
    try:
        # Secure the filename and save to uploads folder
        clean_filename = f"{int(os.times()[4]*1000)}_{file.filename}"
        dest_path = UPLOAD_DIR / clean_filename
        
        with open(dest_path, "wb") as f:
            content = await file.read()
            f.write(content)

        # Run pipeline
        result = process_conversation(str(dest_path), doctor_name=doctor_name, patient_id=patient_id)
        
        if result.get("status") == "error":
            raise HTTPException(status_code=500, detail=result.get("error_message"))

        return {
            "success": True,
            "file": str(dest_path),
            "result": result
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Audio processing failure: {str(e)}")


@app.post("/analyze", response_model=AIAnalysisResponse, summary="Perform clinical NLP and SOAP analysis on transcript")
async def analyze_conversation(payload: ConversationPayload):
    """Analyzes a structured list of conversation dialogue turns, generating a formal SOAP note,

    identifying medical symptoms and drugs, checking safety interactions, and scoring clinical completeness.
    """
    try:
        convo = payload.conversation
        # Reconstruct transcript text from individual turns
        segments = convo.segments
        dialogue_text = " ".join([seg.text for seg in segments])
        
        # 1. Synthesize SOAP note
        # Reformat conversation schema to match separate_speakers structure
        reformatted_convo = {
            "doctor": [{"text": seg.text} for seg in segments if seg.speaker.capitalize() == "Doctor"],
            "patient": [{"text": seg.text} for seg in segments if seg.speaker.capitalize() == "Patient"],
            "turns": [{"speaker": seg.speaker.capitalize(), "text": seg.text} for seg in segments]
        }
        
        soap_data = openai_client.generate_soap(reformatted_convo)
        
        # 2. Extract Medicines and Symptoms
        extracted_medicines = extract_medicine(dialogue_text)
        
        # Extract Symptoms Heuristically
        symptom_list = ["headache", "dizziness", "fever", "cough", "nausea", "vomiting", "chest pain", "shortness of breath", "pain", "fatigue", "numbness"]
        extracted_symptoms = [s.capitalize() for s in symptom_list if s in dialogue_text.lower()]
        
        # 3. Assess checklist completeness
        checklist_report = analyze_clinical_completeness(dialogue_text)
        
        # 4. Check safety warnings
        safety_alerts = check_drug_safety_alerts(extracted_medicines)
        
        # 5. Extract Follow up notes from SOAP plan
        plan_text = soap_data.get("plan", "").lower()
        follow_ups = []
        if "follow-up" in plan_text or "follow up" in plan_text:
            follow_ups.append("Schedule follow-up appointment as directed in clinical plan.")
        if "week" in plan_text:
            follow_ups.append("Follow-up requested in 1-2 weeks.")
        if not follow_ups:
            follow_ups.append("Monitor clinical symptoms and return if condition worsens.")

        # 6. Urgency level
        urgency = "Low"
        if any(s.lower() in ["chest pain", "shortness of breath"] for s in extracted_symptoms) or any(a.severity == "High" for a in [ClinicalAlert(**x) for x in safety_alerts]):
            urgency = "High"
        elif any(s.lower() in ["dizziness", "fever", "headache"] for s in extracted_symptoms):
            urgency = "Medium"

        return {
            "summary": soap_data.get("subjective", ""),
            "soap_note": soap_data,
            "extractedSymptoms": extracted_symptoms,
            "extractedMedicines": extracted_medicines,
            "followUpNotes": follow_ups,
            "urgencyLevel": urgency,
            "clinicalChecklist": checklist_report,
            "drugSafetyAlerts": safety_alerts
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Clinical analysis processing failure: {str(e)}")


@app.get("/health", summary="Health check endpoint")
async def health_check():
    """Returns application health status along with active model statuses and resource capabilities."""
    return {
        "status": "healthy",
        "has_whisper": HAS_WHISPER,
        "openai_api_configured": openai_client.api_key is not None,
        "environment": {
            "audio_storage_configured": UPLOAD_DIR.exists(),
            "cpu_threads": os.cpu_count()
        }
    }
