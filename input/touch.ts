/** Phone or tablet without a mouse: the games show touch hints instead of keyboard hints. */
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
