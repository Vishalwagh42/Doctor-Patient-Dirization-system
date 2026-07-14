import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { ShieldCheck, UserPlus, FileText, ArrowLeft, CheckCircle } from 'lucide-react';
import { createPatient, fetchPatients, startSession } from '../services/api';

const NewSessionPage = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [patientName, setPatientName] = useState('');
  const [patientId, setPatientId] = useState('');
  const [patientEmail, setPatientEmail] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [patients, setPatients] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadPatients = async () => {
      try {
        const { data } = await fetchPatients();
        setPatients(data);

        // Proactively catch the patient ID passed from the Hospital Queue "Serve Patient" click
        const servedId = location.state?.autoSelectPatientId;
        if (servedId) {
          setPatientId(servedId);
          const matched = data.find(p => (p._id || p.id || p.patientId) === servedId);
          if (matched) {
            setPatientName(matched.name);
            setPatientEmail(matched.email || '');
          }
        }
      } catch (err) {
        setError('Unable to load patient records.');
      } finally {
        setLoading(false);
      }
    };
    loadPatients();
  }, [location.state]);

  const handlePatientDropdownChange = (e) => {
    const selectedId = e.target.value;
    setPatientId(selectedId);
    if (selectedId) {
      const selected = patients.find(p => (p._id || p.id || p.patientId) === selectedId);
      if (selected) {
        setPatientName(selected.name);
        setPatientEmail(selected.email || '');
      }
    } else {
      setPatientName('');
      setPatientEmail('');
    }
  };

  const handleStartSessionSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!consentGiven) {
      setError('Patient voice recording consent must be recorded before starting.');
      return;
    }

    try {
      let activePatientId = patientId;
      
      // If creating a brand new patient profile on-the-fly
      if (!activePatientId) {
        const { data: newPatient } = await createPatient({ name: patientName, email: patientEmail });
        activePatientId = newPatient?._id || newPatient?.id || newPatient?.patientId;
      }

      const { data: session } = await startSession({
        patientId: activePatientId,
        consentStatus: consentGiven,
      });

      // Navigate to the live recording transcription room
      navigate(`/session/${session?._id || session?.id}/live`);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Unable to initiate clinical recording session.');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <div className="w-12 h-12 border-4 border-medical-200 border-t-medical-600 rounded-full animate-spin"></div>
        <p className="text-slate-500 font-medium">Bootstrapping session portal...</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      <header className="flex items-center gap-4 border-b border-slate-200 pb-4 bg-white">
        <Link to="/dashboard" className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 hover:text-medical-600 hover:bg-medical-50 transition-colors">
          <ArrowLeft size={20} />
        </Link>
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Initiate Consultation Recording</h1>
          <p className="text-slate-550 mt-1 font-medium text-sm">Select a queued patient or log a new profile on-the-fly to deploy real-time Whispering.</p>
        </div>
      </header>

      <form className="card p-8 bg-white border border-slate-200 shadow-lg space-y-6" onSubmit={handleStartSessionSubmit}>
        {error && (
          <div className="bg-red-50 text-red-650 p-4 rounded-xl text-sm font-semibold border border-red-100 flex items-center gap-2">
            <ShieldCheck size={18} />
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5 flex items-center gap-2">
            <UserPlus size={16} className="text-slate-400" />
            Attending Patient Selector
          </label>
          <select 
            value={patientId} 
            onChange={handlePatientDropdownChange}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-sm font-bold text-slate-700 focus:ring-2 focus:ring-medical-500 outline-none transition-all"
          >
            <option value="">-- [Register New Patient Profile On-The-Fly] --</option>
            {patients.map((patient) => (
              <option key={patient._id || patient.id || patient.patientId} value={patient._id || patient.id || patient.patientId}>
                {patient.name} {patient.patientId ? `(${patient.patientId})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5 flex items-center gap-2">
            <FileText size={16} className="text-slate-400" />
            Patient Full Name
          </label>
          <input 
            value={patientName} 
            onChange={(e) => setPatientName(e.target.value)} 
            placeholder="e.g. Richard Feynman" 
            required={!patientId}
            disabled={!!patientId}
            className={`w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all font-semibold text-slate-700 ${patientId ? 'opacity-60 cursor-not-allowed bg-slate-100' : ''}`}
          />
        </div>

        {!patientId && (
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5 flex items-center gap-2">
              <span className="text-slate-400 font-extrabold">@</span>
              Patient Email Address
            </label>
            <input 
              type="email"
              value={patientEmail} 
              onChange={(e) => setPatientEmail(e.target.value)} 
              placeholder="e.g. feynman@caltech.edu" 
              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all font-semibold text-slate-700"
            />
          </div>
        )}

        <div className="bg-medical-50 border border-medical-100 rounded-2xl p-5 shadow-inner">
          <label className="flex items-start gap-3 cursor-pointer">
            <input 
              type="checkbox" 
              checked={consentGiven} 
              onChange={(e) => setConsentGiven(e.target.checked)} 
              className="mt-1 w-5 h-5 rounded border-medical-300 text-medical-600 focus:ring-medical-500"
            />
            <div>
              <span className="font-extrabold text-medical-950 block">Record Patient Clinical Authorization</span>
              <span className="text-xs text-medical-750 font-medium leading-relaxed block mt-1">
                I hereby declare and confirm that the patient has provided explicit visual and spoken consent to record and transmit this verbal dialogue for AI Whisper clinical transcriptions and SOAP note summarizations.
              </span>
            </div>
          </label>
        </div>

        <button className="btn-primary w-full py-4 text-lg font-bold shadow-md shadow-medical-500/20 hover:shadow-medical-500/35 transition-all flex items-center justify-center gap-2">
          <CheckCircle size={20} /> Deploy Live Recording Suite
        </button>
      </form>
    </div>
  );
};

export default NewSessionPage;
