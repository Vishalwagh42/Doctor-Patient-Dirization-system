import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { saveAuth } from '../services/auth';
import { login } from '../services/api';
import api from '../services/api';
import { Activity, Shield, Stethoscope, Mail, KeyRound, CheckCircle } from 'lucide-react';

const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('doctor'); // 'doctor' or 'patient'
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  // OTP flow state
  const [isOtpFlow, setIsOtpFlow] = useState(false);
  const [otpStep, setOtpStep] = useState(1); // 1: Email, 2: OTP, 3: New Password
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/dashboard';

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const { data } = await login({ email, password });
      if (!data?.token || !data?.user) {
        throw new Error('Login response was incomplete.');
      }

      saveAuth({ token: data.token, user: data.user });
      navigate(from, { replace: true });
    } catch (err) {
      const message = err?.response?.data?.detail || err?.response?.data?.error || err?.message || 'Login failed. Check your email or password.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      await api.post('/auth/send-otp', { email });
      setSuccess('OTP sent to your email!');
      setOtpStep(2);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      await api.post('/auth/verify-otp', { email, otp });
      setSuccess('OTP verified!');
      setOtpStep(3);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Invalid or expired OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePassword = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      await api.post('/auth/create-password', { email, otp, password: newPassword });
      setSuccess('Password created successfully! You can now login.');
      setTimeout(() => {
        setIsOtpFlow(false);
        setOtpStep(1);
        setPassword('');
        setSuccess('');
      }, 2000);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to create password.');
    } finally {
      setLoading(false);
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

        {!isOtpFlow ? (
          <>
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

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {error && <div className="text-red-500 bg-red-50 p-3 rounded-lg text-sm text-center font-semibold border border-red-100">{error}</div>}
              {success && <div className="text-green-600 bg-green-50 p-3 rounded-lg text-sm text-center font-semibold border border-green-100">{success}</div>}
              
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
              <button type="submit" disabled={loading} className="btn-primary w-full py-3 shadow-medical-500/25 hover:shadow-medical-500/40">
                {loading ? 'Signing in...' : (role === 'doctor' ? 'Sign In as Provider' : 'Secure Patient Sign In')}
              </button>
            </form>
            
            {role === 'patient' && (
              <div className="text-center text-sm font-medium">
                <button 
                  onClick={() => setIsOtpFlow(true)} 
                  className="text-medical-600 hover:underline"
                >
                  First time login? Create password via OTP
                </button>
              </div>
            )}
            <div className="text-center text-sm font-medium text-slate-500">
              New to MediVoice? <Link to="/register" className="text-medical-600 hover:underline">Register here</Link>
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="text-center mb-6">
              <h2 className="text-lg font-bold text-slate-800">Create Patient Password</h2>
              <p className="text-xs text-slate-500 mt-1">If your doctor created an account for you</p>
            </div>
            
            {error && <div className="text-red-500 bg-red-50 p-3 rounded-lg text-sm text-center font-semibold border border-red-100">{error}</div>}
            {success && <div className="text-green-600 bg-green-50 p-3 rounded-lg text-sm text-center font-semibold border border-green-100">{success}</div>}
            
            {otpStep === 1 && (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="label">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input 
                      type="email" 
                      value={email} 
                      onChange={(e) => setEmail(e.target.value)} 
                      className="input-field pl-9" 
                      placeholder="patient@example.com"
                      required 
                    />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                  {loading ? 'Sending...' : 'Send OTP'}
                </button>
              </form>
            )}

            {otpStep === 2 && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <label className="label">Enter 6-digit OTP</label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input 
                      type="text" 
                      value={otp} 
                      onChange={(e) => setOtp(e.target.value)} 
                      className="input-field pl-9 text-center tracking-widest font-bold" 
                      placeholder="------"
                      maxLength={6}
                      required 
                    />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                  {loading ? 'Verifying...' : 'Verify OTP'}
                </button>
              </form>
            )}

            {otpStep === 3 && (
              <form onSubmit={handleCreatePassword} className="space-y-4">
                <div>
                  <label className="label">Create New Password</label>
                  <div className="relative">
                    <Shield className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input 
                      type="password" 
                      value={newPassword} 
                      onChange={(e) => setNewPassword(e.target.value)} 
                      className="input-field pl-9" 
                      placeholder="••••••••"
                      minLength={6}
                      required 
                    />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 bg-green-600 hover:bg-green-700">
                  <CheckCircle size={16} className="inline mr-1" /> {loading ? 'Creating...' : 'Create Password'}
                </button>
              </form>
            )}

            <div className="text-center mt-4">
              <button 
                onClick={() => { setIsOtpFlow(false); setOtpStep(1); setError(''); setSuccess(''); }} 
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
              >
                Back to Login
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LoginPage;
