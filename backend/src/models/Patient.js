const mongoose = require('mongoose');

const ReportSchema = new mongoose.Schema({
  title: { type: String, required: true }, // e.g. 'Blood Test', 'X-Ray'
  fileType: { type: String, default: 'pdf' }, // 'pdf' or 'image'
  filePath: { type: String, required: true },
  uploadedAt: { type: Date, default: Date.now }
});

const PatientSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String },
  patientId: { type: String, unique: true }, // Auto-generated PAT-XXXX code
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Optional, filled when served by a doctor
  dob: { type: Date },
  age: { type: Number },
  gender: { type: String },
  phone: { type: String },
  photo: { type: String, default: '' },
  criticality: { type: String, enum: ['Normal', 'Medium', 'High', 'Critical'], default: 'Normal' },
  disease: { type: String, default: '' }, // Extracted condition/diagnosis
  queueStatus: { type: String, enum: ['none', 'queued', 'serving', 'completed'], default: 'queued' },
  queueTime: { type: Date, default: Date.now },
  nextVisitDate: { type: Date },
  followUpReminders: { type: [String], default: [] },
  reports: { type: [ReportSchema], default: [] },
  metadata: { type: Object, default: {} },
}, { timestamps: true });

module.exports = mongoose.model('Patient', PatientSchema);
