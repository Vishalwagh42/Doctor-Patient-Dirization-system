import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { saveAuth } from '../services/auth';
import { register } from '../services/api';
import { Activity } from 'lucide-react';

const RegisterPage = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('doctor');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const { data } = await register({ name, email, password, role });
      saveAuth({ token: data.token, user: data.user });
      navigate(from, { replace: true });
    } catch (err) {
      const detail = err.response?.data?.detail;
      const message = Array.isArray(detail)
        ? detail.map((item) => item.msg).join(' ')
        : detail || err.response?.data?.error;
      setError(message || 'Registration failed. Please check your details and try again.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="card w-full max-w-md space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="text-center">
          <div className="w-16 h-16 bg-medical-500 rounded-2xl mx-auto flex items-center justify-center text-white shadow-lg shadow-medical-500/30 mb-4">
            <Activity size={32} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Join MediVoice AI</h1>
          <p className="text-slate-500 font-medium mt-1">Create your health portal account</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="text-red-500 bg-red-50 p-3 rounded-lg text-sm text-center">{error}</div>}
          <div>
            <label className="label">I am a</label>
            <div className="grid grid-cols-2 gap-3 mt-1">
              <button
                type="button"
                onClick={() => setRole('doctor')}
                className={`py-2.5 px-4 rounded-xl border text-sm font-semibold transition-all duration-200 ${
                  role === 'doctor'
                    ? 'border-medical-500 bg-medical-50 text-medical-700 ring-2 ring-medical-500/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Doctor / Provider
              </button>
              <button
                type="button"
                onClick={() => setRole('patient')}
                className={`py-2.5 px-4 rounded-xl border text-sm font-semibold transition-all duration-200 ${
                  role === 'patient'
                    ? 'border-medical-500 bg-medical-50 text-medical-700 ring-2 ring-medical-500/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Patient / Client
              </button>
            </div>
          </div>
          <div>
            <label className="label">Full Name</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field" required />
          </div>
          <div>
            <label className="label">Email Address</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input-field" required />
          </div>
          <div>
            <label className="label">Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="input-field" minLength={6} required />
          </div>
          <button type="submit" className="btn-primary w-full py-3 shadow-medical-500/25 hover:shadow-medical-500/40">
            Create Account
          </button>
        </form>
        <div className="text-center text-sm font-medium text-slate-500">
          Already have an account? <Link to="/login" className="text-medical-600 hover:underline">Sign In</Link>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
