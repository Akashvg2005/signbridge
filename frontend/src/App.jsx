import React, { useState, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import Navbar from './components/Navbar';
import AuthScreen from './components/AuthScreen';
import CandidateDashboard from './components/CandidateDashboard';
import InterviewerDashboard from './components/InterviewerDashboard';
import InterviewRoom from './components/InterviewRoom';
import ResultsView from './components/ResultsView';
import SignStudio from './components/SignStudio';
import Logo from './components/Logo';
import { AlertCircle } from 'lucide-react';
import { getStoredUser, systemApi } from './api';
import { setServerClockOffset, getInterviewWindowStatus, formatTimeRange } from './utils/timeUtils';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [activeView, setActiveView] = useState('dashboard'); // 'dashboard' | 'room' | 'results'
  const [selectedInterview, setSelectedInterview] = useState(null);
  const [backendHealthy, setBackendHealthy] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [timeGuardNotice, setTimeGuardNotice] = useState(null);
  const [authMode, setAuthMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.location.pathname === '/register' || window.location.hash === '#/register'
        ? 'register'
        : 'login';
    }
    return 'login';
  });
  const [use24hClock, setUse24hClock] = useState(false);
  const [reducedMotionPref, setReducedMotionPref] = useState('user'); // 'user' | 'always'

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-reduced-motion', reducedMotionPref);
    }
  }, [reducedMotionPref]);

  useEffect(() => {
    async function initSession() {
      try {
        const health = await systemApi.health().catch(() => null);
        setBackendHealthy(health?.status === 'healthy');
        if (health?.epoch_ms) {
          setServerClockOffset(health.epoch_ms);
        }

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

    const syncInterval = setInterval(async () => {
      const timeRes = await systemApi.time().catch(() => null);
      if (timeRes?.epoch_ms) {
        setServerClockOffset(timeRes.epoch_ms);
      }
    }, 60000);
    return () => clearInterval(syncInterval);
  }, []);

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
    setActiveView('dashboard');
    setTimeGuardNotice(null);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setSelectedInterview(null);
    setActiveView('dashboard');
    setTimeGuardNotice(null);
  };

  const handleJoinInterview = (interview) => {
    const win = getInterviewWindowStatus(interview);
    if (!win.canJoin) {
      setTimeGuardNotice(
        `Room "${interview.title}" is restricted to its scheduled time (${formatTimeRange(
          interview.scheduled_start,
          interview.duration_minutes
        )}). Current status: ${win.label}.`
      );
      setTimeout(() => setTimeGuardNotice(null), 7000);
      return;
    }
    setTimeGuardNotice(null);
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
    <MotionConfig reducedMotion={reducedMotionPref}>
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
          authMode={authMode}
          onAuthModeChange={(mode) => setAuthMode(mode)}
          onLoginSuccess={handleLoginSuccess}
          onNavigate={(view) => setActiveView(view)}
          onLogout={handleLogout}
          use24hClock={use24hClock}
          onToggle24hClock={() => setUse24hClock((v) => !v)}
          reducedMotionPref={reducedMotionPref}
          onToggleReducedMotion={() =>
            setReducedMotionPref((prev) => (prev === 'always' ? 'user' : 'always'))
          }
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

      {/* Time Window Restriction Notice */}
      {timeGuardNotice && (
        <div className="fade-in" style={{
          maxWidth: '1100px',
          margin: '0 auto 20px',
          padding: '14px 20px',
          background: 'rgba(85, 23, 30, 0.85)',
          border: '1px solid rgba(248, 113, 113, 0.45)',
          backdropFilter: 'blur(16px)',
          borderRadius: '12px',
          color: '#fecaca',
          fontSize: '13px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
          position: 'relative',
          zIndex: 10
        }}>
          <AlertCircle size={18} color="#f87171" />
          <span style={{ fontWeight: '600' }}>{timeGuardNotice}</span>
        </div>
      )}

      {/* Main View Switcher with Liquid Glass Styling */}
      <main className="fade-in" key={activeView + (currentUser ? currentUser.id : 'guest')}>
        {!currentUser ? (
          <AuthScreen
            onLoginSuccess={handleLoginSuccess}
            authMode={authMode}
            onAuthModeChange={(mode) => setAuthMode(mode)}
          />
        ) : activeView === 'room' && selectedInterview ? (
          <InterviewRoom
            interview={selectedInterview}
            currentUser={currentUser}
            onEndInterview={handleEndInterview}
            onBackToDashboard={() => setActiveView('dashboard')}
          />
        ) : activeView === 'results' && selectedInterview ? (
          <ResultsView
            interview={selectedInterview}
            onBackToDashboard={() => setActiveView('dashboard')}
          />
        ) : activeView === 'studio' ? (
          <SignStudio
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
    </MotionConfig>
  );
}
