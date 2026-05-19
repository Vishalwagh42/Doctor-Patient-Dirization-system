# Doctor-Patient Conversation Diarization System

A full-stack AI-powered system for live doctor-patient conversation capture, speaker diarization, transcription, and medical summary generation.

## Structure

- `frontend/`: React UI application
- `backend/`: Node.js + Express REST API with JWT auth and MongoDB persistence
- `ai-service/`: Python FastAPI microservice for speech-to-text, speaker diarization, and medical NLP

## Local Setup

1. Install Node.js 18+ and Python 3.11+.
2. Start MongoDB locally or use MongoDB Atlas.

### Backend

```bash
cd backend
npm install
cp .env.example .env
# update .env values
npm run dev
```

### Frontend

```bash
cd frontend
npm install
npm start
```

### AI Service

```bash
cd ai-service
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python run.py
```

### Run everything together

From the project root:

```bash
npm install
npm run install-all
npm run start
```

This will launch:
- backend on `http://localhost:8000`
- frontend on `http://localhost:3000`
- AI service on `http://localhost:8001`

## Demo Flow

1. Login as doctor
2. Create/select a patient session
3. Start live recording
4. Watch the transcript and speaker labels appear in real time
5. End session, store audio, transcript, and AI summary
6. Search and review previous sessions
