import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, History as HistoryIcon, Calendar, User, ChevronRight, Stethoscope } from 'lucide-react';
import { fetchHistory } from '../services/api';
import { getUser } from '../services/auth';
import { format } from 'date-fns';

const HistoryPage = () => {
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const user = getUser();
  const isPatient = user?.role === 'patient';

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await fetchHistory();
        setSessions(data);
      } catch (err) {
        setError('Unable to load history records.');
      }
    };
    load();
  }, []);

  const filtered = sessions.filter(s => 
    s.patientName.toLowerCase().includes(search.toLowerCase()) ||
    s.doctorName.toLowerCase().includes(search.toLowerCase()) ||
    (s.soapNote?.assessment || '').toLowerCase().includes(search.toLowerCase())
  );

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

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      <header className="flex justify-between items-end bg-white pb-2">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <HistoryIcon className="text-medical-500" />
            {isPatient ? 'My Consultation Records' : 'Global Consultation History'}
          </h1>
          <p className="text-slate-500 mt-1 font-medium">
            {isPatient ? 'Browse and export summaries of your past visits.' : 'Review diagnostic logs, structured SOAP notes, and patient timelines.'}
          </p>
        </div>
      </header>

      <section className="card p-0 overflow-hidden border border-slate-200 shadow-sm bg-white">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder={isPatient ? "Search by physician or diagnosis..." : "Search by patient, physician, or diagnosis..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl py-2.5 pl-10 pr-4 text-xs font-semibold focus:ring-2 focus:ring-medical-500 outline-none transition-all"
            />
          </div>
        </div>
        
        <div className="divide-y divide-slate-100">
          {error && <p className="p-6 text-red-500 text-sm font-semibold">{error}</p>}
          {!error && filtered.length === 0 && (
             <div className="p-16 text-center text-slate-550 flex flex-col items-center">
               <HistoryIcon size={48} className="text-slate-250 mb-3 animate-pulse" />
               <p className="font-extrabold text-lg text-slate-650">No consultation records match criteria</p>
               <p className="text-xs text-slate-400 mt-1">Check filters or contact the medical administrator.</p>
             </div>
          )}
          
          {filtered.map((session) => (
            <Link 
              key={session._id} 
              to={`/session/${session._id}`} 
              className="p-5 flex flex-col md:flex-row md:items-center justify-between hover:bg-slate-50 transition-colors group gap-4"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-medical-50 to-blue-50 text-medical-600 border border-medical-100 flex items-center justify-center flex-shrink-0 shadow-inner">
                  <Stethoscope size={24} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 group-hover:text-medical-600 transition-colors truncate">
                    {isPatient ? `Dr. ${session.doctorName}` : session.patientName}
                  </h3>
                  <div className="flex items-center gap-4 mt-1 text-xs text-slate-450 font-semibold flex-wrap">
                    <span className="flex items-center gap-1 text-slate-500"><Calendar size={13} /> {format(new Date(session.dateTime), 'MMM d, yyyy - h:mm a')}</span>
                    <span>•</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${session.sessionStatus === 'completed' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-amber-50 text-amber-700 border border-amber-100'}`}>
                      {session.sessionStatus.toUpperCase()}
                    </span>
                    {!isPatient && (
                      <>
                        <span>•</span>
                        <span className="text-slate-500">Dr. {session.doctorName}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              
              <div className="flex items-center justify-between sm:justify-end gap-3 flex-shrink-0">
                {session.urgencyLevel && getUrgencyBadge(session.urgencyLevel)}
                <div className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 group-hover:text-medical-500 group-hover:border-medical-200 group-hover:bg-medical-50 shadow-sm transition-all">
                  <ChevronRight size={18} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
};

export default HistoryPage;
