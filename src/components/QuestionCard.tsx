import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowDown, Check, Lightbulb, Sparkles, TrendingUp, X } from 'lucide-react';
import type { FeedItem } from '../types';
import { JellyButton } from './JellyButton';
import { Chip } from './Chip';
import { accentOf, KIND_META, TIER_META } from '../ui/theme';

interface QuestionCardProps {
  item: FeedItem;
  showHint: boolean;
  pressedIndex: number | null;
  onToggleHint: () => void;
  onSelect: (optionIndex: number) => void;
  onNext: () => void;
}

const KEYS = ['A', 'B', 'C', 'D'];

type OptState = 'idle' | 'correct' | 'wrong' | 'muted';

const OPTION_CLASS: Record<OptState, string> = {
  idle: 'border-white/[0.08] bg-white/[0.03] text-zinc-100 hover:border-white/[0.2] hover:bg-white/[0.06]',
  correct: 'border-ok/60 bg-ok/[0.1] text-white shadow-[0_0_24px_-8px_rgba(52,211,153,0.35)]',
  wrong: 'border-bad/60 bg-bad/[0.1] text-white',
  muted: 'border-white/[0.04] bg-white/[0.01] text-zinc-500',
};

const KEYCAP_CLASS: Record<OptState, string> = {
  idle: 'border-white/10 bg-white/[0.05] text-zinc-400 group-hover:border-white/25 group-hover:text-zinc-100',
  correct: 'border-ok bg-ok text-ink-950',
  wrong: 'border-bad bg-bad text-ink-950',
  muted: 'border-white/[0.06] bg-transparent text-zinc-600',
};

function highlight(text: string, keyword: string, color: string) {
  if (!keyword) return text;
  const at = text.indexOf(keyword);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded bg-transparent font-semibold" style={{ color }}>
        {keyword}
      </mark>
      {text.slice(at + keyword.length)}
    </>
  );
}

export const QuestionCard: React.FC<QuestionCardProps> = ({
  item,
  showHint,
  pressedIndex,
  onToggleHint,
  onSelect,
  onNext,
}) => {
  const reduce = useReducedMotion();
  const q = item.question;
  const answered = Boolean(item.answered);
  const accent = accentOf(item);
  const tier = TIER_META[q.tier];
  const kind = item.kind !== 'standard' ? KIND_META[item.kind] : null;
  const KindIcon = kind?.icon;
  const isBool = q.format === 'boolean';

  const correctLabel = isBool ? q.options[q.correctIndex] : KEYS[q.correctIndex];
  const notice = item.remediationNotice?.replace(/\s*↓\s*$/, '');
  const ctaVariant = notice ? (item.isCorrect ? 'violet' : 'coral') : 'primary';

  return (
    <div className="card-surface relative flex h-full w-full flex-col overflow-hidden rounded-[28px]">
      {/* Accent glow */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-52 transition-[background] duration-500"
        style={{ background: `radial-gradient(90% 100% at 50% 0%, ${accent}24, transparent 72%)` }}
      />
      <div
        className="pointer-events-none absolute inset-x-10 top-0 h-px"
        style={{ background: `linear-gradient(90deg, transparent, ${accent}b0, transparent)` }}
      />

      {/* Header — direct conditional rendering (no mode="wait" deadlock) */}
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.045] px-5 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-1.5">
          <Chip hex={tier.hex}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tier.hex }} />
            {tier.label} · {tier.name}
          </Chip>
          {kind && KindIcon && (
            <Chip hex={kind.hex}>
              <KindIcon className="h-3.5 w-3.5" />
              {kind.label}
            </Chip>
          )}
          {!kind && item.reasonTag && (
            <span className="hidden truncate text-[12px] text-zinc-500 sm:inline">{item.reasonTag}</span>
          )}
        </div>

        {!answered ? (
          <button
            type="button"
            onClick={onToggleHint}
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors ${
              showHint
                ? 'border-l3/40 bg-l3/15 text-l3'
                : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:border-white/20 hover:text-zinc-100'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5" />
            提示
            <span className="kbd hidden !h-4 !min-w-4 !text-[9.5px] sm:inline-flex">H</span>
          </button>
        ) : (
          <motion.span
            key="result"
            initial={reduce ? false : { opacity: 0, scale: 0.86 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 520, damping: 24 }}
            className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ${
              item.isCorrect ? 'bg-ok/15 text-ok' : 'bg-bad/15 text-bad'
            }`}
          >
            {item.isCorrect ? (
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            ) : (
              <X className="h-3.5 w-3.5" strokeWidth={3} />
            )}
            {item.isCorrect ? '答对了' : '待加固'}
            <span className="font-mono text-[11px] font-medium opacity-75">
              {((item.responseMs ?? 0) / 1000).toFixed(1)}s
            </span>
          </motion.span>
        )}
      </header>

      {/* Scrollable body — centered optically when unanswered, compact when answered so question + explanation fit together */}
      <div
        data-scroll
        className="no-scrollbar relative flex flex-1 flex-col overflow-y-auto overscroll-contain px-5 py-4 sm:px-6"
      >
        <div className={answered ? '' : 'my-auto py-1'}>
          <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-zinc-500">
            <span className="truncate">{item.chapterTitle}</span>
            <span className="text-zinc-700">/</span>
            <span className="truncate font-medium text-zinc-300">{item.conceptName}</span>
          </div>

          <h2
            className={`mt-2 font-semibold tracking-[-0.005em] text-pretty text-zinc-50 transition-[font-size] duration-200 ${
              answered
                ? 'text-[17.5px] leading-[1.52] sm:text-[18.5px]'
                : 'text-[19px] leading-[1.58] sm:text-[20.5px]'
            }`}
          >
            {q.prompt}
          </h2>

          <AnimatePresence initial={false}>
            {showHint && !answered && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl border border-l3/20 bg-l3/[0.07] px-3.5 py-2.5 text-[13px] leading-relaxed text-amber-100/90">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-l3" />
                  <span>{q.hint}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Options */}
          <div
            className={`grid ${isBool ? 'grid-cols-2 gap-3' : 'grid-cols-1'} ${
              answered ? 'mt-3.5 gap-2' : 'mt-5 gap-2.5'
            }`}
          >
            {q.options.map((opt, idx) => {
              const isCorrectOpt = idx === q.correctIndex;
              const isSelected = item.selectedIndex === idx;
              const state: OptState = !answered
                ? 'idle'
                : isCorrectOpt
                  ? 'correct'
                  : isSelected
                    ? 'wrong'
                    : 'muted';

              return (
                <JellyButton
                  key={idx}
                  variant="bare"
                  disabled={answered}
                  forcePressed={pressedIndex === idx}
                  feedbackState={state}
                  onTrigger={() => onSelect(idx)}
                  className={`group w-full rounded-2xl border text-left ${OPTION_CLASS[state]} ${
                    isBool
                      ? answered
                        ? 'flex items-center justify-center gap-2.5 px-3 py-3 text-center'
                        : 'flex flex-col items-center justify-center gap-2.5 px-3 py-6 text-center'
                      : answered
                        ? 'flex items-center gap-3 px-3.5 py-2.5'
                        : 'flex items-center gap-3.5 px-3.5 py-3.5 sm:px-4'
                  } ${pressedIndex === idx ? '!border-white/30 !bg-white/[0.08]' : ''}`}
                >
                  <span
                    className={`flex shrink-0 items-center justify-center rounded-lg border font-mono text-[11.5px] font-semibold transition-colors ${
                      answered ? 'h-6 w-6' : 'h-7 w-7'
                    } ${KEYCAP_CLASS[state]}`}
                  >
                    {state === 'correct' ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    ) : state === 'wrong' ? (
                      <X className="h-3.5 w-3.5" strokeWidth={3} />
                    ) : isBool ? (
                      idx + 1
                    ) : (
                      KEYS[idx] ?? idx + 1
                    )}
                  </span>
                  <span
                    className={`font-medium leading-[1.45] ${
                      answered ? 'text-[14px]' : 'text-[15px]'
                    } ${isBool ? '' : 'flex-1'}`}
                  >
                    {opt}
                  </span>
                </JellyButton>
              );
            })}
          </div>

          {/* Post-answer Explanation + Inline Promotion + FSRS Telemetry */}
          {answered && (
            <motion.div
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 30 }}
              className="mt-3.5"
            >
              <div className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                {item.isCorrect && !reduce && (
                  <div className="animate-shimmer-sweep pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-ok/12 to-transparent" />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[12.5px]">
                    <span className={`font-semibold ${item.isCorrect ? 'text-ok' : 'text-bad'}`}>
                      {item.isCorrect ? '核心解析' : `正确答案 ${correctLabel}`}
                    </span>
                    <span className="text-zinc-700">·</span>
                    <span className="font-medium" style={{ color: accent }}>
                      {q.highlightKeyword}
                    </span>
                  </div>

                  {item.promotedTo && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-semibold"
                      style={{
                        color: TIER_META[item.promotedTo].hex,
                        borderColor: `${TIER_META[item.promotedTo].hex}45`,
                        backgroundColor: `${TIER_META[item.promotedTo].hex}16`,
                      }}
                    >
                      <TrendingUp className="h-3 w-3" />
                      晋级 {item.promotedTo} {TIER_META[item.promotedTo].name}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-[13.5px] leading-[1.65] text-zinc-300">
                  {highlight(q.explanation, q.highlightKeyword, accent)}
                </p>

                {item.gradeLabel && (
                  <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.06]">
                    <Stat
                      label="FSRS 判定"
                      value={item.gradeLabel.split(' ')[0]}
                      hint={item.gradeLabel.split(' ')[1]}
                    />
                    <Stat label="记忆稳定度" value={`${item.stabilityDays ?? 0}`} unit="天" />
                    {item.isCorrect ? (
                      <Stat label="下次复习" value={`${item.intervalDays ?? 1}`} unit="天后" />
                    ) : (
                      <Stat label="反应耗时" value={((item.responseMs ?? 0) / 1000).toFixed(1)} unit="秒" />
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </div>
      </div>

      {/* Footer — direct conditional rendering (never gets stuck) */}
      <div className="relative z-10 shrink-0 px-5 pb-4 pt-1 sm:px-6">
        {answered ? (
          <motion.div
            key="cta"
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 440, damping: 30 }}
          >
            <JellyButton
              variant={ctaVariant}
              onTrigger={onNext}
              className="flex h-11 w-full items-center justify-between gap-3 rounded-2xl px-4 text-[13.5px] font-semibold"
            >
              <span className="flex min-w-0 items-center gap-2">
                {notice ? (
                  item.isCorrect ? (
                    <Sparkles className="h-4 w-4 shrink-0" />
                  ) : (
                    <ArrowDown className="animate-nudge h-4 w-4 shrink-0" />
                  )
                ) : null}
                <span className="truncate">{notice ?? '下一题'}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="kbd kbd-dark hidden sm:inline-flex">Space</span>
                <ArrowDown className="h-4 w-4" />
              </span>
            </JellyButton>
          </motion.div>
        ) : (
          <div className="flex h-10 items-center justify-between border-t border-white/[0.05] text-[12px] text-zinc-500">
            <span className="hidden items-center gap-1.5 sm:flex">
              按 <span className="kbd">1</span>–<span className="kbd">{q.options.length}</span> 作答
            </span>
            <span className="sm:hidden">点选选项作答</span>
            <span className="hidden items-center gap-1.5 sm:flex">
              <span className="kbd">Space</span> 跳过
            </span>
            <span className="sm:hidden">上滑切题</span>
          </div>
        )}
      </div>
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string; unit?: string; hint?: string }> = ({
  label,
  value,
  unit,
  hint,
}) => (
  <div className="bg-ink-850 px-2.5 py-2">
    <div className="text-[10.5px] text-zinc-500">{label}</div>
    <div className="mt-0.5 flex items-baseline gap-1">
      <span className="text-[14px] font-semibold tabular-nums text-zinc-100">{value}</span>
      {unit && <span className="text-[10.5px] text-zinc-500">{unit}</span>}
      {hint && <span className="font-mono text-[9.5px] uppercase tracking-wide text-zinc-500">{hint}</span>}
    </div>
  </div>
);
