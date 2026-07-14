import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, Activity, Clock, ChevronRight, Search, Sparkles, AlertCircle, ArrowUpDown, UserPlus, Heart, CheckCircle2 } from 'lucide-react';
import { fetchPatients, fetchQueue, servePatient, createPatient } from '../services/api';
import { clearAuth, getUser, isAuthenticated } from '../services/auth';
import PatientDashboard from './PatientDashboard';

const DashboardPage = () => {
  const navigate = useNavigate();
  const user = getUser();

  // Redirect to Patient Dashboard if user role is patient
  if (user?.role === 'patient') {
    return <PatientDashboard />;
  }

  const [patients, setPatients] = useState([]);
  const [queue, setQueue] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('date'); // 'date', 'name', 'criticality', 'gender', 'age', 'disease'
  const [sortOrder, setSortOrder] = useState('desc'); // 'asc', 'desc'
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newPatient, setNewPatient] = useState({ name: '', email: '', dob: '', gender: '', phone: '', criticality: 'Normal' });
  const [modalError, setModalError] = useState('');
  const [modalSuccess, setModalSuccess] = useState('');

  const loadData = async () => {
    if (!isAuthenticated()) {
      clearAuth();
      navigate('/login', { replace: true });
      return;
    }

    try {
      const { data: patientsData } = await fetchPatients();
      setPatients(patientsData);

      const { data: queueData } = await fetchQueue();
      setQueue(queueData);
      setError('');
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        clearAuth();
        navigate('/login', { replace: true });
        return;
      }
      setError(err?.response?.data?.detail || err?.response?.data?.error || 'Unable to load dashboard data.');
    }
  };

  useEffect(() => {
    loadData();
    // Poll the hospital queue every 15 seconds to simulate real-time updates
    const interval = setInterval(() => {
      loadData();
    }, 15000);
    return () => clearInterval(interval);
  }, [navigate]);

  const handleServePatient = async (patientId) => {
    try {
      await servePatient(patientId);
      await loadData();
      navigate('/session/new', { state: { autoSelectPatientId: patientId } });
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to serve patient from queue.');
    }
  };

  const handleCreatePatientSubmit = async (e) => {
    e.preventDefault();
    setModalError('');
    setModalSuccess('');
    if (!newPatient.name.trim()) {
      setModalError('Patient Name is required');
      return;
    }
    try {
      await createPatient(newPatient);
      setModalSuccess('Patient profile created successfully!');
      setNewPatient({ name: '', email: '', dob: '', gender: '', phone: '', criticality: 'Normal' });
      await loadData();
      setTimeout(() => {
        setIsModalOpen(false);
        setModalSuccess('');
      }, 15000);
    } catch (err) {
      setModalError('Failed to create patient profile. Check details.');
    }
  };

  const toggleSort = (field) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
  };

  // Advanced Multi-parameter patient sorting and filtering algorithm
  const filteredPatients = patients
    .filter(p => 
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.patientId?.toLowerCase().includes(search.toLowerCase()) ||
      p.disease?.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      let comparison = 0;
      
      if (sortBy === 'name') {
        comparison = a.name.localeCompare(b.name);
      } else if (sortBy === 'date') {
        comparison = new Date(a.createdAt) - new Date(b.createdAt);
      } else if (sortBy === 'criticality') {
        const priority = { 'Critical': 4, 'High': 3, 'Medium': 2, 'Normal': 1 };
        comparison = (priority[a.criticality] || 1) - (priority[b.criticality] || 1);
      } else if (sortBy === 'gender') {
        comparison = (a.gender || '').localeCompare(b.gender || '');
      } else if (sortBy === 'age') {
        comparison = (a.age || 0) - (b.age || 0);
      } else if (sortBy === 'disease') {
        comparison = (a.disease || '').localeCompare(b.disease || '');
      }

      return sortOrder === 'asc' ? comparison : -comparison;
    });

  const backendHost = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      {/* Header section with Doctor's profile briefing */}
      <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            Good Morning, Dr. {user?.name?.split(' ')[0] || 'Doctor'}
            <Sparkles className="text-medical-500 fill-medical-100" size={24} />
          </h1>
          <p className="text-slate-500 mt-1 font-medium">Here's your clinical workspace status and queued patients for today.</p>
        </div>
        <div className="flex gap-3 w-full md:w-auto">
          <button 
            onClick={() => setIsModalOpen(true)}
            className="flex-1 md:flex-none btn-secondary flex items-center justify-center gap-2 border border-slate-200"
          >
            <UserPlus size={18} />
            Add New Patient
          </button>
          <Link to="/session/new" className="flex-1 md:flex-none btn-primary shadow-medical-500/25 hover:shadow-medical-500/40 hover:-translate-y-0.5 transition-all text-center flex items-center justify-center gap-2">
            <Heart size={18} fill="white" />
            + New Consultation
          </Link>
        </div>
      </header>

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm font-medium border border-red-100 flex items-center gap-2">
          <AlertCircle size={20} />
          {error}
        </div>
      )}

      {/* Clinical Metrics widgets */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="card bg-gradient-to-br from-medical-50/50 to-white flex items-center p-6 border-medical-100 hover:shadow-md transition-all duration-300">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-medical-500 to-medical-400 flex items-center justify-center mr-4 text-white shadow-md shadow-medical-500/20">
            <Users size={26} />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-400">Total Active Patients</p>
            <h3 className="text-2xl font-bold text-slate-800">{patients.length}</h3>
          </div>
        </div>
        <div className="card bg-gradient-to-br from-orange-50/30 to-white flex items-center p-6 border-orange-100 hover:shadow-md transition-all duration-300">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-orange-500 to-amber-400 flex items-center justify-center mr-4 text-white shadow-md shadow-orange-500/20">
            <Activity size={26} className="animate-pulse" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-400">Hospital Queue</p>
            <h3 className="text-2xl font-bold text-slate-800">{queue.length} Waiting</h3>
          </div>
        </div>
        <div className="card bg-gradient-to-br from-blue-50/30 to-white flex items-center p-6 border-blue-100 hover:shadow-md transition-all duration-300">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-500 to-indigo-400 flex items-center justify-center mr-4 text-white shadow-md shadow-blue-500/20">
            <Clock size={26} />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-400">AI Medical Hours Saved</p>
            <h3 className="text-2xl font-bold text-slate-800">
              {Math.max(1.2, (patients.length * 0.4).toFixed(1))}h
            </h3>
          </div>
        </div>
      </div>

      {/* Main Grid: Left side Directory, Right side Queue & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Side: Directory (2 columns wide) */}
        <div className="lg:col-span-2 space-y-6">
          <section className="card p-0 overflow-hidden border border-slate-150 shadow-sm bg-white">
            <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white">
              <div>
                <h2 className="text-xl font-bold text-slate-800">Patient Directory</h2>
                <p className="text-xs text-slate-400 mt-0.5">Filter, sort, and search your assigned patients.</p>
              </div>
              <div className="relative w-full md:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input 
                  type="text" 
                  placeholder="Search name, ID, diagnosis..." 
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-9 pr-4 text-sm focus:ring-2 focus:ring-medical-500 outline-none transition-all"
                />
              </div>
            </div>

            {/* Advanced Sorting Row */}
            <div className="px-6 py-3 bg-slate-50/50 border-b border-slate-100 flex flex-wrap gap-2 items-center text-xs font-semibold text-slate-500">
              <span>Sort Patients:</span>
              <button 
                onClick={() => toggleSort('date')} 
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all ${sortBy === 'date' ? 'bg-medical-100 text-medical-800 font-bold' : 'hover:bg-slate-100'}`}
              >
                Date {sortBy === 'date' && <ArrowUpDown size={12} />}
              </button>
              <button 
                onClick={() => toggleSort('name')} 
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all ${sortBy === 'name' ? 'bg-medical-100 text-medical-800 font-bold' : 'hover:bg-slate-100'}`}
              >
                Name {sortBy === 'name' && <ArrowUpDown size={12} />}
              </button>
              <button 
                onClick={() => toggleSort('criticality')} 
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all ${sortBy === 'criticality' ? 'bg-medical-100 text-medical-800 font-bold' : 'hover:bg-slate-100'}`}
              >
                Criticality {sortBy === 'criticality' && <ArrowUpDown size={12} />}
              </button>
              <button 
                onClick={() => toggleSort('age')} 
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all ${sortBy === 'age' ? 'bg-medical-100 text-medical-800 font-bold' : 'hover:bg-slate-100'}`}
              >
                Age {sortBy === 'age' && <ArrowUpDown size={12} />}
              </button>
              <button 
                onClick={() => toggleSort('gender')} 
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all ${sortBy === 'gender' ? 'bg-medical-100 text-medical-800 font-bold' : 'hover:bg-slate-100'}`}
              >
                Gender {sortBy === 'gender' && <ArrowUpDown size={12} />}
              </button>
              <button 
                onClick={() => toggleSort('disease')} 
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition-all ${sortBy === 'disease' ? 'bg-medical-100 text-medical-800 font-bold' : 'hover:bg-slate-100'}`}
              >
                Disease {sortBy === 'disease' && <ArrowUpDown size={12} />}
              </button>
            </div>
            
            <div className="divide-y divide-slate-100">
              {filteredPatients.length === 0 ? (
                 <div className="p-12 text-center text-slate-500 flex flex-col items-center">
                   <Users size={48} className="text-slate-200 mb-3" />
                   <p className="font-semibold text-lg text-slate-600">No patients matched criteria</p>
                   <p className="text-sm text-slate-400 mt-1">Try resetting search filter or add a patient profile.</p>
                 </div>
              ) : (
                filteredPatients.map((patient) => {
                  const pPhoto = patient.photo ? `${backendHost}${patient.photo}` : null;
                  
                  // Color code for criticality badge
                  const critColors = {
                    'Critical': 'bg-red-100 text-red-700 border-red-200',
                    'High': 'bg-orange-100 text-orange-700 border-orange-200',
                    'Medium': 'bg-amber-100 text-amber-700 border-amber-200',
                    'Normal': 'bg-green-100 text-green-700 border-green-200'
                  };
                  const critBadge = critColors[patient.criticality] || critColors['Normal'];

                  return (
                    <div key={patient._id} className="p-5 flex items-center justify-between hover:bg-slate-50/70 transition-colors group">
                      <div className="flex items-center gap-4 min-w-0">
                        {pPhoto ? (
                          <img 
                            src={pPhoto} 
                            alt={patient.name} 
                            className="w-12 h-12 rounded-full object-cover border border-slate-150 shadow-sm"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-500 border border-slate-200 flex-shrink-0">
                            {patient.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-900 group-hover:text-medical-600 transition-colors truncate">{patient.name}</h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${critBadge}`}>
                              {patient.criticality}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 font-semibold mt-1 flex items-center gap-2 flex-wrap">
                            <span className="text-slate-500">{patient.patientId || 'No ID'}</span>
                            <span>•</span>
                            <span>{patient.gender || 'Unknown Gender'}</span>
                            <span>•</span>
                            <span>{patient.age ? `${patient.age} yrs` : 'Age N/A'}</span>
                            {patient.disease && (
                              <>
                                <span>•</span>
                                <span className="text-medical-600 bg-medical-50/50 px-2 py-0.5 rounded-md font-bold truncate max-w-[150px]">
                                  {patient.disease}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <Link 
                        to={`/patients/${patient._id}`} 
                        className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 hover:text-medical-500 hover:border-medical-200 hover:bg-medical-50 hover:shadow-sm transition-all flex-shrink-0"
                      >
                        <ChevronRight size={18} />
                      </Link>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Right Side: Hospital Queue & Recent Activity */}
        <div className="space-y-8">
          
          {/* Real-time Hospital Queue */}
          <section className="card p-6 border border-slate-200 shadow-sm bg-white">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2">
                  Hospital Queue
                  {queue.length > 0 && (
                    <span className="w-2.5 h-2.5 bg-orange-500 rounded-full animate-ping" />
                  )}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">Patients registered via dashboard waiting to be served.</p>
              </div>
              <span className="bg-orange-100 text-orange-800 text-xs font-bold px-2 py-1 rounded-full">
                {queue.length} Wait
              </span>
            </div>

            <div className="space-y-3">
              {queue.length === 0 ? (
                <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200 flex flex-col items-center">
                  <CheckCircle2 size={36} className="text-slate-300 mb-2" />
                  <p className="font-medium text-sm text-slate-500">Queue is Clear</p>
                  <p className="text-xs mt-1 text-slate-400">Newly registered patients will stream here in real-time.</p>
                </div>
              ) : (
                queue.map((qPatient) => (
                  <div key={qPatient._id} className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between hover:bg-slate-100/50 transition-colors">
                    <div className="min-w-0">
                      <h4 className="font-bold text-slate-800 truncate text-sm">{qPatient.name}</h4>
                      <p className="text-[11px] text-slate-400 font-semibold mt-0.5 flex items-center gap-1.5">
                        <span className="text-medical-600 font-bold">{qPatient.patientId}</span>
                        <span>•</span>
                        <span>Queued {new Date(qPatient.queueTime || qPatient.createdAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                      </p>
                    </div>
                    <button
                      onClick={() => handleServePatient(qPatient._id)}
                      className="px-3 py-1.5 bg-medical-500 hover:bg-medical-600 text-white rounded-lg text-xs font-bold shadow-sm shadow-medical-500/10 hover:shadow-md transition-all flex-shrink-0"
                    >
                      Serve Patient
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Recent Activity panel */}
          <section className="card p-6 border border-slate-200 shadow-sm bg-white">
            <h3 className="font-bold text-slate-800 text-lg mb-3">Recent Activity</h3>
            <div className="relative border-l border-slate-200 pl-4 ml-2 space-y-5 py-2">
              <div className="relative">
                <div className="absolute -left-[21px] top-1.5 w-3.5 h-3.5 rounded-full bg-medical-500 border-2 border-white shadow-sm" />
                <span className="text-[10px] font-bold text-slate-400">10 mins ago</span>
                <h4 className="text-xs font-bold text-slate-700 mt-0.5">AI SOAP completed</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">Completed transcription session for PAT-2026-8042.</p>
              </div>
              <div className="relative">
                <div className="absolute -left-[21px] top-1.5 w-3.5 h-3.5 rounded-full bg-blue-500 border-2 border-white shadow-sm" />
                <span className="text-[10px] font-bold text-slate-400">1 hour ago</span>
                <h4 className="text-xs font-bold text-slate-700 mt-0.5">X-Ray report uploaded</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">Uploaded chest radiograph PDF to patient profile.</p>
              </div>
              <div className="relative">
                <div className="absolute -left-[21px] top-1.5 w-3.5 h-3.5 rounded-full bg-orange-500 border-2 border-white shadow-sm" />
                <span className="text-[10px] font-bold text-slate-400">3 hours ago</span>
                <h4 className="text-xs font-bold text-slate-700 mt-0.5">New Patient queued</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">Patient signed up independently from the hospital waiting tray.</p>
              </div>
            </div>
          </section>

        </div>
      </div>

      {/* Add New Patient Modal Dialog */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-100 overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="bg-gradient-to-r from-medical-600 to-medical-500 p-6 text-white">
              <h3 className="text-lg font-bold">Register New Patient</h3>
              <p className="text-xs text-medical-100 mt-1">Create a patient profile in your active records directory manually.</p>
            </div>
            
            <form onSubmit={handleCreatePatientSubmit} className="p-6 space-y-4">
              {modalError && <p className="text-red-500 text-xs font-semibold bg-red-50 p-2.5 rounded-lg border border-red-100">{modalError}</p>}
              {modalSuccess && <p className="text-green-600 text-xs font-semibold bg-green-50 p-2.5 rounded-lg border border-green-100">{modalSuccess}</p>}

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Full Name *</label>
                <input 
                  type="text" 
                  value={newPatient.name} 
                  onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })}
                  placeholder="e.g. John Doe"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Date of Birth</label>
                  <input 
                    type="date" 
                    value={newPatient.dob} 
                    onChange={(e) => setNewPatient({ ...newPatient, dob: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Gender</label>
                  <select 
                    value={newPatient.gender} 
                    onChange={(e) => setNewPatient({ ...newPatient, gender: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Email Address</label>
                <input 
                  type="email" 
                  value={newPatient.email} 
                  onChange={(e) => setNewPatient({ ...newPatient, email: e.target.value })}
                  placeholder="patient@example.com"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Phone Number</label>
                <input 
                  type="text" 
                  value={newPatient.phone} 
                  onChange={(e) => setNewPatient({ ...newPatient, phone: e.target.value })}
                  placeholder="e.g. +1 555-0199"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Criticality Urgency</label>
                <select 
                  value={newPatient.criticality} 
                  onChange={(e) => setNewPatient({ ...newPatient, criticality: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 text-sm outline-none focus:ring-2 focus:ring-medical-500 transition-all font-bold"
                >
                  <option value="Normal">Normal</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>

              <div className="flex gap-3 pt-4 border-t border-slate-100">
                <button 
                  type="button" 
                  onClick={() => {
                    setIsModalOpen(false);
                    setModalError('');
                    setModalSuccess('');
                  }}
                  className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl text-slate-600 font-semibold text-sm hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="flex-1 px-4 py-2.5 bg-medical-500 hover:bg-medical-600 text-white rounded-xl font-bold text-sm shadow-sm transition-all"
                >
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardPage;
