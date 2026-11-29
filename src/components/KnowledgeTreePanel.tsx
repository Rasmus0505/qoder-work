import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';
import type { ConceptProgress, EngineLogEntry, FeedItem, KnowledgePack } from '../types';
import { chipLabelOf, HEX, STATUS_META } from '../ui/theme';
import { Chip } from './Chip';

interface KnowledgeTreePanelProps {
  pack: KnowledgePack;
  progress: Record<string, ConceptProgress>;
  activeConceptId?: string;
  upcomingQueue: FeedItem[];
  engineLogs: EngineLogEntry[];
  onResetPack: () => void;
  flash?: { conceptId: string; key: number } | null;
}

const TONE_HEX: Record<EngineLogEntry['tone'], string> = {
  sky: HEX.l1,
  violet: HEX.l2,
  amber: HEX.l3,
  emerald: HEX.ok,
  coral: HEX.bad,
};

const TIER_COLORS = [HEX.l1, HEX.l2, HEX.l3];

function relativeTime(ts: number, now: number) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 10) return '刚刚';
  if (s < 60) return `${s}s 前`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m 前`;
  return `${Math.round(m / 60)}h 前`;
}

function dueText(p?: ConceptProgress) {
  if (!p || p.totalAttempts === 0) return '—';
  const days = (new Date(p.fsrsCard.due).getTime() - Date.now()) / 86400000;
  if (days <= 0.04) return '现在';
  if (days < 1) return `${Math.max(1, Math.round(days * 24))} 小时后`;
  return `${Math.round(days)} 天后`;
}

/** Three tiny bars showing L1/L2/L3 depth reached */
const TierMeter: React.FC<{ level: number; shaky: boolean }> = ({ level, shaky }) => (
  <span className="flex h-3 items-end gap-[2px]">
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        className="w-[3px] rounded-full transition-colors duration-500"
        style={{
          height: `${5 + i * 3}px`,
          backgroundColor: shaky && i === 0 ? HEX.bad : i < level ? TIER_COLORS[i] : 'rgba(255,255,255,0.12)',
        }}
      />
    ))}
  </span>
);

const ProgressRing: React.FC<{ value: number; size?: number }> = ({ value, size = 36 }) => {
  const r = (size - 4.5) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="-rotate-90">
      <defs>
        <linearGradient id="ring-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={HEX.l1} />
          <stop offset="0.6" stopColor={HEX.l2} />
          <stop offset="1" stopColor={HEX.l3} />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth="3.5" fill="none" />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke="url(#ring-g)"
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
        strokeDasharray={c}
        initial={false}
        animate={{ strokeDashoffset: c * (1 - value) }}
        transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      />
    </svg>
  );
};

export const KnowledgeTreePanel: React.FC<KnowledgeTreePanelProps> = ({
  pack,
  progress,
  activeConceptId,
  upcomingQueue,
  engineLogs,
  onResetPack,
  flash,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setSelectedId(null);
  }, [pack.id]);

  useEffect(() => {
    if (!confirmReset) return;
    const t = setTimeout(() => setConfirmReset(false), 6000);
    return () => clearTimeout(t);
  }, [confirmReset]);

  const depthSum = pack.concepts.reduce((acc, c) => acc + STATUS_META[progress[c.id]?.status ?? 'unseen'].level, 0);
  const litCount = pack.concepts.filter((c) => STATUS_META[progress[c.id]?.status ?? 'unseen'].level > 0).length;
  const mastery = pack.concepts.length ? depthSum / (pack.concepts.length * 3) : 0;

  const inspectId = selectedId ?? activeConceptId;
  const concept = pack.concepts.find((c) => c.id === inspectId);
  const cp = concept ? progress[concept.id] : undefined;
  const cpStatus = STATUS_META[cp?.status ?? 'unseen'];
  const accuracy = cp && cp.totalAttempts > 0 ? Math.round((cp.correctAttempts / cp.totalAttempts) * 100) : null;

  return (
    <div className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto">
      {/* ---------- Knowledge map ---------- */}
      <section className="panel p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13.5px] font-semibold text-zinc-100">知识图谱</h3>
            <p className="mt-0.5 text-[11.5px] text-zinc-500">
              已点亮 <span className="tabular-nums text-zinc-300">{litCount}</span> / {pack.concepts.length} 概念
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              title={confirmReset ? '再次点击确认重置' : `重置「${pack.shortTitle}」进度`}
              onClick={() => {
                if (confirmReset) {
                  setConfirmReset(false);
                  onResetPack();
                } else setConfirmReset(true);
              }}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors ${
                confirmReset
                  ? 'bg-bad/15 text-bad'
                  : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200'
              }`}
            >
              <RotateCcw className="h-3 w-3" />
              {confirmReset ? '确认重置' : '重置'}
            </button>
            <div className="relative flex items-center justify-center">
              <ProgressRing value={mastery} />
              <span className="absolute text-[10px] font-semibold tabular-nums text-zinc-300">
                {Math.round(mastery * 100)}%
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3.5 flex flex-col gap-3">
          {pack.chapters.map((ch) => {
            const concepts = pack.concepts.filter((c) => c.chapterId === ch.id);
            const chLit = concepts.filter((c) => STATUS_META[progress[c.id]?.status ?? 'unseen'].level > 0).length;
            return (
              <div key={ch.id}>
                <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                  <span className="truncate font-medium text-zinc-400">{ch.title}</span>
                  <span className="shrink-0 tabular-nums text-zinc-600">
                    {chLit}/{concepts.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {concepts.map((c) => {
                    const p = progress[c.id];
                    const status = p?.status ?? 'unseen';
                    const meta = STATUS_META[status];
                    const isCurrent = c.id === activeConceptId;
                    const isSelected = c.id === inspectId;
                    const flashing = flash?.conceptId === c.id;
                    return (
                      <motion.button
                        key={flashing ? `${c.id}-${flash?.key}` : c.id}
                        type="button"
                        onClick={() => setSelectedId(c.id === selectedId ? null : c.id)}
                        initial={flashing ? { scale: 1.12, boxShadow: `0 0 0 6px ${meta.hex}33` } : false}
                        animate={{ scale: 1, boxShadow: `0 0 0 0px ${meta.hex}00` }}
                        transition={{ type: 'spring', stiffness: 300, damping: 15 }}
                        className={`relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-[12px] font-medium transition-colors ${
                          isSelected
                            ? 'border-white/20 bg-white/[0.09] text-zinc-50'
                            : 'border-white/[0.06] bg-white/[0.02] text-zinc-300 hover:border-white/15 hover:bg-white/[0.05]'
                        }`}
                        style={meta.level > 0 && !isSelected ? { borderColor: `${meta.hex}40` } : undefined}
                      >
                        <TierMeter level={meta.level} shaky={status === 'shaky'} />
                        <span>{c.shortLabel}</span>
                        {isCurrent && (
                          <span className="absolute -right-0.5 -top-0.5 flex h-2 w-2">
                            <span className="animate-soft-ping absolute inline-flex h-full w-full rounded-full bg-white" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                          </span>
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Concept Inspector */}
        {concept && (
          <div className="mt-3.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[13px] font-semibold text-zinc-100">{concept.name}</span>
              <span
                className="shrink-0 text-[11px] font-medium"
                style={{ color: cpStatus.hex === '#52525b' ? '#a1a1aa' : cpStatus.hex }}
              >
                {concept.id === activeConceptId && !selectedId ? '当前 · ' : ''}
                {cpStatus.label}
              </span>
            </div>
            {concept.atomicFacts[0] && (
              <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-zinc-400">
                {concept.atomicFacts[0]}
              </p>
            )}
            <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/[0.05] pt-2.5">
              <MiniStat label="正确率" value={accuracy === null ? '—' : `${accuracy}%`} />
              <MiniStat label="稳定度" value={cp?.lastStabilityDays ? `${cp.lastStabilityDays}d` : '—'} />
              <MiniStat label="复习" value={dueText(cp)} />
            </div>
          </div>
        )}
      </section>

      {/* ---------- Unified Adaptive Engine HUD (Preload Queue + Live Logs) ---------- */}
      <section className="panel p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-zinc-100">自适应引擎</h3>
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <span className="h-1.5 w-1.5 rounded-full bg-ok" />
            0ms 预加载就绪
          </span>
        </div>

        {/* Upcoming preloaded queue — direct keyed list, zero exit-layout gap */}
        <div className="mt-2.5 flex flex-col gap-1.5">
          {upcomingQueue.slice(0, 2).map((q, i) => {
            const chip = chipLabelOf(q);
            return (
              <div
                key={q.uid}
                className="flex items-center gap-2 rounded-xl border border-white/[0.045] bg-white/[0.02] px-2.5 py-1.5"
              >
                <span className="w-4 shrink-0 font-mono text-[10.5px] text-zinc-500">+{i + 1}</span>
                <Chip hex={chip.hex} size="sm">
                  {chip.label}
                </Chip>
                <span className="truncate text-[12px] text-zinc-300">{q.conceptName}</span>
              </div>
            );
          })}
        </div>

        {/* Live engine decision log */}
        {engineLogs.length > 0 && (
          <div className="mt-3.5 border-t border-white/[0.05] pt-3">
            <div className="mb-2 text-[11px] font-medium text-zinc-500">实时调度记录</div>
            <ol className="relative flex flex-col gap-2.5 pl-3.5">
              <span className="absolute bottom-1 left-[3px] top-1 w-px bg-white/[0.07]" />
              {engineLogs.slice(0, 3).map((e) => (
                <li key={e.id} className="relative">
                  <span
                    className="absolute -left-3.5 top-[5px] h-[7px] w-[7px] rounded-full ring-[3px] ring-ink-900"
                    style={{ backgroundColor: TONE_HEX[e.tone] }}
                  />
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[12px] font-medium text-zinc-200">{e.label}</span>
                    <span className="shrink-0 text-[10.5px] text-zinc-600">{relativeTime(e.timestamp, now)}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-500">{e.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>
    </div>
  );
};

const MiniStat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="min-w-0">
    <div className="text-[10px] text-zinc-500">{label}</div>
    <div className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-zinc-200">{value}</div>
  </div>
);
