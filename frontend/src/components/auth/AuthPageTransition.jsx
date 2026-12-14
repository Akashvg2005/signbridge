import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  createAuthCardVariants,
  createFieldStaggerVariants,
  createHeadingCrossfadeVariants,
} from '../../motion/tokens';

/**
 * Reusable directional page transition wrapper for Login <-> Register views.
 * - Uses transform + opacity only (GPU-composited)
 * - Direction-aware (+1 forward to Register, -1 back to Login)
 * - Falls back to <150ms crossfade when prefers-reduced-motion is active
 * - Moves accessible focus to the incoming heading after transition completes
 */
export function AuthPageTransition({
  pageKey,
  direction,
  onEntered,
  children,
}) {
  const prefersReducedMotion = useReducedMotion();
  const cardVariants = createAuthCardVariants(prefersReducedMotion);

  return (
    <AnimatePresence mode="wait" custom={direction} initial={false}>
      <motion.div
        key={pageKey}
        custom={direction}
        variants={cardVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        onAnimationComplete={(definition) => {
          if (definition === 'animate' && onEntered) {
            onEntered();
          }
        }}
        style={{ willChange: 'transform, opacity' }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Crossfades heading + subtitle between Auth pages instead of snapping.
 */
export function AuthHeadingCrossfade({ headingKey, title, subtitle, headingRef }) {
  const prefersReducedMotion = useReducedMotion();
  const variants = createHeadingCrossfadeVariants(prefersReducedMotion);

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={headingKey}
        variants={variants}
        initial="initial"
        animate="animate"
        exit="exit"
        style={{ willChange: 'transform, opacity' }}
      >
        <h2
          ref={headingRef}
          tabIndex={-1}
          style={{
            fontFamily: 'var(--font-brand)',
            fontSize: '27px',
            fontWeight: '900',
            letterSpacing: '-0.025em',
            color: '#ffffff',
            margin: 0,
            outline: 'none',
            textShadow: '0 2px 10px rgba(2, 10, 11, 0.5)',
          }}
        >
          {title}
        </h2>
        <p
          style={{
            color: '#d4ebeb',
            fontSize: '13.5px',
            marginTop: '6px',
            lineHeight: '1.5',
            fontWeight: '500',
          }}
        >
          {subtitle}
        </p>
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Staggers form fields at 40ms intervals on entrance (disabled under reduced-motion).
 */
export function AuthStaggerGroup({ children }) {
  const prefersReducedMotion = useReducedMotion();
  const stagger = createFieldStaggerVariants(prefersReducedMotion);

  return (
    <motion.div variants={stagger.container} initial="initial" animate="animate">
      {children}
    </motion.div>
  );
}

export function AuthStaggerItem({ children, style }) {
  const prefersReducedMotion = useReducedMotion();
  const stagger = createFieldStaggerVariants(prefersReducedMotion);

  return (
    <motion.div variants={stagger.item} style={{ willChange: 'transform, opacity', ...style }}>
      {children}
    </motion.div>
  );
}
