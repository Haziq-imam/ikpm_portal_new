import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { LoadingSpinner } from '../common/LoadingSpinner';

const Blocked: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const { logout, currentUser } = useAuth();
  return (
    <div className="center-screen">
      <div className="auth-card">
        <h1 className="auth-title">{title}</h1>
        <p className="auth-subtitle">{children}</p>
        <p className="auth-subtitle">Signed in as {currentUser?.email}</p>
        <button className="btn btn-secondary wide" onClick={() => logout()}>Sign out</button>
      </div>
    </div>
  );
};

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, isLoading, profileIssue, isInitialized } = useAuth();
  const location = useLocation();

  if (isLoading) return <LoadingSpinner fullPage message="Signing you in…" />;
  if (!currentUser) return <Navigate to="/login" state={{ from: location }} replace />;
  if (profileIssue === 'load_failed') {
    return <Blocked title="Your profile could not be loaded">Check your internet connection and reload.</Blocked>;
  }
  if (profileIssue === 'no_profile') {
    return (
      <Blocked title="Your account hasn't been set up">
        {isInitialized ? 'Ask your admin to add you.' : <Link to="/setup-first-admin">Finish the first-admin setup.</Link>}
      </Blocked>
    );
  }
  if (profileIssue === 'inactive') return <Blocked title="Your access is paused">Contact your admin to restore it.</Blocked>;
  return <>{children}</>;
};
