import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Pill, AlertCircle, Eye, Activity, Heart, Shield, Stethoscope, Copy, Check, Download, FileText, Clock, User } from 'lucide-react';
import { fetchMyRecord, fetchMySessions, updateProfile } from '../services/api';
import { getUser } from '../services/auth';

const PatientDashboard = () => {
  const [patientRecord, setPatientRecord] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [generatingId, setGeneratingId] = useState(false);
  const user = getUser();

  const loadPatientData = async () => {
    try {
      const { data: record } = await fetchMyRecord();
      setPatientRecord(record);
      
      const { data: sessionsData } = await fetchMySessions();
      setSessions(sessionsData);
    } catch (err) {
      console.error(err);
      setError('Unable to load your medical records. Please make sure your patient profile is set up.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPatientData();
  }, []);

  const handleCopyId = () => {
    if (patientRecord?.patientId) {
      navigator.clipboard.writeText(patientRecord.patientId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleGenerateId = async () => {
    setGeneratingId(true);
    setError('');
    try {
      // If patientId is missing, trigger profile update which will auto-create patient profile
      const formData = new FormData();
      formData.append('name', user.name);
      // This will force the backend to synchronize and ensure patient record is generated
      await updateProfile(formData);
      await loadPatientData();
    } catch (err) {
      setError('Failed to generate your clinical ID. Please contact system admin.');
    } finally {
      setGeneratingId(false);
    }
  };

  const downloadPrintableSoap = (session) => {
    const printWindow = window.open('', '_blank');
    const symptoms = session.extractedSymptoms?.join(', ') || 'None';
    const medicines = session.extractedMedicines?.join(', ') || 'None';
    const date = new Date(session.dateTime).toLocaleDateString();

    const htmlContent = `
      <html>
        <head>
          <title>Clinical Consultation Report - ${session.patientName}</title>
          <style>
            body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #333; margin: 40px; line-height: 1.6; }
            .header { border-bottom: 2px solid #0284c7; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center; }
            .title { font-size: 24px; font-weight: bold; color: #0f172a; }
            .meta { font-size: 13px; color: #64748b; margin-top: 5px; }
            .meta-grid { display: grid; grid-cols: 2; gap: 15px; background: #f8fafc; padding: 15px; border-radius: 8px; margin-bottom: 30px; border: 1px solid #e2e8f0; }
            .meta-item { font-size: 14px; font-weight: 500; }
            .meta-label { font-weight: bold; color: #475569; }
            .section { margin-bottom: 25px; }
            .section-title { font-size: 16px; font-weight: bold; color: #0284c7; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
            .section-body { font-size: 14px; color: #334155; }
            .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; text-transform: uppercase; }
            .badge-normal { background: #dcfce7; color: #15803d; }
            .badge-medium { background: #fef9c3; color: #a16207; }
            .badge-high { background: #ffedd5; color: #c2410c; }
            .badge-critical { background: #fee2e2; color: #b91c1c; }
            .footer { margin-top: 50px; border-top: 1px solid #e2e8f0; padding-top: 15px; font-size: 11px; color: #94a3b8; text-align: center; }
            @media print {
              body { margin: 20px; }
              button { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="title">MediVoice AI Clinical Report</div>
              <div class="meta">Automated Electronic Health Record Summary</div>
            </div>
            <button onclick="window.print()" style="padding: 8px 16px; background: #0284c7; color: white; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">Print / Download PDF</button>
          </div>

          <div class="meta-grid" style="display: grid; grid-template-columns: 1fr 1fr;">
            <div class="meta-item"><span class="meta-label">Patient Name:</span> ${session.patientName}</div>
            <div class="meta-item"><span class="meta-label">Date of Consultation:</span> ${date}</div>
            <div class="meta-item"><span class="meta-label">Attending Physician:</span> Dr. ${session.doctorName}</div>
            <div class="meta-item"><span class="meta-label">Clinical Urgency:</span> <span class="badge badge-${session.urgencyLevel?.toLowerCase() || 'normal'}">${session.urgencyLevel || 'Normal'}</span></div>
          </div>

          <div class="section">
            <div class="section-title">Subjective Findings</div>
            <div class="section-body">${session.soapNote?.subjective || 'Not recorded.'}</div>
          </div>

          <div class="section">
            <div class="section-title">Objective Examinations</div>
            <div class="section-body">${session.soapNote?.objective || 'Not recorded.'}</div>
          </div>

          <div class="section">
            <div class="section-title">Clinical Assessment (Diagnosis)</div>
            <div class="section-body">${session.soapNote?.assessment || 'Not recorded.'}</div>
          </div>

          <div class="section">
            <div class="section-title">Treatment Plan & Guidelines</div>
            <div class="section-body">${session.soapNote?.plan || 'Not recorded.'}</div>
          </div>

          <div class="section">
            <div class="section-title">Tracked Indicators</div>
            <div class="section-body" style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
              <div><strong>Extracted Symptoms:</strong> ${symptoms}</div>
              <div><strong>Medicines Discussed:</strong> ${medicines}</div>
            </div>
          </div>

          <div class="footer">
            This document is generated by MediVoice AI based on the dialogue transcription of your doctor consultation. It is a guide and should be validated by Dr. ${session.doctorName}.
          </div>
        </body>
      </html>
    `;
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const getUrgencyBadge = (level) => {
    switch (level?.toLowerCase()) {
      case 'critical':
        return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-red-100 text-red-700 border border-red-200 uppercase tracking-wider">Critical</span>;
      case 'high':
        return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-orange-100 text-orange-700 border border-orange-200 uppercase tracking-wider">High</span>;
      case 'medium':
        return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 border border-amber-200 uppercase tracking-wider">Medium</span>;
      default:
        return <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-green-100 text-green-700 border border-green-200 uppercase tracking-wider">Normal</span>;
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <div className="w-12 h-12 border-4 border-medical-200 border-t-medical-600 rounded-full animate-spin"></div>
        <p className="text-slate-500 font-medium animate-pulse">Retrieving your secure health profile...</p>
      </div>
    );
  }

  const allMeds = Array.from(new Set(sessions.flatMap(s => s.extractedMedicines || [])));
  const allSymptoms = Array.from(new Set(sessions.flatMap(s => s.extractedSymptoms || [])));
  const latestSession = sessions[0] || null;
  const backendHost = process.env.REACT_APP_BACKEND_URL || 'http://localhost:4000';

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      {/* Premium Welcome Banner */}
      <header className="relative bg-gradient-to-br from-medical-700 via-medical-600 to-blue-700 rounded-3xl p-8 text-white overflow-hidden shadow-xl shadow-medical-500/10">
        <div className="absolute right-0 top-0 translate-x-12 -translate-y-12 w-64 h-64 bg-white/10 rounded-full blur-2xl"></div>
        <div className="absolute left-1/3 bottom-0 w-32 h-32 bg-blue-500/20 rounded-full blur-xl"></div>
        
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6 z-10">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-semibold uppercase tracking-wider mb-3">
              <Shield size={12} className="text-green-300" /> Secure Patient Portal
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">Welcome, {patientRecord?.name || user?.name || 'Patient'}</h1>
            <p className="text-slate-100/90 mt-1 font-medium max-w-xl text-sm md:text-base">
              Securely review your consultation dialogues, structured SOAP notes, doctor schedules, and clinical tests.
            </p>
          </div>
          
          {/* Secure Medical ID Badge Widget */}
          {patientRecord?.patientId ? (
            <div className="bg-slate-900/40 backdrop-blur-md rounded-2xl p-5 border border-white/10 flex flex-col gap-2 min-w-[200px]">
              <span className="text-[10px] text-slate-300 font-bold uppercase tracking-wider">Clinical Account ID</span>
              <div className="flex items-center justify-between gap-4 bg-white/10 px-3 py-2 rounded-xl border border-white/10">
                <span className="font-extrabold text-white text-base tracking-wider">{patientRecord.patientId}</span>
                <button 
                  onClick={handleCopyId}
                  className="text-white hover:text-medical-200 transition-colors"
                  title="Copy ID to Clipboard"
                >
                  {copied ? <Check size={16} className="text-green-300" /> : <Copy size={16} />}
                </button>
              </div>
              <span className="text-[9px] text-slate-300 mt-1 font-semibold">Show this ID at reception for queueing.</span>
            </div>
          ) : (
            <div className="bg-slate-900/40 backdrop-blur-md rounded-2xl p-5 border border-white/10 flex flex-col gap-3 max-w-xs">
              <span className="text-xs text-orange-200 font-bold flex items-center gap-1">
                <AlertCircle size={14} /> Medical ID Missing
              </span>
              <p className="text-[10px] text-slate-200 leading-normal">Generate your unique patient ID to sync with doctor queue boards.</p>
              <button 
                onClick={handleGenerateId}
                disabled={generatingId}
                className="w-full bg-white text-medical-700 py-2 rounded-xl text-xs font-bold shadow-md hover:bg-slate-50 transition-all flex items-center justify-center gap-1.5"
              >
                {generatingId ? 'Generating...' : 'Auto-Generate Clinical ID'}
              </button>
            </div>
          )}
        </div>
      </header>

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm font-medium border border-red-100 flex items-center gap-2">
          <AlertCircle size={20} />
          {error}
        </div>
      )}

      {/* Metrics widgets */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="card bg-gradient-to-br from-medical-50/50 to-white flex items-center p-6 border border-medical-100 hover:shadow-md transition-all">
          <div className="w-14 h-14 rounded-2xl bg-medical-50 flex items-center justify-center mr-4 text-medical-600 border border-medical-100 shadow-sm">
            <Stethoscope size={28} />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-500">Total Consults</p>
            <h3 className="text-2xl font-bold text-slate-800">{sessions.length} Visits</h3>
          </div>
        </div>
        <div className="card bg-gradient-to-br from-blue-50/50 to-white flex items-center p-6 border border-blue-100 hover:shadow-md transition-all">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 flex items-center justify-center mr-4 text-blue-600 border border-blue-100 shadow-sm">
            <Pill size={28} />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-500">Active Prescriptions</p>
            <h3 className="text-2xl font-bold text-slate-800">{allMeds.length} Meds</h3>
          </div>
        </div>
        <div className="card bg-gradient-to-br from-orange-50/50 to-white flex items-center p-6 border border-orange-100 hover:shadow-md transition-all">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 flex items-center justify-center mr-4 text-orange-600 border border-orange-100 shadow-sm">
            <Activity size={28} />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-500">Primary Diagnosis</p>
            <h3 className="text-lg font-bold text-slate-800 truncate max-w-[160px]">
              {patientRecord?.disease || 'Normal Status'}
            </h3>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Columns - Latest Session SOAP Details & Complete History */}
        <div className="lg:col-span-2 space-y-8">
          
          {/* Latest SOAP Note Viewer */}
          <section className="card p-6 relative overflow-hidden bg-white border border-slate-200 shadow-sm">
            <div className="flex justify-between items-start mb-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Latest Doctor SOAP Note</h2>
                {latestSession && (
                  <p className="text-sm font-medium text-slate-400 mt-0.5">
                    Consultation with Dr. {latestSession.doctorName} on {new Date(latestSession.dateTime).toLocaleDateString()}
                  </p>
                )}
              </div>
              {latestSession && (
                <div className="flex items-center gap-2">
                  {getUrgencyBadge(latestSession.urgencyLevel)}
                  <button 
                    onClick={() => downloadPrintableSoap(latestSession)}
                    className="p-2 border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-500 hover:text-medical-600 hover:border-medical-200 transition-all flex items-center gap-1.5 text-xs font-bold shadow-sm"
                    title="Export SOAP Report to PDF"
                  >
                    <Download size={14} /> PDF Report
                  </button>
                </div>
              )}
            </div>

            {latestSession ? (
              <div className="space-y-6">
                
                {/* Structured SOAP Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl">
                    <h4 className="text-xs font-extrabold text-medical-600 uppercase tracking-widest mb-1.5">Subjective (Symptoms)</h4>
                    <p className="text-sm text-slate-600 leading-relaxed font-medium">
                      {latestSession.soapNote?.subjective || 'No subjective symptoms documented.'}
                    </p>
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl">
                    <h4 className="text-xs font-extrabold text-medical-600 uppercase tracking-widest mb-1.5">Objective (Physiology)</h4>
                    <p className="text-sm text-slate-600 leading-relaxed font-medium">
                      {latestSession.soapNote?.objective || 'No physical examinations noted.'}
                    </p>
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl">
                    <h4 className="text-xs font-extrabold text-medical-600 uppercase tracking-widest mb-1.5">Assessment (Diagnosis)</h4>
                    <p className="text-sm text-slate-600 leading-relaxed font-medium">
                      {latestSession.soapNote?.assessment || 'Assessment pending.'}
                    </p>
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl">
                    <h4 className="text-xs font-extrabold text-medical-600 uppercase tracking-widest mb-1.5">Plan (Treatment Guidelines)</h4>
                    <p className="text-sm text-slate-600 leading-relaxed font-medium">
                      {latestSession.soapNote?.plan || 'No treatment scheduled.'}
                    </p>
                  </div>
                </div>

                {/* Consultation Transcript Expansion */}
                <div className="bg-slate-50 p-4 border border-slate-100 rounded-2xl">
                  <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                    <FileText size={14} /> Dialogue Transcript Brief
                  </h4>
                  <div className="max-h-36 overflow-y-auto space-y-2.5 text-xs text-slate-600 pr-2">
                    {latestSession.segments && latestSession.segments.length > 0 ? (
                      latestSession.segments.map((seg, idx) => (
                        <div key={idx} className="flex gap-2">
                          <span className={`font-bold ${seg.speaker === 'Doctor' ? 'text-medical-600' : 'text-slate-500'}`}>{seg.speaker}:</span>
                          <span>{seg.text}</span>
                        </div>
                      ))
                    ) : (
                      <p className="italic text-slate-400">No dialogue chunks processed for this session.</p>
                    )}
                  </div>
                </div>

              </div>
            ) : (
              <div className="p-12 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <AlertCircle size={48} className="mx-auto text-slate-300 mb-3 animate-pulse" />
                <p className="font-bold text-lg text-slate-650">No Clinical Records Found</p>
                <p className="text-xs mt-1 max-w-sm mx-auto text-slate-400">Give your secure Patient ID ({patientRecord?.patientId || 'Pending'}) to your physician. Once they compile a session, it streams here.</p>
              </div>
            )}
          </section>

          {/* Consultation History list */}
          <section className="card p-0 overflow-hidden bg-white border border-slate-200 shadow-sm">
            <div className="p-6 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800">Visit History</h2>
              <p className="text-slate-400 text-xs mt-0.5">Chronological record of all health consultations.</p>
            </div>
            
            <div className="divide-y divide-slate-100">
              {sessions.length === 0 ? (
                <div className="p-8 text-center text-slate-400 bg-slate-50/50">
                  <Calendar size={32} className="mx-auto text-slate-200 mb-2" />
                  <p className="font-semibold text-sm">No appointments completed yet.</p>
                </div>
              ) : (
                sessions.map((session) => (
                  <div key={session._id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-12 h-12 bg-gradient-to-tr from-medical-50 to-blue-50 text-medical-600 rounded-xl flex items-center justify-center border border-medical-100 shadow-sm flex-shrink-0">
                        <Stethoscope size={22} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-slate-800 text-sm md:text-base">Dr. {session.doctorName}</h3>
                        <div className="flex items-center gap-3 mt-1 text-xs font-semibold text-slate-400 flex-wrap">
                          <span className="flex items-center gap-1 text-slate-500"><Calendar size={13} /> {new Date(session.dateTime).toLocaleDateString()}</span>
                          <span>•</span>
                          <span className="text-medical-600 bg-medical-50 px-2 py-0.5 rounded font-bold max-w-[150px] truncate">{session.soapNote?.assessment || 'General Visit'}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 flex-shrink-0">
                      {getUrgencyBadge(session.urgencyLevel)}
                      <button 
                        onClick={() => downloadPrintableSoap(session)}
                        className="p-2 border border-slate-200 hover:bg-slate-50 rounded-xl text-slate-450 hover:text-medical-600 hover:border-medical-200 shadow-sm transition-all"
                        title="Download PDF SOAP note"
                      >
                        <Download size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right Column - Medical Calendar, Reports Center, and Medicines */}
        <div className="space-y-8">
          
          {/* Medical Calendar & Follow-Ups */}
          <section className="card p-6 bg-white border border-slate-200 shadow-sm">
            <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2 mb-4">
              <Calendar className="text-medical-500" size={20} />
              Appointment & Schedule
            </h3>
            
            {patientRecord?.nextVisitDate ? (
              <div className="p-4 bg-gradient-to-r from-medical-50/50 to-white border border-medical-100 rounded-2xl flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-medical-100 text-medical-700 flex flex-col items-center justify-center shadow-sm flex-shrink-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider">
                    {new Date(patientRecord.nextVisitDate).toLocaleString('default', { month: 'short' })}
                  </span>
                  <span className="text-lg font-extrabold leading-none mt-0.5">
                    {new Date(patientRecord.nextVisitDate).getDate()}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Next Consult Date</p>
                  <p className="font-bold text-slate-800 text-sm mt-0.5">
                    {new Date(patientRecord.nextVisitDate).toLocaleDateString()}
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center gap-3">
                <Calendar className="text-slate-400" size={24} />
                <div>
                  <p className="text-xs text-slate-400 font-bold">Next Consultation</p>
                  <p className="font-bold text-slate-650 text-xs mt-0.5">No visit scheduled.</p>
                </div>
              </div>
            )}

            {/* Follow Up Checklists */}
            <div className="mt-5 space-y-3">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Clinical Care Directions</h4>
              {patientRecord?.followUpReminders && patientRecord.followUpReminders.length > 0 ? (
                patientRecord.followUpReminders.map((reminder, idx) => (
                  <div key={idx} className="flex gap-2 items-start text-xs text-slate-600 bg-slate-55/30 p-2.5 rounded-xl border border-slate-100">
                    <span className="w-4 h-4 rounded bg-medical-50 text-medical-600 flex items-center justify-center font-extrabold text-[10px] flex-shrink-0 mt-0.5">✓</span>
                    <span className="font-semibold leading-relaxed">{reminder}</span>
                  </div>
                ))
              ) : (
                <p className="text-xs italic text-slate-400">No active recovery instructions logged.</p>
              )}
            </div>
          </section>

          {/* Medical Reports Center (Blood Test, X-Ray Vault) */}
          <section className="card p-6 bg-white border border-slate-200 shadow-sm">
            <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2 mb-4">
              <FileText className="text-blue-500" size={20} />
              Medical Report Vault
            </h3>
            
            {patientRecord?.reports && patientRecord.reports.length > 0 ? (
              <div className="space-y-3">
                {patientRecord.reports.map((report) => {
                  const reportUrl = `${backendHost}${report.filePath}`;
                  return (
                    <div 
                      key={report._id} 
                      className="p-3 bg-slate-50 border border-slate-100 hover:bg-slate-100/30 rounded-xl flex items-center justify-between gap-3 hover:-translate-y-0.5 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-sm font-bold flex-shrink-0">
                          📁
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 text-xs md:text-sm truncate">{report.title}</p>
                          <p className="text-[10px] text-slate-400 font-semibold mt-0.5 flex items-center gap-1">
                            <Clock size={10} /> {new Date(report.uploadedAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <a 
                        href={reportUrl} 
                        target="_blank" 
                        rel="noreferrer"
                        className="p-2 bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-blue-600 rounded-lg shadow-sm transition-all"
                        title="Download medical report document"
                      >
                        <Download size={14} />
                      </a>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <FileText size={36} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-bold text-slate-650">No files uploaded</p>
                <p className="text-[10px] mt-0.5 text-slate-400">Doctor diagnostic uploads (blood tests, radiology) appear here.</p>
              </div>
            )}
          </section>

          {/* Active Medications directory */}
          <section className="card p-6 bg-white border border-slate-200 shadow-sm">
            <h3 className="font-bold text-slate-900 flex items-center gap-2 mb-4">
              <Pill className="text-blue-500" size={20} /> Prescribed Treatments
            </h3>
            
            {allMeds.length > 0 ? (
              <div className="space-y-3">
                {allMeds.map((med, index) => (
                  <div 
                    key={index} 
                    className="p-3 bg-gradient-to-r from-blue-50/50 to-white border border-blue-100 rounded-xl flex items-center gap-3 hover:translate-x-1 transition-all"
                  >
                    <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center font-bold text-xs flex-shrink-0">
                      💊
                    </div>
                    <span className="font-bold text-slate-800 text-xs md:text-sm">{med}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <Pill size={36} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-bold text-slate-650">Prescriptions Clear</p>
              </div>
            )}
          </section>

        </div>
      </div>
    </div>
  );
};

export default PatientDashboard;
