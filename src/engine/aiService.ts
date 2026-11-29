import type { ApiConfig, KnowledgePack, Question, Tier } from '../types';

export const PROVIDER_PRESETS: Record<
  ApiConfig['provider'],
  { label: string; baseUrl: string; defaultModel: string }
> = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
  },
  qwen: {
    label: '通义千问 (DashScope)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  custom: {
    label: '自定义兼容接口',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
};

function extractJsonBlock(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return raw.slice(firstBrace, lastBrace + 1);
  }
  return raw.trim();
}

async function callOpenAICompatible(
  config: ApiConfig,
  systemPrompt: string,
  userPrompt: string,
  temperature = 0.4
): Promise<string> {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: config.model.trim(),
      temperature,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`API 请求失败 (${resp.status}): ${errText.slice(0, 120)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('模型返回内容为空');
  return content;
}

export async function testApiConnection(config: ApiConfig): Promise<string> {
  if (!config.apiKey.trim()) throw new Error('请先填写 API Key');
  const reply = await callOpenAICompatible(
    config,
    '你是连接测试助手，只回复“OK”两个字母。',
    '请回复 OK',
    0
  );
  return reply.trim().slice(0, 40);
}

/**
 * Extract plain text from a user-uploaded PDF in the browser (lightweight, capped at 10 pages / 8000 chars)
 */
export async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;
  const maxPages = Math.min(doc.numPages, 10);
  const parts: string[] = [];

  for (let i = 1; i <= maxPages; i++) {
    const page = await doc.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (pageText) parts.push(pageText);
    if (parts.join('\n').length > 7500) break;
  }

  const joined = parts.join('\n').slice(0, 8000).trim();
  if (!joined) {
    throw new Error('未能从该 PDF 提取到可选中文本（可能是纯图片扫描件），建议直接粘贴考点文本。');
  }
  return joined;
}

interface GeneratedPackSchema {
  title: string;
  shortTitle: string;
  description: string;
  emoji?: string;
  chapters: Array<{ id: string; title: string; subtitle: string }>;
  concepts: Array<{
    id: string;
    chapterId: string;
    name: string;
    shortLabel: string;
    atomicFacts: string[];
    siblings: string[];
    prerequisites: string[];
  }>;
  questions: Array<{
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
  }>;
}

function validateGeneratedPack(raw: unknown): KnowledgePack {
  const obj = raw as GeneratedPackSchema;
  if (
    !obj ||
    typeof obj.title !== 'string' ||
    !Array.isArray(obj.chapters) ||
    obj.chapters.length === 0 ||
    !Array.isArray(obj.concepts) ||
    obj.concepts.length === 0 ||
    !Array.isArray(obj.questions) ||
    obj.questions.length < 3
  ) {
    throw new Error('生成的 JSON 缺少必要字段或题目数量不足');
  }

  const validConceptIds = new Set(obj.concepts.map((c) => c.id));
  const cleanedQuestions: Question[] = obj.questions
    .filter(
      (q) =>
        q &&
        typeof q.prompt === 'string' &&
        Array.isArray(q.options) &&
        q.options.length >= 2 &&
        typeof q.correctIndex === 'number' &&
        q.correctIndex >= 0 &&
        q.correctIndex < q.options.length
    )
    .map((q, idx) => ({
      id: q.id || `ai-q-${idx}-${Date.now()}`,
      conceptId: validConceptIds.has(q.conceptId) ? q.conceptId : obj.concepts[0].id,
      tier: q.tier === 'L1' || q.tier === 'L2' || q.tier === 'L3' ? q.tier : 'L1',
      isVariant: Boolean(q.isVariant),
      format: q.options.length === 2 ? 'boolean' : 'choice',
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation || '掌握核心概念即可快速排除干扰项。',
      highlightKeyword: q.highlightKeyword || obj.concepts[0].shortLabel,
      hint: q.hint || '抓住题干里的关键对比词。',
      source: 'ai',
    }));

  if (cleanedQuestions.length < 3) {
    throw new Error('有效题目不足，请重试');
  }

  const accents: Array<'sky' | 'violet' | 'amber' | 'emerald'> = ['sky', 'violet', 'amber', 'emerald'];
  return {
    id: `pack-custom-${Date.now().toString(36)}`,
    title: obj.title.slice(0, 24),
    shortTitle: (obj.shortTitle || obj.title).slice(0, 8),
    description: obj.description || '由 AI 实时抽取生成的自适应阶梯知识包',
    emoji: obj.emoji || '✨',
    badgeColor: 'emerald',
    isCustom: true,
    chapters: obj.chapters.map((ch, i) => ({
      id: ch.id || `ch-${i + 1}`,
      title: ch.title || `第 ${i + 1} 章`,
      subtitle: ch.subtitle || '核心知识模块',
      accent: accents[i % accents.length],
    })),
    concepts: obj.concepts.map((c) => ({
      id: c.id,
      chapterId: c.chapterId || obj.chapters[0].id,
      name: c.name,
      shortLabel: (c.shortLabel || c.name).slice(0, 8),
      atomicFacts: Array.isArray(c.atomicFacts) ? c.atomicFacts : [],
      siblings: Array.isArray(c.siblings) ? c.siblings : [],
      prerequisites: Array.isArray(c.prerequisites) ? c.prerequisites : [],
    })),
    questions: cleanedQuestions,
  };
}

/**
 * Generate a complete KnowledgePack (chapters + concepts + L1/L2/L2-variant/L3 questions)
 * with silent JSON validation & retry (max 2 retries).
 */
export async function generateCustomKnowledgePack(
  config: ApiConfig,
  topicOrNotes: string,
  onProgress?: (stage: string) => void
): Promise<KnowledgePack> {
  if (!config.apiKey.trim()) {
    throw new Error('请先在上方填写并保存你的 API Key');
  }

  const systemPrompt = `你是 StepFlow 自适应刷题引擎的知识图谱与命题专家。
请根据用户提供的主题或学习资料，抽取「章节 → 核心概念 → 阶梯题库」，严格输出纯 JSON（不要任何解释文字）。
要求：
1. 生成 2 个章节、4~5 个核心概念（标记 siblings 兄弟混淆概念）。
2. 为每个概念至少生成 1 道 L1（2选1判断题）和 1 道 L2（4选1兄弟概念辨析题），另外为前 2 个核心概念额外生成 1 道 L2 变式题（isVariant: true）和 1 道 L3 案例迁移题，总计约 10~12 道高质量题。
3. 题干精炼（适合竖屏 10 秒内阅读），解析一句话直击要害。

严格 JSON 结构：
{
  "title": "知识包标题",
  "shortTitle": "4-6字简称",
  "description": "一句话简介",
  "emoji": "🎯",
  "chapters": [{ "id": "ch1", "title": "章名", "subtitle": "副标题" }],
  "concepts": [{
    "id": "c1",
    "chapterId": "ch1",
    "name": "概念全称",
    "shortLabel": "4-6字简称",
    "atomicFacts": ["事实1", "事实2"],
    "siblings": ["c2"],
    "prerequisites": []
  }],
  "questions": [{
    "id": "q1",
    "conceptId": "c1",
    "tier": "L1",
    "isVariant": false,
    "format": "boolean",
    "prompt": "题干...",
    "options": ["正确", "错误"],
    "correctIndex": 0,
    "explanation": "一句话核心解析",
    "highlightKeyword": "核心关键词",
    "hint": "轻提示"
  }]
}`;

  let lastErr: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      onProgress?.(attempt === 1 ? '正在抽取知识树并命制 L1-L3 阶梯题…' : 'JSON 校验重试中…');
      const raw = await callOpenAICompatible(
        config,
        systemPrompt,
        `学习主题/资料内容如下：\n${topicOrNotes.slice(0, 6000)}`,
        0.45
      );
      const parsed = JSON.parse(extractJsonBlock(raw));
      return validateGeneratedPack(parsed);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('AI 建图失败，请检查 API 配置后重试');
}
