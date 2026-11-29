import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion';
import { Check, ChevronDown, ChevronUp, Map as MapIcon, Plus, Volume2, VolumeX, Wand2, X } from 'lucide-react';
import { PRESET_PACKS } from './data/presetPacks';
import {
  buildInitialFeed,
  evaluateAnswer,
  initPackProgress,
  nextUid,
  pickNextAdaptiveCard,
} from './engine/adaptiveEngine';
import { soundEngine } from './engine/sound';
import {
  clearPackProgress,
  DEFAULT_API_CONFIG,
  DEFAULT_VR_CHARGE,
  loadCustomPacks,
  loadPackProgress,
  loadSetting,
  saveCustomPack,
  savePackProgress,
  saveSetting,
} from './engine/storage';
import type { ApiConfig, ConceptProgress, EngineLogEntry, FeedItem, KnowledgePack, VRChargeState } from './types';
import { VRChargeBar, type BurstEvent } from './components/VRChargeBar';
import { QuestionCard } from './components/QuestionCard';
import { KnowledgeTreePanel } from './components/KnowledgeTreePanel';
import { StudioModal } from './components/StudioModal';
import { Chip } from './components/Chip';
import { accentOf, chipLabelOf, STATUS_META } from './ui/theme';

const KEY_TO_OPTION: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };

interface SessionStats {
  answered: number;
  correct: number;
  bestCombo: number;
}

export function App() {
  const reduce = useReducedMotion();

  // ---------- Packs ----------
  const [customPacks, setCustomPacks] = useState<KnowledgePack[]>([]);
  const allPacks = useMemo(() => [...PRESET_PACKS, ...customPacks], [customPacks]);
  const [activePackId, setActivePackId] = useState<string>(PRESET_PACKS[0].id);
  const activePack = useMemo(
    () => allPacks.find((p) => p.id === activePackId) ?? PRESET_PACKS[0],
    [allPacks, activePackId]
  );

  // ---------- Engine state ----------
  const [progress, setProgress] = useState<Record<string, ConceptProgress>>(() => initPackProgress(PRESET_PACKS[0]));
  const [feed, setFeed] = useState<FeedItem[]>(() => buildInitialFeed(PRESET_PACKS[0], initPackProgress(PRESET_PACKS[0])));
  const [activeIndex, setActiveIndex] = useState(0);
  // direction: 1 = next card, -1 = previous card, 0 = crossfade (pack switch / reset)
  const [direction, setDirection] = useState<1 | -1 | 0>(0);
  const [vrCharge, setVrCharge] = useState<VRChargeState>(DEFAULT_VR_CHARGE);
  const [burst, setBurst] = useState<BurstEvent | null>(null);
  const [session, setSession] = useState<SessionStats>({ answered: 0, correct: 0, bestCombo: 0 });
  const [hintUids, setHintUids] = useState<Set<string>>(() => new Set());
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ conceptId: string; key: number } | null>(null);
  const [engineLogs, setEngineLogs] = useState<EngineLogEntry[]>([
    {
      id: 'init-log',
      timestamp: Date.now(),
      label: '引擎已启动',
      detail: '已预加载 3 张阶梯卡；答错 L2 会自动插入 L1 补漏卡',
      tone: 'sky',
    },
  ]);

  // ---------- UI state ----------
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [apiConfig, setApiConfig] = useState<ApiConfig>(DEFAULT_API_CONFIG);
  const [studioOpen, setStudioOpen] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [packSheetOpen, setPackSheetOpen] = useState(false);

  const initialHydrationRef = useRef(true);
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const answeredCountRef = useRef(0);
  const shownAtRef = useRef<Map<string, number>>(new Map());
  const pressedRef = useRef<number | null>(null);
  const wheelAccRef = useRef(0);
  const navLockRef = useRef(0);
  const touchRef = useRef<{ x: number; y: number; canUp: boolean; canDown: boolean } | null>(null);

  const pushLog = useCallback((entry: Omit<EngineLogEntry, 'id' | 'timestamp'>) => {
    setEngineLogs((prev) => [{ ...entry, id: nextUid('log'), timestamp: Date.now() }, ...prev.slice(0, 9)]);
  }, []);

  // ---------- Hydrate settings ----------
  useEffect(() => {
    (async () => {
      const [savedCustom, savedApi, savedSound, savedVr] = await Promise.all([
        loadCustomPacks(),
        loadSetting<ApiConfig>('apiConfig', DEFAULT_API_CONFIG),
        loadSetting<boolean>('soundEnabled', true),
        loadSetting<VRChargeState>('vrCharge', DEFAULT_VR_CHARGE),
      ]);
      if (savedCustom.length > 0) setCustomPacks(savedCustom);
      setApiConfig(savedApi);
      setSoundEnabled(savedSound);
      soundEngine.enabled = savedSound;
      setVrCharge(savedVr);
    })();
  }, []);

  // ---------- Load pack progress ----------
  useEffect(() => {
    let cancelled = false;
    const isInitialMount = initialHydrationRef.current;
    initialHydrationRef.current = false;

    (async () => {
      const stored = await loadPackProgress(activePack.id);
      if (cancelled) return;

      // On first mount with zero saved progress, keep the initial feed untouched so card #1 never re-mounts
      if (isInitialMount && !stored) return;

      const merged: Record<string, ConceptProgress> = { ...initPackProgress(activePack) };
      if (stored) {
        for (const c of activePack.concepts) if (stored[c.id]) merged[c.id] = stored[c.id];
      }
      setDirection(0);
      setProgress(merged);
      setFeed(buildInitialFeed(activePack, merged));
      setActiveIndex(0);
      setHintUids(new Set());
    })();
    return () => {
      cancelled = true;
    };
  }, [activePack]);

  // ---------- Keep >= 2 preloaded cards ahead ----------
  useEffect(() => {
    if (feed.length - activeIndex <= 2) {
      const next = pickNextAdaptiveCard(activePack, progress, feed, answeredCountRef.current);
      if (next) setFeed((prev) => [...prev, next]);
    }
  }, [activeIndex, feed, activePack, progress]);

  const activeItem = feed[activeIndex];
  const nextItem = feed[activeIndex + 1];

  // Response timer: restart whenever an unanswered card becomes active
  useEffect(() => {
    if (activeItem && !activeItem.answered) shownAtRef.current.set(activeItem.uid, Date.now());
  }, [activeItem?.uid, activeItem?.answered]);

  // ---------- Navigation ----------
  const go = useCallback(
    (dir: 1 | -1) => {
      const target = Math.max(0, Math.min(activeIndex + dir, feed.length - 1));
      if (target === activeIndex) return;
      setDirection(dir);
      setActiveIndex(target);
    },
    [activeIndex, feed.length]
  );

  const handleWheel = (e: React.WheelEvent) => {
    if (studioOpen) return;
    if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const scroller = (e.target as HTMLElement).closest('[data-scroll]') as HTMLElement | null;
    if (scroller) {
      const canDown = scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 2;
      const canUp = scroller.scrollTop > 2;
      if ((e.deltaY > 0 && canDown) || (e.deltaY < 0 && canUp)) {
        wheelAccRef.current = 0;
        return;
      }
    }
    const now = Date.now();
    if (now < navLockRef.current) {
      navLockRef.current = Math.max(navLockRef.current, now + 160);
      return;
    }
    wheelAccRef.current += e.deltaY;
    if (Math.abs(wheelAccRef.current) > 45) {
      go(wheelAccRef.current > 0 ? 1 : -1);
      wheelAccRef.current = 0;
      navLockRef.current = now + 560;
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    const scroller = (e.target as HTMLElement).closest('[data-scroll]') as HTMLElement | null;
    touchRef.current = {
      x: t.clientX,
      y: t.clientY,
      canDown: scroller ? scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 2 : false,
      canUp: scroller ? scroller.scrollTop > 2 : false,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dy = start.y - t.clientY;
    const dx = start.x - t.clientX;
    if (Math.abs(dy) < 52 || Math.abs(dy) < Math.abs(dx) * 1.3) return;
    if (dy > 0 && !start.canDown) go(1);
    else if (dy < 0 && !start.canUp) go(-1);
  };

  // ---------- Sound ----------
  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEngine.enabled = next;
    saveSetting('soundEnabled', next);
    if (next) soundEngine.playRelease();
  };

  // ---------- Answer ----------
  const handleAnswer = useCallback(
    (cardIndex: number, selectedIndex: number) => {
      const item = feed[cardIndex];
      if (!item || item.answered) return;

      const shownAt = shownAtRef.current.get(item.uid) ?? Date.now();
      const responseMs = Math.max(300, Date.now() - shownAt);
      const usedHint = hintUids.has(item.uid);
      const prevTarget = vrCharge.target;

      const outcome = evaluateAnswer({
        pack: activePack,
        progress,
        item,
        selectedIndex,
        responseMs,
        usedHint,
        vrCharge,
      });
      answeredCountRef.current += 1;

      const correct = Boolean(outcome.updatedItem.isCorrect);
      if (correct) {
        soundEngine.playCorrect(outcome.updatedVR.comboStreak);
        if (outcome.promotedTo) setTimeout(() => soundEngine.playPromote(), 120);
      } else {
        soundEngine.playWrong();
      }

      if (outcome.triggeredBurst) {
        if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
        setBurst({
          key: Date.now(),
          target: prevTarget,
          count: outcome.updatedVR.totalBursts,
        });
        burstTimerRef.current = setTimeout(() => setBurst(null), 1450);
        setTimeout(() => soundEngine.playBurst(), 180);
      }

      if (outcome.promotedTo) {
        setFlash({ conceptId: item.question.conceptId, key: Date.now() });
      }

      setSession((s) => ({
        answered: s.answered + 1,
        correct: s.correct + (correct ? 1 : 0),
        bestCombo: Math.max(s.bestCombo, outcome.updatedVR.comboStreak),
      }));

      setProgress(outcome.updatedProgress);
      savePackProgress(activePack.id, outcome.updatedProgress);
      setVrCharge(outcome.updatedVR);
      saveSetting('vrCharge', outcome.updatedVR);

      setFeed((prev) => {
        const next = [...prev];
        next[cardIndex] = outcome.updatedItem;
        if (outcome.insertedCards.length > 0) next.splice(cardIndex + 1, 0, ...outcome.insertedCards);
        return next;
      });

      pushLog({ label: outcome.logLabel, detail: outcome.logDetail, tone: outcome.logTone });
    },
    [feed, activePack, progress, vrCharge, hintUids, pushLog]
  );

  const toggleHint = useCallback((uid: string) => {
    setHintUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }, []);

  // ---------- Keyboard ----------
  useEffect(() => {
    const blocked = () => studioOpen || treeOpen || packSheetOpen;

    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTreeOpen(false);
        setPackSheetOpen(false);
        return;
      }
      if (blocked() || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const item = feed[activeIndex];
      if (!item) return;
      const k = e.key.toLowerCase();

      if (k in KEY_TO_OPTION && !item.answered) {
        const idx = KEY_TO_OPTION[k];
        if (idx >= item.question.options.length) return;
        e.preventDefault();
        if (e.repeat || pressedRef.current !== null) return;
        pressedRef.current = idx;
        setPressedIndex(idx);
        soundEngine.playPress();
        return;
      }
      if (k === 'h' && !item.answered) {
        e.preventDefault();
        toggleHint(item.uid);
        return;
      }
      if (k === ' ' || k === 'arrowdown' || k === 'j' || k === 'enter' || k === 'pagedown') {
        e.preventDefault();
        if (tag === 'BUTTON') (e.target as HTMLElement).blur();
        if (!e.repeat) go(1);
        return;
      }
      if (k === 'arrowup' || k === 'k' || k === 'pageup') {
        e.preventDefault();
        if (!e.repeat) go(-1);
      }
    };

    const onUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (pressedRef.current === null || !(k in KEY_TO_OPTION) || KEY_TO_OPTION[k] !== pressedRef.current) return;
      const idx = pressedRef.current;
      pressedRef.current = null;
      setPressedIndex(null);
      soundEngine.playRelease();
      handleAnswer(activeIndex, idx);
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [studioOpen, treeOpen, packSheetOpen, feed, activeIndex, handleAnswer, go, toggleHint]);

  // ---------- Pack ops ----------
  const selectPack = (id: string) => {
    setPackSheetOpen(false);
    if (id === activePackId) return;
    setActivePackId(id);
  };

  const handleResetPack = () => {
    const fresh = initPackProgress(activePack);
    setDirection(0);
    setProgress(fresh);
    setFeed(buildInitialFeed(activePack, fresh));
    setActiveIndex(0);
    setHintUids(new Set());
    void clearPackProgress(activePack.id);
    pushLog({ label: '进度已重置', detail: `「${activePack.title}」回到初始状态`, tone: 'sky' });
  };

  const handleSaveApiConfig = (cfg: ApiConfig) => {
    setApiConfig(cfg);
    saveSetting('apiConfig', cfg);
  };

  const handlePackCreated = async (pack: KnowledgePack) => {
    await saveCustomPack(pack);
    setCustomPacks((prev) => [...prev, pack]);
    setActivePackId(pack.id);
    pushLog({ label: 'AI 知识包已生成', detail: `「${pack.title}」· ${pack.questions.length} 道阶梯题`, tone: 'violet' });
  };

  // ---------- Derived ----------
  const accent = accentOf(activeItem);
  const litCount = activePack.concepts.filter((c) => STATUS_META[progress[c.id]?.status ?? 'unseen'].level > 0).length;
  const accuracy = session.answered ? Math.round((session.correct / session.answered) * 100) : null;
  const upcomingQueue = feed.slice(activeIndex + 1, activeIndex + 4);

  const cardVariants: Variants = reduce
    ? {
        enter: { opacity: 0 },
        center: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0 },
      }
    : {
        enter: (dir: number) =>
          dir === 0
            ? { opacity: 0, scale: 0.985, y: 0, zIndex: 2 }
            : {
                y: dir > 0 ? '103%' : '-20%',
                opacity: dir > 0 ? 1 : 0,
                scale: dir > 0 ? 1 : 0.95,
                zIndex: dir > 0 ? 2 : 1,
              },
        center: { y: 0, opacity: 1, scale: 1, zIndex: 2 },
        exit: (dir: number) =>
          dir === 0
            ? { opacity: 0, scale: 0.985, y: 0, zIndex: 1 }
            : {
                y: dir > 0 ? '-20%' : '103%',
                opacity: dir > 0 ? 0 : 1,
                scale: dir > 0 ? 0.95 : 1,
                zIndex: dir > 0 ? 1 : 2,
              },
      };

  const treePanel = (
    <KnowledgeTreePanel
      pack={activePack}
      progress={progress}
      activeConceptId={activeItem?.question.conceptId}
      upcomingQueue={upcomingQueue}
      engineLogs={engineLogs}
      onResetPack={handleResetPack}
      flash={flash}
    />
  );

  return (
    <div className="relative h-full w-full overflow-hidden bg-ink-950 text-zinc-100">
      {/* ===== Ambient backdrop ===== */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <motion.div
          className="absolute left-1/2 top-[-30%] h-[80vh] w-[min(1100px,120vw)] -translate-x-1/2 rounded-full blur-[140px]"
          initial={false}
          animate={{ backgroundColor: accent }}
          transition={{ duration: 1.2 }}
          style={{ opacity: 0.13 }}
        />
        <div className="bg-dots absolute inset-0" />
        <div className="bg-noise absolute inset-0" />
      </div>

      <div className="relative z-10 mx-auto flex h-full w-full max-w-[1280px] justify-center gap-5 min-[900px]:px-5">
        {/* ===== Left rail (>= 1140px) ===== */}
        <aside className="no-scrollbar hidden w-[252px] shrink-0 flex-col gap-3 overflow-y-auto py-5 min-[1140px]:flex">
          <Brand />

          <section className="panel mt-2 p-2">
            <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1.5">
              <h3 className="text-[12px] font-medium text-zinc-500">知识包</h3>
              <span className="text-[11px] text-zinc-600">{allPacks.length}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              {allPacks.map((pack) => (
                <PackRow
                  key={pack.id}
                  pack={pack}
                  selected={pack.id === activePack.id}
                  lit={pack.id === activePack.id ? litCount : undefined}
                  onSelect={() => selectPack(pack.id)}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => setStudioOpen(true)}
              className="mt-1 flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-[13px] text-zinc-400 transition-colors hover:bg-white/[0.04] hover:text-zinc-100"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-dashed border-white/15">
                <Plus className="h-3.5 w-3.5" />
              </span>
              用 AI 生成知识包
            </button>
          </section>

          <section className="panel p-3.5">
            <h3 className="text-[12px] font-medium text-zinc-500">本次学习</h3>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <StatTile label="已答" value={`${session.answered}`} />
              <StatTile label="正确率" value={accuracy === null ? '—' : `${accuracy}%`} />
              <StatTile label="最高连击" value={`${session.bestCombo}`} />
            </div>
          </section>

          <div className="flex-1" />

          <section className="panel p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[12px] font-medium text-zinc-500">快捷键</h3>
              <button
                type="button"
                onClick={toggleSound}
                title={soundEnabled ? '关闭音效' : '开启音效'}
                className="flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2 text-[11.5px] text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                {soundEnabled ? '音效开' : '音效关'}
              </button>
            </div>
            <ul className="mt-2.5 flex flex-col gap-2 text-[12px] text-zinc-400">
              <ShortcutRow keys={['1', '–', '4']} label="选择答案" />
              <ShortcutRow keys={['H']} label="查看提示" />
              <ShortcutRow keys={['Space']} label="下一题" />
              <ShortcutRow keys={['↑']} label="上一题" />
            </ul>
          </section>
        </aside>

        {/* ===== Center stage ===== */}
        <main className="flex min-w-0 flex-1 justify-center min-[1140px]:flex-none">
          <div className="flex h-full w-full max-w-[472px] flex-col px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-[max(env(safe-area-inset-top),0.75rem)] sm:px-4 min-[900px]:px-0 min-[900px]:py-5 min-[1140px]:w-[472px]">
            {/* Compact top bar when left rail is hidden (< 1140px) */}
            <div className="mb-2.5 flex items-center justify-between gap-2 min-[1140px]:hidden">
              <button
                type="button"
                onClick={() => setPackSheetOpen(true)}
                className="flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] pl-1.5 pr-3 transition-colors hover:bg-white/[0.06]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.06] text-[13px]">
                  {activePack.emoji}
                </span>
                <span className="truncate text-[13px] font-medium text-zinc-100">{activePack.shortTitle}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              </button>
              <div className="flex shrink-0 items-center gap-1">
                <IconButton title="AI 建图" onClick={() => setStudioOpen(true)}>
                  <Wand2 className="h-4 w-4" />
                </IconButton>
                <IconButton title="知识图谱" onClick={() => setTreeOpen(true)} className="min-[900px]:hidden">
                  <MapIcon className="h-4 w-4" />
                </IconButton>
                <IconButton title={soundEnabled ? '关闭音效' : '开启音效'} onClick={toggleSound}>
                  {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </IconButton>
              </div>
            </div>

            <VRChargeBar vr={vrCharge} burst={burst} />

            {/* Card stage — capped max-height on ultra-tall screens so proportions stay balanced */}
            <div
              className="relative my-auto mt-2.5 flex min-h-0 flex-1 flex-col justify-center"
              onWheel={handleWheel}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <div className="relative h-full max-h-[720px] w-full overflow-hidden rounded-[28px]">
                <AnimatePresence initial={false} custom={direction}>
                  {activeItem && (
                    <motion.div
                      key={activeItem.uid}
                      custom={direction}
                      variants={cardVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={
                        reduce || direction === 0
                          ? { duration: 0.2 }
                          : { type: 'spring', stiffness: 280, damping: 32, mass: 0.88 }
                      }
                      className="absolute inset-0"
                    >
                      <QuestionCard
                        item={activeItem}
                        showHint={hintUids.has(activeItem.uid)}
                        pressedIndex={pressedIndex}
                        onToggleHint={() => toggleHint(activeItem.uid)}
                        onSelect={(idx) => handleAnswer(activeIndex, idx)}
                        onNext={() => go(1)}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Stage footer */}
            <div className="mt-2.5 flex h-8 shrink-0 items-center justify-between gap-3 px-1">
              <div className="flex min-w-0 items-center gap-2 text-[12px]">
                <span className="shrink-0 text-zinc-600">接下来</span>
                {nextItem && (
                  <span className="flex min-w-0 items-center gap-2">
                    <Chip hex={chipLabelOf(nextItem).hex} size="sm">
                      {chipLabelOf(nextItem).label}
                    </Chip>
                    <span className="truncate text-zinc-400">{nextItem.conceptName}</span>
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="mr-1 font-mono text-[11.5px] tabular-nums text-zinc-500">#{activeIndex + 1}</span>
                <IconButton title="上一题 (↑)" onClick={() => go(-1)} disabled={activeIndex === 0} size="sm">
                  <ChevronUp className="h-4 w-4" />
                </IconButton>
                <IconButton title="下一题 (Space)" onClick={() => go(1)} size="sm">
                  <ChevronDown className="h-4 w-4" />
                </IconButton>
              </div>
            </div>
          </div>
        </main>

        {/* ===== Right rail (>= 900px) ===== */}
        <aside className="hidden w-[308px] shrink-0 flex-col py-5 min-[900px]:flex">{treePanel}</aside>
      </div>

      {/* ===== Mobile: knowledge map drawer ===== */}
      <Sheet open={treeOpen} onClose={() => setTreeOpen(false)} title="知识图谱与调度" className="min-[900px]:hidden">
        {treePanel}
      </Sheet>

      {/* ===== Mobile/tablet: pack picker ===== */}
      <Sheet open={packSheetOpen} onClose={() => setPackSheetOpen(false)} title="切换知识包" className="min-[1140px]:hidden">
        <div className="flex flex-col gap-1">
          {allPacks.map((pack) => (
            <PackRow
              key={pack.id}
              pack={pack}
              selected={pack.id === activePack.id}
              lit={pack.id === activePack.id ? litCount : undefined}
              onSelect={() => selectPack(pack.id)}
            />
          ))}
          <button
            type="button"
            onClick={() => {
              setPackSheetOpen(false);
              setStudioOpen(true);
            }}
            className="mt-1 flex h-12 w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 text-[13.5px] text-zinc-300 transition-colors hover:bg-white/[0.04]"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-dashed border-white/15">
              <Plus className="h-4 w-4" />
            </span>
            用 AI 生成知识包
          </button>
        </div>
        {session.answered > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-4">
            <StatTile label="已答" value={`${session.answered}`} />
            <StatTile label="正确率" value={accuracy === null ? '—' : `${accuracy}%`} />
            <StatTile label="最高连击" value={`${session.bestCombo}`} />
          </div>
        )}
      </Sheet>

      <StudioModal
        open={studioOpen}
        onClose={() => setStudioOpen(false)}
        apiConfig={apiConfig}
        onSaveApiConfig={handleSaveApiConfig}
        onPackCreated={handlePackCreated}
      />
    </div>
  );
}

/* ---------------------------------- Bits ---------------------------------- */

const Brand: React.FC = () => (
  <div className="flex items-center gap-3 px-1">
    <svg viewBox="0 0 32 32" className="h-9 w-9 shrink-0">
      <defs>
        <linearGradient id="brand-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5cc8ff" />
          <stop offset="0.55" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#fbbf24" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#brand-g)" />
      <path
        d="M8 23h5v-5h5v-5h6"
        stroke="#09090b"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
    <div className="min-w-0">
      <h1 className="text-[16px] font-semibold tracking-tight text-zinc-50">StepFlow</h1>
      <p className="text-[11.5px] text-zinc-500">自适应阶梯刷题流</p>
    </div>
  </div>
);

const PackRow: React.FC<{ pack: KnowledgePack; selected: boolean; lit?: number; onSelect: () => void }> = ({
  pack,
  selected,
  lit,
  onSelect,
}) => (
  <button
    type="button"
    onClick={onSelect}
    className={`relative flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
      selected ? 'bg-white/[0.07]' : 'hover:bg-white/[0.035]'
    }`}
  >
    <span
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[15px] ${
        selected ? 'bg-white/[0.1]' : 'bg-white/[0.04]'
      }`}
    >
      {pack.emoji}
    </span>
    <span className="min-w-0 flex-1">
      <span className={`block truncate text-[13px] font-medium ${selected ? 'text-zinc-50' : 'text-zinc-300'}`}>
        {pack.title}
      </span>
      <span className="mt-0.5 block text-[11px] text-zinc-500">
        {lit !== undefined ? `已点亮 ${lit}/${pack.concepts.length}` : `${pack.concepts.length} 概念`} ·{' '}
        {pack.questions.length} 题
      </span>
    </span>
    {selected && <Check className="h-4 w-4 shrink-0 text-zinc-300" />}
  </button>
);

const StatTile: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl bg-white/[0.03] px-2.5 py-2">
    <div className="text-[16px] font-semibold tabular-nums text-zinc-50">{value}</div>
    <div className="mt-0.5 text-[10.5px] text-zinc-500">{label}</div>
  </div>
);

const ShortcutRow: React.FC<{ keys: string[]; label: string }> = ({ keys, label }) => (
  <li className="flex items-center justify-between">
    <span>{label}</span>
    <span className="flex items-center gap-1">
      {keys.map((k, i) =>
        k === '–' ? (
          <span key={i} className="text-zinc-600">
            –
          </span>
        ) : (
          <span key={i} className="kbd">
            {k}
          </span>
        )
      )}
    </span>
  </li>
);

const IconButton: React.FC<{
  title: string;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}> = ({ title, onClick, children, className = '', disabled, size = 'md' }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    onClick={onClick}
    disabled={disabled}
    className={`flex cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-zinc-50 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent ${
      size === 'sm' ? 'h-8 w-8' : 'h-9 w-9'
    } ${className}`}
  >
    {children}
  </button>
);

const Sheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  className?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, className = '', children }) => (
  <AnimatePresence>
    {open && (
      <div className={`fixed inset-0 z-40 flex flex-col justify-end ${className}`}>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        />
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 380, damping: 36 }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.6 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 100 || info.velocity.y > 600) onClose();
          }}
          className="relative z-10 mx-auto flex max-h-[85dvh] w-full max-w-[560px] flex-col rounded-t-[28px] border-t border-white/[0.08] bg-ink-900 px-4 pb-[max(env(safe-area-inset-bottom),1rem)]"
        >
          <div className="flex justify-center pb-1 pt-2.5">
            <span className="h-1 w-10 rounded-full bg-white/15" />
          </div>
          <div className="flex items-center justify-between px-1 pb-3 pt-1">
            <span className="text-[15px] font-semibold text-zinc-100">{title}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="no-scrollbar min-h-0 overflow-y-auto" onPointerDown={(e) => e.stopPropagation()}>
            {children}
          </div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export default App;
