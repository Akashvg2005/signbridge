import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import AuthScreen from './components/AuthScreen';
import CandidateDashboard from './components/CandidateDashboard';
import InterviewerDashboard from './components/InterviewerDashboard';
import InterviewRoom from './components/InterviewRoom';
import ResultsView from './components/ResultsView';
import Logo from './components/Logo';
import { AlertCircle } from 'lucide-react';
import { getStoredUser, systemApi } from './api';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [activeView, setActiveView] = useState('dashboard'); // 'dashboard' | 'room' | 'results'
  const [selectedInterview, setSelectedInterview] = useState(null);
  const [backendHealthy, setBackendHealthy] = useState(false);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    async function initSession() {
      try {
        const health = await systemApi.health().catch(() => null);
        setBackendHealthy(health?.status === 'healthy');

        const savedUser = getStoredUser();
        if (savedUser) {
          setCurrentUser(savedUser);
        }
      } catch (err) {
        console.error('Initialization error:', err);
      } finally {
        setInitializing(false);
      }
    }
    initSession();
  }, []);

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
    setActiveView('dashboard');
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setSelectedInterview(null);
    setActiveView('dashboard');
  };

  const handleJoinInterview = (interview) => {
    setSelectedInterview(interview);
    setActiveView('room');
  };

  const handleViewResults = (interview) => {
    setSelectedInterview(interview);
    setActiveView('results');
  };

  const handleEndInterview = (interview) => {
    setSelectedInterview(interview);
    setActiveView('results');
  };

  if (initializing) {
    return (
      <div style={{
        minHeight: '100vh',
        color: '#f0f7f7',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: '20px',
        position: 'relative'
      }}>
        <div className="ambient-backdrop" />
        <div className="ambient-overlay" />
        <div style={{ position: 'relative', zIndex: 1, textAlign: 'center' }}>
          <Logo size={54} showText={true} />
          <div style={{ fontSize: '12px', letterSpacing: '0.08em', color: '#c2dcdd', textTransform: 'uppercase', fontWeight: '700', marginTop: '16px', display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'center' }}>
            <span className="pulse-dot" />
            Initializing SignBridge Engine...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', position: 'relative', paddingBottom: '60px' }}>
      {/* Mountain Landscape Background & Atmospheric Mist */}
      <div className="ambient-backdrop" />
      <div className="ambient-overlay" />
      <div className="liquid-bg">
        <div className="liquid-orb liquid-orb-1" />
        <div className="liquid-orb liquid-orb-2" />
        <div className="liquid-orb liquid-orb-3" />
        <div className="liquid-orb liquid-orb-4" />
      </div>

      {/* Top Glass Navigation Bar */}
      <Navbar
        currentUser={currentUser}
        activeView={activeView}
        onNavigate={(view) => setActiveView(view)}
        onLogout={handleLogout}
      />

      {/* Backend connection warning if backend is not yet started */}
      {!backendHealthy && (
        <div className="fade-in" style={{
          maxWidth: '1100px',
          margin: '0 auto 24px',
          padding: '14px 20px',
          background: 'rgba(56, 32, 12, 0.75)',
          border: '1px solid rgba(251, 191, 36, 0.4)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderRadius: '12px',
          color: '#fef3c7',
          fontSize: '13px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
          position: 'relative',
          zIndex: 10
        }}>
          <AlertCircle size={18} color="#fbbf24" />
          <span>
            <strong>Backend Offline:</strong> Cannot reach <code>http://localhost:8000</code>. Run <code>.\venv\Scripts\python.exe main.py</code> in the backend directory.
          </span>
        </div>
      )}

      {/* Main View Switcher with Liquid Glass Styling */}
      <main className="fade-in" key={activeView + (currentUser ? currentUser.id : 'guest')}>
        {!currentUser ? (
          <AuthScreen onLoginSuccess={handleLoginSuccess} />
        ) : activeView === 'room' && selectedInterview ? (
          <InterviewRoom
            interview={selectedInterview}
            currentUser={currentUser}
            onEndInterview={handleEndInterview}
          />
        ) : activeView === 'results' && selectedInterview ? (
          <ResultsView
            interview={selectedInterview}
            onBackToDashboard={() => setActiveView('dashboard')}
          />
        ) : currentUser.role === 'candidate' ? (
          <CandidateDashboard
            user={currentUser}
            onJoinInterview={handleJoinInterview}
            onViewResults={handleViewResults}
          />
        ) : (
          <InterviewerDashboard
            user={currentUser}
            onJoinInterview={handleJoinInterview}
            onViewResults={handleViewResults}
          />
        )}
      </main>
    </div>
  );
}
