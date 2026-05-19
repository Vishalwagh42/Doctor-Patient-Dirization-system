const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  role: { type: String, default: 'doctor' }, // 'doctor' or 'patient'
  photo: { type: String, default: '' }, // Path to uploaded avatar
  phone: { type: String, default: '' },
  gender: { type: String, default: '' },
  age: { type: Number, default: null },
  patientId: { type: String, default: '' } // Unique auto-generated patient ID PAT-XXXX
}, { timestamps: true });

module.exports = mongoose.model('User', UserSchema);
