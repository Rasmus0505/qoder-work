import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Flame, Sparkles, Zap } from 'lucide-react';
import type { VRChargeState } from '../types';

export interface BurstEvent {
  key: number;
  target: number;
  count: number;
}

interface VRChargeBarProps {
  vr: VRChargeState;
  burst: BurstEvent | null;
}

const SPARKS = ['#5cc8ff', '#a78bfa', '#fbbf24', '#34d399', '#f0abfc', '#ff8a65'];

/**
 * Variable-ratio (4–6) liquid/segmented charge bar.
 * Every answered card increments charge (+1 even on mistakes, per PRD).
 * When full, celebrates right in the bar without obscuring the question card.
 */
export const VRChargeBar: React.FC<VRChargeBarProps> = ({ vr, burst }) => {
  const reduce = useReducedMotion();
  const celebrating = burst !== null;
  const target = celebrating ? burst.target : vr.target;
  const current = celebrating ? burst.target : vr.current;

  return (
    <div className="relative flex h-7 items-center gap-2.5">
      <div className="flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-zinc-400">
        <Zap
          className={`h-3.5 w-3.5 transition-colors duration-300 ${
            celebrating ? 'fill-l3 text-l3' : current > 0 ? 'text-l1' : 'text-zinc-500'
          }`}
        />
        <span>充能</span>
      </div>

      {/* Segmented bar */}
      <div className="relative flex flex-1 items-center gap-1.5">
        {Array.from({ length: target }, (_, i) => {
          const filled = i < current;
          return (
            <div key={i} className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className="absolute inset-0 origin-left rounded-full transition-[transform,opacity] duration-300 ease-out"
                style={{
                  backgroundImage: 'linear-gradient(90deg, #5cc8ff, #a78bfa, #fbbf24)',
                  backgroundSize: `${target * 100}% 100%`,
                  backgroundPosition: `${target > 1 ? (i / (target - 1)) * 100 : 0}% 0`,
                  transform: `scaleX(${filled ? 1 : 0})`,
                  opacity: filled ? 1 : 0,
                }}
              />
            </div>
          );
        })}

        {/* Shimmer & radial sparks right on the bar */}
        <AnimatePresence>
          {celebrating && (
            <motion.div
              key={burst.key}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="pointer-events-none absolute -inset-x-1 -inset-y-1.5 rounded-full"
            >
              <div
                className="absolute inset-0 overflow-hidden rounded-full"
                style={{ boxShadow: '0 0 22px 2px rgba(251,191,36,0.4)' }}
              >
                {!reduce && (
                  <div className="animate-shimmer-sweep absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/90 to-transparent" />
                )}
              </div>
              {!reduce &&
                Array.from({ length: 10 }, (_, i) => {
                  const angle = (i / 10) * Math.PI * 2;
                  const rx = 44 + (i % 2) * 22;
                  const ry = 14 + (i % 3) * 6;
                  return (
                    <motion.span
                      key={i}
                      initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                      animate={{
                        x: Math.cos(angle) * rx,
                        y: Math.sin(angle) * ry,
                        scale: 0,
                        opacity: 0,
                      }}
                      transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                      style={{ backgroundColor: SPARKS[i % SPARKS.length] }}
                    />
                  );
                })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Right status slot: morphs to burst pill during celebration */}
      {celebrating ? (
        <motion.span
          key={`burst-pill-${burst.key}`}
          initial={reduce ? { opacity: 0 } : { scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 480, damping: 20 }}
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-l3/40 bg-l3/15 px-2.5 text-[11.5px] font-semibold text-l3"
        >
          <Sparkles className="h-3 w-3" />
          满格 ×{burst.count}
        </motion.span>
      ) : (
        <span className="w-8 shrink-0 text-right font-mono text-[11.5px] font-semibold tabular-nums text-zinc-400">
          {current}/{target}
        </span>
      )}

      {vr.comboStreak >= 2 && !celebrating && (
        <motion.span
          key={`combo-${vr.comboStreak}`}
          initial={reduce ? false : { scale: 0.75, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 18 }}
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-l3/30 bg-l3/10 px-2 text-[11.5px] font-semibold text-l3"
        >
          <Flame className="h-3 w-3 fill-l3" />
          <span className="tabular-nums">{vr.comboStreak}</span>
        </motion.span>
      )}
    </div>
  );
};
