import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { fetchSession, updateSession, uploadReport, saveFollowUp, regenerateSoap } from '../services/api';
import { getUser } from '../services/auth';
import { Stethoscope, Calendar, ArrowLeft, Heart, Sparkles, FileText, CheckCircle2, AlertCircle, Upload, Save, Play, ChevronRight, MessageSquare, Plus, Trash2 } from 'lucide-react';

const DetailPage = () => {
  const { sessionId } = useParams();
  const user = getUser();
  const isPatient = user?.role === 'patient';

  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  // SOAP state
  const [soapNote, setSoapNote] = useState({ subjective: '', objective: '', assessment: '', plan: '' });
  
  // Follow up state
  const [nextVisitDate, setNextVisitDate] = useState('');
  const [reminders, setReminders] = useState(['']);

  // Report upload state
  const [reportTitle, setReportTitle] = useState('');
  const [reportFile, setReportFile] = useState(null);
  const [uploadingReport, setUploadingReport] = useState(false);

  // Editable dialogue / segment state
  const [editableSegments, setEditableSegments] = useState([]);
  const [savingDialogue, setSavingDialogue] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const loadSession = async () => {
    try {
      const { data } = await fetchSession(sessionId);
      setSession(data);
      if (data.soapNote) {
        setSoapNote({
          subjective: data.soapNote.subjective || '',
          objective: data.soapNote.objective || '',
          assessment: data.soapNote.assessment || '',
          plan: data.soapNote.plan || ''
        });
      }
      if (data.segments) {
        setEditableSegments(data.segments);
      }
      
      // Load next visit if set
      if (data.patientId?.nextVisitDate) {
        setNextVisitDate(new Date(data.patientId.nextVisitDate).toISOString().split('T')[0]);
      }
      if (data.patientId?.followUpReminders && data.patientId.followUpReminders.length > 0) {
        setReminders(data.patientId.followUpReminders);
      }
    } catch (err) {
      setError('Unable to load consultation details.');
    }
  };

  useEffect(() => {
    loadSession();
  }, [sessionId]);

  const handleSoapChange = (field, val) => {
    setSoapNote(prev => ({ ...prev, [field]: val }));
  };

  const handleSegmentChange = (index, field, val) => {
    const updated = [...editableSegments];
    updated[index] = { ...updated[index], [field]: val };
    setEditableSegments(updated);
  };

  const handleAddSegment = () => {
    setEditableSegments(prev => [...prev, { speaker: 'Patient', text: '', timestamp: new Date().toISOString() }]);
  };

  const handleRemoveSegment = (index) => {
    const updated = editableSegments.filter((_, i) => i !== index);
    setEditableSegments(updated);
  };

  const handleSaveDialogue = async () => {
    setSavingDialogue(true);
    setError('');
    setSuccess('');
    try {
      await updateSession(sessionId, { segments: editableSegments });
      setSuccess('Dialogue transcript updated successfully!');
      setTimeout(() => setSuccess(''), 5000);
      await loadSession();
    } catch (err) {
      setError('Failed to update dialogue transcript.');
    } finally {
      setSavingDialogue(false);
    }
  };

  const handleRegenerateSoap = async () => {
    setRegenerating(true);
    setError('');
    setSuccess('');
    try {
      // Auto-save dialogue inputs first so AI analyzes the latest edited text
      await updateSession(sessionId, { segments: editableSegments });
      
      const { data } = await regenerateSoap(sessionId);
      setSession(data);
      if (data.soapNote) {
        setSoapNote({
          subjective: data.soapNote.subjective || '',
          objective: data.soapNote.objective || '',
          assessment: data.soapNote.assessment || '',
          plan: data.soapNote.plan || ''
        });
      }
      setSuccess('AI SOAP Notes successfully regenerated from the updated dialogue form!');
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      setError('AI SOAP regeneration failed. Ensure the local AI service is active.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleSaveSoap = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateSession(sessionId, { soapNote });
      setSuccess('SOAP notes saved successfully!');
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      setError('Failed to update SOAP notes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddReminder = () => {
    setReminders(prev => [...prev, '']);
  };

  const handleReminderChange = (index, val) => {
    const updated = [...reminders];
    updated[index] = val;
    setReminders(updated);
  };

  const handleSaveFollowUp = async () => {
    setError('');
    setSuccess('');
    const patientId = typeof session?.patientId === 'object' ? session.patientId._id : session?.patientId;
    if (!patientId) return;
    try {
      const filteredReminders = reminders.filter(r => r.trim() !== '');
      await saveFollowUp(patientId, { nextVisitDate, reminders: filteredReminders });
      setSuccess('Follow-up instructions and calendar date saved!');
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      console.error(err);
      setError(`Failed to save follow-up timelines: ${err.response?.data?.detail || err.message}`);
    }
  };

  const handleReportUploadSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!reportFile) {
      setError('Please choose a physical file to upload.');
      return;
    }
    const patientId = typeof session?.patientId === 'object' ? session.patientId._id : session?.patientId;
    if (!patientId) return;

    setUploadingReport(true);
    try {
      const formData = new FormData();
      formData.append('reportFile', reportFile);
      formData.append('title', reportTitle || 'Medical Diagnostic Report');
      
      const fileExt = reportFile.name.split('.').pop().toLowerCase();
      formData.append('fileType', ['png', 'jpg', 'jpeg'].includes(fileExt) ? 'image' : 'pdf');

      const patientId = typeof session?.patientId === 'object' ? session.patientId._id : session?.patientId;
      await uploadReport(patientId, formData);
      setSuccess('Radiology / blood test report added successfully!');
      setReportTitle('');
      setReportFile(null);
      // Reload session to reflect updated reports in sidebar if needed
      await loadSession();
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      console.error(err);
      setError(`Medical report upload failed: ${err.response?.data?.detail || err.message}`);
    } finally {
      setUploadingReport(false);
    }
  };

  const backendHost = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';
  const getUrgencyBadge = (level) => {
    const critColors = {
      'Critical': 'bg-red-100 text-red-700 border-red-200',
      'High': 'bg-orange-100 text-orange-700 border-orange-200',
      'Medium': 'bg-amber-100 text-amber-700 border-amber-200',
      'Normal': 'bg-green-100 text-green-700 border-green-200'
    };
    return critColors[level] || critColors['Normal'];
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      {/* Header breadcrumb row */}
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-200 pb-5 bg-white">
        <div className="flex items-center gap-4">
          <Link to="/dashboard" className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 hover:text-medical-600 hover:bg-medical-50 hover:shadow-sm transition-all">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">Clinical Consultation Sheet</h1>
              {session?.urgencyLevel && (
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${getUrgencyBadge(session.urgencyLevel)}`}>
                  {session.urgencyLevel}
                </span>
              )}
            </div>
            <p className="text-slate-550 font-medium mt-1">Patient Name: <strong className="text-slate-800">{session?.patientName}</strong></p>
          </div>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <Link to={`/session/${sessionId}/summary`} className="btn-secondary flex-1 sm:flex-none flex items-center justify-center gap-2 border border-slate-200">
            <Sparkles size={16} /> View AI Summary
          </Link>
        </div>
      </header>

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm font-medium border border-red-100 flex items-center gap-2">
          <AlertCircle size={20} />
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-50 text-green-700 p-4 rounded-xl text-sm font-medium border border-green-100 flex items-center gap-2">
          <CheckCircle2 size={20} />
          {success}
        </div>
      )}

      {session && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Left Columns - SOAP Notes and Media Player */}
          <div className="lg:col-span-2 space-y-8">
            
            {/* Interactive SOAP Sheet */}
            <section className="card p-6 bg-white border border-slate-200 shadow-sm">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                    <Stethoscope className="text-medical-500" />
                    SOAP Clinical Evaluation
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isPatient ? 'Official medical diagnostic details generated by AI.' : 'Edit AI suggested SOAP note values below and save changes.'}
                  </p>
                </div>
                {!isPatient && (
                  <button 
                    onClick={handleSaveSoap}
                    disabled={saving}
                    className="btn-primary py-2 px-4 shadow-medical-500/10 hover:shadow-medical-500/25 flex items-center gap-1.5 text-xs"
                  >
                    <Save size={14} /> {saving ? 'Saving...' : 'Save SOAP Notes'}
                  </button>
                )}
              </div>

              {/* SOAP Textareas */}
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-bold text-medical-700 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-medical-50 text-medical-600 flex items-center justify-center font-extrabold text-[10px]">S</span>
                    Subjective (Patient narrative, history, symptoms)
                  </label>
                  <textarea 
                    value={soapNote.subjective}
                    onChange={(e) => handleSoapChange('subjective', e.target.value)}
                    disabled={isPatient}
                    rows={4}
                    placeholder="Describe patient narratives, complaints, symptoms, duration..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all font-medium text-slate-700 disabled:bg-slate-50/50 disabled:text-slate-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-medical-700 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-medical-50 text-medical-600 flex items-center justify-center font-extrabold text-[10px]">O</span>
                    Objective (Physiological data, vitals, clinical exams)
                  </label>
                  <textarea 
                    value={soapNote.objective}
                    onChange={(e) => handleSoapChange('objective', e.target.value)}
                    disabled={isPatient}
                    rows={4}
                    placeholder="Document blood pressure, temperature, radiology results, visual assessments..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all font-medium text-slate-700 disabled:bg-slate-50/50 disabled:text-slate-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-medical-700 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-medical-50 text-medical-600 flex items-center justify-center font-extrabold text-[10px]">A</span>
                    Assessment (Clinical diagnosis, urgency rating)
                  </label>
                  <textarea 
                    value={soapNote.assessment}
                    onChange={(e) => handleSoapChange('assessment', e.target.value)}
                    disabled={isPatient}
                    rows={4}
                    placeholder="Primary diagnostic classification, severity grading, active symptoms summary..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all font-medium text-slate-700 disabled:bg-slate-50/50 disabled:text-slate-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-medical-700 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-medical-50 text-medical-600 flex items-center justify-center font-extrabold text-[10px]">P</span>
                    Plan (Treatment steps, prescriptions, timeline)
                  </label>
                  <textarea 
                    value={soapNote.plan}
                    onChange={(e) => handleSoapChange('plan', e.target.value)}
                    disabled={isPatient}
                    rows={4}
                    placeholder="Describe medication names, dosages, therapy regimes, radiology referrals, calendar dates..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all font-medium text-slate-700 disabled:bg-slate-50/50 disabled:text-slate-600"
                  />
                </div>
              </div>
            </section>

            {/* Audio Recording & Dialogue expanded panel */}
            <section className="card p-6 bg-white border border-slate-200 shadow-sm">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                    <MessageSquare className="text-medical-500" />
                    Dialogue Transcript & Audio
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isPatient 
                      ? 'Secure, encrypted dialogue recording.' 
                      : 'Correct speech typos, toggle speakers, and automatically regenerate SOAP notes below.'}
                  </p>
                </div>
                {!isPatient && (
                  <div className="flex gap-2 w-full sm:w-auto">
                    <button
                      onClick={handleSaveDialogue}
                      disabled={savingDialogue}
                      className="btn-secondary py-2 px-3 flex items-center justify-center gap-1.5 text-xs font-bold border border-slate-200 shadow-sm"
                    >
                      <Save size={14} />
                      {savingDialogue ? 'Saving...' : 'Save Dialogue'}
                    </button>
                    <button
                      onClick={handleRegenerateSoap}
                      disabled={regenerating}
                      className="btn-primary py-2 px-3 flex items-center justify-center gap-1.5 text-xs font-bold shadow-md shadow-medical-500/10 hover:shadow-medical-500/25"
                    >
                      <Sparkles size={14} />
                      {regenerating ? 'Regenerating AI SOAP...' : 'Regenerate AI SOAP'}
                    </button>
                  </div>
                )}
              </div>
              
              {session.audioFilePath && (
                <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl mb-6">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2 flex items-center gap-1"><Play size={10} /> Session Audio Recording</span>
                  <audio controls src={`${backendHost}/${session.audioFilePath}`} className="w-full animate-in fade-in duration-300" />
                </div>
              )}

              {/* Dialogue Transcript Display */}
              <div className="max-h-[500px] overflow-y-auto space-y-4 border border-slate-100 rounded-2xl p-4 bg-slate-50/40">
                {isPatient ? (
                  // Secure Static Read-only view for patients
                  session.segments && session.segments.length > 0 ? (
                    session.segments.map((seg, idx) => {
                      const isDoctor = seg.speaker === 'Doctor';
                      return (
                        <div 
                          key={idx} 
                          className={`p-3.5 rounded-2xl max-w-[80%] border shadow-sm transition-all animate-in fade-in slide-in-from-bottom-2 ${
                            isDoctor 
                              ? 'bg-medical-50 border-medical-100 text-medical-950 ml-auto rounded-tr-sm' 
                              : 'bg-white border-slate-200 text-slate-800 mr-auto rounded-tl-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4 mb-1 text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                            <span className={isDoctor ? 'text-medical-600' : 'text-slate-550'}>{seg.speaker}</span>
                            {seg.timestamp && <span>{new Date(seg.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>}
                          </div>
                          <p className="text-sm font-semibold leading-relaxed">{seg.text}</p>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-center italic text-slate-400 py-6">No transcript segments processed.</p>
                  )
                ) : (
                  // Highly Interactive, Editable Dialogue Form for Doctors
                  <div className="space-y-4">
                    {editableSegments.length === 0 ? (
                      <div className="p-8 text-center bg-white rounded-xl border border-dashed border-slate-200">
                        <MessageSquare className="text-slate-300 mx-auto mb-2" size={32} />
                        <p className="text-sm font-bold text-slate-500">No dialogue turns recorded yet</p>
                        <p className="text-xs text-slate-400 mt-1">Click the button below to add your first conversation line.</p>
                      </div>
                    ) : (
                      editableSegments.map((seg, idx) => {
                        const isDoc = seg.speaker === 'Doctor';
                        return (
                          <div 
                            key={idx} 
                            className={`p-4 rounded-2xl border transition-all duration-300 shadow-sm flex flex-col md:flex-row gap-3 items-start md:items-center ${
                              isDoc 
                                ? 'bg-medical-50/70 border-medical-150' 
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            {/* Dialogue Speaker Role Switcher */}
                            <div className="flex flex-row md:flex-col gap-1.5 flex-shrink-0 min-w-[100px] w-full md:w-auto">
                              <button
                                type="button"
                                onClick={() => handleSegmentChange(idx, 'speaker', 'Doctor')}
                                className={`flex-1 md:flex-none py-1.5 px-3 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all duration-200 ${
                                  isDoc 
                                    ? 'bg-medical-600 text-white shadow-sm' 
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                                }`}
                              >
                                Doctor
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSegmentChange(idx, 'speaker', 'Patient')}
                                className={`flex-1 md:flex-none py-1.5 px-3 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all duration-200 ${
                                  !isDoc 
                                    ? 'bg-slate-800 text-white shadow-sm' 
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                                }`}
                              >
                                Patient
                              </button>
                            </div>

                            {/* Dialogue Editable input */}
                            <div className="flex-1 w-full">
                              <textarea
                                value={seg.text}
                                onChange={(e) => handleSegmentChange(idx, 'text', e.target.value)}
                                rows={2}
                                placeholder="Enter spoken clinical words..."
                                className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-medical-500 outline-none transition-all resize-none shadow-inner"
                              />
                            </div>

                            {/* Delete Turn Action */}
                            <button
                              type="button"
                              onClick={() => handleRemoveSegment(idx)}
                              className="p-2 text-slate-400 hover:text-red-500 rounded-xl hover:bg-red-50 transition-all self-end md:self-auto flex-shrink-0"
                              title="Delete dialogue line"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        );
                      })
                    )}

                    {/* Add dialogue row controls */}
                    <button
                      type="button"
                      onClick={handleAddSegment}
                      className="w-full py-3 bg-white hover:bg-slate-50 text-medical-600 border border-dashed border-slate-250 hover:border-medical-400 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all shadow-sm"
                    >
                      <Plus size={14} />
                      Add Dialogue Turn
                    </button>
                  </div>
                )}
              </div>
            </section>

          </div>

          {/* Right Column - Timeline, Medical Report Uploads */}
          <div className="space-y-8">
            
            {/* Follow-up Timeline & Calendar Scheduling (Doctors only) */}
            <section className="card p-6 bg-white border border-slate-200 shadow-sm">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <Calendar className="text-medical-500" size={20} />
                  Follow-up timeline
                </h3>
                {!isPatient && (
                  <button 
                    onClick={handleSaveFollowUp}
                    className="btn-primary py-2 px-4 shadow-md text-xs font-bold flex items-center gap-2"
                    title="Send Schedule to Patient"
                  >
                    <Save size={14} /> Send to Patient
                  </button>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-1.5">Next Visit Date</label>
                  <input 
                    type="date" 
                    value={nextVisitDate}
                    onChange={(e) => setNextVisitDate(e.target.value)}
                    disabled={isPatient}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-sm focus:ring-2 focus:ring-medical-500 outline-none transition-all font-bold text-slate-700 disabled:bg-slate-50/50"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest">Active Care Reminders</label>
                    {!isPatient && (
                      <button 
                        type="button" 
                        onClick={handleAddReminder}
                        className="text-[10px] text-medical-600 hover:text-medical-700 font-bold hover:underline"
                      >
                        + Add Line
                      </button>
                    )}
                  </div>
                  {reminders.map((reminder, idx) => (
                    <input 
                      key={idx}
                      type="text" 
                      value={reminder}
                      onChange={(e) => handleReminderChange(idx, e.target.value)}
                      disabled={isPatient}
                      placeholder={`Instruction #${idx+1} (e.g. blood panel panel)`}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs focus:ring-2 focus:ring-medical-500 outline-none transition-all font-semibold text-slate-700 disabled:bg-slate-50/50"
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* Medical Reports Center (Rad file uploading for Doctors, display vault for Patients) */}
            <section className="card p-6 bg-white border border-slate-200 shadow-sm">
              <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2 mb-4">
                <FileText className="text-blue-500" size={20} />
                Medical Report Vault
              </h3>

              {!isPatient && (
                <form onSubmit={handleReportUploadSubmit} className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-3 mb-5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Upload New Report</span>
                  
                  <input 
                    type="text" 
                    value={reportTitle}
                    onChange={(e) => setReportTitle(e.target.value)}
                    placeholder="Report Title (e.g. Chest X-Ray)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-1.5 px-3 text-xs outline-none focus:ring-2 focus:ring-medical-500 transition-all font-semibold"
                    required
                  />

                  <div className="relative border border-dashed border-slate-200 rounded-xl p-3 bg-white text-center hover:bg-slate-50 transition-colors cursor-pointer">
                    <input 
                      type="file" 
                      onChange={(e) => setReportFile(e.target.files[0])}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      required
                    />
                    <Upload size={18} className="mx-auto text-slate-400 mb-1" />
                    <span className="text-[10px] font-bold text-slate-500 block truncate">
                      {reportFile ? reportFile.name : 'Select PDF or Image'}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={uploadingReport}
                    className="w-full py-2 bg-blue-500 hover:bg-blue-600 disabled:bg-slate-300 text-white font-bold rounded-xl text-xs shadow-sm shadow-blue-500/10 transition-all"
                  >
                    {uploadingReport ? 'Uploading...' : 'Upload Diagnostic File'}
                  </button>
                </form>
              )}

              {/* Lists already uploaded reports for this patient */}
              <div className="space-y-3">
                {session.patientId?.reports && session.patientId.reports.length > 0 ? (
                  session.patientId.reports.map((rep) => {
                    const rUrl = `${backendHost}${rep.filePath}`;
                    return (
                      <div key={rep._id} className="p-3 bg-slate-50 border border-slate-150 rounded-xl flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-lg">📁</span>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 text-xs truncate">{rep.title}</p>
                            <p className="text-[9px] text-slate-400 font-semibold mt-0.5">{new Date(rep.uploadedAt).toLocaleDateString()}</p>
                          </div>
                        </div>
                        <a 
                          href={rUrl} 
                          target="_blank" 
                          rel="noreferrer"
                          className="p-1.5 bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-blue-600 rounded-lg shadow-sm transition-all"
                          title="Open report in browser"
                        >
                          <ChevronRight size={14} />
                        </a>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-center italic text-slate-400 text-xs py-4">No health reports uploaded in this patient profile.</p>
                )}
              </div>
            </section>

          </div>

        </div>
      )}
    </div>
  );
};

export default DetailPage;
