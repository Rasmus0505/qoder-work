import React, { useRef, useState } from 'react';
import { motion, useReducedMotion, type TargetAndTransition, type Transition } from 'framer-motion';
import { soundEngine } from '../engine/sound';

export type JellyVariant = 'primary' | 'secondary' | 'ghost' | 'violet' | 'coral' | 'bare';

interface JellyButtonProps {
  children: React.ReactNode;
  onTrigger?: () => void;
  disabled?: boolean;
  variant?: JellyVariant;
  className?: string;
  title?: string;
  ariaLabel?: string;
  /** Post-answer feedback animation */
  feedbackState?: 'idle' | 'correct' | 'wrong' | 'muted';
  /** Show pressed state driven from outside (e.g. keyboard 1-4) */
  forcePressed?: boolean;
  silent?: boolean;
}

const VARIANT_CLASSES: Record<JellyVariant, string> = {
  primary:
    'bg-zinc-50 text-ink-950 hover:bg-white shadow-[inset_0_-3px_0_rgba(0,0,0,0.14),0_10px_30px_-12px_rgba(255,255,255,0.35)]',
  secondary:
    'bg-white/[0.06] text-zinc-100 border border-white/10 hover:bg-white/[0.1] hover:border-white/15 shadow-[inset_0_-2px_0_rgba(0,0,0,0.3)]',
  ghost: 'text-zinc-300 hover:bg-white/[0.06] hover:text-zinc-50',
  violet:
    'bg-l2 text-ink-950 hover:brightness-110 shadow-[inset_0_-3px_0_rgba(0,0,0,0.18),0_10px_30px_-12px_rgba(167,139,250,0.6)]',
  coral:
    'bg-bad text-ink-950 hover:brightness-105 shadow-[inset_0_-3px_0_rgba(0,0,0,0.18),0_10px_30px_-12px_rgba(255,138,101,0.6)]',
  bare: '',
};

export const JellyButton: React.FC<JellyButtonProps> = ({
  children,
  onTrigger,
  disabled = false,
  variant = 'secondary',
  className = '',
  title,
  ariaLabel,
  feedbackState = 'idle',
  forcePressed = false,
  silent = false,
}) => {
  const reduce = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const downRef = useRef(false);

  const press = () => {
    setPressed(true);
    if (!silent) soundEngine.playPress();
  };
  const release = (fire: boolean) => {
    setPressed(false);
    if (fire) {
      if (!silent) soundEngine.playRelease();
      onTrigger?.();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    downRef.current = true;
    press();
  };
  const handlePointerUp = () => {
    if (!downRef.current || disabled) return;
    downRef.current = false;
    release(true);
  };
  const handleCancel = () => {
    if (downRef.current) {
      downRef.current = false;
      release(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    if (disabled || e.repeat) return;
    press();
  };
  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    if (disabled || !pressed) return;
    release(true);
  };

  const isDown = pressed || forcePressed;

  let target: TargetAndTransition = { scaleX: 1, scaleY: 1, y: 0, x: 0 };
  let transition: Transition = { type: 'spring', stiffness: 560, damping: 18, mass: 0.7 };

  if (!reduce) {
    if (isDown) {
      target = { scaleX: 1.015, scaleY: 0.96, y: 2, x: 0 };
    } else if (feedbackState === 'correct') {
      target = { scaleY: [1, 1.05, 0.98, 1], scaleX: [1, 0.985, 1.01, 1], y: [0, -3, 0, 0], x: 0 };
      transition = { duration: 0.45, ease: [0.22, 1, 0.36, 1] };
    } else if (feedbackState === 'wrong') {
      target = { x: [0, -7, 6, -4, 2, 0], scaleX: 1, scaleY: 1, y: 0 };
      transition = { duration: 0.42, ease: 'easeInOut' };
    }
  }

  return (
    <motion.button
      type="button"
      title={title}
      aria-label={ariaLabel ?? title}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handleCancel}
      onPointerCancel={handleCancel}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      animate={target}
      transition={transition}
      className={`relative select-none outline-none transition-[background-color,border-color,color,opacity,filter,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950 ${
        disabled ? 'cursor-default' : 'cursor-pointer'
      } ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </motion.button>
  );
};
