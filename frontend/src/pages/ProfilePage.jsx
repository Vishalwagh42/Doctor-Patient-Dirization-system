import React, { useEffect, useState } from 'react';
import { fetchProfile, updateProfile } from '../services/api';
import { getUser, updateUser } from '../services/auth';
import { User, Mail, Shield, Phone, Calendar, Heart, Lock, Upload, CheckCircle2, AlertCircle } from 'lucide-react';

const ProfilePage = () => {
  const localUser = getUser();
  const [profile, setProfile] = useState({
    name: '',
    email: '',
    role: '',
    phone: '',
    gender: '',
    age: '',
    photo: '',
    patientId: ''
  });

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadProfile = async () => {
    try {
      const { data } = await fetchProfile();
      setProfile({
        name: data.name || '',
        email: data.email || '',
        role: data.role || '',
        phone: data.phone || '',
        gender: data.gender || '',
        age: data.age !== null ? data.age : '',
        photo: data.photo || '',
        patientId: data.patientId || ''
      });
      if (data.photo) {
        setPhotoPreview(`${backendHost}${data.photo}`);
      }
    } catch (err) {
      setError('Failed to retrieve your account profile details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (password && password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append('name', profile.name);
      formData.append('phone', profile.phone);
      formData.append('gender', profile.gender);
      formData.append('age', profile.age);
      
      if (photoFile) {
        formData.append('photo', photoFile);
      }
      
      if (password) {
        formData.append('password', password);
      }

      const { data } = await updateProfile(formData);
      
      setSuccess('Your profile was updated successfully!');
      setPassword('');
      setConfirmPassword('');
      
      // Update local storage session cache
      updateUser(data.user);
      
      // Sync local profile details
      setProfile(prev => ({
        ...prev,
        name: data.user.name,
        phone: data.user.phone,
        gender: data.user.gender,
        age: data.user.age !== null ? data.user.age : '',
        photo: data.user.photo || ''
      }));
      
      if (data.user.photo) {
        setPhotoPreview(`${backendHost}${data.user.photo}`);
      }

      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      console.error(err);
      setError('Profile modification failed. Please check parameters.');
    } finally {
      setSaving(false);
    }
  };

  const backendHost = process.env.REACT_APP_BACKEND_URL || 'http://localhost:4000';

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <div className="w-12 h-12 border-4 border-medical-200 border-t-medical-600 rounded-full animate-spin"></div>
        <p className="text-slate-500 font-medium">Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      <header>
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Account & Profile Settings</h1>
        <p className="text-slate-500 font-medium mt-1">Configure your personal medical information, profile photo, and password.</p>
      </header>

      {error && (
        <div className="bg-red-50 text-red-650 p-4 rounded-xl text-sm font-semibold border border-red-100 flex items-center gap-2">
          <AlertCircle size={20} />
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-50 text-green-750 p-4 rounded-xl text-sm font-semibold border border-green-100 flex items-center gap-2">
          <CheckCircle2 size={20} />
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        
        {/* Left Side: Avatar Box */}
        <div className="space-y-6">
          <div className="card text-center p-6 bg-white border border-slate-200 shadow-sm flex flex-col items-center">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Profile Photo</span>
            
            <div className="relative w-32 h-32 rounded-full overflow-hidden border border-slate-200 shadow-inner bg-slate-100 flex items-center justify-center mb-4 group">
              {photoPreview ? (
                <img 
                  src={photoPreview} 
                  alt={profile.name} 
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-3xl font-extrabold text-slate-400">
                  {profile.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer">
                <Upload className="text-white" size={24} />
                <input 
                  type="file" 
                  onChange={handlePhotoChange}
                  accept="image/*"
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </div>
            </div>

            <h3 className="font-extrabold text-slate-800 text-lg">{profile.name}</h3>
            <p className="text-xs text-slate-400 font-semibold capitalize mt-0.5">{profile.role}</p>

            {profile.patientId && (
              <div className="mt-4 px-3 py-1.5 bg-medical-50 text-medical-700 border border-medical-100 rounded-xl text-xs font-extrabold tracking-wider">
                {profile.patientId}
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Account Form */}
        <div className="md:col-span-2">
          <form onSubmit={handleProfileSubmit} className="card p-8 bg-white border border-slate-200 shadow-sm space-y-6">
            <h3 className="font-bold text-slate-800 text-xl border-b border-slate-100 pb-3 flex items-center gap-2">
              <User className="text-medical-500" /> Account Specifications
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Full Name</label>
                <input 
                  type="text" 
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-medical-500 outline-none transition-all font-semibold text-slate-700"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Email (Permanent)</label>
                <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl py-2.5 px-4 text-sm font-semibold text-slate-400 gap-2 cursor-not-allowed">
                  <Mail size={16} />
                  <span>{profile.email}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Phone Contact</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <input 
                    type="text" 
                    value={profile.phone}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    placeholder="+1 (555) 012-3456"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-4 text-xs focus:ring-2 focus:ring-medical-500 outline-none transition-all font-semibold text-slate-700"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Gender</label>
                <select 
                  value={profile.gender}
                  onChange={(e) => setProfile({ ...profile, gender: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 text-xs focus:ring-2 focus:ring-medical-500 outline-none transition-all font-bold text-slate-700"
                >
                  <option value="">Select Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Age</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <input 
                    type="number" 
                    value={profile.age}
                    onChange={(e) => setProfile({ ...profile, age: e.target.value })}
                    placeholder="e.g. 35"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-4 text-xs focus:ring-2 focus:ring-medical-500 outline-none transition-all font-semibold text-slate-700"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5 space-y-4">
              <h4 className="font-bold text-slate-800 text-base flex items-center gap-2">
                <Lock className="text-medical-500" size={18} /> Update Access Password
              </h4>
              <p className="text-xs text-slate-400 font-semibold">Leave empty if you do not want to alter your password credentials.</p>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">New Password</label>
                  <input 
                    type="password" 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-xs focus:ring-2 focus:ring-medical-500 outline-none transition-all font-semibold text-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Confirm Password</label>
                  <input 
                    type="password" 
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-xs focus:ring-2 focus:ring-medical-500 outline-none transition-all font-semibold text-slate-700"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5 flex justify-end">
              <button 
                type="submit" 
                disabled={saving}
                className="btn-primary py-2.5 px-6 font-bold shadow-md shadow-medical-500/20 hover:shadow-medical-500/35 transition-all text-sm"
              >
                {saving ? 'Saving updates...' : 'Save Profile Changes'}
              </button>
            </div>

          </form>
        </div>

      </div>
    </div>
  );
};

export default ProfilePage;
