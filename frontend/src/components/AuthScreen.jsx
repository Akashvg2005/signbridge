import React, { useState, useRef, useEffect } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'framer-motion';
import Logo from './Logo';
import {
  UserCheck,
  Briefcase,
  Shield,
  AlertCircle,
  Sparkles,
  Video,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { authApi, setStoredToken, setStoredUser } from '../api';
import {
  MOTION_DURATIONS,
  MOTION_EASINGS,
  createStepSlideVariants,
} from '../motion/tokens';
import {
  AuthPageTransition,
  AuthHeadingCrossfade,
  AuthStaggerGroup,
  AuthStaggerItem,
} from './auth/AuthPageTransition';
import {
  RegistrationStepper,
  RoleSelectionCard,
  AuthFloatingInput,
  PasswordStrengthMeter,
  MotionToggleSwitch,
  CameraReadinessCheck,
  EnvelopeVerificationCard,
  AuthSubmitButton,
  AnimatedLinkButton,
  RegistrationSuccessCelebration,
} from './auth/AuthControls';

const REGISTER_STEPS = ['Role & Profile', 'Security', 'Verify & Ready'];

/**
 * Fixed Desktop Brand Panel:
 * - Horizontal 7px illustration shift synced with Login <-> Register
 * - Ambient 4px vertical float over 6s + subtle desktop cursor parallax
 * - Automatically halts ambient/parallax motion under prefers-reduced-motion
 */
function AuthBrandPanel({ isRegister }) {
  const prefersReducedMotion = useReducedMotion();
  const [desktopFinePointer, setDesktopFinePointer] = useState(false);

  const rawParallaxX = useMotionValue(0);
  const rawParallaxY = useMotionValue(0);
  const parallaxX = useSpring(rawParallaxX, { stiffness: 120, damping: 20 });
  const parallaxY = useSpring(rawParallaxY, { stiffness: 120, damping: 20 });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(pointer: fine) and (min-width: 840px)');
    const sync = () => setDesktopFinePointer(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const handleMouseMove = (e) => {
    if (prefersReducedMotion || !desktopFinePointer) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const normY = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    rawParallaxX.set(normX * 8); // max +/- 4px
    rawParallaxY.set(normY * 6); // max +/- 3px
  };

  const handleMouseLeave = () => {
    rawParallaxX.set(0);
    rawParallaxY.set(0);
  };

  return (
    <motion.aside
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.page,
        ease: MOTION_EASINGS.standard,
      }}
      className="glass-panel auth-brand-panel"
      style={{
        padding: '34px 30px',
        borderRadius: '22px',
        background: 'linear-gradient(145deg, rgba(8, 30, 34, 0.84) 0%, rgba(4, 17, 20, 0.90) 100%)',
        backdropFilter: 'blur(28px) saturate(165%)',
        WebkitBackdropFilter: 'blur(28px) saturate(165%)',
        border: '1px solid rgba(197, 226, 227, 0.28)',
        boxShadow: '0 24px 56px -12px rgba(2, 10, 11, 0.78), inset 0 1px 1.5px rgba(255, 255, 255, 0.24)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '22px',
        minHeight: '500px',
        willChange: 'transform, opacity',
      }}
    >
      <div>
        <Logo size={46} subtitle="AI-Powered ISL Interview Platform" />

        <div style={{ marginTop: '24px' }}>
          <span className="glass-pill pill-dark" style={{ fontSize: '10.5px', marginBottom: '12px', color: '#e2f4f4' }}>
            <span className="pulse-dot" />
            Real-Time Bidirectional Access
          </span>
          <h1
            style={{
              fontFamily: 'var(--font-brand)',
              fontSize: '30px',
              fontWeight: '900',
              lineHeight: '1.14',
              letterSpacing: '-0.025em',
              color: '#ffffff',
              margin: '10px 0 10px',
              textShadow: '0 2px 10px rgba(2, 10, 11, 0.5)',
            }}
          >
            Interviews built for both <span style={{ color: '#9ccfd0' }}>Sign &amp; Speech</span>.
          </h1>
          <p style={{ fontSize: '13.5px', color: '#d8efef', lineHeight: '1.6', margin: 0, fontWeight: '500' }}>
            Real-time Indian Sign Language recognition, live speech-to-caption streaming, and WebRTC video collaboration in one frosted workspace.
          </p>
        </div>
      </div>

      {/* Brand Illustration: 7px page-switch shift + 4px/6s ambient float + desktop parallax */}
      <motion.div
        animate={{
          x: prefersReducedMotion ? 0 : isRegister ? -7 : 0,
        }}
        transition={{
          duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.page,
          ease: MOTION_EASINGS.standard,
        }}
        style={{
          x: prefersReducedMotion ? 0 : parallaxX,
          y: prefersReducedMotion ? 0 : parallaxY,
          willChange: 'transform',
          background: 'rgba(9, 32, 35, 0.62)',
          border: '1px solid rgba(136, 184, 186, 0.22)',
          borderRadius: '16px',
          padding: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        aria-hidden="true"
      >
        <motion.div
          animate={
            prefersReducedMotion
              ? { y: 0 }
              : { y: [-2, 2, -2] }
          }
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 6, repeat: Infinity, ease: 'easeInOut' }
          }
          style={{ willChange: 'transform' }}
        >
          <svg
            width="240"
            height="112"
            viewBox="0 0 240 112"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Left Candidate Node */}
            <rect x="10" y="20" width="66" height="72" rx="14" fill="rgba(29, 86, 91, 0.55)" stroke="rgba(136, 184, 186, 0.5)" strokeWidth="1.5" />
            <circle cx="43" cy="46" r="11" fill="#88b8ba" fillOpacity="0.35" stroke="#c5e2e3" strokeWidth="1.5" />
            <path d="M27 74C30 65 36 62 43 62C50 62 56 65 59 74" stroke="#c5e2e3" strokeWidth="1.8" strokeLinecap="round" />

            {/* Connecting ISL Bridge Wave */}
            <path
              d="M84 56C96 34 108 34 120 56C132 78 144 78 156 56"
              stroke="#9ccfd0"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="120" cy="56" r="6" fill="#4b8588" fillOpacity="0.35" stroke="#c5e2e3" strokeWidth="1.8" />
            <path d="M84 72H156" stroke="rgba(136, 184, 186, 0.35)" strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" />

            {/* Right Interviewer Node */}
            <rect x="164" y="20" width="66" height="72" rx="14" fill="rgba(14, 46, 50, 0.72)" stroke="rgba(197, 226, 227, 0.45)" strokeWidth="1.5" />
            <circle cx="197" cy="46" r="11" fill="#c5e2e3" fillOpacity="0.25" stroke="#f0f7f7" strokeWidth="1.5" />
            <path d="M181 74C184 65 190 62 197 62C204 62 210 65 213 74" stroke="#f0f7f7" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </motion.div>
      </motion.div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12.5px', color: '#e2f3f3', fontWeight: '500' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Video size={15} color="#9ccfd0" />
          <span>1:1 WebRTC Video Room with Waiting Lobby Admission</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Sparkles size={15} color="#9ccfd0" />
          <span>Real-Time ISL Sign Translation &amp; Confidence Scores</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <MessageSquare size={15} color="#9ccfd0" />
          <span>Live Speech-to-Caption &amp; Timestamped Transcripts</span>
        </div>
      </div>
    </motion.aside>
  );
}

export default function AuthScreen({ onLoginSuccess, authMode, onAuthModeChange }) {
  const prefersReducedMotion = useReducedMotion();

  const [isRegister, setIsRegister] = useState(() => {
    if (authMode) return authMode === 'register';
    if (typeof window !== 'undefined') {
      return window.location.pathname === '/register' || window.location.hash === '#/register';
    }
    return false;
  });
  const [direction, setDirection] = useState(1);

  // 3-step Registration wizard state
  const [regStep, setRegStep] = useState(0);
  const [stepDirection, setStepDirection] = useState(1);

  useEffect(() => {
    if (!authMode) return;
    const nextIsReg = authMode === 'register';
    if (nextIsReg !== isRegister) {
      setDirection(nextIsReg ? 1 : -1);
      setIsRegister(nextIsReg);
      setRegStep(0);
      setError(null);
      setSubmitStatus('idle');
    }
  }, [authMode, isRegister]);

  const [role, setRole] = useState('candidate');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  // Role specific fields
  const [education, setEducation] = useState('');
  const [skills, setSkills] = useState('');
  const [preferredMode, setPreferredMode] = useState('isl');
  const [department, setDepartment] = useState('Engineering');

  // Hardware & submission state
  const [cameraStatus, setCameraStatus] = useState('idle'); // 'idle' | 'testing' | 'working' | 'blocked'
  const [submitStatus, setSubmitStatus] = useState('idle'); // 'idle' | 'loading' | 'success'
  const [showCelebration, setShowCelebration] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [errorPulse, setErrorPulse] = useState(0);

  const headingRef = useRef(null);
  const firstInputRef = useRef(null);
  const navTimerRef = useRef(null);

  useEffect(() => () => {
    if (navTimerRef.current) clearTimeout(navTimerRef.current);
  }, []);

  const switchAuthView = (targetRegister) => {
    setDirection(targetRegister ? 1 : -1);
    setIsRegister(targetRegister);
    setRegStep(0);
    setStepDirection(1);
    setError(null);
    setFieldErrors({});
    setSubmitStatus('idle');
    setShowCelebration(false);
    if (onAuthModeChange) {
      onAuthModeChange(targetRegister ? 'register' : 'login');
    }
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(null, '', targetRegister ? '#/register' : '#/login');
    }
  };

  useEffect(() => {
    const onHashChange = () => {
      const nextIsReg = window.location.hash === '#/register' || window.location.pathname === '/register';
      setDirection(nextIsReg ? 1 : -1);
      setIsRegister(nextIsReg);
      setRegStep(0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleTransitionEntered = () => {
    if (headingRef.current) {
      headingRef.current.focus({ preventScroll: true });
    } else if (firstInputRef.current) {
      firstInputRef.current.focus({ preventScroll: true });
    }
  };

  const triggerFieldError = (errorsObj, message) => {
    setFieldErrors(errorsObj);
    setError(message);
    setErrorPulse((n) => n + 1);
  };

  const goToRegStep = (nextIdx) => {
    setError(null);
    setFieldErrors({});

    if (nextIdx > regStep) {
      if (regStep === 0 && !fullName.trim()) {
        triggerFieldError({ fullName: true }, 'Please enter your full name to continue.');
        return;
      }
      if (regStep === 1) {
        if (!email.trim() || !email.includes('@')) {
          triggerFieldError({ email: true }, 'Please enter a valid email address.');
          return;
        }
        if (password.length < 6) {
          triggerFieldError({ password: true }, 'Password must be at least 6 characters.');
          return;
        }
      }
    }

    setStepDirection(nextIdx >= regStep ? 1 : -1);
    setRegStep(nextIdx);
  };

  const handleTestCamera = async () => {
    setCameraStatus('testing');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('blocked');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      stream.getTracks().forEach((t) => t.stop());
      setCameraStatus('working');
    } catch {
      setCameraStatus('blocked');
    }
  };

  const handleDemoLogin = async (demoRole) => {
    setError(null);
    setFieldErrors({});
    setSubmitStatus('loading');
    let demoEmail = '';
    let demoPwd = '';

    if (demoRole === 'candidate') {
      demoEmail = 'rahul.candidate@gmail.com';
      demoPwd = 'candidate123';
    } else if (demoRole === 'interviewer') {
      demoEmail = 'interviewer@techcorp.com';
      demoPwd = 'interviewer123';
    } else {
      demoEmail = 'admin@signbridge.ai';
      demoPwd = 'admin123';
    }

    try {
      const res = await authApi.login(demoEmail, demoPwd);
      setStoredToken(res.access_token);
      setStoredUser(res.user);
      setSubmitStatus('success');
      navTimerRef.current = setTimeout(() => {
        onLoginSuccess(res.user);
      }, prefersReducedMotion ? 140 : 320);
    } catch (err) {
      setSubmitStatus('idle');
      triggerFieldError({}, err.message || 'Demo login failed');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (isRegister && regStep < REGISTER_STEPS.length - 1) {
      goToRegStep(regStep + 1);
      return;
    }

    if (!email.trim() || !password) {
      triggerFieldError(
        { email: !email.trim(), password: !password },
        'Please fill in both email and password.'
      );
      return;
    }

    setSubmitStatus('loading');

    try {
      if (isRegister) {
        const payload = {
          email,
          password,
          full_name: fullName,
          role,
          ...(role === 'candidate'
            ? { phone: '', education, skills, preferred_communication_mode: preferredMode }
            : { department, designation: 'Technical Interviewer' }),
        };
        const res = await authApi.register(payload);
        setStoredToken(res.access_token);
        setStoredUser(res.user);
        setSubmitStatus('success');
        setShowCelebration(true);

        // Celebrate under 1.2s total, then navigate smoothly
        navTimerRef.current = setTimeout(() => {
          onLoginSuccess(res.user);
        }, prefersReducedMotion ? 220 : 1050);
      } else {
        const res = await authApi.login(email, password);
        setStoredToken(res.access_token);
        setStoredUser(res.user);
        setSubmitStatus('success');
        navTimerRef.current = setTimeout(() => {
          onLoginSuccess(res.user);
        }, prefersReducedMotion ? 140 : 320);
      }
    } catch (err) {
      setSubmitStatus('idle');
      triggerFieldError(
        { email: true, password: !isRegister },
        err.message || 'Authentication error'
      );
    }
  };

  const currentPageKey = isRegister ? 'register' : 'login';
  const stepVariants = createStepSlideVariants(prefersReducedMotion);

  return (
    <div
      className="auth-split-shell"
      style={{
        maxWidth: '980px',
        margin: '22px auto 40px',
        padding: '0 16px',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))',
        gap: '24px',
        alignItems: 'stretch',
      }}
    >
      {/* Fixed Brand Panel on Desktop */}
      <AuthBrandPanel isRegister={isRegister} />

      {/* Transitioning Form Card */}
      <motion.div
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{
          duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.page,
          delay: prefersReducedMotion ? 0 : 0.06,
          ease: MOTION_EASINGS.standard,
        }}
        style={{ overflow: 'hidden', borderRadius: '22px', willChange: 'transform, opacity' }}
      >
        <AuthPageTransition
          pageKey={currentPageKey}
          direction={direction}
          onEntered={handleTransitionEntered}
        >
          <div
            className="glass-panel"
            style={{
              padding: '32px 28px',
              borderRadius: '22px',
              background: 'linear-gradient(145deg, rgba(8, 30, 34, 0.86) 0%, rgba(4, 17, 20, 0.92) 100%)',
              backdropFilter: 'blur(28px) saturate(165%)',
              WebkitBackdropFilter: 'blur(28px) saturate(165%)',
              border: '1px solid rgba(197, 226, 227, 0.3)',
              boxShadow: '0 24px 56px -12px rgba(2, 10, 11, 0.78), inset 0 1px 1.5px rgba(255, 255, 255, 0.24)',
              minHeight: '500px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
            }}
          >
            {showCelebration ? (
              <RegistrationSuccessCelebration fullName={fullName} />
            ) : (
              <>
                {/* Crossfading Heading & Subtitle */}
                <div style={{ textAlign: 'center', marginBottom: '20px' }}>
                  <div className="auth-mobile-logo" style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
                    <Logo size={44} showText={false} />
                  </div>
                  <AuthHeadingCrossfade
                    headingKey={`${currentPageKey}-${isRegister ? regStep : 0}`}
                    headingRef={headingRef}
                    title={isRegister ? 'Create SignBridge Account' : 'Welcome to SignBridge'}
                    subtitle={
                      isRegister
                        ? 'Empowering accessible job interviews with real-time Indian Sign Language AI.'
                        : 'Sign in to access your video interview room & live transcripts.'
                    }
                  />
                </div>

                {/* Registration Multi-Step Stepper */}
                {isRegister && (
                  <RegistrationStepper
                    steps={REGISTER_STEPS}
                    currentStep={regStep}
                    onStepSelect={goToRegStep}
                  />
                )}

                {/* 1-Click Demo Logins (Login page) */}
                {!isRegister && (
                  <AuthStaggerGroup>
                    <AuthStaggerItem>
                      <div
                        style={{
                          background: 'rgba(3, 15, 17, 0.76)',
                          border: '1px solid rgba(168, 212, 214, 0.3)',
                          borderRadius: '14px',
                          padding: '13px',
                          marginBottom: '18px',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: '10px',
                          }}
                        >
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: '800',
                              color: '#c5e2e3',
                              letterSpacing: '0.04em',
                              textTransform: 'uppercase',
                            }}
                          >
                            Quick 1-Click Demo Profiles
                          </span>
                          <span className="glass-pill pill-dark" style={{ fontSize: '10px' }}>
                            Instant Test
                          </span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                          <motion.button
                            type="button"
                            onClick={() => handleDemoLogin('candidate')}
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                            className="glass-btn glass-btn-primary"
                            style={{
                              padding: '10px 8px',
                              borderRadius: '10px',
                              fontSize: '11px',
                              fontWeight: '700',
                            }}
                          >
                            <UserCheck size={14} />
                            <span>Candidate</span>
                          </motion.button>
                          <motion.button
                            type="button"
                            onClick={() => handleDemoLogin('interviewer')}
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                            className="glass-btn"
                            style={{
                              padding: '10px 8px',
                              borderRadius: '10px',
                              fontSize: '11px',
                              fontWeight: '700',
                            }}
                          >
                            <Briefcase size={14} />
                            <span>Interviewer</span>
                          </motion.button>
                          <motion.button
                            type="button"
                            onClick={() => handleDemoLogin('admin')}
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                            className="glass-btn"
                            style={{
                              padding: '10px 8px',
                              borderRadius: '10px',
                              fontSize: '11px',
                              fontWeight: '700',
                            }}
                          >
                            <Shield size={14} />
                            <span>Admin</span>
                          </motion.button>
                        </div>
                      </div>
                    </AuthStaggerItem>
                  </AuthStaggerGroup>
                )}

                {/* Error Alert Banner sliding down from top */}
                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                      transition={{
                        duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.base,
                        ease: MOTION_EASINGS.standard,
                      }}
                      role="alert"
                      style={{
                        background: 'rgba(85, 23, 30, 0.78)',
                        border: '1px solid rgba(248, 113, 113, 0.45)',
                        color: '#fca5a5',
                        padding: '11px 14px',
                        borderRadius: '12px',
                        fontSize: '12.5px',
                        marginBottom: '16px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <motion.span
                        initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.5 }}
                        animate={{ scale: 1 }}
                        style={{ display: 'inline-flex', flexShrink: 0 }}
                      >
                        <AlertCircle size={16} />
                      </motion.span>
                      <span>{error}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <form onSubmit={handleSubmit} noValidate>
                  {!isRegister ? (
                    /* ──────── LOGIN VIEW ──────── */
                    <AuthStaggerGroup>
                      <AuthStaggerItem style={{ marginBottom: '14px' }}>
                        <AuthFloatingInput
                          id="login-email"
                          label="Email Address"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            setFieldErrors((f) => ({ ...f, email: false }));
                          }}
                          placeholder="name@signbridge.ai"
                          hasError={Boolean(fieldErrors.email)}
                          errorPulse={errorPulse}
                          inputRef={firstInputRef}
                          autoComplete="email"
                        />
                      </AuthStaggerItem>

                      <AuthStaggerItem style={{ marginBottom: '20px' }}>
                        <AuthFloatingInput
                          id="login-password"
                          label="Password"
                          type="password"
                          required
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setFieldErrors((f) => ({ ...f, password: false }));
                          }}
                          placeholder="Enter password"
                          hasError={Boolean(fieldErrors.password)}
                          errorPulse={errorPulse}
                          autoComplete="current-password"
                        />
                      </AuthStaggerItem>

                      <AuthStaggerItem>
                        <AuthSubmitButton
                          status={submitStatus}
                          idleLabel="Sign In to Portal"
                          loadingLabel="Signing in..."
                        />
                      </AuthStaggerItem>
                    </AuthStaggerGroup>
                  ) : (
                    /* ──────── 3-STEP REGISTRATION WIZARD ──────── */
                    <AnimatePresence mode="wait" custom={stepDirection} initial={false}>
                      {regStep === 0 && (
                        <motion.div
                          key="reg-step-0"
                          custom={stepDirection}
                          variants={stepVariants}
                          initial="initial"
                          animate="animate"
                          exit="exit"
                          style={{ display: 'flex', flexDirection: 'column', gap: '14px', willChange: 'transform, opacity' }}
                        >
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <RoleSelectionCard
                              selected={role === 'candidate'}
                              onSelect={() => setRole('candidate')}
                              title="Candidate (DHH)"
                              subtitle="Join rooms using ISL gestures & live captions"
                              icon={UserCheck}
                            />
                            <RoleSelectionCard
                              selected={role === 'interviewer'}
                              onSelect={() => setRole('interviewer')}
                              title="Interviewer"
                              subtitle="Host interviews & view live ISL translations"
                              icon={Briefcase}
                            />
                          </div>

                          <AuthFloatingInput
                            id="reg-fullname"
                            label="Full Name"
                            required
                            value={fullName}
                            onChange={(e) => {
                              setFullName(e.target.value);
                              setFieldErrors((f) => ({ ...f, fullName: false }));
                            }}
                            placeholder="e.g. Rahul Verma"
                            hasError={Boolean(fieldErrors.fullName)}
                            errorPulse={errorPulse}
                            inputRef={firstInputRef}
                            autoComplete="name"
                          />

                          {role === 'candidate' ? (
                            <>
                              <AuthFloatingInput
                                id="reg-education"
                                label="Education & Degree"
                                value={education}
                                onChange={(e) => setEducation(e.target.value)}
                                placeholder="e.g. B.Tech Computer Science"
                              />
                              <AuthFloatingInput
                                id="reg-skills"
                                label="Key Skills"
                                value={skills}
                                onChange={(e) => setSkills(e.target.value)}
                                placeholder="e.g. Python, SQL, ISL Fluent"
                              />
                            </>
                          ) : (
                            <AuthFloatingInput
                              id="reg-department"
                              label="Department & Title"
                              value={department}
                              onChange={(e) => setDepartment(e.target.value)}
                              placeholder="e.g. Engineering Manager"
                            />
                          )}

                          <motion.button
                            type="button"
                            onClick={() => goToRegStep(1)}
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                            transition={MOTION_EASINGS.spring}
                            className="glass-btn glass-btn-primary"
                            style={{ width: '100%', padding: '13px 16px', borderRadius: '12px', fontSize: '14px', fontWeight: '700' }}
                          >
                            <span>Continue to Security</span>
                            <ChevronRight size={16} />
                          </motion.button>
                        </motion.div>
                      )}

                      {regStep === 1 && (
                        <motion.div
                          key="reg-step-1"
                          custom={stepDirection}
                          variants={stepVariants}
                          initial="initial"
                          animate="animate"
                          exit="exit"
                          style={{ display: 'flex', flexDirection: 'column', gap: '14px', willChange: 'transform, opacity' }}
                        >
                          <AuthFloatingInput
                            id="reg-email"
                            label="Email Address"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              setFieldErrors((f) => ({ ...f, email: false }));
                            }}
                            placeholder="name@signbridge.ai"
                            hasError={Boolean(fieldErrors.email)}
                            errorPulse={errorPulse}
                            autoComplete="email"
                          />

                          <div>
                            <AuthFloatingInput
                              id="reg-password"
                              label="Create Password"
                              type="password"
                              required
                              value={password}
                              onChange={(e) => {
                                setPassword(e.target.value);
                                setFieldErrors((f) => ({ ...f, password: false }));
                              }}
                              placeholder="Minimum 6 characters"
                              hasError={Boolean(fieldErrors.password)}
                              errorPulse={errorPulse}
                              autoComplete="new-password"
                            />
                            <PasswordStrengthMeter password={password} />
                          </div>

                          {role === 'candidate' && (
                            <MotionToggleSwitch
                              checked={preferredMode === 'isl'}
                              onChange={(checked) => setPreferredMode(checked ? 'isl' : 'captions')}
                              label="Prioritize ISL Sign Recognition"
                              description="Start interviews with ISL camera recognition + floating captions enabled"
                            />
                          )}

                          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                            <motion.button
                              type="button"
                              onClick={() => goToRegStep(0)}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                              className="glass-btn"
                              style={{ padding: '12px 14px', borderRadius: '12px', fontSize: '13px', fontWeight: '700' }}
                            >
                              <ChevronLeft size={15} />
                              <span>Back</span>
                            </motion.button>
                            <motion.button
                              type="button"
                              onClick={() => goToRegStep(2)}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                              className="glass-btn glass-btn-primary"
                              style={{ flex: 1, padding: '12px 16px', borderRadius: '12px', fontSize: '14px', fontWeight: '700' }}
                            >
                              <span>Verify &amp; Finish</span>
                              <ChevronRight size={16} />
                            </motion.button>
                          </div>
                        </motion.div>
                      )}

                      {regStep === 2 && (
                        <motion.div
                          key="reg-step-2"
                          custom={stepDirection}
                          variants={stepVariants}
                          initial="initial"
                          animate="animate"
                          exit="exit"
                          style={{ display: 'flex', flexDirection: 'column', gap: '14px', willChange: 'transform, opacity' }}
                        >
                          <EnvelopeVerificationCard email={email} />

                          <CameraReadinessCheck
                            status={cameraStatus}
                            onTest={handleTestCamera}
                          />

                          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                            <motion.button
                              type="button"
                              onClick={() => goToRegStep(1)}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                              className="glass-btn"
                              style={{ padding: '12px 14px', borderRadius: '12px', fontSize: '13px', fontWeight: '700' }}
                            >
                              <ChevronLeft size={15} />
                              <span>Back</span>
                            </motion.button>
                            <div style={{ flex: 1 }}>
                              <AuthSubmitButton
                                status={submitStatus}
                                idleLabel="Complete Registration"
                                loadingLabel="Creating account..."
                              />
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  )}
                </form>

                <div style={{ textAlign: 'center', marginTop: '18px' }}>
                  <AnimatedLinkButton onClick={() => switchAuthView(!isRegister)}>
                    {isRegister
                      ? '← Back to Sign In'
                      : 'Need a new account? Register here →'}
                  </AnimatedLinkButton>
                </div>
              </>
            )}
          </div>
        </AuthPageTransition>
      </motion.div>
    </div>
  );
}
