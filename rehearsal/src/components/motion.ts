/** Motion presets shared across the app: one easing curve and one spring, so everything moves the same way. */
export const ease = [0.22, 1, 0.36, 1] as const; // ease-out-quint: quick start, soft landing
export const spring = { type: "spring", stiffness: 420, damping: 38, mass: 0.9 } as const; // settles fast, no wobble
export const softSpring = { type: "spring", stiffness: 300, damping: 34 } as const;
export const fadeUp = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.24, ease } } as const;
