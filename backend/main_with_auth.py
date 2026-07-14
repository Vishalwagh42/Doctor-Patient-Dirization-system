import os
from typing import List, Dict, Any, Optional
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, Form, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, EmailStr
import hashlib
import uuid
from datetime import datetime

# Load environment variables
from dotenv import load_dotenv
from pathlib import Path

load_dotenv(Path(__file__).resolve().parent / ".env")

# Import processing functions
try:
    from .processing import process_conversation, extract_medicine, analyze_clinical_completeness, check_drug_safety_alerts, HAS_WHISPER
except ImportError:
    from processing import process_conversation, extract_medicine, analyze_clinical_completeness, check_drug_safety_alerts, HAS_WHISPER

try:
    from .services.openai_client import openai_client
except ImportError:
    try:
        from services.openai_client import openai_client
    except ImportError:
        from backend.services.openai_client import openai_client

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

# In-memory user storage (replace with database in production)
USERS_DB: Dict[str, Dict[str, Any]] = {}
SESSIONS_DB: Dict[str, Dict[str, Any]] = {}


# --- Pydantic Data Schemas ---

# Authentication Models
class UserRegister(BaseModel):
    """User registration request model."""
    name: str = Field(
        ...,
        min_length=2,
        max_length=100,
        description="Full name of the user",
        json_schema_extra={"example": "Dr. John Smith"},
    )
    email: EmailStr = Field(
        ...,
        description="Email address of the user",
        json_schema_extra={"example": "john@medical.com"},
    )
    password: str = Field(
        ...,
        min_length=6,
        description="Password (minimum 6 characters)",
        json_schema_extra={"example": "SecurePass123"},
    )
    role: str = Field(
        "Patient",
        description="User role: Doctor or Patient",
        json_schema_extra={"example": "Doctor"},
    )
    phone: Optional[str] = Field(None, description="Phone number")


class UserLogin(BaseModel):
    """User login request model."""
    email: EmailStr = Field(
        ...,
        description="Email address",
        json_schema_extra={"example": "john@medical.com"},
    )
    password: str = Field(
        ...,
        description="Password",
        json_schema_extra={"example": "SecurePass123"},
    )


class UserResponse(BaseModel):
    """User response model (does not include password)."""
    id: str = Field(..., description="Unique user ID")
    name: str = Field(..., description="User full name")
    email: str = Field(..., description="User email")
    role: str = Field(..., description="User role")
    phone: Optional[str] = Field(None, description="User phone")
    created_at: str = Field(..., description="Account creation timestamp")


class AuthResponse(BaseModel):
    """Authentication response with token and user info."""
    success: bool = Field(..., description="Whether authentication succeeded")
    token: str = Field(..., description="Session token")
    user: UserResponse = Field(..., description="Authenticated user details")
    message: str = Field(..., description="Status message")


class SegmentInput(BaseModel):
    speaker: str = Field(
        ...,
        description="Role of the speaker: Doctor or Patient",
        json_schema_extra={"example": "Doctor"},
    )
    text: str = Field(
        ...,
        description="The spoken dialogue text",
        json_schema_extra={"example": "How have you been feeling today?"},
    )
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
    segments: List[SegmentInput] = Field(
        default_factory=list,
        description="List of raw dialogue turns between doctor and patient",
    )


class ConversationPayload(BaseModel):
    conversation: ConversationInput = Field(..., description="The clinical conversation dataset")


class ClinicalAlert(BaseModel):
    severity: str = Field(
        ...,
        description="Severity level: Critical, High, Medium, Low",
        json_schema_extra={"example": "High"},
    )
    category: str = Field(
        ...,
        description="Alert category: Interaction, Duplication, Dosage",
        json_schema_extra={"example": "Drug Interaction"},
    )
    message: str = Field(
        ...,
        description="Detailed safety advisory message",
        json_schema_extra={"example": "Concomitant use of multiple NSAIDs detected."},
    )


class ClinicalChecklist(BaseModel):
    history_of_present_illness: str = Field(
        ...,
        description="HPI assessment status",
        json_schema_extra={"example": "Met"},
    )
    allergies_reviewed: str = Field(
        ...,
        description="Allergy verification status",
        json_schema_extra={"example": "Met"},
    )
    current_medications_reviewed: str = Field(
        ...,
        description="Current medications check",
        json_schema_extra={"example": "Unmet"},
    )
    family_social_history_reviewed: str = Field(
        ...,
        description="Social history status",
        json_schema_extra={"example": "Met"},
    )


class CompletenessReport(BaseModel):
    completeness_score: str = Field(
        ...,
        description="Score ratio of clinical requirements met",
        json_schema_extra={"example": "3/4"},
    )
    score_percentage: int = Field(
        ...,
        description="Score percentage met",
        json_schema_extra={"example": 75},
    )
    checklist: ClinicalChecklist = Field(..., description="Completeness checklist details")


class AIAnalysisResponse(BaseModel):
    summary: str | None = Field(None, description="SOAP subjective text or overall summary")
    soap_note: Dict[str, str] = Field(
        default_factory=dict,
        description="Structured SOAP Note: subjective, objective, assessment, plan",
        json_schema_extra={
            "example": {
                "subjective": "Patient reports severe headache and dizziness over 2 days.",
                "objective": "No physical exams noted.",
                "assessment": "Acute tension headache.",
                "plan": "Advise rest, presribe analgesics, follow up in 1 week."
            }
        },
    )
    extractedSymptoms: List[str] = Field(default_factory=list, description="Extracted clinical symptoms")
    extractedMedicines: List[str] = Field(default_factory=list, description="Extracted medications or chemicals")
    followUpNotes: List[str] = Field(default_factory=list, description="Discharge or follow-up directions")
    urgencyLevel: str = Field("Low", description="Clinical urgency level: Critical, High, Medium, Low")
    clinicalChecklist: CompletenessReport | None = Field(None, description="Checklist completeness tracking report")
    drugSafetyAlerts: List[ClinicalAlert] = Field(default_factory=list, description="Drug interaction, duplication and dosage warning logs")


# --- Authentication Endpoints ---

@app.post("/api/auth/register", response_model=AuthResponse, summary="Register a new user")
async def register(user_data: UserRegister):
    """Register a new user account."""
    email_lower = user_data.email.lower()
    if email_lower in USERS_DB:
        raise HTTPException(
            status_code=400,
            detail="Email already registered. Please login or use a different email."
        )
    
    user_id = str(uuid.uuid4())
    session_token = hashlib.sha256(f"{user_id}{datetime.now().isoformat()}".encode()).hexdigest()
    password_hash = hashlib.sha256(user_data.password.encode()).hexdigest()
    
    user_record = {
        "id": user_id,
        "name": user_data.name,
        "email": email_lower,
        "password_hash": password_hash,
        "role": user_data.role,
        "phone": user_data.phone,
        "created_at": datetime.now().isoformat(),
    }
    USERS_DB[email_lower] = user_record
    SESSIONS_DB[session_token] = {"user_id": user_id, "email": email_lower, "created_at": datetime.now().isoformat()}
    
    return {
        "success": True,
        "token": session_token,
        "user": UserResponse(
            id=user_id,
            name=user_data.name,
            email=email_lower,
            role=user_data.role,
            phone=user_data.phone,
            created_at=user_record["created_at"],
        ),
        "message": "User registered successfully. Welcome to MediTalk!",
    }


@app.post("/api/auth/login", response_model=AuthResponse, summary="Login to user account")
async def login(credentials: UserLogin):
    """Login with email and password."""
    email_lower = credentials.email.lower()
    
    if email_lower not in USERS_DB:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password."
        )
    
    user_record = USERS_DB[email_lower]
    password_hash = hashlib.sha256(credentials.password.encode()).hexdigest()
    if user_record["password_hash"] != password_hash:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password."
        )
    
    session_token = hashlib.sha256(f"{user_record['id']}{datetime.now().isoformat()}".encode()).hexdigest()
    SESSIONS_DB[session_token] = {"user_id": user_record["id"], "email": email_lower, "created_at": datetime.now().isoformat()}
    
    return {
        "success": True,
        "token": session_token,
        "user": UserResponse(
            id=user_record["id"],
            name=user_record["name"],
            email=email_lower,
            role=user_record["role"],
            phone=user_record.get("phone"),
            created_at=user_record["created_at"],
        ),
        "message": "Login successful. Welcome back!",
    }


@app.get("/api/auth/verify", summary="Verify authentication token")
async def verify_token(token: str):
    """Verify if a session token is valid."""
    if token not in SESSIONS_DB:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token."
        )
    
    session = SESSIONS_DB[token]
    return {
        "valid": True,
        "user_id": session["user_id"],
        "email": session["email"],
        "message": "Token is valid."
    }


@app.post("/api/auth/logout", summary="Logout user")
async def logout(token: str = Form(...)):
    """Logout by invalidating the session token."""
    if token in SESSIONS_DB:
        del SESSIONS_DB[token]
    
    return {
        "success": True,
        "message": "Logout successful."
    }


# --- Clinical Endpoints ---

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
