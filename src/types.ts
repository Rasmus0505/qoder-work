import type { Card as FSRSCard } from 'ts-fsrs';

export type Tier = 'L1' | 'L2' | 'L3';

export type CardKind = 'standard' | 'remediation' | 'variant' | 'familiar';

export type ConceptStatus = 'unseen' | 'shaky' | 'l1' | 'l2' | 'l3';

export interface Question {
  id: string;
  conceptId: string;
  tier: Tier;
  isVariant?: boolean;
  format: 'choice' | 'boolean';
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  highlightKeyword: string;
  hint: string;
  source?: 'preset' | 'ai';
}

export interface ConceptNode {
  id: string;
  chapterId: string;
  name: string;
  shortLabel: string;
  atomicFacts: string[];
  siblings: string[];
  prerequisites: string[];
}

export interface Chapter {
  id: string;
  title: string;
  subtitle: string;
  accent: 'sky' | 'violet' | 'amber' | 'emerald' | 'rose';
}

export interface KnowledgePack {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  emoji: string;
  badgeColor: 'sky' | 'violet' | 'amber' | 'emerald';
  isCustom?: boolean;
  chapters: Chapter[];
  concepts: ConceptNode[];
  questions: Question[];
}

export interface ConceptProgress {
  conceptId: string;
  status: ConceptStatus;
  currentTier: Tier;
  fsrsCard: FSRSCard;
  correctStreak: number;
  totalAttempts: number;
  correctAttempts: number;
  lastResponseMs: number;
  lastStabilityDays: number;
  lastUpdatedAt: number;
  /** Track question IDs already shown so variants never repeat the exact stem */
  seenQuestionIds: string[];
  /** Pending remediation / variant chain state */
  pendingVariantTier?: Tier;
}

export interface FeedItem {
  uid: string;
  question: Question;
  conceptName: string;
  chapterTitle: string;
  kind: CardKind;
  reasonTag?: string;
  /** Filled once user answers */
  answered?: boolean;
  selectedIndex?: number;
  isCorrect?: boolean;
  responseMs?: number;
  usedHint?: boolean;
  fsrsDeltaText?: string;
  gradeLabel?: string;
  stabilityDays?: number;
  intervalDays?: number;
  remediationNotice?: string;
  promotedTo?: Tier;
  triggeredBurst?: boolean;
}

export interface VRChargeState {
  current: number;
  target: number; // 4, 5, or 6
  totalBursts: number;
  comboStreak: number;
}

export interface ApiConfig {
  provider: 'deepseek' | 'qwen' | 'openai' | 'custom';
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
}

export interface EngineLogEntry {
  id: string;
  timestamp: number;
  label: string;
  detail: string;
  tone: 'sky' | 'emerald' | 'amber' | 'violet' | 'coral';
}
