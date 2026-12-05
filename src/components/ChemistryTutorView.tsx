import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SendHorizontal, BrainCircuit, RotateCcw } from 'lucide-react';
import { answerFromLocalCurriculum } from '../utils/studyProgress';

export type TutorMode = 'explain' | 'problem' | 'exam';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  thinkingLevel?: 'HIGH' | 'LOW';
  isLocalFallback?: boolean;
}

interface ChemistryTutorViewProps {
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
}

const TUTOR_MODES: Array<{ id: TutorMode; label: string }> = [
  { id: 'explain', label: 'نص الكتاب والملزمة' },
  { id: 'problem', label: 'حل المسائل' },
  { id: 'exam', label: 'الجواب الوزاري نصاً' },
];

const QUICK_PROMPTS = [
  'لماذا طاقة تأين النتروجين N₇ أكبر من الأوكسجين O₈؟',
  'احسب النسبة الكتلية لمذاب 20g في 180g ماء.',
  'اشرح تحضير غاز الإثيلين مع المعادلة.',
  'ما هو التميؤ؟',
];

export const ChemistryTutorView: React.FC<ChemistryTutorViewProps> = ({
  initialPrompt,
  onConsumeInitialPrompt,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'أهلاً بك! اسألني عن أي تعريف، تعليل، معادلة، كشف، أو مسألة من كيمياء الثالث المتوسط، وسألتزم لك بالجواب المعتمد نصاً من الكتاب والملزمة كما يُطلب في التصحيح الوزاري.',
    },
  ]);
  const [input, setInput] = useState<string>('');
  const [mode, setMode] = useState<TutorMode>('explain');
  const [thinkingMode, setThinkingMode] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const lastAutoSentRef = useRef<string | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const sendMessage = useCallback(
    async (textToSend: string) => {
      const trimmed = textToSend.trim();
      if (!trimmed || isLoading) return;

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
      };

      const historyPayload = messagesRef.current
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setIsLoading(true);

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            history: historyPayload,
            mode,
            thinkingMode,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.reply) {
          throw new Error('FALLBACK_TO_LOCAL');
        }

        if (controller.signal.aborted) return;

        setMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: 'model',
            text: data.reply,
            thinkingLevel: data.thinkingLevel,
          },
        ]);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (controller.signal.aborted) return;
        // Graceful offline/local curriculum answer — never expose technical developer key errors to students
        const localReply = answerFromLocalCurriculum(trimmed);
        setMessages((prev) => [
          ...prev,
          {
            id: `m-local-${Date.now()}`,
            role: 'model',
            text: localReply,
            isLocalFallback: true,
          },
        ]);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setIsLoading(false);
        }
      }
    },
    [isLoading, mode, thinkingMode]
  );

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && lastAutoSentRef.current !== initialPrompt) {
      lastAutoSentRef.current = initialPrompt;
      onConsumeInitialPrompt?.();
      void sendMessage(initialPrompt);
    }
  }, [initialPrompt, onConsumeInitialPrompt, sendMessage]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
    setMessages([
      {
        id: 'welcome',
        role: 'model',
        text: 'تم بدء محادثة جديدة. اكتب سؤالك في كيمياء الثالث المتوسط أو اختر من الاقتراحات بالأسفل.',
      },
    ]);
  };

  return (
    <div className="rounded-2xl glass-panel overflow-hidden flex flex-col h-[calc(100dvh-10.5rem)] md:h-[calc(100vh-11rem)] min-h-[460px]">
      {/* Tutor Controls Header */}
      <div className="p-4 border-b border-white/50 dark:border-white/10 space-y-3 bg-white/35 dark:bg-slate-900/40 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
              المساعد الذكي للمنهج (الثالث المتوسط)
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              جواب معتمد نصاً من الكتاب والملزمة للتصحيح الوزاري (أونلاين أو من قاعدة المنهج المحلية)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setThinkingMode((prev) => !prev)}
              aria-pressed={thinkingMode}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 ${
                thinkingMode
                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-600/20'
                  : 'glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <BrainCircuit className="w-4 h-4" />
              <span>{thinkingMode ? 'شرح مفصل: مفعّل' : 'شرح مفصل'}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              aria-label="محادثة جديدة"
              className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-xl glass-subtle text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/80 flex items-center justify-center transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-1 p-1.5 glass-subtle rounded-xl overflow-x-auto">
          {TUTOR_MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`min-h-[38px] flex-1 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
                mode === item.id
                  ? 'bg-white/90 dark:bg-slate-900/90 text-sky-700 dark:text-sky-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Conversation Thread */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}
            >
              <div
                className={`max-w-[88%] md:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                    : 'glass-subtle text-slate-900 dark:text-slate-100'
                }`}
              >
                {msg.text}
                {msg.thinkingLevel === 'HIGH' && (
                  <div className="text-[11px] text-sky-700 dark:text-sky-400 mt-2 pt-1.5 border-t border-white/50 dark:border-white/10">
                    تم الحل بوضع الشرح المفصل
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex justify-end">
            <div className="rounded-2xl px-4 py-3 text-xs font-medium glass-subtle text-slate-600 dark:text-slate-300">
              جاري تجهيز الإجابة...
            </div>
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Quick Prompts & Input Form */}
      <div className="p-3 md:p-4 border-t border-white/50 dark:border-white/10 bg-white/35 dark:bg-slate-900/40 backdrop-blur-md space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {QUICK_PROMPTS.map((q, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isLoading}
              onClick={() => void sendMessage(q)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-slate-800/80 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <label htmlFor="tutor-chat-input" className="sr-only">
            اكتب سؤالك الكيميائي هنا
          </label>
          <input
            id="tutor-chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isLoading}
            placeholder="اسأل عن أي تعريف، تعليل، معادلة أو مسألة..."
            className="flex-1 min-w-0 min-h-[46px] px-4 rounded-xl glass-input text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-2 focus:outline-sky-600 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            aria-label="إرسال السؤال"
            className="min-h-[46px] min-w-[46px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm shadow-sky-600/20 transition-all duration-150"
          >
            <SendHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">إرسال</span>
          </button>
        </form>
      </div>
    </div>
  );
};
