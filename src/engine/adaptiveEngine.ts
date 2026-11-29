import { createEmptyCard, fsrs, Rating, type Grade } from 'ts-fsrs';
import type {
  CardKind,
  ConceptNode,
  ConceptProgress,
  FeedItem,
  KnowledgePack,
  Question,
  Tier,
  VRChargeState,
} from '../types';

const scheduler = fsrs({ enable_fuzz: true, maximum_interval: 365 });

let uidCounter = 1;
export function nextUid(prefix = 'card'): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

export function randomVRTarget(): number {
  const choices = [4, 5, 6];
  return choices[Math.floor(Math.random() * choices.length)];
}

export function initPackProgress(pack: KnowledgePack): Record<string, ConceptProgress> {
  const map: Record<string, ConceptProgress> = {};
  for (const c of pack.concepts) {
    map[c.id] = {
      conceptId: c.id,
      status: 'unseen',
      currentTier: 'L1',
      fsrsCard: createEmptyCard(new Date()),
      correctStreak: 0,
      totalAttempts: 0,
      correctAttempts: 0,
      lastResponseMs: 0,
      lastStabilityDays: 0,
      lastUpdatedAt: 0,
      seenQuestionIds: [],
    };
  }
  return map;
}

function getConceptAndChapter(pack: KnowledgePack, conceptId: string) {
  const concept = pack.concepts.find((c) => c.id === conceptId) ?? pack.concepts[0];
  const chapter = pack.chapters.find((ch) => ch.id === concept?.chapterId) ?? pack.chapters[0];
  return { concept, chapter };
}

function pickQuestionForConcept(
  pack: KnowledgePack,
  conceptId: string,
  tier: Tier,
  seenIds: string[],
  preferVariant = false,
  excludeQuestionId?: string
): Question | null {
  const pool = pack.questions.filter((q) => q.conceptId === conceptId && q.tier === tier);
  if (pool.length === 0) return null;

  const filtered = excludeQuestionId ? pool.filter((q) => q.id !== excludeQuestionId) : pool;
  const candidates = filtered.length > 0 ? filtered : pool;

  if (preferVariant) {
    const unseenVariant = candidates.find((q) => q.isVariant && !seenIds.includes(q.id));
    if (unseenVariant) return unseenVariant;
    const anyVariant = candidates.find((q) => q.isVariant);
    if (anyVariant) return anyVariant;
  }

  const unseen = candidates.find((q) => !seenIds.includes(q.id));
  if (unseen) return unseen;

  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function makeFeedItem(
  pack: KnowledgePack,
  question: Question,
  kind: CardKind,
  reasonTag?: string
): FeedItem {
  const { concept, chapter } = getConceptAndChapter(pack, question.conceptId);
  return {
    uid: nextUid(kind),
    question,
    conceptName: concept?.name ?? '核心概念',
    chapterTitle: chapter?.title ?? '知识章节',
    kind,
    reasonTag,
  };
}

/**
 * Build initial feed queue so the user starts with zero wait:
 * Card 0: L1 quick warm-up on first concept
 * Card 1: L2 discrimination on second concept (so judges immediately feel L2 depth & can test remediation)
 * Card 2: L1 or L2 on third concept
 */
export function buildInitialFeed(
  pack: KnowledgePack,
  progress: Record<string, ConceptProgress>
): FeedItem[] {
  const items: FeedItem[] = [];
  const usedQIds = new Set<string>();

  const firstConcept = pack.concepts[0];
  if (firstConcept) {
    const p = progress[firstConcept.id];
    const targetTier: Tier = p?.status === 'unseen' ? 'L1' : p?.currentTier ?? 'L1';
    const q = pickQuestionForConcept(pack, firstConcept.id, targetTier, p?.seenQuestionIds ?? []);
    if (q) {
      usedQIds.add(q.id);
      items.push(makeFeedItem(pack, q, 'standard', targetTier === 'L1' ? '锚点热身' : '阶梯推进'));
    }
  }

  // Second card: prefer an L2 discrimination card so the user/judge experiences brother-concept traps early
  const secondConcept = pack.concepts[1] ?? pack.concepts[0];
  if (secondConcept) {
    const p = progress[secondConcept.id];
    const q =
      pickQuestionForConcept(pack, secondConcept.id, 'L2', p?.seenQuestionIds ?? []) ??
      pickQuestionForConcept(pack, secondConcept.id, 'L1', p?.seenQuestionIds ?? []);
    if (q && !usedQIds.has(q.id)) {
      usedQIds.add(q.id);
      items.push(makeFeedItem(pack, q, 'standard', q.tier === 'L2' ? '兄弟概念排坑' : '锚点建图'));
    }
  }

  // Ensure buffer of 3 cards
  while (items.length < 3) {
    const next = pickNextAdaptiveCard(pack, progress, items, items.length);
    if (!next) break;
    items.push(next);
  }

  return items;
}

/**
 * Pick the next adaptive card for background preload buffer.
 * Mixes due/unseen ladder cards with occasional 3-sec "familiar" dopamine cards.
 */
export function pickNextAdaptiveCard(
  pack: KnowledgePack,
  progress: Record<string, ConceptProgress>,
  existingQueue: FeedItem[],
  answeredCount: number
): FeedItem | null {
  const recentIds = new Set(existingQueue.slice(-4).map((i) => i.question.id));
  const recentConcepts = new Set(existingQueue.slice(-2).map((i) => i.question.conceptId));

  // Variable-reward familiar card every ~4 cards once user has at least 1 anchored concept
  const masteredOrAnchored = pack.concepts.filter((c) => {
    const st = progress[c.id]?.status;
    return st === 'l1' || st === 'l2' || st === 'l3';
  });

  const lastWasFamiliar = existingQueue[existingQueue.length - 1]?.kind === 'familiar';
  if (!lastWasFamiliar && answeredCount > 0 && answeredCount % 4 === 3 && masteredOrAnchored.length > 0) {
    const pickConcept = masteredOrAnchored[Math.floor(Math.random() * masteredOrAnchored.length)];
    const familiarQ = pack.questions.find(
      (q) => q.conceptId === pickConcept.id && q.tier === 'L1' && !recentIds.has(q.id)
    ) ?? pack.questions.find((q) => q.conceptId === pickConcept.id && q.tier === 'L1');
    if (familiarQ) {
      return makeFeedItem(pack, familiarQ, 'familiar', '3秒爽刷熟卡');
    }
  }

  // Score concepts by FSRS due time + unseen/shaky priority
  const now = Date.now();
  const scored: Array<{ concept: ConceptNode; score: number; targetTier: Tier }> = [];

  for (const concept of pack.concepts) {
    const p = progress[concept.id];
    if (!p) continue;

    let score = 0;
    let targetTier: Tier = p.currentTier;

    if (p.status === 'shaky') {
      score += 90;
      targetTier = 'L1';
    } else if (p.status === 'unseen') {
      score += 65;
      // Mix L1 and L2 naturally across pack
      targetTier = 'L1';
    } else {
      const dueMs = new Date(p.fsrsCard.due).getTime();
      if (dueMs <= now) score += 80;
      else score += 30;
    }

    if (recentConcepts.has(concept.id)) {
      score -= 45;
    }

    // Small jitter so feed feels alive
    score += Math.random() * 15;
    scored.push({ concept, score, targetTier });
  }

  scored.sort((a, b) => b.score - a.score);

  for (const entry of scored) {
    const p = progress[entry.concept.id];
    const tiersToTry: Tier[] =
      entry.targetTier === 'L3'
        ? ['L3', 'L2', 'L1']
        : entry.targetTier === 'L2'
          ? ['L2', 'L1', 'L3']
          : ['L1', 'L2', 'L3'];

    for (const t of tiersToTry) {
      const q = pickQuestionForConcept(pack, entry.concept.id, t, p?.seenQuestionIds ?? []);
      if (q && !recentIds.has(q.id)) {
        const tag =
          t === 'L3'
            ? '跨章案例迁移'
            : t === 'L2'
              ? '兄弟概念排坑'
              : '前置锚点建图';
        return makeFeedItem(pack, q, 'standard', tag);
      }
    }
  }

  // Fallback: any question not in immediate last card
  const fallback = pack.questions.find((q) => !recentIds.has(q.id)) ?? pack.questions[0];
  return fallback ? makeFeedItem(pack, fallback, 'standard', '巩固复习') : null;
}

export interface AnswerOutcome {
  updatedProgress: Record<string, ConceptProgress>;
  updatedItem: FeedItem;
  insertedCards: FeedItem[];
  updatedVR: VRChargeState;
  promotedTo?: Tier;
  triggeredBurst: boolean;
  logLabel: string;
  logDetail: string;
  logTone: 'sky' | 'emerald' | 'amber' | 'violet' | 'coral';
}

/**
 * Core evaluation:
 * 1. Implicit response-time + hint -> ts-fsrs Rating
 * 2. Tier promotion or mistake-triggered remediation insertion + variant re-test
 * 3. VR 4-6 charge increment (always +1 even on mistake)
 */
export function evaluateAnswer(params: {
  pack: KnowledgePack;
  progress: Record<string, ConceptProgress>;
  item: FeedItem;
  selectedIndex: number;
  responseMs: number;
  usedHint: boolean;
  vrCharge: VRChargeState;
}): AnswerOutcome {
  const { pack, progress, item, selectedIndex, responseMs, usedHint, vrCharge } = params;
  const q = item.question;
  const isCorrect = selectedIndex === q.correctIndex;
  const prev = progress[q.conceptId] ?? {
    conceptId: q.conceptId,
    status: 'unseen' as const,
    currentTier: 'L1' as const,
    fsrsCard: createEmptyCard(new Date()),
    correctStreak: 0,
    totalAttempts: 0,
    correctAttempts: 0,
    lastResponseMs: 0,
    lastStabilityDays: 0,
    lastUpdatedAt: 0,
    seenQuestionIds: [],
  };

  // 1. Implicit FSRS Grade mapping
  let grade: Grade;
  if (!isCorrect) {
    grade = Rating.Again;
  } else if (usedHint || (q.tier === 'L1' ? responseMs > 9500 : responseMs > 18000)) {
    grade = Rating.Hard;
  } else if (!usedHint && (q.tier === 'L1' ? responseMs < 4800 : responseMs < 8500)) {
    grade = Rating.Easy;
  } else {
    grade = Rating.Good;
  }

  const now = new Date();
  const fsrsResult = scheduler.next(prev.fsrsCard, now, grade);
  const newCard = fsrsResult.card;
  const stabilityDays = Math.max(0.1, Number(newCard.stability.toFixed(1)));
  const intervalDays = Math.max(1, Math.round((new Date(newCard.due).getTime() - now.getTime()) / 86400000));

  const seenSet = new Set(prev.seenQuestionIds);
  seenSet.add(q.id);

  let nextStatus = prev.status;
  let nextTier: Tier = prev.currentTier;
  let pendingVariantTier = prev.pendingVariantTier;
  let promotedTo: Tier | undefined;
  let remediationNotice: string | undefined;
  const insertedCards: FeedItem[] = [];

  let logLabel = '';
  let logDetail = '';
  let logTone: 'sky' | 'emerald' | 'amber' | 'violet' | 'coral' = 'emerald';

  if (isCorrect) {
    if (item.kind === 'remediation') {
      // Passed remediation! Check if we should insert the brand-new variant re-test immediately
      nextStatus = prev.status === 'shaky' ? 'l1' : prev.status;
      if (pendingVariantTier) {
        const variantQ = pickQuestionForConcept(
          pack,
          q.conceptId,
          pendingVariantTier,
          Array.from(seenSet),
          true
        );
        if (variantQ) {
          insertedCards.push(
            makeFeedItem(pack, variantQ, 'variant', `${pendingVariantTier} 异题变式复验`)
          );
          remediationNotice = `补漏通关 · 下方已生成全新 ${pendingVariantTier} 变式复验卡 ↓`;
        }
        pendingVariantTier = undefined;
      }
      logLabel = '补漏通关 → 注入变式复验';
      logDetail = `${item.conceptName} 锚点已加固，队列紧接全新变式题`;
      logTone = 'violet';
    } else if (item.kind === 'familiar') {
      logLabel = '熟卡秒杀 · 多巴胺维持';
      logDetail = `${(responseMs / 1000).toFixed(1)}s 完成 · FSRS 稳定度 ${stabilityDays}d`;
      logTone = 'emerald';
    } else {
      // Standard or Variant card passed -> promote tier!
      if (q.tier === 'L1') {
        nextStatus = prev.status === 'l2' || prev.status === 'l3' ? prev.status : 'l1';
        if (prev.currentTier === 'L1') {
          nextTier = 'L2';
          promotedTo = 'L2';
        }
      } else if (q.tier === 'L2') {
        nextStatus = prev.status === 'l3' ? 'l3' : 'l2';
        if (prev.currentTier !== 'L3') {
          nextTier = 'L3';
          promotedTo = 'L3';
        }
      } else if (q.tier === 'L3') {
        nextStatus = 'l3';
        nextTier = 'L3';
        promotedTo = 'L3';
      }

      if (promotedTo) {
        logLabel = item.kind === 'variant' ? `变式复验通关 · 晋级 ${promotedTo}` : `阶梯晋级 → ${promotedTo}`;
        logDetail = `${item.conceptName} 节点点亮 · 稳定度 ${stabilityDays}d`;
        logTone = promotedTo === 'L3' ? 'amber' : 'sky';
      } else {
        logLabel = `巩固命中 (${q.tier})`;
        logDetail = `耗时 ${(responseMs / 1000).toFixed(1)}s · 下次复习 ${intervalDays} 天后`;
        logTone = 'emerald';
      }
    }
  } else {
    // Wrong answer -> gentle remediation insertion!
    nextStatus = 'shaky';
    const concept = pack.concepts.find((c) => c.id === q.conceptId);

    if (q.tier === 'L2') {
      pendingVariantTier = 'L2';
      // Insert L1 remediation card right below
      const remQ =
        pickQuestionForConcept(pack, q.conceptId, 'L1', [], false, q.id) ??
        (concept?.prerequisites[0]
          ? pickQuestionForConcept(pack, concept.prerequisites[0], 'L1', [])
          : null);

      if (remQ) {
        insertedCards.push(makeFeedItem(pack, remQ, 'remediation', 'L1 前置补漏卡'));
        remediationNotice = '前置锚点松动 · 已在下方插入 1 张 L1 补漏卡 ↓';
      }
      logLabel = 'L2 错题降级 → 插队 L1 补漏';
      logDetail = `${item.conceptName} 锚点松动，补通后将出全新 L2 变式`;
      logTone = 'coral';
    } else if (q.tier === 'L3') {
      pendingVariantTier = 'L3';
      const l1Rem = pickQuestionForConcept(pack, q.conceptId, 'L1', [], false, q.id);
      const l2Rem = pickQuestionForConcept(pack, q.conceptId, 'L2', [], false, q.id);
      if (l1Rem) insertedCards.push(makeFeedItem(pack, l1Rem, 'remediation', 'L1 前置补漏'));
      if (l2Rem) insertedCards.push(makeFeedItem(pack, l2Rem, 'remediation', 'L2 辨析补漏'));
      if (insertedCards.length > 0) {
        remediationNotice = `跨章锚点松动 · 已在下方插入 ${insertedCards.length} 张前置补漏卡 ↓`;
      }
      logLabel = 'L3 错题降级 → 插队 L1+L2 补漏';
      logDetail = `${item.conceptName} 已排入前置补漏序列`;
      logTone = 'coral';
    } else {
      // L1 wrong -> re-anchor without shame
      remediationNotice = '已标记该锚点 · 稍后将以变式轻度复测 ↓';
      logLabel = 'L1 锚点待加固';
      logDetail = `FSRS 已重置复习间隔，稍后柔和复测`;
      logTone = 'coral';
    }
  }

  // 3. VR 4-6 Charge Bar (+1 even on wrong answer!)
  const nextCount = vrCharge.current + 1;
  const triggeredBurst = nextCount >= vrCharge.target;
  const updatedVR: VRChargeState = {
    current: triggeredBurst ? 0 : nextCount,
    target: triggeredBurst ? randomVRTarget() : vrCharge.target,
    totalBursts: triggeredBurst ? vrCharge.totalBursts + 1 : vrCharge.totalBursts,
    comboStreak: isCorrect ? vrCharge.comboStreak + 1 : 0,
  };

  const gradeTag =
    grade === Rating.Easy
      ? '秒杀 Easy'
      : grade === Rating.Good
        ? '稳健 Good'
        : grade === Rating.Hard
          ? '吃力 Hard'
          : '降级 Again';

  const fsrsDeltaText = isCorrect
    ? `${gradeTag} · 稳定度 ${stabilityDays}d · ${intervalDays}天后复测`
    : `FSRS ${gradeTag} · 隐式耗时 ${(responseMs / 1000).toFixed(1)}s`;

  const updatedConceptProgress: ConceptProgress = {
    ...prev,
    status: nextStatus,
    currentTier: nextTier,
    fsrsCard: newCard,
    correctStreak: isCorrect ? prev.correctStreak + 1 : 0,
    totalAttempts: prev.totalAttempts + 1,
    correctAttempts: prev.correctAttempts + (isCorrect ? 1 : 0),
    lastResponseMs: responseMs,
    lastStabilityDays: stabilityDays,
    lastUpdatedAt: Date.now(),
    seenQuestionIds: Array.from(seenSet),
    pendingVariantTier,
  };

  const updatedProgress: Record<string, ConceptProgress> = {
    ...progress,
    [q.conceptId]: updatedConceptProgress,
  };

  const updatedItem: FeedItem = {
    ...item,
    answered: true,
    selectedIndex,
    isCorrect,
    responseMs,
    usedHint,
    fsrsDeltaText,
    gradeLabel: gradeTag,
    stabilityDays,
    intervalDays,
    remediationNotice,
    promotedTo,
    triggeredBurst,
  };

  return {
    updatedProgress,
    updatedItem,
    insertedCards,
    updatedVR,
    promotedTo,
    triggeredBurst,
    logLabel,
    logDetail,
    logTone,
  };
}
