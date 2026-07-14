const mongoose = require('mongoose');

const SegmentSchema = new mongoose.Schema({
  speaker: { type: String, enum: ['Doctor', 'Patient'], required: true },
  speakerName: { type: String, default: '' },
  text: { type: String, required: true },
  timestamp: { type: Date, required: true },
  duration: { type: Number },
  sessionIndex: { type: Number },
});

const SoapNoteSchema = new mongoose.Schema({
  subjective: { type: String, default: '' },
  objective: { type: String, default: '' },
  assessment: { type: String, default: '' },
  plan: { type: String, default: '' }
});

const ConversationSchema = new mongoose.Schema({
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  doctorName: { type: String, required: true },
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  patientName: { type: String, required: true },
  dateTime: { type: Date, default: Date.now },
  audioFilePath: { type: String },
  rawTranscript: { type: String, default: '' },
  dialogueTranscript: { type: String, default: '' },
  summary: { type: String, default: '' },
  soapNote: { type: SoapNoteSchema, default: () => ({}) },
  extractedSymptoms: { type: [String], default: [] },
  extractedMedicines: { type: [String], default: [] },
  followUpNotes: { type: [String], default: [] },
  consentStatus: { type: Boolean, default: false },
  sessionStatus: { type: String, enum: ['active', 'completed', 'cancelled'], default: 'active' },
  urgencyLevel: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], default: 'Low' },
  segments: { type: [SegmentSchema], default: [] },
  keywords: { type: [String], default: [] },
}, { timestamps: true });

module.exports = mongoose.model('Conversation', ConversationSchema);
