import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import NewSessionPage from './pages/NewSessionPage';
import LiveTranscriptionPage from './pages/LiveTranscriptionPage';
import HistoryPage from './pages/HistoryPage';
import DetailPage from './pages/DetailPage';
import SummaryPage from './pages/SummaryPage';
import PatientSessionsPage from './pages/PatientSessionsPage';
import RegisterPage from './pages/RegisterPage';
import ProfilePage from './pages/ProfilePage';
import ProtectedRoute from './components/ProtectedRoute';
import { isAuthenticated as getAuthState } from './services/auth';

import Layout from './components/Layout';

const App = () => {
  const isAuthenticated = getAuthState();

  return (
    <div className="app-shell min-h-screen bg-slate-50 text-slate-900 font-sans">
      <Routes>
        <Route
          path="/login"
          element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <LoginPage />}
        />
        <Route
          path="/register"
          element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <RegisterPage />}
        />
        <Route
          path="/"
          element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <Navigate to="/login" replace />}
        />
        <Route path="/dashboard" element={<ProtectedRoute><Layout><DashboardPage /></Layout></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><Layout><ProfilePage /></Layout></ProtectedRoute>} />
        <Route path="/session/new" element={<ProtectedRoute><Layout><NewSessionPage /></Layout></ProtectedRoute>} />
        <Route path="/session/:sessionId/live" element={<ProtectedRoute><Layout><LiveTranscriptionPage /></Layout></ProtectedRoute>} />
        <Route path="/history" element={<ProtectedRoute><Layout><HistoryPage /></Layout></ProtectedRoute>} />
        <Route path="/patients/:patientId" element={<ProtectedRoute><Layout><PatientSessionsPage /></Layout></ProtectedRoute>} />
        <Route path="/session/:sessionId" element={<ProtectedRoute><Layout><DetailPage /></Layout></ProtectedRoute>} />
        <Route path="/session/:sessionId/summary" element={<ProtectedRoute><Layout><SummaryPage /></Layout></ProtectedRoute>} />
        <Route path="*" element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <Navigate to="/login" replace />} />
      </Routes>
    </div>
  );
};

export default App;
