import { LifeBuoy, Shuffle, Zap, type LucideIcon } from 'lucide-react';
import type { CardKind, ConceptStatus, FeedItem, Tier } from '../types';

export const HEX = {
  l1: '#5cc8ff',
  l2: '#a78bfa',
  l3: '#fbbf24',
  ok: '#34d399',
  bad: '#ff8a65',
  variant: '#f0abfc',
  zinc: '#71717a',
} as const;

export const TIER_META: Record<Tier, { label: string; name: string; hex: string; desc: string }> = {
  L1: { label: 'L1', name: '锚点', hex: HEX.l1, desc: '基础事实，建立锚点' },
  L2: { label: 'L2', name: '辨析', hex: HEX.l2, desc: '兄弟概念，纵横排坑' },
  L3: { label: 'L3', name: '贯通', hex: HEX.l3, desc: '跨章迁移，真实案例' },
};

export const KIND_META: Record<Exclude<CardKind, 'standard'>, { label: string; short: string; hex: string; icon: LucideIcon }> = {
  remediation: { label: '补漏卡', short: '补漏', hex: HEX.bad, icon: LifeBuoy },
  variant: { label: '变式复验', short: '变式', hex: HEX.variant, icon: Shuffle },
  familiar: { label: '熟卡快刷', short: '熟卡', hex: HEX.ok, icon: Zap },
};

export const STATUS_META: Record<ConceptStatus, { label: string; hex: string; level: number }> = {
  unseen: { label: '未学习', hex: '#52525b', level: 0 },
  shaky: { label: '待补漏', hex: HEX.bad, level: 0 },
  l1: { label: 'L1 已锚定', hex: HEX.l1, level: 1 },
  l2: { label: 'L2 已辨析', hex: HEX.l2, level: 2 },
  l3: { label: 'L3 已贯通', hex: HEX.l3, level: 3 },
};

export function accentOf(item?: FeedItem | null): string {
  if (!item) return HEX.l1;
  if (item.kind !== 'standard') return KIND_META[item.kind].hex;
  return TIER_META[item.question.tier].hex;
}

export function chipLabelOf(item: FeedItem): { label: string; hex: string } {
  if (item.kind !== 'standard') return { label: KIND_META[item.kind].short, hex: KIND_META[item.kind].hex };
  const t = TIER_META[item.question.tier];
  return { label: `${t.label} ${t.name}`, hex: t.hex };
}
