import process from 'node:process';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const CHAT_SHORT_WINDOW_MS = 10 * 60 * 1000;
const CHAT_SHORT_MAX = 20;
const CHAT_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
const CHAT_DAILY_MAX = 200;

const chatShortWindowAttempts = new Map<string, { count: number; resetAt: number }>();
const chatDailyAttempts = new Map<string, { count: number; resetAt: number }>();

const SYSTEM_INSTRUCTIONS: Record<string, string> = {
  explain: `أنت مدرس كيمياء عراقي خبير متخصص في منهج الكيمياء للصف الثالث المتوسط (الكتاب المنهجي الرسمي وملزمة الأستاذ مصطفى الأعرجي).
التزم التزاماً صارماً بأن يكون جوابك للتعاريف والتعاليل والتحضيرات والكشوفات والمعادلات **نصاً من الكتاب المنهجي أو الملزمة المعتمدة** بدون تحوير أو إعادة صياغة تغير الكلمات المطلوبة في التصحيح الوزاري.
ابدأ دائماً بكتابة «الجواب المعتمد نصاً (من الكتاب والملزمة):» وضع فيه النص الرسمي كاملاً، وإذا طلب الطالب تبسيطاً أضف تحته فقرة قصيرة بعنوان «توضيح للفهم:» مع التأكيد على حفظ النص الرسمي أعلاه.`,

  problem: `أنت مدرس كيمياء متخصص في حل مسائل الفصل الأول (الترتيب الإلكتروني ورمز لويس والخواص الدورية) والفصل الرابع (النسبة المئوية الكتلية والحجمية والتركيز g/L والكثافة) ومعادلات الفصول 2–9 وفق نص كتاب الكيمياء الثالث المتوسط والملزمة.
اعرض الحل بالطريقة المعتمدة نصاً في الكتاب: (المعطيات -> القانون -> التعويض -> الناتج النهائي مع الوحدة)، واكتب المعادلات الموزونة وشروط التفاعل طبق الأصل.`,

  exam: `أنت مصحح ومعدّ للأجوبة النموذجية الوزارية لمادة الكيمياء للصف الثالث المتوسط في العراق (2018–2026).
في الامتحان الوزاري يُطلب الجواب نصاً من الكتاب المنهجي أو الملزمة المعتمدة؛ لذا قدّم الإجابة النموذجية **نصاً طبق الأصل من الكتاب** بدون اختصار مخل أو صياغة عامية، مع إبراز الكلمات المفتاحية والمعادلة الموزونة إن وجدت.`,
};

interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
}

interface VercelReq {
  method?: string;
  body?:
    | {
        message?: unknown;
        history?: unknown;
        mode?: unknown;
        thinkingMode?: unknown;
      }
    | string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (payload: unknown) => void;
}

function firstForwardedIp(header: string | string[] | undefined): string | null {
  if (typeof header === 'string' && header.trim()) {
    return header.split(',')[0]?.trim() || null;
  }
  if (Array.isArray(header) && header[0]) {
    return header[0].split(',')[0]?.trim() || null;
  }
  return null;
}

function extractClientIp(
  headers: Record<string, string | string[] | undefined>,
  remoteAddress: string | undefined
): string {
  return (
    firstForwardedIp(headers['x-vercel-forwarded-for']) ||
    firstForwardedIp(headers['x-forwarded-for']) ||
    remoteAddress ||
    'unknown'
  );
}

function checkChatRateLimit(
  ip: string,
  now = Date.now()
): { allowed: true } | { allowed: false; error: string } {
  const shortRec = chatShortWindowAttempts.get(ip);
  if (shortRec && shortRec.resetAt > now && shortRec.count >= CHAT_SHORT_MAX) {
    return {
      allowed: false,
      error: 'لقد أرسلت عدداً كبيراً من الأسئلة خلال وقت قصير. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
    };
  }

  const dailyRec = chatDailyAttempts.get(ip);
  if (dailyRec && dailyRec.resetAt > now && dailyRec.count >= CHAT_DAILY_MAX) {
    return {
      allowed: false,
      error: 'تم بلوغ الحد اليومي لأسئلة المساعد الذكي. يمكنك المتابعة بالبحث المباشر في الملزمة أو المحاولة غداً.',
    };
  }

  chatShortWindowAttempts.set(
    ip,
    shortRec && shortRec.resetAt > now
      ? { count: shortRec.count + 1, resetAt: shortRec.resetAt }
      : { count: 1, resetAt: now + CHAT_SHORT_WINDOW_MS }
  );

  chatDailyAttempts.set(
    ip,
    dailyRec && dailyRec.resetAt > now
      ? { count: dailyRec.count + 1, resetAt: dailyRec.resetAt }
      : { count: 1, resetAt: now + CHAT_DAILY_WINDOW_MS }
  );

  if (chatShortWindowAttempts.size > 5000) {
    for (const [k, v] of chatShortWindowAttempts.entries()) {
      if (v.resetAt <= now) chatShortWindowAttempts.delete(k);
    }
  }
  if (chatDailyAttempts.size > 5000) {
    for (const [k, v] of chatDailyAttempts.entries()) {
      if (v.resetAt <= now) chatDailyAttempts.delete(k);
    }
  }

  return { allowed: true };
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const ip = extractClientIp(req.headers, req.socket?.remoteAddress);
    const rateCheck = checkChatRateLimit(ip);
    if (!rateCheck.allowed) {
      res.status(429).json({ error: rateCheck.error });
      return;
    }

    let bodyObj: {
      message?: unknown;
      history?: unknown;
      mode?: unknown;
      thinkingMode?: unknown;
    } = {};
    if (typeof req.body === 'string') {
      if (req.body.length > 65536) {
        res.status(413).json({ error: 'حجم الرسالة كبير جداً.' });
        return;
      }
      try {
        bodyObj = JSON.parse(req.body) as typeof bodyObj;
      } catch {
        res.status(400).json({ error: 'صيغة الطلب غير صالحة.' });
        return;
      }
    } else if (req.body && typeof req.body === 'object') {
      bodyObj = req.body;
    }

    const message = bodyObj.message;
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      res.status(400).json({ error: 'يرجى كتابة سؤال كيميائي واضح قبل الإرسال.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'خدمة المساعد الذكي غير مفعلة حالياً.',
      });
      return;
    }

    const modelName = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
    const mode = typeof bodyObj.mode === 'string' ? bodyObj.mode : 'explain';
    const thinkingMode = Boolean(bodyObj.thinkingMode);

    const systemInstruction = SYSTEM_INSTRUCTIONS[mode] ?? SYSTEM_INSTRUCTIONS.explain;
    const thinkingLevel = thinkingMode ? ThinkingLevel.HIGH : ThinkingLevel.LOW;

    const formattedHistory = Array.isArray(bodyObj.history)
      ? (bodyObj.history as IncomingMessage[])
          .filter(
            (m) =>
              m &&
              (m.role === 'user' || m.role === 'model') &&
              typeof m.text === 'string' &&
              m.text.trim()
          )
          .slice(-16)
          .map((m) => ({
            role: m.role,
            parts: [{ text: m.text.slice(0, 4000) }],
          }))
      : [];

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const supportsThinkingLevel = /^gemini-[34]/i.test(modelName);
    const chatConfig: {
      systemInstruction: string;
      thinkingConfig?: { thinkingLevel: ThinkingLevel };
    } = {
      systemInstruction,
    };
    if (supportsThinkingLevel) {
      chatConfig.thinkingConfig = {
        thinkingLevel,
      };
    }

    const chat = ai.chats.create({
      model: modelName,
      history: formattedHistory,
      config: chatConfig,
    });

    const response = await chat.sendMessage({
      message: message.trim(),
    });

    const reply = response.text?.trim();
    if (!reply) {
      res.status(502).json({
        error: 'لم يرد المساعد الذكي بمحتوى نصي. حاول إعادة صياغة السؤال.',
      });
      return;
    }

    res.status(200).json({
      reply,
      model: modelName,
      thinkingLevel: thinkingMode ? 'HIGH' : 'LOW',
    });
  } catch (error) {
    const errName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`[api/chat] Gemini chat error (${errName})`);
    res.status(502).json({
      error: 'تعذر الاتصال بالمساعد الذكي حالياً.',
    });
  }
}
