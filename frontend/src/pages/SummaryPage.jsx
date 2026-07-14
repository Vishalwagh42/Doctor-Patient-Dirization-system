import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Brain, FileText, Pill, Activity, AlertTriangle, ArrowLeft, Save, Calendar, Upload, CheckCircle2 } from 'lucide-react';
import { fetchSession, updateSession, uploadReport, saveFollowUp } from '../services/api';
import { getUser } from '../services/auth';

const SummaryPage = () => {
  const { sessionId } = useParams();
  const user = getUser();
  const isPatient = user?.role === 'patient';

  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  // SOAP State
  const [soapNote, setSoapNote] = useState({ subjective: '', objective: '', assessment: '', plan: '' });
  
  // Follow Up State
  const [nextVisitDate, setNextVisitDate] = useState('');
  const [reminders, setReminders] = useState(['']);

  // File Upload State
  const [reportTitle, setReportTitle] = useState('');
  const [reportFile, setReportFile] = useState(null);
  const [uploadingReport, setUploadingReport] = useState(false);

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
      if (data.patientId?.nextVisitDate) {
        setNextVisitDate(new Date(data.patientId.nextVisitDate).toISOString().split('T')[0]);
      }
      if (data.patientId?.followUpReminders && data.patientId.followUpReminders.length > 0) {
        setReminders(data.patientId.followUpReminders);
      }
    } catch (err) {
      setError('Unable to load AI summary data.');
    }
  };

  useEffect(() => {
    loadSession();
  }, [sessionId]);

  const handleSoapChange = (field, val) => {
    setSoapNote(prev => ({ ...prev, [field]: val }));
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
      setError('Failed to update SOAP notes.');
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
      setError('Please choose a file to upload.');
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
      await loadSession();
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      console.error(err);
      setError(`Medical report upload failed: ${err.response?.data?.detail || err.message}`);
    } finally {
      setUploadingReport(false);
    }
  };

  const getUrgencyColor = (level) => {
    switch (level?.toLowerCase()) {
      case 'critical': return 'bg-red-100 text-red-700 border-red-200';
      case 'high': return 'bg-orange-100 text-orange-700 border-orange-200';
      case 'medium': return 'bg-amber-100 text-amber-700 border-amber-200';
      default: return 'bg-green-100 text-green-700 border-green-200';
    }
  };

  const backendHost = process.env.REACT_APP_BACKEND_URL || 'http://localhost:4000';

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      <header className="flex justify-between items-center pb-4 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-4">
          <Link to={`/session/${sessionId}`} className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 hover:text-medical-600 hover:bg-medical-50 transition-colors">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Brain className="text-medical-500" /> AI Medical Summary Workspace
            </h1>
            <p className="text-slate-500 font-medium">Patient: {session?.patientName}</p>
          </div>
        </div>
        {session?.urgencyLevel && (
          <div className={`px-4 py-2 rounded-xl border font-bold flex items-center gap-2 text-xs md:text-sm uppercase tracking-wider ${getUrgencyColor(session.urgencyLevel)}`}>
            <AlertTriangle size={18} />
            {session.urgencyLevel} Urgency
          </div>
        )}
      </header>

      {error && <p className="text-red-500 bg-red-50 p-4 rounded-xl text-sm font-medium border border-red-150">{error}</p>}
      {success && (
        <div className="bg-green-50 text-green-700 p-4 rounded-xl text-sm font-medium border border-green-150 flex items-center gap-2">
          <CheckCircle2 size={20} />
          {success}
        </div>
      )}
      
      {session && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Suggestive clinical briefing and SOAP edit box */}
          <div className="lg:col-span-2 space-y-6">
            
            <div className="card bg-white border border-slate-200 shadow-sm p-6">
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
                <FileText className="text-medical-500" size={20} /> Dialogue AI Brief
              </h2>
              <div className="p-5 bg-slate-50 rounded-xl border border-slate-100 text-slate-700 leading-relaxed font-semibold text-sm">
                {session.summary || 'Summary generation completed.'}
              </div>
            </div>

            {/* SOAP Note suggest section */}
            <div className="card bg-white border border-slate-200 shadow-sm p-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-slate-800 text-lg">SOAP Notes Suggested</h3>
                {!isPatient && (
                  <button 
                    onClick={handleSaveSoap}
                    disabled={saving}
                    className="btn-primary py-1.5 px-4 flex items-center gap-1.5 text-xs"
                  >
                    <Save size={14} /> {saving ? 'Saving...' : 'Save Notes'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Subjective Findings</label>
                  <textarea 
                    value={soapNote.subjective}
                    onChange={(e) => handleSoapChange('subjective', e.target.value)}
                    disabled={isPatient}
                    rows={4}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs outline-none focus:ring-2 focus:ring-medical-500 transition-all font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Objective Examinations</label>
                  <textarea 
                    value={soapNote.objective}
                    onChange={(e) => handleSoapChange('objective', e.target.value)}
                    disabled={isPatient}
                    rows={4}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs outline-none focus:ring-2 focus:ring-medical-500 transition-all font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Clinical Assessment (Diagnosis)</label>
                  <textarea 
                    value={soapNote.assessment}
                    onChange={(e) => handleSoapChange('assessment', e.target.value)}
                    disabled={isPatient}
                    rows={4}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs outline-none focus:ring-2 focus:ring-medical-500 transition-all font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Plan & Instructions</label>
                  <textarea 
                    value={soapNote.plan}
                    onChange={(e) => handleSoapChange('plan', e.target.value)}
                    disabled={isPatient}
                    rows={4}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs outline-none focus:ring-2 focus:ring-medical-500 transition-all font-semibold"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="card bg-white border border-slate-200 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
                  <Activity className="text-orange-500" size={20} /> Extracted Symptoms
                </h2>
                <div className="flex flex-wrap gap-2">
                  {session.extractedSymptoms?.length > 0 ? (
                    session.extractedSymptoms.map((item, idx) => (
                      <span key={idx} className="bg-red-50 text-red-700 border border-red-100 px-3 py-1 rounded-lg text-xs font-bold">
                        {item}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-400 italic text-xs">No symptoms detected.</span>
                  )}
                </div>
              </div>

              <div className="card bg-white border border-slate-200 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
                  <Pill className="text-blue-500" size={20} /> Medications Mentioned
                </h2>
                <div className="flex flex-col gap-2">
                  {session.extractedMedicines?.length > 0 ? (
                    session.extractedMedicines.map((item, idx) => {
                      if (typeof item === 'object') {
                        return (
                          <div key={idx} className="bg-blue-50 border border-blue-100 p-3 rounded-lg text-xs font-semibold text-blue-900">
                            <div className="font-bold text-sm mb-1">{item.name}</div>
                            {item.dose && <div><span className="opacity-75 text-[10px] uppercase tracking-wider">Dose:</span> {item.dose}</div>}
                            {item.frequency && <div><span className="opacity-75 text-[10px] uppercase tracking-wider">Freq:</span> {item.frequency}</div>}
                            {item.duration && <div><span className="opacity-75 text-[10px] uppercase tracking-wider">Duration:</span> {item.duration}</div>}
                            {item.route && <div><span className="opacity-75 text-[10px] uppercase tracking-wider">Route:</span> {item.route}</div>}
                          </div>
                        );
                      }
                      return (
                        <span key={idx} className="bg-blue-50 text-blue-700 border border-blue-100 px-3 py-1 rounded-lg text-xs font-bold inline-block w-fit">
                          {item}
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-slate-400 italic text-xs">No medicines detected.</span>
                  )}
                </div>
              </div>
            </div>

          </div>

          {/* Right Column - Calendars, Reminders and Reports upload */}
          <div className="space-y-6">
            
            {/* Follow Up */}
            <div className="card bg-white border border-slate-200 p-6 shadow-sm">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <Calendar className="text-medical-500" size={20} /> Follow-Up Scheduler
                </h2>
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
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Calendar Date</label>
                  <input 
                    type="date" 
                    value={nextVisitDate}
                    onChange={(e) => setNextVisitDate(e.target.value)}
                    disabled={isPatient}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs outline-none focus:ring-2 focus:ring-medical-500 transition-all font-bold text-slate-700 disabled:bg-slate-50/50"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest">Reminders</label>
                    {!isPatient && (
                      <button 
                        type="button" 
                        onClick={handleAddReminder}
                        className="text-[9px] text-medical-650 font-bold hover:underline"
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
                      placeholder={`Instruction #${idx+1}`}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-1.5 px-3 text-xs outline-none focus:ring-2 focus:ring-medical-500 transition-all font-semibold disabled:bg-slate-50/50"
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Radiology file upload center */}
            <div className="card bg-white border border-slate-200 p-6 shadow-sm">
              <h3 className="font-bold text-slate-900 text-lg mb-3">Diagnostic Reports Upload</h3>
              
              {!isPatient && (
                <form onSubmit={handleReportUploadSubmit} className="space-y-3 p-3.5 bg-slate-50 border border-slate-100 rounded-xl mb-4">
                  <input 
                    type="text" 
                    value={reportTitle}
                    onChange={(e) => setReportTitle(e.target.value)}
                    placeholder="Report Name (e.g. Blood Panel)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-1.5 px-3 text-[11px] outline-none focus:ring-2 focus:ring-medical-500 font-semibold"
                    required
                  />

                  <div className="relative border border-dashed border-slate-200 rounded-xl p-2 bg-white text-center hover:bg-slate-50 transition-all cursor-pointer">
                    <input 
                      type="file" 
                      onChange={(e) => setReportFile(e.target.files[0])}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      required
                    />
                    <Upload size={16} className="mx-auto text-slate-400 mb-0.5" />
                    <span className="text-[9px] font-bold text-slate-500 block truncate">
                      {reportFile ? reportFile.name : 'Select File'}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={uploadingReport}
                    className="w-full py-1.5 bg-blue-550 hover:bg-blue-600 disabled:bg-slate-350 text-white font-bold rounded-xl text-[11px] transition-all"
                  >
                    {uploadingReport ? 'Uploading...' : 'Upload File'}
                  </button>
                </form>
              )}

              <div className="space-y-2">
                {session.patientId?.reports && session.patientId.reports.length > 0 ? (
                  session.patientId.reports.map((rep) => (
                    <div key={rep._id} className="p-2.5 bg-slate-50 border border-slate-150 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className="truncate max-w-[120px]">{rep.title}</span>
                      <a 
                        href={`${backendHost}${rep.filePath}`} 
                        target="_blank" 
                        rel="noreferrer"
                        className="text-blue-600 hover:underline text-[10px] font-bold"
                      >
                        Open
                      </a>
                    </div>
                  ))
                ) : (
                  <p className="text-center italic text-slate-400 text-[10px] py-2">No files uploaded.</p>
                )}
              </div>
            </div>

          </div>

        </div>
      )}
    </div>
  );
};

export default SummaryPage;
