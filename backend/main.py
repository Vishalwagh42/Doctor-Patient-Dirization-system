import os
from typing import List, Dict, Any, Optional
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, Form, BackgroundTasks, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, EmailStr
import uuid
import hashlib
from datetime import datetime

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
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
from fastapi.staticfiles import StaticFiles

# Configure Audio Storage
UPLOAD_DIR = Path(os.getenv("AUDIO_STORAGE_PATH", "./uploads/audio"))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/uploads/audio", StaticFiles(directory=UPLOAD_DIR), name="uploads")


# --- Pydantic Data Schemas ---

class UserRegister(BaseModel):
    """User registration request model."""
    name: str = Field(..., description="Full name of the user", json_schema_extra={"example": "John Doe"})
    email: EmailStr = Field(..., description="Email address of the user", json_schema_extra={"example": "john@medical.com"})
    password: str = Field(..., min_length=6, description="Password (minimum 6 characters)", json_schema_extra={"example": "SecurePass123"})
    role: str = Field("Patient", description="User role: Doctor or Patient", json_schema_extra={"example": "Doctor"})
    phone: Optional[str] = Field(None, description="Phone number")

class UserLogin(BaseModel):
    """User login request model."""
    email: EmailStr = Field(..., description="Email address", json_schema_extra={"example": "john@medical.com"})
    password: str = Field(..., description="Password", json_schema_extra={"example": "SecurePass123"})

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

from motor.motor_asyncio import AsyncIOMotorClient

client = None
db = None
users_collection = None
sessions_collection = None
patients_collection = None
conversations_collection = None
OTP_STORE: Dict[str, Dict[str, Any]] = {}

@app.on_event("startup")
async def startup_db_client():
    global client, db, users_collection, sessions_collection, patients_collection, conversations_collection
    MONGO_URI = os.getenv("MONGO_URI", "mongodb://host.docker.internal:27017/doctor_dirization")
    client = AsyncIOMotorClient(MONGO_URI)
    db = client.get_database()
    users_collection = db.get_collection("users")
    sessions_collection = db.get_collection("sessions")
    patients_collection = db.get_collection("patients")
    conversations_collection = db.get_collection("conversations")
    print(f"Connected to MongoDB at {MONGO_URI}")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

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

@app.post("/api/auth/register", response_model=AuthResponse, summary="Register a new user")
async def register(user_data: UserRegister):
    """Register a new user account."""
    # Normalize email (trim + lowercase) to avoid false duplicates
    email_lower = (user_data.email or "").strip().lower()
    
    existing_user = await users_collection.find_one({"email": email_lower})
    if existing_user:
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
    await users_collection.insert_one(user_record)
    await sessions_collection.insert_one({"session_token": session_token, "user_id": user_id, "email": email_lower, "created_at": datetime.now().isoformat()})
    
    return {
        "success": True,
        "token": session_token,
        "user": {
            "id": user_id,
            "name": user_data.name,
            "email": email_lower,
            "role": user_data.role,
            "phone": user_data.phone,
            "created_at": user_record["created_at"],
        },
        "message": "User registered successfully. Welcome to MediTalk!",
    }


@app.post("/api/auth/login", response_model=AuthResponse, summary="Login to user account")
async def login(credentials: UserLogin):
    """Login with email and password."""
    # Normalize email for login
    email_lower = (credentials.email or "").strip().lower()
    
    user_record = await users_collection.find_one({"email": email_lower})
    if not user_record:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password."
        )
    
    password_hash = hashlib.sha256(credentials.password.encode()).hexdigest()
    if user_record["password_hash"] != password_hash:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password."
        )
    
    session_token = hashlib.sha256(f"{user_record['id']}{datetime.now().isoformat()}".encode()).hexdigest()
    await sessions_collection.insert_one({"session_token": session_token, "user_id": user_record["id"], "email": email_lower, "created_at": datetime.now().isoformat()})
    
    return {
        "success": True,
        "token": session_token,
        "user": {
            "id": user_record["id"],
            "name": user_record["name"],
            "email": user_record["email"],
            "role": user_record["role"],
            "phone": user_record.get("phone"),
            "created_at": user_record["created_at"],
        },
        "message": "Login successful.",
    }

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

class OTPSendRequest(BaseModel):
    email: EmailStr

class OTPVerifyRequest(BaseModel):
    email: EmailStr
    otp: str

class OTPCreatePasswordRequest(BaseModel):
    email: EmailStr
    otp: str
    password: str = Field(..., min_length=6)

@app.post("/api/auth/send-otp", summary="Send OTP for password creation")
async def send_otp(request: OTPSendRequest):
    email_lower = request.email.lower()
    user_exists = await users_collection.find_one({"email": email_lower}) is not None
    patient_exists = await patients_collection.find_one({"email": email_lower}) is not None
    
    if not user_exists and not patient_exists:
        raise HTTPException(status_code=404, detail="No patient record found for this email.")
        
    import uuid
    otp = str(uuid.uuid4().int)[:6]
    OTP_STORE[email_lower] = {
        "otp": otp,
        "expires_at": datetime.now().timestamp() + 600
    }
    # Attempt to send OTP via SMTP if configured
    try:
        _send_otp_email_if_configured(email_lower, otp)
    except Exception:
        # Log but don't fail the API call if email sending is not configured
        pass

    return {"success": True, "message": "OTP generated and stored."}


def _send_otp_email_if_configured(email: str, otp: str):
    """Send OTP email using SMTP if SMTP env vars are present."""
    smtp_host = os.getenv("SMTP_HOST")
    smtp_port = int(os.getenv("SMTP_PORT", "0") or 0)
    smtp_user = os.getenv("SMTP_USER")
    smtp_pass = os.getenv("SMTP_PASS")
    from_addr = os.getenv("FROM_EMAIL") or smtp_user

    if not smtp_host or not smtp_port or not smtp_user or not smtp_pass or not from_addr:
        # SMTP not configured
        return False

    import smtplib
    from email.message import EmailMessage

    msg = EmailMessage()
    msg["Subject"] = "Your MediVoice AI OTP"
    msg["From"] = from_addr
    msg["To"] = email
    msg.set_content(f"Your one-time password (OTP) is: {otp}\nThis code expires in 10 minutes.")

    # Support TLS
    server = smtplib.SMTP(smtp_host, smtp_port, timeout=10)
    try:
        server.starttls()
        server.login(smtp_user, smtp_pass)
        server.send_message(msg)
    finally:
        server.quit()

@app.post("/api/auth/verify-otp", summary="Verify OTP")
async def verify_otp(request: OTPVerifyRequest):
    email_lower = request.email.lower()
    store = OTP_STORE.get(email_lower)
    if not store or datetime.now().timestamp() > store["expires_at"]:
        raise HTTPException(status_code=400, detail="OTP expired or not found.")
    if store["otp"] != request.otp.strip():
        raise HTTPException(status_code=400, detail="Invalid OTP.")
    return {"success": True, "message": "OTP verified."}

@app.post("/api/auth/create-password", summary="Create password via OTP")
async def create_password(request: OTPCreatePasswordRequest):
    email_lower = request.email.lower()
    store = OTP_STORE.get(email_lower)
    if not store or store["otp"] != request.otp.strip():
        raise HTTPException(status_code=400, detail="Invalid OTP.")
    del OTP_STORE[email_lower]
    import hashlib
    password_hash = hashlib.sha256(request.password.encode()).hexdigest()
    user = await users_collection.find_one({"email": email_lower})
    if user:
        await users_collection.update_one({"email": email_lower}, {"$set": {"password_hash": password_hash}})
    else:
        patient = await patients_collection.find_one({"email": email_lower})
        import uuid
        user_id = str(uuid.uuid4())
        await users_collection.insert_one({
            "id": user_id,
            "name": patient.get("name", "Patient") if patient else "Patient",
            "email": email_lower,
            "password_hash": password_hash,
            "role": "Patient",
        })
    return {"success": True, "message": "Password created."}
class FollowUpRequest(BaseModel):
    nextVisitDate: str | None = None
    reminders: List[str] = Field(default_factory=list)

@app.post("/api/patients/{patient_id}/followup", summary="Add a follow-up reminder")
async def add_follow_up(patient_id: str, request: FollowUpRequest):
    patient = await patients_collection.find_one({"_id": patient_id})
    if not patient:
        patient = await patients_collection.find_one({"patientId": patient_id})
        
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
        
    update_data = {}
    if request.nextVisitDate:
        update_data["nextVisitDate"] = request.nextVisitDate
        patient["nextVisitDate"] = request.nextVisitDate
        
    current_reminders = patient.get("followUpReminders", [])
    new_reminders = []
    for reminder in request.reminders:
        if reminder not in current_reminders:
            new_reminders.append(reminder)
            current_reminders.append(reminder)
    
    if new_reminders:
        await patients_collection.update_one(
            {"_id": patient["_id"]},
            {"$set": update_data, "$push": {"followUpReminders": {"$each": new_reminders}}}
        )
    elif update_data:
        await patients_collection.update_one({"_id": patient["_id"]}, {"$set": update_data})
    
    return {"success": True, "message": "Follow-up scheduled.", "followUpReminders": current_reminders}

@app.post("/api/patients/{patient_id}/reports", summary="Upload a diagnostic report")
async def upload_report(
    patient_id: str, 
    reportFile: UploadFile = File(...),
    title: str = Form(...),
    fileType: str = Form(...)
):
    patient = await patients_collection.find_one({"_id": patient_id})
    if not patient:
        patient = await patients_collection.find_one({"patientId": patient_id})
        
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
        
    import os
    import time
    clean_filename = f"{int(time.time()*1000)}_{reportFile.filename}"
    dest_path = UPLOAD_DIR / clean_filename
    
    with open(dest_path, "wb") as f:
        content = await reportFile.read()
        f.write(content)
        
    import uuid
    new_report = {
        "_id": str(uuid.uuid4()),
        "title": title,
        "fileType": fileType,
        "filePath": f"/uploads/audio/{clean_filename}", # Uses the same dir as audio for simplicity
        "uploadedAt": datetime.now().isoformat()
    }
    
    await patients_collection.update_one({"_id": patient["_id"]}, {"$push": {"reports": new_report}})
    
    return {"success": True, "message": "Report uploaded successfully.", "report": new_report}

class PatientCreate(BaseModel):
    name: str
    email: str | None = None
    dob: str | None = None
    gender: str | None = None
    phone: str | None = None
    criticality: str = "Normal"

@app.get("/api/patients", summary="List all patients")
async def list_patients():
    cursor = patients_collection.find({})
    patients = await cursor.to_list(length=1000)
    for p in patients:
        p["_id"] = str(p["_id"])
    return patients

@app.post("/api/patients", summary="Create a new patient")
async def create_patient(patient: PatientCreate):
    import uuid
    from datetime import datetime
    import random
    patient_id_str = f"PAT-{datetime.now().year}-{random.randint(1000, 9999)}"
    
    new_patient = {
        "_id": str(uuid.uuid4()),
        "patientId": patient_id_str,
        "name": patient.name,
        "email": patient.email,
        "dob": patient.dob,
        "gender": patient.gender,
        "phone": patient.phone,
        "criticality": patient.criticality,
        "createdAt": datetime.now().isoformat(),
        "queueTime": datetime.now().isoformat(),
    }
    
    await patients_collection.insert_one(new_patient)
    # If patient provided an email, generate OTP and send so they can create a password
    if new_patient.get("email"):
        try:
            import uuid as _uuid
            otp = str(_uuid.uuid4().int)[:6]
            email_lower = (new_patient.get("email") or "").lower()
            OTP_STORE[email_lower] = {"otp": otp, "expires_at": datetime.now().timestamp() + 600}
            _send_otp_email_if_configured(email_lower, otp)
        except Exception:
            pass

    return new_patient


# --- Compatibility endpoints for frontend expected paths ---
async def _get_user_from_token(auth_header: str | None):
    print(f"[_get_user_from_token] Received auth_header: {auth_header}")
    if not auth_header:
        print("[_get_user_from_token] No auth header provided")
        return None
    parts = auth_header.split()
    if len(parts) != 2:
        print(f"[_get_user_from_token] Invalid auth header format: {parts}")
        return None
    token = parts[1]
    session = await sessions_collection.find_one({"session_token": token})
    if not session:
        print(f"[_get_user_from_token] Token not found in DB")
        return None
    email = session.get("email")
    user = await users_collection.find_one({"email": email})
    if not user:
        print(f"[_get_user_from_token] User {email} not found in DB")
    return user


@app.get("/api/patients/queue", summary="Compatibility: List hospital queue (frontend)")
async def list_queue_compat():
    return await list_queue()


@app.post("/api/patients/serve/{patient_id}", summary="Compatibility: Serve patient (frontend)")
async def serve_patient_compat(patient_id: str):
    return await serve_patient(patient_id)


# Profile endpoints used by the frontend
@app.get("/api/auth/profile", summary="Get current authenticated user profile")
async def get_profile(authorization: str | None = Header(None)):
    # FastAPI injects header values when parameter name matches (case-insensitive)
    user = await _get_user_from_token(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Unauthorized")

    # Enrich with photo path if present
    resp = {
        "id": user.get("id"),
        "name": user.get("name"),
        "email": user.get("email"),
        "role": user.get("role"),
        "phone": user.get("phone"),
        "createdAt": user.get("created_at"),
        "photo": user.get("photo", ""),
    }
    return resp


@app.put("/api/auth/profile", summary="Update authenticated user profile")
async def put_profile(
    name: str | None = Form(None),
    phone: str | None = Form(None),
    gender: str | None = Form(None),
    age: str | None = Form(None),
    password: str | None = Form(None),
    photo: UploadFile | None = File(None),
    authorization: str | None = Header(None),
):
    user = await _get_user_from_token(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Unauthorized")

    # Update simple fields
    update_data = {}
    if name: update_data["name"] = name
    if phone: update_data["phone"] = phone
    if gender: update_data["gender"] = gender
    if age:
        try: update_data["age"] = int(age)
        except: update_data["age"] = age

    # Handle password change
    if password:
        update_data["password_hash"] = hashlib.sha256(password.encode()).hexdigest()

    # Handle photo upload
    if photo:
        clean_filename = f"profile_{int(os.times()[4]*1000)}_{photo.filename}"
        dest_path = UPLOAD_DIR / clean_filename
        with open(dest_path, "wb") as f:
            content = await photo.read()
            f.write(content)
        update_data["photo"] = f"/uploads/audio/{clean_filename}"

    if update_data:
        await users_collection.update_one({"email": user["email"]}, {"$set": update_data})
        for k, v in update_data.items():
            user[k] = v

    # Auto-generate clinical ID by creating patient record if needed
    if user.get("role", "").lower() == "patient":
        patient = await patients_collection.find_one({"email": user["email"]})
        if not patient:
            import random
            patient_id_str = f"PAT-{datetime.now().year}-{random.randint(1000, 9999)}"
            new_patient = {
                "_id": str(uuid.uuid4()),
                "patientId": patient_id_str,
                "name": user.get("name"),
                "email": user.get("email"),
                "phone": user.get("phone"),
                "gender": user.get("gender"),
                "dob": user.get("age"),
                "criticality": "Normal",
                "createdAt": datetime.now().isoformat(),
                "queueTime": datetime.now().isoformat(),
                "reports": [],
                "followUpReminders": []
            }
            await patients_collection.insert_one(new_patient)
            patient = new_patient
        user["patientId"] = patient.get("patientId")

    # Return updated user info in the same shape frontend expects
    return {
        "success": True,
        "user": {
            "id": user.get("id"),
            "name": user.get("name"),
            "email": user.get("email"),
            "role": user.get("role"),
            "phone": user.get("phone"),
            "gender": user.get("gender"),
            "age": user.get("age", None),
            "photo": user.get("photo", ""),
        "createdAt": user.get("created_at"),
        "patientId": user.get("patientId")
    }}

@app.get("/api/patients/my-record", summary="Get logged-in patient record")
async def get_my_record(authorization: str | None = Header(None)):
    user = await _get_user_from_token(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Unauthorized")
    
    patient = await patients_collection.find_one({"email": user["email"]})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not set up")
    patient["id"] = patient.get("_id")
    return patient

@app.get("/api/queue", summary="List hospital queue")
async def list_queue():
    cursor = patients_collection.find({"queueTime": {"$exists": True, "$ne": None}})
    patients = await cursor.to_list(length=1000)
    queue = sorted(patients, key=lambda x: x.get("queueTime", ""))
    return queue

@app.post("/api/queue/{patient_id}/serve", summary="Serve patient from queue")
async def serve_patient(patient_id: str):
    await patients_collection.update_one(
        {"$or": [{"_id": patient_id}, {"patientId": patient_id}]},
        {"$unset": {"queueTime": ""}}
    )
    return {"success": True}


# --- Conversation endpoints (compatibility with frontend) ---
@app.post("/api/conversations/start", summary="Start a new conversation/session")
async def start_conversation(payload: Dict[str, Any], authorization: str | None = Header(None)):
    """Start a conversation. Accepts anonymous starts when no Authorization header provided.

    This makes the frontend 'Deploy Live Recording' flow work even when a user
    is not authenticated (temporary convenience). If an Authorization header
    is present and valid, the doctor fields will be populated from the token.
    """
    user = await _get_user_from_token(authorization)

    patient_id = payload.get("patientId")
    consent = payload.get("consentStatus", False)

    conv_id = str(uuid.uuid4())
    conv = {
        "id": conv_id,
        "_id": conv_id,
        "doctorId": user.get("id") if user else None,
        "doctorName": user.get("name") if user else payload.get("doctorName") or "",
        "patientId": patient_id,
        "patientName": None,
        "consentStatus": consent,
        "sessionStatus": "active",
        "segments": [],
        "createdAt": datetime.now().isoformat(),
    }

    patient = None
    if patient_id:
        patient = await patients_collection.find_one({"$or": [{"patientId": patient_id}, {"_id": patient_id}]})
    if patient:
        conv["patientName"] = patient.get("name")
    
    await conversations_collection.insert_one(conv)
    
    # Return id for compatibility
    conv["id"] = conv_id
    del conv["_id"]
    return conv


@app.put("/api/conversations/{session_id}", summary="Update conversation/session metadata")
async def update_conversation(session_id: str, payload: Dict[str, Any], authorization: str | None = Header(None)):
    user = await _get_user_from_token(authorization)
    # Allow anonymous access for demo
    # if not user:
    #     raise HTTPException(status_code=401, detail="Unauthorized")

    conv = await conversations_collection.find_one({"_id": session_id})
    if not conv:
        # try lookup by patientId
        conv = await conversations_collection.find_one({"patientId": session_id})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    # Accept arbitrary fields like summary and soapNote
    update_data = {}
    for k, v in payload.items():
        if k != "_id":
            update_data[k] = v
            conv[k] = v

    if update_data:
        await conversations_collection.update_one({"_id": conv["_id"]}, {"$set": update_data})

    conv["id"] = conv["_id"]
    return conv


@app.post("/api/conversations/{session_id}/segment", summary="Append a dialogue segment to a conversation")
async def add_conversation_segment(session_id: str, payload: Dict[str, Any], authorization: str | None = Header(None)):
    user = await _get_user_from_token(authorization)
    # Allow anonymous access for demo
    # if not user:
    #     raise HTTPException(status_code=401, detail="Unauthorized")

    conv = await conversations_collection.find_one({"_id": session_id})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    seg = {"speaker": payload.get("speaker"), "text": payload.get("text"), "timestamp": payload.get("timestamp"), "duration": payload.get("duration")}
    await conversations_collection.update_one({"_id": session_id}, {"$push": {"segments": seg}})
    return {"success": True}


@app.post("/api/conversations/{session_id}/complete", summary="Complete a conversation and generate SOAP note")
async def complete_conversation(session_id: str, authorization: str | None = Header(None)):
    user = await _get_user_from_token(authorization)
    # Allow anonymous access for demo
    # if not user:
    #     raise HTTPException(status_code=401, detail="Unauthorized")

    conv = await conversations_collection.find_one({"_id": session_id})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    try:
        segments = conv.get("segments", [])
        reformatted = {
            "doctor": [{"text": s.get("text")} for s in segments if (s.get("speaker") or "").lower() == "doctor"],
            "patient": [{"text": s.get("text")} for s in segments if (s.get("speaker") or "").lower() == "patient"],
            "turns": [{"speaker": s.get("speaker"), "text": s.get("text")} for s in segments]
        }
        soap = openai_client.generate_soap(reformatted)
        
        dialogue_text = " ".join([s.get("text", "") for s in segments])
        extracted_medicines = extract_medicine(dialogue_text)
        
        symptom_list = ["headache", "dizziness", "fever", "cough", "nausea", "vomiting", "chest pain", "shortness of breath", "pain", "fatigue", "numbness"]
        extracted_symptoms = [s.capitalize() for s in symptom_list if s in dialogue_text.lower()]
        
        plan_text = soap.get("plan", "").lower()
        follow_ups = []
        if "follow-up" in plan_text or "follow up" in plan_text:
            follow_ups.append("Schedule follow-up appointment as directed in clinical plan.")
        if "week" in plan_text:
            follow_ups.append("Follow-up requested in 1-2 weeks.")
        if not follow_ups:
            follow_ups.append("Monitor clinical symptoms and return if condition worsens.")
            
    except Exception as e:
        soap = {"subjective": "", "objective": "", "assessment": "", "plan": ""}
        extracted_medicines = []
        extracted_symptoms = []
        follow_ups = []

    conv["soapNote"] = soap
    conv["summary"] = soap.get("subjective") or ""
    conv["extractedSymptoms"] = extracted_symptoms
    conv["extractedMedicines"] = extracted_medicines
    conv["followUpNotes"] = follow_ups
    conv["sessionStatus"] = "completed"

    await conversations_collection.update_one(
        {"_id": session_id},
        {"$set": {
            "soapNote": soap,
            "summary": conv["summary"],
            "extractedSymptoms": extracted_symptoms,
            "extractedMedicines": extracted_medicines,
            "followUpNotes": follow_ups,
            "sessionStatus": "completed"
        }}
    )

    return {"sessionStatus": conv["sessionStatus"], "summary": conv["summary"], "soapNote": conv["soapNote"], "extractedSymptoms": extracted_symptoms, "extractedMedicines": extracted_medicines, "followUpNotes": follow_ups}


@app.get("/api/conversations/history", summary="Fetch conversation history")
async def get_history(authorization: str | None = Header(None)):
    """Return all conversation history."""
    cursor = conversations_collection.find({})
    sessions = await cursor.to_list(length=1000)
    for s in sessions:
        if not s.get("dateTime"):
            s["dateTime"] = s.get("createdAt") or datetime.now().isoformat()
        s["id"] = s.get("_id")
    sessions.sort(key=lambda x: x.get("dateTime", ""), reverse=True)
    return sessions


@app.get("/api/conversations/{session_id}", summary="Fetch a conversation/session by id")
async def get_conversation(session_id: str, authorization: str | None = Header(None)):
    """Return conversation details. Allows anonymous reads for now."""
    conv = await conversations_collection.find_one({"_id": session_id})
    if not conv:
        # try lookup by patientId
        conv = await conversations_collection.find_one({"patientId": session_id})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not conv.get("dateTime"):
        conv["dateTime"] = conv.get("createdAt") or datetime.now().isoformat()
    conv["id"] = conv.get("_id")
    return conv


@app.get("/api/patients/my-sessions", summary="Fetch patient's own sessions")
async def get_my_sessions(authorization: str | None = Header(None)):
    """Return sessions for the current patient."""
    user = await _get_user_from_token(authorization)
    if not user:
        # If no user, fallback to returning all or empty
        return []
    
    patient = await patients_collection.find_one({"email": user.get("email")})
    if patient:
        patient_id = patient.get("patientId") or str(patient.get("_id"))
    else:
        patient_id = user.get("patientId") or str(user.get("_id")) or str(user.get("id"))
        
    cursor = conversations_collection.find({"$or": [{"patientId": patient_id}, {"patientId": user.get("id")}]})
    sessions = await cursor.to_list(length=1000)
    for s in sessions:
        if not s.get("dateTime"):
            s["dateTime"] = s.get("createdAt") or datetime.now().isoformat()
        s["id"] = s.get("_id")
    sessions.sort(key=lambda x: x.get("dateTime", ""), reverse=True)
    return sessions

@app.get("/api/patients/{patient_id}/sessions", summary="Fetch sessions for a specific patient")
async def get_patient_sessions(patient_id: str, authorization: str | None = Header(None)):
    """Return sessions for a specific patient."""
    cursor = conversations_collection.find({"patientId": patient_id})
    sessions = await cursor.to_list(length=1000)
    for s in sessions:
        if not s.get("dateTime"):
            s["dateTime"] = s.get("createdAt") or datetime.now().isoformat()
        s["id"] = s.get("_id")
    sessions.sort(key=lambda x: x.get("dateTime", ""), reverse=True)
    return sessions




