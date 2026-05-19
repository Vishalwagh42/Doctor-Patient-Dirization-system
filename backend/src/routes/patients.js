const express = require('express');
const { body, validationResult } = require('express-validator');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Patient = require('../models/Patient');
const Conversation = require('../models/Conversation');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Setup Multer for medical report uploads (PDFs, Images)
const reportStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = './uploads/reports';
    if (!fs.existsSync(dir)){
      fs.mkdirSync(dir, { recursive: true });
    }
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, `report-${req.params.patientId}-${Date.now()}${path.extname(file.originalname)}`);
  }
});
const uploadReport = multer({ storage: reportStorage });

// Helper to auto-generate unique patient ID
async function generatePatientId() {
  const year = new Date().getFullYear();
  let code = '';
  let exists = true;
  
  while (exists) {
    const random = Math.floor(1000 + Math.random() * 9000);
    code = `PAT-${year}-${random}`;
    const found = await Patient.findOne({ patientId: code });
    if (!found) exists = false;
  }
  return code;
}

// GET own patient record (For Patient Dashboard)
router.get('/my-record', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'patient') {
      return res.status(403).json({ error: 'Access denied: Only patients can access this route' });
    }
    const patient = await Patient.findOne({ patientId: req.user.patientId });
    if (!patient) {
      return res.status(404).json({ error: 'Patient medical record not found' });
    }
    res.json(patient);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve patient medical record' });
  }
});

// GET own sessions (For Patient Dashboard)
router.get('/my-sessions', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'patient') {
      return res.status(403).json({ error: 'Access denied' });
    }
    const patient = await Patient.findOne({ patientId: req.user.patientId });
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    const sessions = await Conversation.find({ patientId: patient._id }).sort({ dateTime: -1 });
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve sessions' });
  }
});

// GET Hospital Queue (Patients waiting for a doctor)
router.get('/queue', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Patients cannot access the queue list' });
    }
    const queue = await Patient.find({ queueStatus: 'queued' }).sort({ queueTime: 1 });
    res.json(queue);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch hospital queue' });
  }
});

// POST Link/Serve queued patient
router.post('/serve/:patientId', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Patients cannot serve queue items' });
    }
    const { patientId } = req.params;
    const patient = await Patient.findById(patientId);
    
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    
    patient.doctorId = req.user.userId;
    patient.queueStatus = 'serving';
    await patient.save();
    
    res.json({ message: 'Patient selection success. Now serving patient.', patient });
  } catch (err) {
    res.status(500).json({ error: 'Failed to serve patient from queue' });
  }
});

// GET all patients for logged-in doctor
router.get('/', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Patients cannot access general patient list' });
    }
    // Return all patients served or registered by this doctor
    const patients = await Patient.find({ 
      $or: [
        { doctorId: req.user.userId },
        { queueStatus: 'serving', doctorId: req.user.userId }
      ]
    }).sort({ createdAt: -1 });
    res.json(patients);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch patients list' });
  }
});

// POST Add New Patient manually by Doctor
router.post('/', authenticateToken, [ body('name').notEmpty() ], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const pId = await generatePatientId();
    const dobVal = req.body.dob ? new Date(req.body.dob) : null;
    let ageVal = req.body.age;
    
    if (dobVal && !ageVal) {
      const diff = Date.now() - dobVal.getTime();
      const ageDate = new Date(diff);
      ageVal = Math.abs(ageDate.getUTCFullYear() - 1970);
    }

    const patient = new Patient({
      name: req.body.name,
      email: req.body.email,
      patientId: pId,
      doctorId: req.user.userId,
      dob: dobVal,
      age: ageVal,
      gender: req.body.gender || '',
      phone: req.body.phone || '',
      criticality: req.body.criticality || 'Normal',
      disease: req.body.disease || '',
      queueStatus: 'none', // Added directly, not queued
      metadata: req.body.metadata || {},
    });
    
    await patient.save();
    res.status(201).json(patient);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create patient profile' });
  }
});

// POST Upload Medical Report (Blood Test, X-Ray) for a patient
router.post('/:patientId/reports', authenticateToken, uploadReport.single('reportFile'), async (req, res) => {
  try {
    const { patientId } = req.params;
    const { title, fileType } = req.body;
    
    const patient = await Patient.findById(patientId);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    
    if (req.user.role === 'patient' && patient.patientId !== req.user.patientId) {
      return res.status(403).json({ error: 'Access denied: You can only upload reports to your own record' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a physical report file' });
    }

    const reportObj = {
      title: title || 'Medical Report',
      fileType: fileType || 'pdf',
      filePath: `/uploads/reports/${req.file.filename}`,
      uploadedAt: new Date()
    };

    patient.reports.push(reportObj);
    await patient.save();

    res.json({ message: 'Medical report uploaded successfully', report: reportObj });
  } catch (err) {
    console.error('Report upload failed:', err);
    res.status(500).json({ error: 'Medical report upload failed' });
  }
});

// POST Set Follow Up calendar details and reminders
router.post('/:patientId/followup', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'patient') {
      return res.status(403).json({ error: 'Patients cannot set follow-up schedules' });
    }
    const { patientId } = req.params;
    const { nextVisitDate, reminders } = req.body;

    const patient = await Patient.findById(patientId);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    if (nextVisitDate) patient.nextVisitDate = new Date(nextVisitDate);
    if (reminders && Array.isArray(reminders)) {
      patient.followUpReminders = reminders;
    }

    await patient.save();
    res.json({ message: 'Follow-up timeline saved successfully', patient });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save follow-up scheduling' });
  }
});

// GET specific patient details
router.get('/:patientId', authenticateToken, async (req, res) => {
  try {
    const { patientId } = req.params;
    const patient = await Patient.findById(patientId);
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    
    // Privacy boundary
    if (req.user.role === 'patient' && patient.patientId !== req.user.patientId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json(patient);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve patient profile' });
  }
});

// GET specific patient history sessions
router.get('/:patientId/sessions', authenticateToken, async (req, res) => {
  try {
    const { patientId } = req.params;
    const patient = await Patient.findById(patientId);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    
    // Privacy boundary
    if (req.user.role === 'patient' && patient.patientId !== req.user.patientId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const sessions = await Conversation.find({ patientId }).sort({ dateTime: -1 });
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve sessions history' });
  }
});

module.exports = router;
