const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const dotenv = require('dotenv');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const User = require('../models/User');
const Patient = require('../models/Patient');
const { authenticateToken } = require('../middleware/auth');

dotenv.config();
const router = express.Router();

// Setup Multer for avatar photo uploads
const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = './uploads/avatars';
    if (!fs.existsSync(dir)){
      fs.mkdirSync(dir, { recursive: true });
    }
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, `avatar-${req.user ? req.user.userId : 'anonymous'}-${Date.now()}${path.extname(file.originalname)}`);
  }
});
const uploadAvatar = multer({ storage: avatarStorage });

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

// LOGIN Endpoint
router.post('/login', [
  body('email').isEmail(),
  body('password').isLength({ min: 6 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const token = jwt.sign(
    { userId: user._id, name: user.name, email: user.email, role: user.role, patientId: user.patientId }, 
    process.env.JWT_SECRET, 
    { expiresIn: '8h' }
  );

  res.json({ 
    token, 
    user: { 
      id: user._id, 
      name: user.name, 
      email: user.email, 
      role: user.role, 
      photo: user.photo,
      phone: user.phone,
      gender: user.gender,
      age: user.age,
      patientId: user.patientId 
    } 
  });
});

// REGISTER Endpoint (with automatic queue linking for patients)
router.post('/register', [
  body('name').notEmpty(),
  body('email').isEmail(),
  body('password').isLength({ min: 6 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { name, email, password, role } = req.body;
  const userRole = role || 'doctor';
  
  const existing = await User.findOne({ email });
  if (existing) {
    return res.status(409).json({ error: 'User already exists' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  
  let pId = '';
  if (userRole === 'patient') {
    // Check if a doctor has already created a patient record for this email manually
    const existingPatient = await Patient.findOne({ email });
    if (existingPatient) {
      pId = existingPatient.patientId;
    } else {
      pId = await generatePatientId();
    }
  }

  const user = new User({ 
    name, 
    email, 
    passwordHash, 
    role: userRole,
    patientId: pId
  });
  await user.save();

  // If registering as patient, automatically link or create Patient model in hospital queue
  if (userRole === 'patient') {
    const existingPatient = await Patient.findOne({ patientId: pId });
    if (!existingPatient) {
      const patientObj = new Patient({
        name,
        email,
        patientId: pId,
        queueStatus: 'queued',
        queueTime: new Date()
      });
      await patientObj.save();
    } else {
      // If it exists, ensure their queue status is active so the doctor sees them immediately
      existingPatient.queueStatus = 'queued';
      existingPatient.queueTime = new Date();
      await existingPatient.save();
    }
  }

  const token = jwt.sign(
    { userId: user._id, name: user.name, email: user.email, role: user.role, patientId: user.patientId }, 
    process.env.JWT_SECRET, 
    { expiresIn: '8h' }
  );

  res.status(201).json({ 
    token, 
    user: { 
      id: user._id, 
      name: user.name, 
      email: user.email, 
      role: user.role, 
      patientId: user.patientId 
    } 
  });
});

// GET PROFILE
router.get('/profile', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    
    // Find associated patient if relevant
    let linkedPatient = null;
    if (user.role === 'patient' && user.patientId) {
      linkedPatient = await Patient.findOne({ patientId: user.patientId });
    }

    res.json({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      photo: user.photo,
      phone: user.phone,
      gender: user.gender,
      age: user.age,
      patientId: user.patientId,
      patientData: linkedPatient
    });
  } catch (err) {
    res.status(500).json({ error: 'Profile fetch failure' });
  }
});

// UPDATE PROFILE (with photo upload)
router.put('/profile', authenticateToken, uploadAvatar.single('photo'), async (req, res) => {
  try {
    const { name, phone, gender, age, password } = req.body;
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    user.name = name || user.name;
    user.phone = phone !== undefined ? phone : user.phone;
    user.gender = gender !== undefined ? gender : user.gender;
    user.age = age !== undefined && age !== "" ? parseInt(age) : user.age;

    // Handle photo upload
    if (req.file) {
      user.photo = `/uploads/avatars/${req.file.filename}`;
    }

    // Handle password change
    if (password && password.length >= 6) {
      user.passwordHash = await bcrypt.hash(password, 10);
    }

    await user.save();

    // If patient user has no patientId yet, create one now.
    if (user.role === 'patient' && !user.patientId) {
      user.patientId = await generatePatientId();
      await user.save();
    }

    // Synchronize updates to Patient model if patient
    if (user.role === 'patient') {
      let patient = null;
      if (user.patientId) {
        patient = await Patient.findOne({ patientId: user.patientId });
      }

      if (!patient) {
        patient = new Patient({
          name: user.name,
          email: user.email,
          patientId: user.patientId,
          queueStatus: 'queued',
          queueTime: new Date(),
          phone: user.phone,
          gender: user.gender,
          age: user.age,
          photo: user.photo,
        });
      } else {
        patient.name = user.name;
        patient.phone = user.phone;
        patient.gender = user.gender;
        patient.age = user.age;
        if (user.photo) patient.photo = user.photo;
        if (!patient.queueTime) patient.queueTime = new Date();
      }
      await patient.save();
    }

    res.json({
      message: 'Profile updated successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        photo: user.photo,
        phone: user.phone,
        gender: user.gender,
        age: user.age,
        patientId: user.patientId
      }
    });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Profile update failure' });
  }
});

module.exports = router;
