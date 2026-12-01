const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

export const reducedMotionQuery = query;
export const prefersReducedMotion = () => query?.matches ?? false;
