import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from 'framer-motion';
import { AlertCircle, Video, Loader2, ArrowRight, RotateCw } from 'lucide-react';
import {
  MOTION_DURATIONS,
  MOTION_EASINGS,
  ERROR_NUDGE_KEYFRAMES,
  CELEBRATION_DOTS,
} from '../../motion/tokens';

/**
 * Animated SVG Checkmark using stroke pathLength (GPU/SVG native, zero Lottie bundle overhead).
 */
export function DrawnCheckIcon({ size = 15, color = '#6ee7b7', strokeWidth = 2.4 }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <motion.path
        d="M5 12.5L9.8 17.2L19 7.8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={prefersReducedMotion ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{
          duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.base,
          ease: MOTION_EASINGS.standard,
        }}
      />
    </svg>
  );
}

/**
 * 3-Step Registration Stepper with smooth progress connector bars,
 * scaled active indicator, and SVG-drawn checkmarks for completed steps.
 */
export function RegistrationStepper({ steps, currentStep, onStepSelect }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <nav aria-label="Registration steps" style={{ marginBottom: '22px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
        {steps.map((label, idx) => {
          const isCompleted = idx < currentStep;
          const isActive = idx === currentStep;
          const isClickable = idx <= currentStep;

          return (
            <React.Fragment key={label}>
              <button
                type="button"
                onClick={() => isClickable && onStepSelect(idx)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: '2px 4px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: isClickable ? 'pointer' : 'default',
                  color: isActive || isCompleted ? '#f0f7f7' : '#88a9ab',
                }}
                aria-current={isActive ? 'step' : undefined}
              >
                <motion.span
                  animate={{
                    scale: prefersReducedMotion ? 1 : isActive ? 1.08 : 1,
                    backgroundColor: isCompleted
                      ? 'rgba(16, 185, 129, 0.28)'
                      : isActive
                        ? 'rgba(45, 128, 134, 0.5)'
                        : 'rgba(10, 34, 37, 0.65)',
                    borderColor: isCompleted
                      ? 'rgba(110, 231, 183, 0.8)'
                      : isActive
                        ? 'rgba(197, 226, 227, 0.85)'
                        : 'rgba(136, 184, 186, 0.28)',
                  }}
                  transition={prefersReducedMotion ? { duration: MOTION_DURATIONS.reduced } : MOTION_EASINGS.spring}
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    borderWidth: '1.5px',
                    borderStyle: 'solid',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '11px',
                    fontWeight: '800',
                    color: '#ffffff',
                    boxShadow: 'none',
                    willChange: 'transform',
                  }}
                >
                  {isCompleted ? <DrawnCheckIcon size={14} color="#6ee7b7" strokeWidth={2.5} /> : idx + 1}
                </motion.span>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: isActive ? '800' : '600',
                    letterSpacing: '-0.01em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {label}
                </span>
              </button>

              {idx < steps.length - 1 && (
                <div
                  aria-hidden="true"
                  style={{
                    flex: 1,
                    height: '2px',
                    borderRadius: '999px',
                    background: 'rgba(136, 184, 186, 0.2)',
                    overflow: 'hidden',
                    minWidth: '18px',
                  }}
                >
                  <motion.div
                    initial={false}
                    animate={{ scaleX: idx < currentStep ? 1 : 0 }}
                    transition={{
                      duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.base,
                      ease: MOTION_EASINGS.standard,
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      background: 'linear-gradient(90deg, #34d399, #88b8ba)',
                      transformOrigin: 'left',
                      willChange: 'transform',
                    }}
                  />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </nav>
  );
}

/**
 * Interactive Role Selection Card:
 * - Hover lift 4px with soft shadow
 * - Animated selected border + spring-popping checkmark badge
 */
export function RoleSelectionCard({
  selected,
  onSelect,
  title,
  subtitle,
  icon: Icon,
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.button
      type="button"
      onClick={onSelect}
      whileHover={prefersReducedMotion ? undefined : { y: -4 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
      transition={prefersReducedMotion ? { duration: MOTION_DURATIONS.reduced } : MOTION_EASINGS.spring}
      aria-pressed={selected}
      style={{
        position: 'relative',
        textAlign: 'left',
        padding: '14px 14px',
        borderRadius: '14px',
        background: selected
          ? 'linear-gradient(145deg, rgba(29, 86, 91, 0.72) 0%, rgba(7, 29, 32, 0.92) 100%)'
          : 'rgba(4, 18, 20, 0.78)',
        border: selected
          ? '2px solid rgba(136, 184, 186, 0.9)'
          : '1px solid rgba(168, 212, 214, 0.3)',
        boxShadow: selected
          ? '0 10px 24px -6px rgba(2, 10, 11, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.2)'
          : '0 4px 14px rgba(0, 0, 0, 0.25)',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        color: '#f0f7f7',
        transition: 'border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease',
        willChange: 'transform',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <div
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '10px',
            background: selected ? 'rgba(16, 185, 129, 0.22)' : 'rgba(136, 184, 186, 0.14)',
            border: `1px solid ${selected ? 'rgba(110, 231, 183, 0.5)' : 'rgba(136, 184, 186, 0.25)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: selected ? '#6ee7b7' : '#c5e2e3',
          }}
        >
          <Icon size={16} />
        </div>

        <AnimatePresence>
          {selected && (
            <motion.span
              initial={prefersReducedMotion ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { scale: 0.6, opacity: 0 }}
              transition={prefersReducedMotion ? { duration: MOTION_DURATIONS.reduced } : { type: 'spring', stiffness: 420, damping: 18 }}
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '50%',
                background: 'rgba(16, 185, 129, 0.26)',
                border: '1px solid rgba(110, 231, 183, 0.75)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <DrawnCheckIcon size={13} color="#6ee7b7" strokeWidth={2.6} />
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div style={{ fontSize: '13.5px', fontWeight: '800', color: '#ffffff' }}>{title}</div>
      <div style={{ fontSize: '11.5px', color: '#cbe5e6', lineHeight: '1.35' }}>{subtitle}</div>
    </motion.button>
  );
}

/**
 * Floating-label glass input with:
 * - GPU transform floating label
 * - Center-outward brand underline on focus
 * - Optional password morphing eye -> eye-slash stroke animation
 * - Subtle 3-step horizontal 4px nudge + red border/icon on field error
 */
export function AuthFloatingInput({
  id,
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  required = false,
  hasError = false,
  errorPulse = 0,
  inputRef,
  autoComplete,
}) {
  const prefersReducedMotion = useReducedMotion();
  const nudgeControls = useAnimationControls();
  const [focused, setFocused] = useState(false);
  const [autofilled, setAutofilled] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (hasError && errorPulse > 0 && !prefersReducedMotion) {
      nudgeControls.start({
        x: ERROR_NUDGE_KEYFRAMES,
        transition: { duration: 0.28, ease: MOTION_EASINGS.standard },
      });
    }
  }, [hasError, errorPulse, prefersReducedMotion, nudgeControls]);

  const isPassword = type === 'password';
  const effectiveType = isPassword && showPassword ? 'text' : type;
  const isFloating = focused || autofilled || Boolean(value && value.length > 0);

  return (
    <motion.div
      animate={nudgeControls}
      style={{ position: 'relative', willChange: 'transform' }}
    >
      <div
        style={{
          position: 'relative',
          borderRadius: '12px',
          background: focused ? '#041214' : '#06181b',
          border: `1.5px solid ${
            hasError
              ? 'rgba(248, 113, 113, 0.92)'
              : focused
                ? 'rgba(197, 226, 227, 0.78)'
                : 'rgba(168, 212, 214, 0.34)'
          }`,
          boxShadow: 'inset 0 1px 3px rgba(0, 0, 0, 0.42)',
          transition: `border-color ${MOTION_DURATIONS.base}s ease, background-color ${MOTION_DURATIONS.base}s ease, box-shadow ${MOTION_DURATIONS.base}s ease`,
          overflow: 'hidden',
        }}
      >
        {/* Floating Label */}
        <label
          htmlFor={id}
          style={{
            position: 'absolute',
            left: '14px',
            top: '18px',
            fontSize: '13.5px',
            fontWeight: '700',
            color: hasError ? '#fca5a5' : focused ? '#c5e2e3' : '#e2f4f4',
            transformOrigin: 'left top',
            transform: isFloating ? 'translateY(-11px) scale(0.78)' : 'translateY(0) scale(1)',
            transition: `transform ${prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.micro}s cubic-bezier(0.2, 0, 0, 1), color ${MOTION_DURATIONS.micro}s ease`,
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          {label}
          {required ? ' *' : ''}
        </label>

        <input
          ref={inputRef}
          id={id}
          type={effectiveType}
          required={required}
          value={value}
          onChange={(e) => {
            setAutofilled(false);
            onChange(e);
          }}
          onAnimationStart={(e) => {
            if (e.animationName === 'onAutoFillStart') {
              setAutofilled(true);
            }
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={isFloating ? placeholder : ''}
          autoComplete={autoComplete}
          className="auth-input-field"
          style={{
            width: '100%',
            padding: '24px 46px 9px 14px',
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: '#ffffff',
            caretColor: '#6ee7b7',
            fontSize: '14.5px',
            fontWeight: '600',
            lineHeight: '1.4',
            letterSpacing: '0.01em',
          }}
        />

        {/* Right Accessory: Password Morph Toggle or Error Icon */}
        <div
          style={{
            position: 'absolute',
            right: '10px',
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            zIndex: 3,
          }}
        >
          <AnimatePresence>
            {hasError && (
              <motion.span
                initial={prefersReducedMotion ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.micro }}
                style={{ color: '#f87171', display: 'inline-flex' }}
                aria-hidden="true"
              >
                <AlertCircle size={15} />
              </motion.span>
            )}
          </AnimatePresence>

          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              style={{
                background: 'rgba(20, 62, 66, 0.85)',
                border: '1px solid rgba(197, 226, 227, 0.36)',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: showPassword ? '#6ee7b7' : '#eefafa',
                cursor: 'pointer',
              }}
            >
              {/* Morphing Eye -> Eye-Slash via animated SVG stroke draw */}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M2 12C4.5 7.5 8.1 5.2 12 5.2C15.9 5.2 19.5 7.5 22 12C19.5 16.5 15.9 18.8 12 18.8C8.1 18.8 4.5 16.5 2 12Z"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle
                  cx="12"
                  cy="12"
                  r="3"
                  stroke="currentColor"
                  strokeWidth="1.9"
                />
                <motion.line
                  x1="4"
                  y1="4"
                  x2="20"
                  y2="20"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  initial={false}
                  animate={{
                    pathLength: showPassword ? 1 : 0,
                    opacity: showPassword ? 1 : 0,
                  }}
                  transition={{
                    duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.micro,
                    ease: MOTION_EASINGS.standard,
                  }}
                />
              </svg>
            </button>
          )}
        </div>

        {/* Center-Outward Brand Focus Underline */}
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{ scaleX: focused ? 1 : 0, opacity: focused ? 1 : 0 }}
          transition={{
            duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.base,
            ease: MOTION_EASINGS.standard,
          }}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: '2px',
            background: hasError
              ? 'linear-gradient(90deg, #f87171, #ef4444)'
              : 'linear-gradient(90deg, #88b8ba, #c5e2e3, #88b8ba)',
            transformOrigin: 'center',
            willChange: 'transform, opacity',
          }}
        />
      </div>
    </motion.div>
  );
}

/**
 * Password strength bar (animated scaleX + color shift red -> amber -> green)
 * and requirement checklist with SVG-drawn checkmarks.
 */
export function PasswordStrengthMeter({ password }) {
  const prefersReducedMotion = useReducedMotion();

  const rules = [
    { label: 'At least 6 characters', met: password.length >= 6 },
    { label: 'Contains a letter', met: /[A-Za-z]/.test(password) },
    { label: 'Contains a number or symbol', met: /[0-9!@#$%^&*(),.?":{}|<>]/.test(password) },
  ];

  const metCount = rules.filter((r) => r.met).length;
  const ratio = password.length === 0 ? 0 : Math.max(0.18, metCount / rules.length);
  const strengthColor =
    metCount <= 1 ? '#ef4444' : metCount === 2 ? '#f59e0b' : '#10b981';
  const strengthLabel =
    password.length === 0
      ? 'Enter password'
      : metCount <= 1
        ? 'Weak'
        : metCount === 2
          ? 'Fair'
          : 'Strong';

  return (
    <div style={{ marginTop: '10px', marginBottom: '4px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '11px',
          marginBottom: '6px',
        }}
      >
        <span style={{ color: '#9cc2c3', fontWeight: '600' }}>Password Strength</span>
        <span style={{ color: password ? strengthColor : '#88a9ab', fontWeight: '800' }}>
          {strengthLabel}
        </span>
      </div>

      {/* GPU scaleX Strength Bar */}
      <div
        style={{
          height: '5px',
          borderRadius: '999px',
          background: 'rgba(136, 184, 186, 0.16)',
          overflow: 'hidden',
          marginBottom: '10px',
        }}
      >
        <motion.div
          initial={false}
          animate={{
            scaleX: ratio,
            backgroundColor: strengthColor,
          }}
          transition={{
            duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.base,
            ease: MOTION_EASINGS.standard,
          }}
          style={{
            width: '100%',
            height: '100%',
            transformOrigin: 'left',
            borderRadius: '999px',
            willChange: 'transform',
          }}
        />
      </div>

      {/* Requirement Checklist */}
      <div style={{ display: 'grid', gap: '5px' }}>
        {rules.map((rule) => (
          <div
            key={rule.label}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              fontSize: '11.5px',
              color: rule.met ? '#f0f7f7' : '#88a9ab',
              transition: `color ${MOTION_DURATIONS.base}s ease`,
            }}
          >
            <span
              style={{
                width: '15px',
                height: '15px',
                borderRadius: '50%',
                border: `1px solid ${rule.met ? 'rgba(110, 231, 183, 0.7)' : 'rgba(136, 184, 186, 0.3)'}`,
                background: rule.met ? 'rgba(16, 185, 129, 0.2)' : 'transparent',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {rule.met ? <DrawnCheckIcon size={10} color="#6ee7b7" strokeWidth={2.6} /> : null}
            </span>
            <span>{rule.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Spring-animated Toggle Switch with track color crossfade.
 */
export function MotionToggleSwitch({ checked, onChange, label, description }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '10px 12px',
        borderRadius: '12px',
        background: 'rgba(10, 32, 35, 0.5)',
        border: '1px solid rgba(136, 184, 186, 0.2)',
      }}
    >
      <div>
        <div style={{ fontSize: '12.5px', fontWeight: '700', color: '#f0f7f7' }}>{label}</div>
        {description && (
          <div style={{ fontSize: '11px', color: '#88a9ab', marginTop: '2px' }}>{description}</div>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        style={{
          width: '44px',
          height: '24px',
          padding: '2px',
          borderRadius: '999px',
          border: `1px solid ${checked ? 'rgba(110, 231, 183, 0.65)' : 'rgba(136, 184, 186, 0.35)'}`,
          background: checked ? 'rgba(16, 185, 129, 0.45)' : 'rgba(15, 38, 41, 0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: checked ? 'flex-end' : 'flex-start',
          cursor: 'pointer',
          transition: `background-color ${MOTION_DURATIONS.base}s ease, border-color ${MOTION_DURATIONS.base}s ease`,
          flexShrink: 0,
        }}
      >
        <motion.span
          layout={!prefersReducedMotion}
          transition={prefersReducedMotion ? { duration: MOTION_DURATIONS.reduced } : MOTION_EASINGS.spring}
          style={{
            width: '18px',
            height: '18px',
            borderRadius: '50%',
            background: checked ? '#6ee7b7' : '#c5e2e3',
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
          }}
        />
      </button>
    </div>
  );
}

/**
 * Interactive Camera Test Widget ("Test my camera"):
 * - Pulses while testing permissions/feed
 * - Transitions to green checkmark (Working) or amber state (Blocked)
 */
export function CameraReadinessCheck({ status, onTest }) {
  const prefersReducedMotion = useReducedMotion();

  const isTesting = status === 'testing';
  const isWorking = status === 'working';
  const isBlocked = status === 'blocked';

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '12px 14px',
        borderRadius: '14px',
        background: isWorking
          ? 'rgba(16, 185, 129, 0.14)'
          : isBlocked
            ? 'rgba(245, 158, 11, 0.14)'
            : 'rgba(10, 32, 35, 0.54)',
        border: `1px solid ${
          isWorking
            ? 'rgba(52, 211, 153, 0.48)'
            : isBlocked
              ? 'rgba(251, 191, 36, 0.48)'
              : 'rgba(136, 184, 186, 0.24)'
        }`,
        transition: `background-color ${MOTION_DURATIONS.base}s ease, border-color ${MOTION_DURATIONS.base}s ease`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <motion.div
          animate={
            isTesting && !prefersReducedMotion
              ? { scale: [1, 1.12, 1], opacity: [0.75, 1, 0.75] }
              : { scale: 1, opacity: 1 }
          }
          transition={
            isTesting && !prefersReducedMotion
              ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' }
              : { duration: MOTION_DURATIONS.reduced }
          }
          style={{
            width: '34px',
            height: '34px',
            borderRadius: '10px',
            background: isWorking
              ? 'rgba(16, 185, 129, 0.24)'
              : isBlocked
                ? 'rgba(245, 158, 11, 0.22)'
                : 'rgba(136, 184, 186, 0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: isWorking ? '#6ee7b7' : isBlocked ? '#fbbf24' : '#c5e2e3',
          }}
        >
          {isWorking ? (
            <DrawnCheckIcon size={17} color="#6ee7b7" strokeWidth={2.5} />
          ) : isBlocked ? (
            <AlertCircle size={17} color="#fbbf24" />
          ) : (
            <Video size={17} />
          )}
        </motion.div>

        <div>
          <div style={{ fontSize: '12.5px', fontWeight: '700', color: '#f0f7f7' }}>
            {isTesting
              ? 'Testing camera...'
              : isWorking
                ? 'Working — Camera ready for ISL'
                : isBlocked
                  ? 'Blocked — Enable permission in browser'
                  : 'Test my camera'}
          </div>
          <div style={{ fontSize: '11px', color: '#9cc2c3' }}>
            {isWorking
              ? 'Live video feed verified cleanly.'
              : isBlocked
                ? 'Camera check returned blocked/unavailable.'
                : 'Quick local check before entering your interview room.'}
          </div>
        </div>
      </div>

      <motion.button
        type="button"
        onClick={onTest}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
        transition={MOTION_EASINGS.spring}
        className="glass-btn"
        style={{
          padding: '8px 12px',
          borderRadius: '10px',
          fontSize: '11.5px',
          fontWeight: '700',
          flexShrink: 0,
        }}
      >
        {isTesting ? 'Checking...' : isWorking ? 'Re-test' : 'Test my camera'}
      </motion.button>
    </div>
  );
}

/**
 * Verification Envelope + Resend Cooldown Ring Preview (Step 3).
 * - SVG envelope flap gently opens on mount
 * - Circular SVG cooldown ring shrinks around the Resend button with seconds text
 */
export function EnvelopeVerificationCard({ email }) {
  const prefersReducedMotion = useReducedMotion();
  const [cooldown, setCooldown] = useState(0);
  const maxCooldown = 12;

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  const progress = cooldown > 0 ? cooldown / maxCooldown : 0;

  return (
    <div
      style={{
        padding: '14px',
        borderRadius: '14px',
        background: 'rgba(10, 32, 35, 0.54)',
        border: '1px solid rgba(136, 184, 186, 0.24)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {/* SVG Envelope with gently opening flap */}
        <svg width="42" height="36" viewBox="0 0 42 36" fill="none" aria-hidden="true">
          <rect
            x="3"
            y="10"
            width="36"
            height="23"
            rx="4"
            fill="rgba(29, 86, 91, 0.45)"
            stroke="#88b8ba"
            strokeWidth="1.5"
          />
          <motion.path
            d="M4 11L21 22L38 11"
            stroke="#c5e2e3"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <motion.path
            d="M4 10L21 2L38 10"
            fill="rgba(16, 185, 129, 0.25)"
            stroke="#6ee7b7"
            strokeWidth="1.5"
            strokeLinejoin="round"
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0.4, scaleY: -0.6 }}
            animate={{ opacity: 1, scaleY: 1 }}
            transition={{
              duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.page,
              ease: MOTION_EASINGS.standard,
            }}
            style={{ transformOrigin: '21px 10px' }}
          />
        </svg>

        <div>
          <div style={{ fontSize: '12.5px', fontWeight: '700', color: '#f0f7f7' }}>
            Confirmation Summary Ready
          </div>
          <div style={{ fontSize: '11px', color: '#9cc2c3' }}>
            {email ? `Destination: ${email}` : 'Enter your email on the previous step'}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => cooldown === 0 && setCooldown(maxCooldown)}
        aria-label={cooldown > 0 ? `Resend ready in ${cooldown} seconds` : 'Send confirmation preview'}
        className="glass-btn"
        style={{
          padding: '6px 12px',
          borderRadius: '12px',
          fontSize: '11.5px',
          fontWeight: '700',
          gap: '8px',
          cursor: cooldown > 0 ? 'default' : 'pointer',
          opacity: cooldown > 0 ? 0.85 : 1,
        }}
      >
        <span
          style={{
            position: 'relative',
            width: '34px',
            height: '34px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
            <circle
              cx="18"
              cy="18"
              r={radius}
              fill="none"
              stroke="rgba(136, 184, 186, 0.22)"
              strokeWidth="2.4"
            />
            {cooldown > 0 && (
              <circle
                cx="18"
                cy="18"
                r={radius}
                fill="none"
                stroke="#6ee7b7"
                strokeWidth="2.4"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progress)}
                strokeLinecap="round"
                transform="rotate(-90 18 18)"
                style={{ transition: 'stroke-dashoffset 0.9s linear' }}
              />
            )}
          </svg>
          <span
            style={{
              position: 'absolute',
              fontSize: '10px',
              fontWeight: '800',
              color: cooldown > 0 ? '#6ee7b7' : '#c5e2e3',
            }}
          >
            {cooldown > 0 ? `${cooldown}s` : <RotateCw size={12} />}
          </span>
        </span>
        <span>{cooldown > 0 ? 'Sent' : 'Test Resend'}</span>
      </button>
    </div>
  );
}

/**
 * Primary Submit Button with:
 * - Tap scale 0.97 + spring release
 * - Label crossfading into spinner while loading
 * - Drawn SVG checkmark on success
 */
export function AuthSubmitButton({ status, idleLabel, loadingLabel = 'Processing...' }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.button
      type="submit"
      disabled={status === 'loading' || status === 'success'}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
      transition={prefersReducedMotion ? { duration: MOTION_DURATIONS.reduced } : MOTION_EASINGS.spring}
      className="glass-btn glass-btn-primary"
      style={{
        width: '100%',
        padding: '13px 16px',
        borderRadius: '12px',
        fontSize: '14px',
        fontWeight: '700',
        minHeight: '46px',
        willChange: 'transform',
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {status === 'loading' ? (
          <motion.span
            key="btn-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: MOTION_DURATIONS.micro }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <Loader2 size={16} className="spin" />
            <span>{loadingLabel}</span>
          </motion.span>
        ) : status === 'success' ? (
          <motion.span
            key="btn-success"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: MOTION_DURATIONS.micro }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#a7f3d0' }}
          >
            <DrawnCheckIcon size={17} color="#6ee7b7" strokeWidth={2.6} />
            <span>Verified! Entering...</span>
          </motion.span>
        ) : (
          <motion.span
            key="btn-idle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: MOTION_DURATIONS.micro }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <span>{idleLabel}</span>
            <ArrowRight size={15} />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

/**
 * Link button whose underline grows smoothly from left to right on hover/focus.
 */
export function AnimatedLinkButton({ onClick, children }) {
  const prefersReducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      style={{
        position: 'relative',
        background: 'transparent',
        border: 'none',
        color: '#b8e8e9',
        fontSize: '13px',
        cursor: 'pointer',
        fontWeight: '700',
        padding: '4px 2px',
      }}
    >
      <span>{children}</span>
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{ scaleX: hovered ? 1 : 0, opacity: hovered ? 1 : 0 }}
        transition={{
          duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.micro,
          ease: MOTION_EASINGS.standard,
        }}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '1.5px',
          background: '#c5e2e3',
          transformOrigin: 'left',
        }}
      />
    </button>
  );
}

/**
 * Post-Registration Celebration Moment (<1.2s total):
 * Draws large checkmark at center and bursts 6 brand-colored dots once before routing.
 */
export function RegistrationSuccessCelebration({ fullName }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.micro }}
      style={{
        padding: '36px 20px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: '16px',
        minHeight: '340px',
      }}
    >
      <div style={{ position: 'relative', width: '92px', height: '92px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {!prefersReducedMotion &&
          CELEBRATION_DOTS.map((dot, idx) => {
            const rad = (dot.angle * Math.PI) / 180;
            const targetX = Math.cos(rad) * 44;
            const targetY = Math.sin(rad) * 44;
            return (
              <motion.span
                key={idx}
                initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
                animate={{ x: targetX, y: targetY, scale: [0, 1.15, 0.7], opacity: [1, 1, 0] }}
                transition={{
                  duration: MOTION_DURATIONS.celebrate,
                  ease: MOTION_EASINGS.standard,
                }}
                style={{
                  position: 'absolute',
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: dot.color,
                  willChange: 'transform, opacity',
                }}
              />
            );
          })}

        <motion.div
          initial={prefersReducedMotion ? { opacity: 0 } : { scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={prefersReducedMotion ? { duration: MOTION_DURATIONS.reduced } : MOTION_EASINGS.spring}
          style={{
            width: '72px',
            height: '72px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, rgba(29, 86, 91, 0.55), rgba(14, 46, 50, 0.8))',
            border: '2px solid rgba(136, 184, 186, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 10px 28px rgba(2, 10, 11, 0.45)',
          }}
        >
          <DrawnCheckIcon size={36} color="#6ee7b7" strokeWidth={2.8} />
        </motion.div>
      </div>

      <div>
        <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '21px', fontWeight: '800', color: '#f0f7f7', margin: 0 }}>
          Welcome aboard{fullName ? `, ${fullName.split(' ')[0]}` : ''}!
        </h3>
        <p style={{ fontSize: '13px', color: '#a7f3d0', margin: '6px 0 0' }}>
          Your SignBridge workspace is ready. Opening your portal...
        </p>
      </div>
    </motion.div>
  );
}
