import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, FileUp, KeyRound, Loader2, ShieldCheck, Sparkles, Wand2, X } from 'lucide-react';
import type { ApiConfig, KnowledgePack } from '../types';
import {
  extractPdfText,
  generateCustomKnowledgePack,
  PROVIDER_PRESETS,
  testApiConnection,
} from '../engine/aiService';
import { JellyButton } from './JellyButton';

interface StudioModalProps {
  open: boolean;
  onClose: () => void;
  apiConfig: ApiConfig;
  onSaveApiConfig: (cfg: ApiConfig) => void;
  onPackCreated: (pack: KnowledgePack) => void;
}

const EXAMPLE_TOPICS = [
  { label: '操作系统', text: '操作系统：进程 vs 线程、死锁四条件、虚拟内存分页' },
  { label: '计算机网络', text: '计算机网络：TCP 三次握手、HTTP vs HTTPS、DNS 解析' },
  { label: '经济学', text: '经济学核心：机会成本、边际效用递减、囚徒困境' },
];

const inputCls =
  'w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-600 outline-none transition-colors focus:border-l2/60 focus:bg-white/[0.05]';

export const StudioModal: React.FC<StudioModalProps> = ({
  open,
  onClose,
  apiConfig,
  onSaveApiConfig,
  onPackCreated,
}) => {
  const [tab, setTab] = useState<'create' | 'api'>('create');
  const [draftApi, setDraftApi] = useState<ApiConfig>(apiConfig);
  const [topicInput, setTopicInput] = useState('');
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genStage, setGenStage] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync with persisted config every time the modal opens
  useEffect(() => {
    if (!open) return;
    setDraftApi(apiConfig);
    setTab(apiConfig.apiKey ? 'create' : 'api');
    setTestResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !generating) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, generating, onClose]);

  const handleProviderChange = (provider: ApiConfig['provider']) => {
    const preset = PROVIDER_PRESETS[provider];
    setDraftApi((prev) => ({ ...prev, provider, baseUrl: preset.baseUrl, model: preset.defaultModel }));
  };

  const handleSaveApi = () => {
    const cleaned: ApiConfig = { ...draftApi, enabled: Boolean(draftApi.apiKey.trim()) };
    onSaveApiConfig(cleaned);
    setTestResult({ ok: true, msg: '已保存到本地浏览器' });
    if (cleaned.apiKey.trim()) setTimeout(() => setTab('create'), 450);
  };

  const handleTestApi = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const reply = await testApiConnection(draftApi);
      setTestResult({ ok: true, msg: `连接成功 · 模型回复「${reply}」` });
      onSaveApiConfig({ ...draftApi, enabled: true });
    } catch (err) {
      setTestResult({ ok: false, msg: err instanceof Error ? err.message : '连接失败，请检查 Key 与 Base URL' });
    } finally {
      setTesting(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfStatus('正在本地解析 PDF…');
    setGenError(null);
    try {
      const text = await extractPdfText(file);
      setTopicInput(text);
      setPdfStatus(`已提取「${file.name}」· ${text.length} 字（前 10 页）`);
    } catch (err) {
      setPdfStatus(null);
      setGenError(err instanceof Error ? err.message : 'PDF 解析失败');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGeneratePack = async () => {
    if (!topicInput.trim()) {
      setGenError('先输入一个学习主题、粘贴笔记或上传 PDF');
      return;
    }
    if (!draftApi.apiKey.trim()) {
      setTab('api');
      setTestResult({ ok: false, msg: 'AI 建图需要先填写 OpenAI 兼容的 API Key' });
      return;
    }
    setGenerating(true);
    setGenError(null);
    try {
      const pack = await generateCustomKnowledgePack(draftApi, topicInput, setGenStage);
      onPackCreated(pack);
      onClose();
      setTopicInput('');
      setPdfStatus(null);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : '生成失败，请重试');
    } finally {
      setGenerating(false);
      setGenStage('');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !generating && onClose()}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="card-surface relative z-10 flex max-h-[92dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px]"
          >
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-40"
              style={{ background: 'radial-gradient(80% 100% at 50% 0%, rgba(167,139,250,0.18), transparent 70%)' }}
            />

            {/* Header */}
            <div className="relative flex items-start justify-between gap-3 px-6 pt-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-l1 via-l2 to-l3 text-ink-950">
                  <Wand2 className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-[16px] font-semibold text-zinc-50">AI 建图工坊</h2>
                  <p className="mt-0.5 text-[12.5px] text-zinc-500">把任意主题、笔记或 PDF 变成阶梯题</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={generating}
                aria-label="关闭"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="relative px-6 pt-5">
              <div className="relative grid grid-cols-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-1">
                {(
                  [
                    { id: 'create', label: '生成知识包', icon: Sparkles },
                    { id: 'api', label: draftApi.apiKey ? 'API 已配置' : '配置 API', icon: KeyRound },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`relative flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium transition-colors ${
                      tab === t.id ? 'text-zinc-50' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {tab === t.id && (
                      <motion.span
                        layoutId="studio-tab"
                        transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                      />
                    )}
                    <t.icon className="relative h-3.5 w-3.5" />
                    <span className="relative">{t.label}</span>
                    {t.id === 'api' && draftApi.apiKey && <span className="relative h-1.5 w-1.5 rounded-full bg-ok" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Body */}
            <div className="thin-scrollbar relative overflow-y-auto px-6 pb-6 pt-5">
              <AnimatePresence mode="wait" initial={false}>
                {tab === 'create' ? (
                  <motion.div
                    key="create"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    transition={{ duration: 0.16 }}
                    className="flex flex-col gap-4"
                  >
                    <div className="relative">
                      <textarea
                        rows={6}
                        value={topicInput}
                        onChange={(e) => setTopicInput(e.target.value)}
                        placeholder="输入一个主题，例如「操作系统：进程与线程、死锁、虚拟内存」，或直接粘贴教材 / 复习提纲…"
                        className={`${inputCls} resize-none pb-12 leading-relaxed`}
                      />
                      <div className="absolute inset-x-2 bottom-2 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
                        >
                          <FileUp className="h-3.5 w-3.5" />
                          上传 PDF
                        </button>
                        <span className="pr-2 font-mono text-[11px] text-zinc-600">{topicInput.length} 字</span>
                      </div>
                      <input ref={fileInputRef} type="file" accept=".pdf" onChange={handlePdfUpload} className="hidden" />
                    </div>

                    {pdfStatus && (
                      <p className="-mt-1 flex items-center gap-1.5 text-[12px] text-ok">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {pdfStatus}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[12px] text-zinc-600">试试</span>
                      {EXAMPLE_TOPICS.map((ex) => (
                        <button
                          key={ex.label}
                          type="button"
                          onClick={() => setTopicInput(ex.text)}
                          className="h-7 cursor-pointer rounded-full border border-white/[0.08] px-3 text-[12px] text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-100"
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>

                    {genError && (
                      <div className="rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-2.5 text-[12.5px] text-bad">{genError}</div>
                    )}

                    <JellyButton
                      variant="violet"
                      disabled={generating}
                      onTrigger={handleGeneratePack}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold"
                    >
                      {generating ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>{genStage || '正在抽取知识树…'}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" />
                          <span>生成并开始刷题</span>
                        </>
                      )}
                    </JellyButton>
                  </motion.div>
                ) : (
                  <motion.div
                    key="api"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.16 }}
                    className="flex flex-col gap-4"
                  >
                    <div className="grid grid-cols-4 gap-1.5">
                      {(Object.keys(PROVIDER_PRESETS) as Array<ApiConfig['provider']>).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => handleProviderChange(key)}
                          className={`h-9 cursor-pointer truncate rounded-xl border px-2 text-[12.5px] font-medium transition-colors ${
                            draftApi.provider === key
                              ? 'border-l2/50 bg-l2/10 text-zinc-50'
                              : 'border-white/[0.07] text-zinc-400 hover:border-white/15 hover:text-zinc-200'
                          }`}
                        >
                          {PROVIDER_PRESETS[key].label}
                        </button>
                      ))}
                    </div>

                    <Field label="Base URL">
                      <input
                        type="text"
                        value={draftApi.baseUrl}
                        onChange={(e) => setDraftApi((p) => ({ ...p, baseUrl: e.target.value }))}
                        className={`${inputCls} font-mono text-[12.5px]`}
                      />
                    </Field>
                    <Field label="API Key">
                      <input
                        type="password"
                        value={draftApi.apiKey}
                        onChange={(e) => setDraftApi((p) => ({ ...p, apiKey: e.target.value }))}
                        placeholder="sk-..."
                        className={`${inputCls} font-mono text-[12.5px]`}
                      />
                    </Field>
                    <Field label="模型">
                      <input
                        type="text"
                        value={draftApi.model}
                        onChange={(e) => setDraftApi((p) => ({ ...p, model: e.target.value }))}
                        className={`${inputCls} font-mono text-[12.5px]`}
                      />
                    </Field>

                    <p className="flex items-center gap-1.5 text-[12px] text-zinc-500">
                      <ShieldCheck className="h-3.5 w-3.5 text-ok" />
                      Key 只保存在你的浏览器本地，不经过任何服务器
                    </p>

                    {testResult && (
                      <div
                        className={`rounded-xl border px-3.5 py-2.5 text-[12.5px] ${
                          testResult.ok ? 'border-ok/25 bg-ok/10 text-ok' : 'border-bad/25 bg-bad/10 text-bad'
                        }`}
                      >
                        {testResult.msg}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <JellyButton
                        variant="secondary"
                        disabled={testing}
                        onTrigger={handleTestApi}
                        className="flex h-11 items-center justify-center gap-1.5 rounded-2xl text-[13px] font-semibold"
                      >
                        {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        测试连接
                      </JellyButton>
                      <JellyButton
                        variant="primary"
                        onTrigger={handleSaveApi}
                        className="h-11 rounded-2xl text-[13px] font-semibold"
                      >
                        保存
                      </JellyButton>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex flex-col gap-1.5">
    <span className="text-[12px] font-medium text-zinc-400">{label}</span>
    {children}
  </label>
);
