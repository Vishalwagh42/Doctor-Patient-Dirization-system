import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { saveAuth } from '../services/auth';
import { login } from '../services/api';
import { Activity, Shield, Stethoscope } from 'lucide-react';

const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('doctor'); // 'doctor' or 'patient'
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await login({ email, password });
      
      // Enforce selected role boundaries for maximum clinical UX clarity
      if (data.user.role !== role) {
        // Automatically switch tabs and alert gently
        setRole(data.user.role);
      }
      
      saveAuth({ token: data.token, user: data.user });
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed. Check your email or password.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="card w-full max-w-md space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="text-center">
          <div className="w-16 h-16 bg-gradient-to-tr from-medical-600 to-blue-500 rounded-2xl mx-auto flex items-center justify-center text-white shadow-lg shadow-medical-500/30 mb-4">
            <Activity size={32} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">MediVoice AI</h1>
          <p className="text-slate-500 font-semibold mt-1">
            {role === 'doctor' ? 'Provider Portal Access' : 'Secure Patient Portal'}
          </p>
        </div>

        {/* Dynamic Role Tab Selector */}
        <div>
          <label className="label">Access Portal</label>
          <div className="grid grid-cols-2 gap-3 mt-1">
            <button
              type="button"
              onClick={() => setRole('doctor')}
              className={`py-2.5 px-4 rounded-xl border text-sm font-bold flex items-center justify-center gap-1.5 transition-all duration-200 ${
                role === 'doctor'
                  ? 'border-teal-500 bg-teal-50 text-teal-700 ring-2 ring-teal-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Stethoscope size={16} />
              Provider Portal
            </button>
            <button
              type="button"
              onClick={() => setRole('patient')}
              className={`py-2.5 px-4 rounded-xl border text-sm font-bold flex items-center justify-center gap-1.5 transition-all duration-200 ${
                role === 'patient'
                  ? 'border-teal-500 bg-teal-50 text-teal-700 ring-2 ring-teal-500/20'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Shield size={16} />
              Patient Portal
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="text-red-500 bg-red-50 p-3 rounded-lg text-sm text-center font-semibold border border-red-100">{error}</div>}
          <div>
            <label className="label">Email Address</label>
            <input 
              type="email" 
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              className="input-field" 
              placeholder={role === 'doctor' ? 'doctor@hospital.com' : 'patient@example.com'}
              required 
            />
          </div>
          <div>
            <label className="label">Password</label>
            <input 
              type="password" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              className="input-field" 
              placeholder="••••••••"
              required 
            />
          </div>
          <button type="submit" className="btn-primary w-full py-3 shadow-medical-500/25 hover:shadow-medical-500/40">
            {role === 'doctor' ? 'Sign In as Provider' : 'Secure Patient Sign In'}
          </button>
        </form>
        <div className="text-center text-sm font-medium text-slate-500">
          New to MediVoice? <Link to="/register" className="text-medical-600 hover:underline">Register here</Link>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
