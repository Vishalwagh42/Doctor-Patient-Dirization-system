import os
import traceback
import subprocess
import sys
from pathlib import Path
from typing import Dict, Any, List

from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parent / ".env")

# Ensure both project-root and backend-local imports work.
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(CURRENT_DIR)
for path in (PROJECT_ROOT, CURRENT_DIR):
    if path not in sys.path:
        sys.path.insert(0, path)

try:
    from .services.openai_client import openai_client, HAS_FASTER_WHISPER
except ImportError:
    try:
        from services.openai_client import openai_client, HAS_FASTER_WHISPER
    except ImportError:
        from backend.services.openai_client import openai_client, HAS_FASTER_WHISPER

try:
    import spacy
    HAS_SPACY = True
except ImportError:
    HAS_SPACY = False

HAS_WHISPER = HAS_FASTER_WHISPER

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

# Heuristic clinical dictionary for reinforcement
KNOWN_SYMPTOMS = [
    "headache", "dizziness", "fever", "cough", "nausea", "vomiting", "chest pain", 
    "shortness of breath", "pain", "fatigue", "numbness", "diarrhea", "rash", 
    "chills", "sore throat", "congestion", "muscle ache", "weakness"
]

KNOWN_DIAGNOSES = [
    "hypertension", "diabetes", "migraine", "asthma", "bronchitis", "influenza", 
    "anxiety", "depression", "gerd", "acid reflux", "infection", "arthritis",
    "acute tension headache", "covid-19", "pneumonia", "cardiac arrest"
]

KNOWN_MEDS = [
    "Paracetamol", "Ibuprofen", "Aspirin", "Amoxicillin", "Metformin", 
    "Lisinopril", "Atorvastatin", "Levothyroxine", "Metoprolol", "Omeprazole",
    "Acetaminophen", "Albuterol", "Gabapentin", "Amlodipine", "Losartan",
    "Sildenafil", "Zoloft", "Xanax", "Penicillin", "Lipitor", "Azithromycin"
]

def extract_clinical_entities(text: str) -> Dict[str, List[str]]:
    """Extract clinical entities (symptoms, diagnoses, and treatments) using spaCy NLP.

    Falls back to dictionary keyword heuristics for robustness.
    """
    symptoms = []
    diagnoses = []
    treatments = []

    if HAS_SPACY:
        try:
            nlp = get_spacy_nlp()
            doc = nlp(text)
            
            # Simple POS & token pattern matching on doc
            # Find noun chunks that might represent clinical conditions
            for chunk in doc.noun_chunks:
                chk_lower = chunk.text.lower()
                # Check match in symptom dictionary
                for sym in KNOWN_SYMPTOMS:
                    if sym in chk_lower and sym.capitalize() not in symptoms:
                        symptoms.append(sym.capitalize())
                # Check match in diagnosis dictionary
                for diag in KNOWN_DIAGNOSES:
                    if diag in chk_lower and diag.capitalize() not in diagnoses:
                        diagnoses.append(diag.capitalize())
                # Check match in medicine dictionary
                for med in KNOWN_MEDS:
                    if med.lower() in chk_lower and med.capitalize() not in treatments:
                        treatments.append(med.capitalize())
        except Exception as e:
            print(f"spaCy NER analysis failed: {e}. Falling back to standard keyword match.")

    # Apply direct word-level heuristics in case doc-chunking skipped it
    text_lower = text.lower()
    for sym in KNOWN_SYMPTOMS:
        if sym in text_lower and sym.capitalize() not in symptoms:
            symptoms.append(sym.capitalize())
    for diag in KNOWN_DIAGNOSES:
        if diag in text_lower and diag.capitalize() not in diagnoses:
            diagnoses.append(diag.capitalize())
    for med in KNOWN_MEDS:
        if med.lower() in text_lower and med.capitalize() not in treatments:
            treatments.append(med.capitalize())

    return {
        "symptoms": sorted(symptoms),
        "diagnoses": sorted(diagnoses),
        "treatments": sorted(treatments)
    }

def extract_medicine(text: str) -> List[str]:
    """Helper method for legacy code compatibility. Retrieves extracted treatments."""
    entities = extract_clinical_entities(text)
    return entities.get("treatments", [])

def analyze_clinical_completeness(text: str) -> Dict[str, Any]:
    """Analyze if the consultation conversation meets standard clinical completeness domains.

    Tracks: History of Present Illness (OLD CART), Allergies, Current Medications, Family/Social History.
    """
    text_lower = text.lower()
    
    # 1. HPI (Onset, Severity, Location, Duration)
    hpi_keywords = ["onset", "start", "when", "pain scale", "mild", "severe", "moderate", "where", "location", "days", "weeks", "hours"]
    hpi_met = any(kw in text_lower for kw in hpi_keywords)
    
    # 2. Allergies Check
    allergy_keywords = ["allergy", "allergies", "allergic", "reaction", "side effect"]
    allergy_met = any(kw in text_lower for kw in allergy_keywords)
    
    # 3. Current Medications Check
    meds_keywords = ["medication", "medications", "prescriptions", "taking any", "current drugs", "pills", "tablets", "inhaler"]
    meds_met = any(kw in text_lower for kw in meds_keywords)
    
    # 4. Family or Social History Check
    social_keywords = ["smoke", "smoking", "alcohol", "drink", "family history", "parents", "genetics", "exercise", "diet"]
    social_met = any(kw in text_lower for kw in social_keywords)
    
    score = sum([hpi_met, allergy_met, meds_met, social_met])
    
    return {
        "completeness_score": f"{score}/4",
        "score_percentage": int((score / 4) * 100),
        "checklist": {
            "history_of_present_illness": "Met" if hpi_met else "Unmet",
            "allergies_reviewed": "Met" if allergy_met else "Unmet",
            "current_medications_reviewed": "Met" if meds_met else "Unmet",
            "family_social_history_reviewed": "Met" if social_met else "Unmet"
        }
    }

def check_drug_safety_alerts(medicines: List[str]) -> List[Dict[str, str]]:
    """Analyzes the extracted medicines to generate critical patient safety alerts

    and flag drug duplication/interaction warnings.
    """
    alerts = []
    meds_lower = [m.lower() for m in medicines]
    
    # Alert 1: Dual NSAID therapy (e.g. Ibuprofen and Aspirin together)
    nsaids = ["ibuprofen", "aspirin", "naproxen", "diclofenac", "meloxicam", "celecoxib"]
    active_nsaids = [m for m in meds_lower if m in nsaids]
    if len(active_nsaids) > 1:
        alerts.append({
            "severity": "High",
            "category": "Therapeutic Duplication",
            "message": f"Concomitant use of multiple NSAIDs ({', '.join([m.capitalize() for m in active_nsaids])}) detected. Increases risk of GI bleed and renal toxicity."
        })
        
    # Alert 2: Paracetamol/Acetaminophen dose warnings
    paracetamol_terms = ["paracetamol", "acetaminophen", "tylenol", "panadol"]
    active_paracetamol = [m for m in meds_lower if m in paracetamol_terms]
    if active_paracetamol:
        alerts.append({
            "severity": "Medium",
            "category": "Dosage Warning",
            "message": "Paracetamol/Acetaminophen detected. Patient must be cautioned not to exceed 4,000mg/day to prevent acute hepatotoxicity."
        })
        
    # Alert 3: ACE Inhibitor and Beta Blocker combination alert (Lisinopril + Metoprolol)
    if "lisinopril" in meds_lower and ("metoprolol" in meds_lower or "atenolol" in meds_lower or "carvedilol" in meds_lower):
        alerts.append({
            "severity": "Medium",
            "category": "Drug Interaction",
            "message": "Combination of ACE Inhibitor (Lisinopril) and Beta Blocker detected. Monitor blood pressure and heart rate closely for additive hypotensive effects."
        })
        
    # Alert 4: Amoxicillin/Antibiotic counseling
    antibiotics = ["amoxicillin", "penicillin", "azithromycin", "ciprofloxacin", "doxycycline"]
    active_antibiotics = [m for m in meds_lower if m in antibiotics]
    if active_antibiotics:
        alerts.append({
            "severity": "Low",
            "category": "Counseling Warning",
            "message": f"Antibiotic therapy ({', '.join([m.capitalize() for m in active_antibiotics])}) detected. Counseling should emphasize completing the full course as directed."
        })
        
    return alerts

def process_conversation(file_path: str, doctor_name: str = None, patient_id: str = None) -> Dict[str, Any]:
    """High-level clinical AI processing pipeline.

    1. Transcribes audio with Whisper
    2. Separates speakers into Doctor and Patient using pyannote speaker diarization / LLM fallbacks
    3. Extracts clinical entities (symptoms, diagnoses, treatments) using spaCy NLP
    4. Runs Clinical Checklist and Completeness scoring
    5. Performs Drug-Drug Interaction and safety evaluations
    6. Generates full SOAP medical note structure using OpenAI API
    """
    try:
        # 1) Transcribe audio using Faster Whisper and local ASR
        if file_path and os.path.exists(file_path):
            transcription_result = openai_client.transcribe_audio(file_path)
            transcript = transcription_result.get("text", "")

            chunks = []
            for segment in transcription_result.get("chunks", []):
                text_seg = segment.get("text", "").strip()
                if text_seg:
                    chunks.append({
                        "timestamp": (segment.get("start", 0.0), segment.get("end", 0.0)),
                        "text": text_seg,
                    })
            transcription_result["chunks"] = chunks
        else:
            # Placeholder transcript if audio file is missing or ASR failed
            transcript = "[Placeholder Audio Transcript] Hello Doctor. I've been feeling extremely dizzy and having a severe headache since yesterday. Let's see, I took Ibuprofen and Paracetamol, but it's not going away."
            transcription_result = {
                "text": transcript,
                "chunks": [
                    {"timestamp": (0.0, 3.5), "text": "Hello Doctor. I've been feeling extremely dizzy and having a severe headache since yesterday."},
                    {"timestamp": (3.6, 7.8), "text": "Let's see, I took Ibuprofen and Paracetamol, but it's not going away."}
                ]
            }

        # 2) Speaker separation (using OpenAIClient audio/text diarization)
        conversation = openai_client.separate_speakers(
            transcription_result, 
            file_path, 
            doctor_name=doctor_name, 
            patient_id=patient_id
        )

        # 3) Extract clinical entities using spaCy NLP
        clinical_entities = extract_clinical_entities(transcript)
        extracted_symptoms = clinical_entities.get("symptoms", [])
        extracted_medicines = openai_client.extract_medications(transcript)
        medicines_names = [m.get("name", "") for m in extracted_medicines if isinstance(m, dict)] if extracted_medicines else clinical_entities.get("treatments", [])
        extracted_diagnoses = clinical_entities.get("diagnoses", [])
        
        # 4) Run clinical checklist and completeness assessment
        clinical_checklist = analyze_clinical_completeness(transcript)
        
        # 5) Analyze drug safety interactions
        drug_safety = check_drug_safety_alerts(medicines_names)

        # 6) Generate SOAP note using OpenAI/Ollama
        soap_note = openai_client.generate_soap(conversation)

        # 7) Determine Urgency Level based on clinical symptoms
        urgency_level = "Low"
        text_lower = transcript.lower()
        if any(w in text_lower for w in ["chest pain", "breathing", "severe", "critical", "stroke", "unconscious", "high fever", "crushing"]):
            urgency_level = "High"
        elif any(w in text_lower for w in ["dizzy", "headache", "pain scale 6", "pain scale 7", "vomiting", "bleeding"]):
            urgency_level = "Medium"

        or_data = {
            "doctor_name": doctor_name,
            "patient_id": patient_id,
            "transcript_line_count": len(transcript.splitlines()),
            "conversation_turns": {
                "doctor": len(conversation.get("doctor", [])),
                "patient": len(conversation.get("patient", [])),
            },
            "checklist_completeness": clinical_checklist["completeness_score"],
            "safety_alerts_count": len(drug_safety),
            "diarization_source": conversation.get("or_data", {}).get("source", "unknown")
        }

        formatted_dialogue = ""
        turns = conversation.get("turns", [])
        d_name = doctor_name if doctor_name else "Doctor"
        p_name = patient_id if patient_id else "Patient"
        
        if not turns:
            doctor_list = conversation.get("doctor", [])
            patient_list = conversation.get("patient", [])
            max_len = max(len(doctor_list), len(patient_list))
            for i in range(max_len):
                if i < len(doctor_list):
                    formatted_dialogue += f"{d_name}: {doctor_list[i].get('text', '')}\n"
                if i < len(patient_list):
                    formatted_dialogue += f"{p_name}: {patient_list[i].get('text', '')}\n"
        else:
            for turn in turns:
                speaker_role = turn.get('speaker', 'Unknown')
                speaker_name = d_name if speaker_role.lower() == 'doctor' else (p_name if speaker_role.lower() == 'patient' else speaker_role)
                formatted_dialogue += f"{speaker_name}: {turn.get('text', '')}\n"

        return {
            "status": "success",
            "conversation": conversation,
            "soap_note": soap_note,
            "raw_transcript": transcript,
            "formatted_transcript": formatted_dialogue.strip(),
            "symptoms": extracted_symptoms,
            "medicines": extracted_medicines,
            "diagnoses": extracted_diagnoses,
            "clinical_checklist": clinical_checklist,
            "drug_safety": drug_safety,
            "urgency_level": urgency_level,
            "or_data": or_data,
            "meta": {"doctor_name": doctor_name, "patient_id": patient_id},
        }
        
    except Exception as err:
        print(f"Error executing clinical pipeline: {err}")
        return {
            "status": "error",
            "error_message": str(err),
            "traceback": traceback.format_exc()
        }
