const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const Conversation = require('../models/Conversation');
const Patient = require('../models/Patient');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();
const uploadPath = process.env.AUDIO_STORAGE_PATH || path.join(__dirname, '../../uploads/audio');
fs.mkdirSync(uploadPath, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadPath),
  filename: (req, file, cb) => {
    const filename = `${Date.now()}-${file.originalname}`;
    cb(null, filename);
  },
});
const upload = multer({ storage });

function resolveSpeaker(rawSpeaker, conversation) {
  const label = String(rawSpeaker || '').trim().toLowerCase();
  const doctorName = conversation.doctorName || 'Doctor';
  const patientName = conversation.patientName || 'Patient';

  if (label.includes('doctor') || label.includes('provider') || label.includes('dr.')) {
    return { speaker: 'Doctor', speakerName: doctorName };
  }
  if (label.includes('patient') || label.includes('client')) {
    return { speaker: 'Patient', speakerName: patientName };
  }
  if (label.includes('live') || label.includes('unknown') || label.includes('unidentified')) {
    const last = conversation.segments?.[conversation.segments.length - 1];
    const nextSpeaker = last?.speaker === 'Doctor' ? 'Patient' : 'Doctor';
    return {
      speaker: nextSpeaker,
      speakerName: nextSpeaker === 'Doctor' ? doctorName : patientName,
    };
  }

  return { speaker: 'Patient', speakerName: rawSpeaker || patientName };
}

function buildDialogueTranscript(conversation) {
  return (conversation.segments || [])
    .map((segment) => {
      const role = segment.speaker || 'Patient';
      const fallbackName = role === 'Doctor' ? conversation.doctorName : conversation.patientName;
      const name = segment.speakerName || fallbackName || role;
      return `${role} (${name}): ${segment.text || ''}`;
    })
    .filter(Boolean)
    .join('\n');
}

function buildConversationPayload(conversation) {
  const plain = conversation.toObject ? conversation.toObject() : conversation;
  const segments = (plain.segments || []).map((segment) => {
    const role = segment.speaker || 'Patient';
    const fallbackName = role === 'Doctor' ? plain.doctorName : plain.patientName;
    const speakerName = segment.speakerName || fallbackName || role;
    return {
      speaker: role,
      speakerName,
      text: segment.text || '',
      timestamp: segment.timestamp,
      duration: segment.duration,
      sessionIndex: segment.sessionIndex,
    };
  });

  return {
    id: String(plain._id || plain.id || ''),
    doctorId: plain.doctorId,
    doctorName: plain.doctorName,
    patientId: plain.patientId,
    patientName: plain.patientName,
    consentStatus: plain.consentStatus,
    sessionStatus: plain.sessionStatus,
    segments,
    rawTranscript: buildDialogueTranscript({ ...plain, segments }),
  };
}

function fallbackSummary(conversation) {
  const dialogue = buildDialogueTranscript(conversation);
  const text = dialogue.toLowerCase();
  const symptoms = ['headache', 'dizziness', 'fever', 'cough', 'nausea', 'vomiting', 'chest pain', 'shortness of breath', 'pain', 'fatigue']
    .filter((symptom) => text.includes(symptom));
  const symptomsText = symptoms.length ? symptoms.join(', ') : 'reported symptoms';

  return {
    summary: dialogue || 'Consultation completed.',
    soap_note: {
      subjective: `Conversation recorded between ${conversation.doctorName} and ${conversation.patientName}. Patient reports ${symptomsText}.`,
      objective: 'Objective examination details were not clearly recorded in the transcript.',
      assessment: symptoms.length ? `Clinical review needed for ${symptomsText}.` : 'Clinical assessment pending physician review.',
      plan: 'Review the saved doctor-patient transcript, confirm findings, and add treatment/follow-up instructions.',
    },
    extractedSymptoms: symptoms.map((symptom) => symptom.replace(/\b\w/g, (char) => char.toUpperCase())),
    extractedMedicines: [],
    followUpNotes: ['Review the completed consultation transcript.'],
    urgencyLevel: text.includes('chest pain') || text.includes('shortness of breath') ? 'High' : 'Low',
  };
}

// Helper to query Python AI microservice
async function generateSummary(conversation) {
  const payload = buildConversationPayload(conversation);
  try {
    const aiUrl = `${process.env.AI_SERVICE_URL || 'http://localhost:8001'}/analyze`;
    const response = await fetch(aiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversation: payload }),
    });
    if (!response.ok) {
      console.error('AI service error:', response.statusText);
      return fallbackSummary(payload);
    }
    const summary = await response.json();
    if (!summary.summary && !summary.soap_note?.subjective) {
      return fallbackSummary(payload);
    }
    return summary;
  } catch (error) {
    console.error('Summary generation failed:', error);
    return fallbackSummary(payload);
  }
}

// POST Start session (linked to patient)
router.post('/start', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Patients cannot initiate medical sessions' });
    }
    const { patientId, consentStatus } = req.body;
    const patient = await Patient.findById(patientId);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    const conversation = new Conversation({
      doctorId: req.user.userId,
      doctorName: req.user.name,
      patientId: patient._id,
      patientName: patient.name,
      consentStatus: !!consentStatus,
      sessionStatus: 'active',
    });

    await conversation.save();
    
    // Also update patient queue status to 'serving' if they were queued
    if (patient.queueStatus === 'queued') {
      patient.queueStatus = 'serving';
      patient.doctorId = req.user.userId;
      await patient.save();
    }

    res.status(201).json(conversation);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to start conversation session' });
  }
});

// POST Add segment/dialogue turn
router.post('/:sessionId/segment', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { sessionId } = req.params;
    const { speaker, speakerName, text, timestamp, duration, sessionIndex } = req.body;
    const conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    if (!conversation) return res.status(404).json({ error: 'Session not found' });

    const resolved = resolveSpeaker(speaker, conversation);
    const segment = {
      speaker: resolved.speaker,
      speakerName: speakerName || resolved.speakerName,
      text,
      timestamp: timestamp ? new Date(timestamp) : new Date(),
      duration,
      sessionIndex,
    };

    conversation.segments.push(segment);
    conversation.rawTranscript = buildDialogueTranscript(conversation);
    conversation.dialogueTranscript = conversation.rawTranscript;
    if (text) {
      conversation.keywords = [...new Set([...(conversation.keywords || []), ...text.toLowerCase().split(/\W+/).filter(Boolean)])];
    }
    await conversation.save();

    const io = req.app.get('socketio');
    if (io) {
      io.to(sessionId).emit('transcript-update', { sessionId, ...segment });
    }
    res.json({ success: true, sessionId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to add transcript segment' });
  }
});

// POST Upload audio file
router.post('/:sessionId/upload-audio', authenticateToken, upload.fields([{ name: 'file', maxCount: 1 }, { name: 'audio', maxCount: 1 }]), async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { sessionId } = req.params;
    const conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    if (!conversation) return res.status(404).json({ error: 'Session not found' });
    const uploadedFile = req.files?.file?.[0] || req.files?.audio?.[0];
    if (!uploadedFile) return res.status(400).json({ error: 'Audio file required' });

    const relativePath = path.relative(path.join(__dirname, '../..'), uploadedFile.path).replace(/\\/g, '/');
    conversation.audioFilePath = relativePath;
    await conversation.save();
    res.json({ success: true, filePath: relativePath });
  } catch (err) {
    res.status(500).json({ error: 'Audio upload failed' });
  }
});

// POST Finalize session and synthesize SOAP notes
router.post('/:sessionId/complete', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { sessionId } = req.params;
    const conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    if (!conversation) return res.status(404).json({ error: 'Session not found' });
    
    if (conversation.sessionStatus === 'completed' && conversation.soapNote?.subjective) {
      return res.json(conversation);
    }

    conversation.sessionStatus = 'completed';
    conversation.dateTime = conversation.dateTime || new Date();
    conversation.rawTranscript = buildDialogueTranscript(conversation);
    conversation.dialogueTranscript = conversation.rawTranscript;
    await conversation.save();

    // Call Python AI synthesis microservice
    const summary = await generateSummary(conversation);
    
    conversation.summary = summary.summary || summary.soap_note?.subjective || conversation.rawTranscript || 'Consultation completed.';
    conversation.soapNote = summary.soap_note || {};
    conversation.extractedSymptoms = summary.extractedSymptoms || [];
    conversation.extractedMedicines = summary.extractedMedicines || [];
    conversation.followUpNotes = summary.followUpNotes || [];
    conversation.urgencyLevel = summary.urgencyLevel || 'Low';
    await conversation.save();

    // Synchronize updates to Patient model (set primary diagnosis and criticality rating)
    const patient = await Patient.findById(conversation.patientId);
    if (patient) {
      patient.criticality = conversation.urgencyLevel;
      patient.queueStatus = 'completed'; // Served successfully
      if (summary.soap_note && summary.soap_note.assessment) {
        patient.disease = summary.soap_note.assessment;
      }
      await patient.save();
    }

    res.json(conversation);
  } catch (err) {
    console.error('Finalize error:', err);
    res.status(500).json({ error: 'AI finalization and synthesis failed' });
  }
});

// POST Regenerate SOAP notes and AI synthesis based on current segments
router.post('/:sessionId/regenerate', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { sessionId } = req.params;
    const conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    if (!conversation) return res.status(404).json({ error: 'Session not found' });

    // Call Python AI synthesis microservice using existing or updated segments
    const summary = await generateSummary(conversation);
    
    conversation.rawTranscript = buildDialogueTranscript(conversation);
    conversation.dialogueTranscript = conversation.rawTranscript;
    conversation.summary = summary.summary || summary.soap_note?.subjective || conversation.rawTranscript || '';
    conversation.soapNote = summary.soap_note || {};
    conversation.extractedSymptoms = summary.extractedSymptoms || [];
    conversation.extractedMedicines = summary.extractedMedicines || [];
    conversation.followUpNotes = summary.followUpNotes || [];
    conversation.urgencyLevel = summary.urgencyLevel || 'Normal';
    await conversation.save();

    // Sync to patient
    const patient = await Patient.findById(conversation.patientId);
    if (patient) {
      patient.criticality = conversation.urgencyLevel;
      if (summary.soap_note && summary.soap_note.assessment) {
        patient.disease = summary.soap_note.assessment;
      }
      await patient.save();
    }

    res.json(conversation);
  } catch (err) {
    console.error('Regenerate error:', err);
    res.status(500).json({ error: 'AI regeneration and synthesis failed' });
  }
});

// PUT Edit SOAP notes and session info
router.put('/:sessionId', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { sessionId } = req.params;
    const { soapNote, extractedSymptoms, extractedMedicines, followUpNotes, urgencyLevel, summary, segments } = req.body;
    
    const conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    if (!conversation) return res.status(404).json({ error: 'Session not found' });

    if (Array.isArray(segments)) {
      conversation.segments = segments.map((segment) => {
        const resolved = resolveSpeaker(segment.speaker, conversation);
        return {
          speaker: resolved.speaker,
          speakerName: segment.speakerName || resolved.speakerName,
          text: segment.text || '',
          timestamp: segment.timestamp ? new Date(segment.timestamp) : new Date(),
          duration: segment.duration,
          sessionIndex: segment.sessionIndex,
        };
      });
      conversation.rawTranscript = buildDialogueTranscript(conversation);
      conversation.dialogueTranscript = conversation.rawTranscript;
    }
    if (soapNote) conversation.soapNote = soapNote;
    if (extractedSymptoms) conversation.extractedSymptoms = extractedSymptoms;
    if (extractedMedicines) conversation.extractedMedicines = extractedMedicines;
    if (followUpNotes) conversation.followUpNotes = followUpNotes;
    if (urgencyLevel) conversation.urgencyLevel = urgencyLevel;
    if (summary !== undefined) conversation.summary = summary;

    await conversation.save();

    // Synchronize to patient
    const patient = await Patient.findById(conversation.patientId);
    if (patient) {
      if (urgencyLevel) patient.criticality = urgencyLevel;
      if (soapNote && soapNote.assessment) {
        patient.disease = soapNote.assessment;
      }
      await patient.save();
    }

    res.json(conversation);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update session details' });
  }
});

// GET Consultation History List (Role-secured)
router.get('/history', authenticateToken, async (req, res) => {
  try {
    const { query, patientName, dateFrom, dateTo } = req.query;
    let filters = {};

    if (req.user.role === 'patient') {
      // Patients strictly view their OWN sessions
      const patientObj = await Patient.findOne({ patientId: req.user.patientId });
      if (!patientObj) return res.json([]);
      filters = { patientId: patientObj._id };
    } else {
      // Doctors view their own patients
      filters = { doctorId: req.user.userId };
      if (patientName) filters.patientName = { $regex: patientName, $options: 'i' };
    }

    if (query) filters.keywords = { $in: query.toLowerCase().split(/\W+/).filter(Boolean) };
    if (dateFrom || dateTo) filters.dateTime = {};
    if (dateFrom) filters.dateTime.$gte = new Date(dateFrom);
    if (dateTo) filters.dateTime.$lte = new Date(dateTo);

    const sessions = await Conversation.find(filters).sort({ dateTime: -1 });
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch sessions history' });
  }
});

// GET Specific Session detail (Role-secured)
router.get('/:sessionId', authenticateToken, async (req, res) => {
  try {
    const { sessionId } = req.params;
    let conversation;

    if (req.user.role === 'patient') {
      const patientObj = await Patient.findOne({ patientId: req.user.patientId });
      if (!patientObj) return res.status(404).json({ error: 'Patient not found' });
      
      conversation = await Conversation.findOne({ _id: sessionId, patientId: patientObj._id });
    } else {
      conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    }

    if (!conversation) return res.status(404).json({ error: 'Session not found' });
    res.json(conversation);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve session details' });
  }
});

module.exports = router;
