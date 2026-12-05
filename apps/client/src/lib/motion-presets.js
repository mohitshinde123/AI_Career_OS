/**
 * Pure GPU-only 60fps motion presets (transform & opacity only).
 * Kept dependency-free so Node.js unit tests can validate invariants directly.
 */

export const SPRING_SNAPPY = Object.freeze({
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.8,
});

export const SPRING_GENTLE = Object.freeze({
  type: 'spring',
  stiffness: 300,
  damping: 30,
  mass: 0.9,
});

export const STEP_TRANSITION = Object.freeze({
  duration: 0.18,
  ease: [0.22, 1, 0.36, 1],
});

export const FADE_UP_SUBTLE = Object.freeze({
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
});

export const DRAWER_SLIDE_TRANSITION = Object.freeze({
  type: 'spring',
  stiffness: 420,
  damping: 38,
  mass: 0.85,
});

export const OVERLAY_FADE_TRANSITION = Object.freeze({
  duration: 0.16,
  ease: [0.16, 1, 0.3, 1],
});

export const STAGGER_CONTAINER = Object.freeze({
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.015,
    },
  },
});

export const STAGGER_ITEM = Object.freeze({
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: STEP_TRANSITION,
  },
});

export const PANEL_FADE_UP = Object.freeze({
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: STEP_TRANSITION },
  exit: { opacity: 0, y: -4, transition: { duration: 0.14 } },
});

export const DESKTOP_DRAWER_VARIANTS = Object.freeze({
  initial: { opacity: 0, x: '100%' },
  animate: { opacity: 1, x: 0, transition: DRAWER_SLIDE_TRANSITION },
  exit: { opacity: 0, x: '100%', transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } },
});
