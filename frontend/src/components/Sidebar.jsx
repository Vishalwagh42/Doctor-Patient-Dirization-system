import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Home, Mic, History, LogOut, Settings, User } from 'lucide-react';
import { clearAuth, getUser } from '../services/auth';

const Sidebar = () => {
  const navigate = useNavigate();
  const user = getUser();

  const handleLogout = () => {
    clearAuth();
    navigate('/login');
  };

  const navItems = [
    { name: 'Dashboard', path: '/dashboard', icon: Home },
    ...(user?.role !== 'patient' ? [{ name: 'New Session', path: '/session/new', icon: Mic }] : []),
    { name: 'History', path: '/history', icon: History },
    { name: 'Settings & Profile', path: '/profile', icon: Settings },
  ];

  const backendHost = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';
  const photoUrl = user?.photo ? `${backendHost}${user.photo}` : null;

  return (
    <aside className="w-64 bg-slate-900 text-slate-350 flex flex-col h-screen sticky top-0 left-0 border-r border-slate-800 shadow-xl z-20">
      <div className="h-20 flex items-center px-6 border-b border-slate-800/80">
        <div className="flex items-center gap-3 text-white">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-medical-600 to-blue-500 flex items-center justify-center shadow-lg shadow-medical-500/20">
            <Mic size={20} className="text-white" />
          </div>
          <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-100 to-slate-300 bg-clip-text text-transparent">MediVoice AI</span>
        </div>
      </div>

      {/* User profile briefing widget */}
      <div className="px-6 py-5 border-b border-slate-800/60 flex items-center gap-3 bg-slate-950/20">
        {photoUrl ? (
          <img 
            src={photoUrl} 
            alt={user?.name || 'User'} 
            className="w-10 h-10 rounded-full object-cover border border-slate-700 shadow-sm"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center font-bold text-slate-400 border border-slate-700">
            {user?.name?.charAt(0).toUpperCase() || 'U'}
          </div>
        )}
        <div className="flex flex-col min-w-0">
          <span className="text-sm font-semibold text-white truncate">{user?.name || 'User'}</span>
          <span className="text-xs text-slate-500 font-medium capitalize truncate">{user?.role || 'Guest'}</span>
        </div>
      </div>
      
      <nav className="flex-1 py-6 px-4 flex flex-col gap-1.5">
        {navItems.map((item) => (
          <NavLink
            key={item.name}
            to={item.path}
            className={({ isActive }) =>
              `flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 font-semibold text-sm ${
                isActive 
                  ? 'bg-gradient-to-r from-medical-600 to-medical-500 text-white shadow-md shadow-medical-500/25 border-l-4 border-medical-300' 
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`
            }
          >
            <item.icon size={18} />
            {item.name}
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-850">
        <button 
          onClick={handleLogout}
          className="flex items-center gap-3 px-4 py-3 w-full text-left rounded-xl text-slate-400 hover:bg-slate-800 hover:text-red-400 font-semibold text-sm transition-all"
        >
          <LogOut size={18} />
          Logout
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
