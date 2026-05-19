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

// Helper to query Python AI microservice
async function generateSummary(conversation) {
  try {
    const aiUrl = `${process.env.AI_SERVICE_URL || 'http://localhost:8001'}/analyze`;
    const response = await fetch(aiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversation }),
    });
    if (!response.ok) {
      console.error('AI service error:', response.statusText);
      return { summary: '', soap_note: {}, extractedSymptoms: [], extractedMedicines: [], followUpNotes: [], urgencyLevel: 'Normal' };
    }
    return await response.json();
  } catch (error) {
    console.error('Summary generation failed:', error);
    return { summary: '', soap_note: {}, extractedSymptoms: [], extractedMedicines: [], followUpNotes: [], urgencyLevel: 'Normal' };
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
    const { speaker, text, timestamp, duration, sessionIndex } = req.body;
    const conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    if (!conversation) return res.status(404).json({ error: 'Session not found' });

    conversation.segments.push({ speaker, text, timestamp: timestamp ? new Date(timestamp) : new Date(), duration, sessionIndex });
    if (text) {
      conversation.keywords = [...new Set([...(conversation.keywords || []), ...text.toLowerCase().split(/\W+/).filter(Boolean)])];
    }
    await conversation.save();

    const io = req.app.get('socketio');
    if (io) {
      io.to(sessionId).emit('transcript-update', { sessionId, speaker, text, timestamp, duration });
    }
    res.json({ success: true, sessionId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to add transcript segment' });
  }
});

// POST Upload audio file
router.post('/:sessionId/upload-audio', authenticateToken, upload.single('audio'), async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { sessionId } = req.params;
    const conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    if (!conversation) return res.status(404).json({ error: 'Session not found' });
    if (!req.file) return res.status(400).json({ error: 'Audio file required' });

    const relativePath = path.relative(path.join(__dirname, '../..'), req.file.path).replace(/\\/g, '/');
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
    
    if (conversation.sessionStatus === 'completed') {
      return res.status(400).json({ error: 'Session already completed' });
    }

    conversation.sessionStatus = 'completed';
    conversation.dateTime = conversation.dateTime || new Date();
    await conversation.save();

    // Call Python AI synthesis microservice
    const summary = await generateSummary(conversation);
    
    conversation.summary = summary.summary || '';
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
    
    conversation.summary = summary.summary || '';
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
    const { soapNote, extractedSymptoms, extractedMedicines, followUpNotes, urgencyLevel, summary } = req.body;
    
    const conversation = await Conversation.findOne({ _id: sessionId, doctorId: req.user.userId });
    if (!conversation) return res.status(404).json({ error: 'Session not found' });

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
