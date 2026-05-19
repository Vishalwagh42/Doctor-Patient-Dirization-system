import React from 'react';
import { Navigate } from 'react-router-dom';
import { getToken } from '../services/auth';

const ProtectedRoute = ({ children }) => {
  return getToken() ? children : <Navigate to="/login" replace />;
};

export default ProtectedRoute;
