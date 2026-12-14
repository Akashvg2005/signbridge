import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import Logo from './Logo';
import {
  LayoutDashboard,
  Video,
  FileText,
  LogOut,
  Clock,
  Settings,
  User,
  LogIn,
  UserPlus,
  Volume2,
  Camera,
  Check,
  Copy,
  Sparkles,
  UserCheck,
  Briefcase,
  Shield,
  X,
} from 'lucide-react';
import { authApi, setStoredToken, setStoredUser } from '../api';
import { getSyncedNowMs, formatClockTime, formatClockDate } from '../utils/timeUtils';
import { playSpeakerTestChime } from '../utils/audioUtils';
import { MOTION_DURATIONS, MOTION_EASINGS } from '../motion/tokens';

export default function Navbar({
  currentUser,
  activeView,
  authMode = 'login',
  onAuthModeChange,
  onLoginSuccess,
  onNavigate,
  onLogout,
  use24hClock = false,
  onToggle24hClock,
  reducedMotionPref = 'user',
  onToggleReducedMotion,
}) {
  const prefersReducedMotion = useReducedMotion();
  const [nowMs, setNowMs] = useState(getSyncedNowMs());
  const [openMenu, setOpenMenu] = useState(null); // 'settings' | 'user' | null
  const [speakerTesting, setSpeakerTesting] = useState(false);
  const [speakerOk, setSpeakerOk] = useState(false);
  const [camStatus, setCamStatus] = useState(null); // null | 'testing' | 'ok' | 'blocked'
  const [copiedId, setCopiedId] = useState(false);
  const [quickLoading, setQuickLoading] = useState(false);

  const navContainerRef = useRef(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(getSyncedNowMs()), 1000);
    return () => clearInterval(id);
  }, []);

  // Close popovers on outside click or Escape key
  useEffect(() => {
    const handleOutside = (e) => {
      if (navContainerRef.current && !navContainerRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const handleLogoutClick = () => {
    setOpenMenu(null);
    setStoredToken(null);
    setStoredUser(null);
    onLogout();
  };

  const handleQuickDemoLogin = async (demoRole) => {
    setQuickLoading(true);
    const creds =
      demoRole === 'candidate'
        ? ['rahul.candidate@gmail.com', 'candidate123']
        : demoRole === 'interviewer'
          ? ['interviewer@techcorp.com', 'interviewer123']
          : ['admin@signbridge.ai', 'admin123'];
    try {
      const res = await authApi.login(creds[0], creds[1]);
      setStoredToken(res.access_token);
      setStoredUser(res.user);
      setOpenMenu(null);
      if (onLoginSuccess) onLoginSuccess(res.user);
    } catch (e) {
      // Fall back to opening Sign In form
      setOpenMenu(null);
      if (onAuthModeChange) onAuthModeChange('login');
    } finally {
      setQuickLoading(false);
    }
  };

  const handleTestSpeaker = async () => {
    setSpeakerTesting(true);
    setSpeakerOk(false);
    const ok = await playSpeakerTestChime();
    setSpeakerTesting(false);
    setSpeakerOk(ok);
    setTimeout(() => setSpeakerOk(false), 3000);
  };

  const handleCheckCameraMic = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamStatus('blocked');
      return;
    }
    setCamStatus('testing');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setCamStatus('ok');
    } catch (err) {
      setCamStatus('blocked');
    }
  };

  const handleCopyUserId = () => {
    if (!currentUser?.id) return;
    navigator.clipboard?.writeText(currentUser.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const isCandidate = currentUser?.role === 'candidate';
  const popoverMotion = prefersReducedMotion
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: MOTION_DURATIONS.reduced } },
        exit: { opacity: 0, transition: { duration: MOTION_DURATIONS.reduced } },
      }
    : {
        initial: { opacity: 0, y: -8, scale: 0.97 },
        animate: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: MOTION_DURATIONS.base, ease: MOTION_EASINGS.standard },
        },
        exit: {
          opacity: 0,
          y: -6,
          scale: 0.97,
          transition: { duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.exit },
        },
      };

  return (
    <motion.header
      ref={navContainerRef}
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.page,
        ease: MOTION_EASINGS.standard,
      }}
      style={{
        position: 'sticky',
        top: '14px',
        zIndex: 60,
        maxWidth: '1220px',
        margin: '0 auto 26px',
        padding: '0 16px',
        willChange: 'transform, opacity',
      }}
    >
      <div
        className="glass-panel"
        style={{
          padding: '10px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          borderRadius: '20px',
          background:
            'linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(7, 27, 30, 0.45) 100%)',
          backdropFilter: 'blur(26px) saturate(195%)',
          WebkitBackdropFilter: 'blur(26px) saturate(195%)',
          border: '1px solid rgba(255, 255, 255, 0.22)',
          boxShadow:
            '0 18px 44px -12px rgba(2, 10, 11, 0.55), inset 0 1px 1.5px rgba(255, 255, 255, 0.28)',
        }}
      >
        {/* Sculptural Brand Logo */}
        <motion.div
          onClick={() => {
            setOpenMenu(null);
            if (currentUser) onNavigate('dashboard');
            else if (onAuthModeChange) onAuthModeChange('login');
          }}
          whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
          whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
          transition={MOTION_EASINGS.spring}
          style={{ cursor: 'pointer' }}
        >
          <Logo size={38} subtitle="Real-Time ISL Platform" />
        </motion.div>

        {/* Center Navigation Pills */}
        <nav style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {currentUser ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate('dashboard');
                }}
                className={`glass-btn ${activeView === 'dashboard' ? 'glass-btn-primary' : ''}`}
                style={{ padding: '8px 15px', fontSize: '13px', borderRadius: '12px' }}
              >
                <LayoutDashboard size={15} />
                <span>Dashboard</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate('studio');
                }}
                className={`glass-btn ${activeView === 'studio' ? 'glass-btn-primary' : ''}`}
                style={{ padding: '8px 15px', fontSize: '13px', borderRadius: '12px' }}
                title="Train Formal & Technical Interview Signs"
              >
                <Sparkles size={15} />
                <span>Sign Studio</span>
              </button>

              {activeView === 'room' && (
                <button
                  type="button"
                  onClick={() => onNavigate('room')}
                  className="glass-btn glass-btn-primary"
                  style={{ padding: '8px 15px', fontSize: '13px', borderRadius: '12px' }}
                >
                  <span className="pulse-dot" />
                  <Video size={15} />
                  <span>Live Room</span>
                </button>
              )}

              {activeView === 'results' && (
                <button
                  type="button"
                  onClick={() => onNavigate('results')}
                  className="glass-btn glass-btn-primary"
                  style={{ padding: '8px 15px', fontSize: '13px', borderRadius: '12px' }}
                >
                  <FileText size={15} />
                  <span>Transcripts</span>
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  if (onAuthModeChange) onAuthModeChange('login');
                }}
                className={`glass-btn ${authMode === 'login' ? 'glass-btn-primary' : ''}`}
                style={{ padding: '8px 16px', fontSize: '13px', borderRadius: '12px' }}
              >
                <LogIn size={14} />
                <span>Sign In</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  if (onAuthModeChange) onAuthModeChange('register');
                }}
                className={`glass-btn ${authMode === 'register' ? 'glass-btn-primary' : ''}`}
                style={{ padding: '8px 16px', fontSize: '13px', borderRadius: '12px' }}
              >
                <UserPlus size={14} />
                <span>Create Account</span>
              </button>
            </>
          )}
        </nav>

        {/* Right Interactive Controls: Clock, Settings, User */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Compact Live Clock Pill (click toggles 12h/24h) */}
          <button
            type="button"
            onClick={onToggle24hClock}
            className="glass-btn"
            title={`${formatClockDate(nowMs)} — Click to toggle 12h/24h`}
            style={{
              padding: '7px 12px',
              borderRadius: '9999px',
              fontSize: '12px',
              gap: '6px',
            }}
          >
            <Clock size={13} color="#6ee7b7" />
            <span style={{ fontFamily: 'var(--font-mono)', fontWeight: '700', letterSpacing: '0.02em' }}>
              {formatClockTime(nowMs, use24hClock)}
            </span>
          </button>

          {/* Settings Popover Trigger */}
          <button
            type="button"
            onClick={() => setOpenMenu((prev) => (prev === 'settings' ? null : 'settings'))}
            className={`glass-btn ${openMenu === 'settings' ? 'glass-btn-primary' : ''}`}
            aria-expanded={openMenu === 'settings'}
            title="Audio, Camera & Accessibility Settings"
            style={{ padding: '8px 13px', fontSize: '12px', borderRadius: '12px' }}
          >
            <Settings size={15} />
            <span>Settings</span>
          </button>

          {/* User Popover Trigger */}
          <button
            type="button"
            onClick={() => setOpenMenu((prev) => (prev === 'user' ? null : 'user'))}
            className={`glass-btn ${openMenu === 'user' ? 'glass-btn-primary' : ''}`}
            aria-expanded={openMenu === 'user'}
            title={currentUser ? `${currentUser.full_name} (${currentUser.role})` : 'Account & Quick Access'}
            style={{ padding: '8px 13px', fontSize: '12px', borderRadius: '12px' }}
          >
            <User size={15} color={currentUser ? '#6ee7b7' : '#c5e2e3'} />
            <span>{currentUser ? currentUser.full_name.split(' ')[0] : 'User'}</span>
          </button>
        </div>
      </div>

      {/* Floating Frosted Popover Drawer (Settings / User) */}
      <AnimatePresence>
        {openMenu === 'settings' && (
          <motion.div
            key="settings-popover"
            {...popoverMotion}
            className="glass-panel"
            style={{
              position: 'absolute',
              right: '16px',
              top: 'calc(100% + 10px)',
              width: 'min(340px, calc(100vw - 32px))',
              padding: '18px',
              borderRadius: '18px',
              background: 'linear-gradient(145deg, rgba(16, 48, 52, 0.86) 0%, rgba(5, 20, 23, 0.92) 100%)',
              border: '1px solid rgba(255, 255, 255, 0.24)',
              boxShadow: '0 24px 56px rgba(0, 0, 0, 0.65), inset 0 1px 1.5px rgba(255, 255, 255, 0.28)',
              zIndex: 70,
              willChange: 'transform, opacity',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '800', fontSize: '14px', color: '#f0f7f7' }}>
                <Settings size={15} color="#6ee7b7" />
                <span>Quick Settings</span>
              </div>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="glass-btn"
                style={{ padding: '4px 6px', borderRadius: '8px' }}
                aria-label="Close settings"
              >
                <X size={13} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* Speaker Test */}
              <button
                type="button"
                onClick={handleTestSpeaker}
                disabled={speakerTesting}
                className={`glass-btn ${speakerOk ? 'glass-btn-primary' : ''}`}
                style={{ width: '100%', justifyContent: 'space-between', padding: '10px 14px', fontSize: '12px' }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Volume2 size={14} color="#6ee7b7" />
                  <span>{speakerTesting ? 'Playing Chime...' : speakerOk ? 'Speaker Working OK' : 'Test Speaker Audio'}</span>
                </span>
                {speakerOk && <Check size={14} color="#6ee7b7" />}
              </button>

              {/* Camera & Mic Check */}
              <button
                type="button"
                onClick={handleCheckCameraMic}
                className={`glass-btn ${camStatus === 'ok' ? 'glass-btn-primary' : ''}`}
                style={{ width: '100%', justifyContent: 'space-between', padding: '10px 14px', fontSize: '12px' }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Camera size={14} color={camStatus === 'blocked' ? '#fca5a5' : '#88b8ba'} />
                  <span>
                    {camStatus === 'testing'
                      ? 'Checking Camera & Mic...'
                      : camStatus === 'ok'
                        ? 'Camera & Mic Ready'
                        : camStatus === 'blocked'
                          ? 'Permission Blocked / HTTPS Needed'
                          : 'Test My Camera & Mic'}
                  </span>
                </span>
                {camStatus === 'ok' && <Check size={14} color="#6ee7b7" />}
              </button>

              {/* Clock Format Toggle */}
              <button
                type="button"
                onClick={onToggle24hClock}
                className="glass-btn"
                style={{ width: '100%', justifyContent: 'space-between', padding: '10px 14px', fontSize: '12px' }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={14} color="#88b8ba" />
                  <span>Clock Format</span>
                </span>
                <span className="glass-pill pill-dark" style={{ fontSize: '10px' }}>
                  {use24hClock ? '24-Hour' : '12-Hour'}
                </span>
              </button>

              {/* Accessibility: Reduced Motion Toggle */}
              <button
                type="button"
                onClick={onToggleReducedMotion}
                className={`glass-btn ${reducedMotionPref === 'always' ? 'glass-btn-primary' : ''}`}
                style={{ width: '100%', justifyContent: 'space-between', padding: '10px 14px', fontSize: '12px' }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sparkles size={14} color="#88b8ba" />
                  <span>Motion &amp; Effects</span>
                </span>
                <span className="glass-pill pill-dark" style={{ fontSize: '10px' }}>
                  {reducedMotionPref === 'always' ? 'Reduced' : 'Auto (OS)'}
                </span>
              </button>
            </div>
          </motion.div>
        )}

        {openMenu === 'user' && (
          <motion.div
            key="user-popover"
            {...popoverMotion}
            className="glass-panel"
            style={{
              position: 'absolute',
              right: '16px',
              top: 'calc(100% + 10px)',
              width: 'min(320px, calc(100vw - 32px))',
              padding: '18px',
              borderRadius: '18px',
              background: 'linear-gradient(145deg, rgba(16, 48, 52, 0.86) 0%, rgba(5, 20, 23, 0.92) 100%)',
              border: '1px solid rgba(255, 255, 255, 0.24)',
              boxShadow: '0 24px 56px rgba(0, 0, 0, 0.65), inset 0 1px 1.5px rgba(255, 255, 255, 0.28)',
              zIndex: 70,
              willChange: 'transform, opacity',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '800', fontSize: '14px', color: '#f0f7f7' }}>
                <User size={15} color="#6ee7b7" />
                <span>{currentUser ? 'User Profile' : 'Quick Account Access'}</span>
              </div>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="glass-btn"
                style={{ padding: '4px 6px', borderRadius: '8px' }}
                aria-label="Close user menu"
              >
                <X size={13} />
              </button>
            </div>

            {currentUser ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{
                  padding: '12px',
                  borderRadius: '12px',
                  background: 'rgba(5, 21, 23, 0.65)',
                  border: '1px solid rgba(136, 184, 186, 0.22)'
                }}>
                  <div style={{ fontWeight: '800', fontSize: '15px', color: '#ffffff' }}>{currentUser.full_name}</div>
                  <div style={{ fontSize: '12px', color: '#c2dcdd', marginTop: '2px' }}>{currentUser.email}</div>
                  <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="glass-pill pill-dark" style={{ fontSize: '10px' }}>
                      <span className="pulse-dot" />
                      {isCandidate ? 'Candidate (DHH)' : currentUser.role}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyUserId}
                      className="glass-btn"
                      style={{ padding: '4px 8px', fontSize: '11px', borderRadius: '8px' }}
                    >
                      {copiedId ? <Check size={11} color="#6ee7b7" /> : <Copy size={11} />}
                      <span>{copiedId ? 'Copied ID' : 'Copy ID'}</span>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onNavigate('dashboard');
                  }}
                  className="glass-btn"
                  style={{ width: '100%', justifyContent: 'flex-start', padding: '10px 14px', fontSize: '12px' }}
                >
                  <LayoutDashboard size={14} color="#88b8ba" />
                  <span>Go to Dashboard</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogoutClick}
                  className="glass-btn glass-btn-danger"
                  style={{ width: '100%', justifyContent: 'center', padding: '10px 14px', fontSize: '12px' }}
                >
                  <LogOut size={14} />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontSize: '11px', color: '#88a9ab', marginBottom: '2px' }}>
                  Instant 1-Click Demo Sign In:
                </div>
                <button
                  type="button"
                  disabled={quickLoading}
                  onClick={() => handleQuickDemoLogin('candidate')}
                  className="glass-btn glass-btn-primary"
                  style={{ width: '100%', justifyContent: 'flex-start', padding: '10px 14px', fontSize: '12px' }}
                >
                  <UserCheck size={14} />
                  <span>Sign in as Candidate (Rahul)</span>
                </button>
                <button
                  type="button"
                  disabled={quickLoading}
                  onClick={() => handleQuickDemoLogin('interviewer')}
                  className="glass-btn"
                  style={{ width: '100%', justifyContent: 'flex-start', padding: '10px 14px', fontSize: '12px' }}
                >
                  <Briefcase size={14} />
                  <span>Sign in as Interviewer (Sarah)</span>
                </button>
                <button
                  type="button"
                  disabled={quickLoading}
                  onClick={() => handleQuickDemoLogin('admin')}
                  className="glass-btn"
                  style={{ width: '100%', justifyContent: 'flex-start', padding: '10px 14px', fontSize: '12px' }}
                >
                  <Shield size={14} />
                  <span>Sign in as Admin</span>
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
