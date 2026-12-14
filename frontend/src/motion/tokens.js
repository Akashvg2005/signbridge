/**
 * SignBridge Shared Motion Tokens (Stage 1)
 *
 * Centralized timing, easing, spring presets, and reduced-motion fallbacks
 * used consistently across Auth page transitions, stepper, controls, and ambient motion.
 */

export const MOTION_DURATIONS = {
  micro: 0.12,     // 120ms
  base: 0.25,      // 250ms
  page: 0.38,      // 380ms
  celebrate: 0.9,  // 900ms
  reduced: 0.14,   // <150ms crossfade fallback for prefers-reduced-motion
};

export const MOTION_DURATIONS_MS = {
  micro: 120,
  base: 250,
  page: 380,
  celebrate: 900,
  reduced: 140,
};

export const MOTION_EASINGS = {
  standard: [0.2, 0, 0, 1],
  exit: [0.4, 0, 1, 1],
  spring: {
    type: 'spring',
    stiffness: 300,
    damping: 24,
  },
  springSnappy: {
    type: 'spring',
    stiffness: 360,
    damping: 26,
  },
};

export const STAGGER_INTERVAL = 0.04; // 40ms intervals for form field entrance

/**
 * Page transition variants for Login <-> Register.
 * Direction: +1 when moving Login -> Register (slides left out, enters from right)
 *            -1 when moving Register -> Login (reverses direction)
 */
export const createAuthCardVariants = (prefersReducedMotion = false) => {
  if (prefersReducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: {
        opacity: 1,
        transition: {
          duration: MOTION_DURATIONS.reduced,
          ease: MOTION_EASINGS.standard,
        },
      },
      exit: {
        opacity: 0,
        transition: {
          duration: MOTION_DURATIONS.reduced,
          ease: MOTION_EASINGS.exit,
        },
      },
    };
  }

  return {
    initial: (direction) => ({
      opacity: 0,
      x: direction >= 0 ? 48 : -48,
    }),
    animate: {
      opacity: 1,
      x: 0,
      transition: {
        duration: MOTION_DURATIONS.page,
        ease: MOTION_EASINGS.standard,
      },
    },
    exit: (direction) => ({
      opacity: 0,
      x: direction >= 0 ? -48 : 48,
      transition: {
        duration: MOTION_DURATIONS.base,
        ease: MOTION_EASINGS.exit,
      },
    }),
  };
};

export const createFieldStaggerVariants = (prefersReducedMotion = false) => {
  if (prefersReducedMotion) {
    return {
      container: {
        initial: { opacity: 0 },
        animate: {
          opacity: 1,
          transition: { duration: MOTION_DURATIONS.reduced },
        },
      },
      item: {
        initial: { opacity: 0 },
        animate: {
          opacity: 1,
          transition: { duration: MOTION_DURATIONS.reduced },
        },
      },
    };
  }

  return {
    container: {
      initial: { opacity: 0 },
      animate: {
        opacity: 1,
        transition: {
          staggerChildren: STAGGER_INTERVAL,
          delayChildren: 0.06,
        },
      },
    },
    item: {
      initial: { opacity: 0, y: 8 },
      animate: {
        opacity: 1,
        y: 0,
        transition: {
          duration: MOTION_DURATIONS.base,
          ease: MOTION_EASINGS.standard,
        },
      },
    },
  };
};

export const createHeadingCrossfadeVariants = (prefersReducedMotion = false) => ({
  initial: { opacity: 0, y: prefersReducedMotion ? 0 : 6 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.base,
      ease: MOTION_EASINGS.standard,
    },
  },
  exit: {
    opacity: 0,
    y: prefersReducedMotion ? 0 : -6,
    transition: {
      duration: prefersReducedMotion ? MOTION_DURATIONS.reduced : MOTION_DURATIONS.micro,
      ease: MOTION_EASINGS.exit,
    },
  },
});

/**
 * Horizontal step slide variants for the 3-step registration wizard.
 */
export const createStepSlideVariants = (prefersReducedMotion = false) => {
  if (prefersReducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: {
        opacity: 1,
        transition: { duration: MOTION_DURATIONS.reduced, ease: MOTION_EASINGS.standard },
      },
      exit: {
        opacity: 0,
        transition: { duration: MOTION_DURATIONS.reduced, ease: MOTION_EASINGS.exit },
      },
    };
  }

  return {
    initial: (direction) => ({
      opacity: 0,
      x: direction >= 0 ? 34 : -34,
    }),
    animate: {
      opacity: 1,
      x: 0,
      transition: { duration: MOTION_DURATIONS.base, ease: MOTION_EASINGS.standard },
    },
    exit: (direction) => ({
      opacity: 0,
      x: direction >= 0 ? -34 : 34,
      transition: { duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.exit },
    }),
  };
};

export const ERROR_NUDGE_KEYFRAMES = [0, -4, 4, -4, 0];

export const CELEBRATION_DOTS = [
  { angle: 0, color: '#6ee7b7' },
  { angle: 60, color: '#88b8ba' },
  { angle: 120, color: '#34d399' },
  { angle: 180, color: '#c5e2e3' },
  { angle: 240, color: '#10b981' },
  { angle: 300, color: '#9ccfd0' },
];
