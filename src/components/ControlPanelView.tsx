import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Mail,
  Maximize2,
  Megaphone,
  Minimize2,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  createAccessCodeInFirestore,
  deleteAccessCodeFromFirestore,
  deleteAnnouncementFromFirestore,
  formatStudentAuthError,
  publishAnnouncementToFirestore,
  resetAccessCodeInFirestore,
  saveControlLinksToFirestore,
  signInControlAdmin,
  signInWithAppleUser,
  signInWithGoogleUser,
  signOutControlAdmin,
  signOutUser,
  subscribeToAccessCodes,
} from '../firebase';
import {
  CONTROL_SLOTS_COUNT,
  isSafeImageDataUrl,
  sanitizeControlSlots,
  sanitizeHttpUrl,
  type ControlLinkSlot,
} from '../utils/controlLinks';
import {
  ANNOUNCEMENT_MESSAGE_MAX_LENGTH,
  sanitizeAnnouncementMessage,
  type ChannelAnnouncement,
} from '../utils/announcements';
import {
  buildStudentInviteLink,
  canAccessHiddenAdminEntry,
  generateRandomAccessCode,
  normalizeAccessCode,
  type AccessCodeRecord,
} from '../utils/accessCodes';
import type { ColorThemeId } from '../utils/progressStorage';
import { triggerLightHaptic } from '../utils/haptics';

interface ControlPanelViewProps {
  links: ControlLinkSlot[];
  announcements?: ChannelAnnouncement[];
  authToken: string | null;
  firebaseUser: User | null;
  isLimitedAccess?: boolean;
  onRequestUnlock?: (featureTitle: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  colorTheme: ColorThemeId;
  onSelectColorTheme: (theme: ColorThemeId) => void;
  isFullscreenMode: boolean;
  onToggleFullscreen: () => void;
  onAuthenticated: (token: string) => void;
  onLogout: () => void;
  onLinksUpdated: (links: ControlLinkSlot[]) => void;
}

const THEME_OPTIONS: Array<{
  id: ColorThemeId;
  name: string;
  description: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'sky',
    name: 'السماوي',
    description: 'الوضع الافتراضي الهادئ',
    swatches: ['#0284c7', '#38bdf8', '#e0f2fe'],
  },
  {
    id: 'pink',
    name: 'الثيم الوردي',
    description: 'مظهر وردي أنيق ومريح',
    swatches: ['#db2777', '#f472b6', '#fce7f3'],
  },
  {
    id: 'emerald',
    name: 'الزمردي',
    description: 'مظهر أخضر متوازن',
    swatches: ['#047857', '#10b981', '#d1fae5'],
  },
  {
    id: 'liquid',
    name: 'آيفون ثلاثي الأبعاد',
    description: 'زجاج شفاف متدرج وخلفية متحركة',
    swatches: ['#60a5fa', '#a855f7', '#f9a8d4'],
  },
];

async function compressIconToDataUrl(file: File): Promise<string> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('يرجى اختيار صورة بصيغة PNG أو JPG أو WebP أو GIF.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة ملف الصورة.'));
      }
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('ملف الصورة تالف أو غير مدعوم.'));
    image.src = rawDataUrl;
  });

  const targetSize = 128;
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر معالجة الصورة.');
  }

  const scale = Math.max(targetSize / img.naturalWidth, targetSize / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const offsetX = (targetSize - drawW) / 2;
  const offsetY = (targetSize - drawH) / 2;

  ctx.clearRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  const pngDataUrl = canvas.toDataURL('image/png');
  if (!isSafeImageDataUrl(pngDataUrl)) {
    throw new Error('حجم الأيقونة بعد المعالجة كبير جداً. يرجى اختيار صورة أصغر.');
  }
  return pngDataUrl;
}

function formatFirebaseErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/unauthorized-domain')) {
    return `يرجى إضافة نطاق الموقع الحالي (${window.location.hostname}) إلى Authorized domains في إعدادات Authentication داخل Firebase Console.`;
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'المتصفح منع نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مجدداً.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'تم إغلاق نافذة تسجيل دخول المشرف قبل إكمالها.';
  }
  if (msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED')) {
    return 'هذا الحساب غير مخوّل بالتعديل. يرجى تسجيل الدخول بحساب المشرف المعتمد.';
  }
  return 'تعذر حفظ التغييرات في السحابة. تحقق من الاتصال وحاول مرة أخرى.';
}

function getProviderArabicLabel(user: User): string {
  const providerId = user.providerData?.[0]?.providerId ?? '';
  if (providerId.includes('apple')) return 'حساب Apple (iPhone)';
  if (providerId.includes('google')) return 'حساب Google';
  return 'حساب مسجل';
}

export const ControlPanelView: React.FC<ControlPanelViewProps> = ({
  links,
  announcements = [],
  authToken,
  firebaseUser,
  isLimitedAccess = false,
  onRequestUnlock,
  isDark,
  onToggleTheme,
  colorTheme,
  onSelectColorTheme,
  isFullscreenMode,
  onToggleFullscreen,
  onAuthenticated,
  onLogout,
  onLinksUpdated,
}) => {
  // Hidden Admin Login Reveal (3 taps on "من نحن", allowed only when signed in with verified admin email)
  const canRevealAdminLogin = canAccessHiddenAdminEntry(firebaseUser);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const aboutTapCountRef = useRef<number>(0);
  const aboutLastTapTimeRef = useRef<number>(0);

  // Student Multi-Provider Sign-In
  const [signingInProvider, setSigningInProvider] = useState<'google' | 'apple' | null>(null);
  const [isSigningOutUser, setIsSigningOutUser] = useState(false);
  const [studentAuthError, setStudentAuthError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Admin Login + Cloud State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isGoogleAdminVerified, setIsGoogleAdminVerified] = useState(false);
  const adminCloudAttemptedRef = useRef<boolean>(false);

  const [draftLinks, setDraftLinks] = useState<ControlLinkSlot[]>(() =>
    sanitizeControlSlots(links)
  );
  const [isAuthorizingCloud, setIsAuthorizingCloud] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [announcementText, setAnnouncementText] = useState('');
  const [isSendingAnnouncement, setIsSendingAnnouncement] = useState(false);
  const [announcementSuccess, setAnnouncementSuccess] = useState<string | null>(null);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [deletingAnnouncementId, setDeletingAnnouncementId] = useState<string | null>(null);

  // Student Access Codes & Device Lock Management State
  const [accessCodes, setAccessCodes] = useState<AccessCodeRecord[]>([]);
  const [accessCodesLoading, setAccessCodesLoading] = useState(false);
  const [newCodeInput, setNewCodeInput] = useState('');
  const [isSavingCode, setIsSavingCode] = useState(false);
  const [codeActionMessage, setCodeActionMessage] = useState<string | null>(null);
  const [codeActionError, setCodeActionError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyCodeId, setBusyCodeId] = useState<string | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setDraftLinks(sanitizeControlSlots(links));
  }, [links]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [firebaseUser?.uid, firebaseUser?.photoURL]);

  useEffect(() => {
    if (!authToken || !firebaseUser || !isGoogleAdminVerified) {
      setAccessCodes([]);
      setAccessCodesLoading(false);
      return;
    }
    setAccessCodesLoading(true);
    const unsub = subscribeToAccessCodes(
      (items) => {
        setAccessCodes(items);
        setAccessCodesLoading(false);
      },
      (err) => {
        setAccessCodesLoading(false);
        setCodeActionError(formatFirebaseErrorMessage(err));
      }
    );
    return () => unsub();
  }, [authToken, firebaseUser, isGoogleAdminVerified]);

  // Verify admin cloud privileges ONLY when Admin Panel is unlocked (authToken present)
  useEffect(() => {
    let cancelled = false;
    if (!authToken || !firebaseUser || !firebaseUser.email || !firebaseUser.emailVerified) {
      setIsGoogleAdminVerified(false);
      return;
    }
    const verifyCloudAdmin = async () => {
      try {
        const res = await fetch('/api/control/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            action: 'verify-admin-email',
            email: firebaseUser.email,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          authorized?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (res.ok && data.authorized) {
          setIsGoogleAdminVerified(true);
          adminCloudAttemptedRef.current = false;
        } else {
          setIsGoogleAdminVerified(false);
          if (adminCloudAttemptedRef.current) {
            adminCloudAttemptedRef.current = false;
            setSaveError(
              data.error || 'هذا الحساب غير مخوّل للدخول إلى قسم التحكم. تم تسجيل الخروج تلقائياً.'
            );
            if (res.status === 401 || res.status === 403) {
              await signOutControlAdmin();
            }
          }
        }
      } catch {
        if (!cancelled) {
          setIsGoogleAdminVerified(false);
        }
      }
    };
    void verifyCloudAdmin();
    return () => {
      cancelled = true;
    };
  }, [authToken, firebaseUser]);

  useEffect(() => {
    if (!canRevealAdminLogin) {
      setShowAdminLogin(false);
      aboutTapCountRef.current = 0;
    }
  }, [canRevealAdminLogin]);

  const handleAboutHeadingTap = () => {
    if (!canRevealAdminLogin) {
      aboutTapCountRef.current = 0;
      return;
    }
    const now = Date.now();
    if (now - aboutLastTapTimeRef.current > 2500) {
      aboutTapCountRef.current = 0;
    }
    aboutLastTapTimeRef.current = now;
    aboutTapCountRef.current += 1;

    if (aboutTapCountRef.current >= 3) {
      aboutTapCountRef.current = 0;
      triggerLightHaptic();
      setShowAdminLogin(true);
    }
  };

  const handleStudentSignIn = async (provider: 'google' | 'apple') => {
    setStudentAuthError(null);
    setSigningInProvider(provider);
    triggerLightHaptic();
    try {
      if (provider === 'google') {
        await signInWithGoogleUser();
      } else {
        await signInWithAppleUser();
      }
      triggerLightHaptic();
    } catch (err) {
      setStudentAuthError(formatStudentAuthError(err));
    } finally {
      setSigningInProvider(null);
    }
  };

  const handleStudentSignOut = async () => {
    setStudentAuthError(null);
    setIsSigningOutUser(true);
    triggerLightHaptic();
    try {
      await signOutUser();
    } catch (err) {
      setStudentAuthError(formatStudentAuthError(err));
    } finally {
      setIsSigningOutUser(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setLoginError('يرجى إدخال البريد الإلكتروني وكلمة المرور معاً.');
      return;
    }
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      const res = await fetch('/api/control/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => null)) as { token?: string; error?: string } | null;
      if (!res.ok || !data?.token) {
        if (data?.error) {
          setLoginError(data.error);
        } else if (res.status >= 500 || !data) {
          setLoginError(`تعذر الاتصال بخدمة التحقق على الخادم (رمز ${res.status}). يرجى المحاولة لاحقاً.`);
        } else {
          setLoginError('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
        }
        return;
      }
      setPassword('');
      triggerLightHaptic();
      onAuthenticated(data.token);
    } catch {
      setLoginError('تعذر الاتصال بالخادم للتحقق من بيانات المشرف.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminLock = () => {
    triggerLightHaptic();
    setShowAdminLogin(false);
    aboutTapCountRef.current = 0;
    onLogout();
  };

  const handleCloudSignIn = async () => {
    setSaveError(null);
    setSaveMessage(null);
    setIsAuthorizingCloud(true);
    adminCloudAttemptedRef.current = true;
    try {
      await signInControlAdmin();
    } catch (err) {
      adminCloudAttemptedRef.current = false;
      setSaveError(formatFirebaseErrorMessage(err));
    } finally {
      setIsAuthorizingCloud(false);
    }
  };

  const handleUrlChange = (idx: number, nextUrl: string) => {
    setSaveMessage(null);
    setSaveError(null);
    setDraftLinks((prev) =>
      prev.map((slot, i) => (i === idx ? { ...slot, url: nextUrl } : slot))
    );
  };

  const handleIconFileSelected = async (idx: number, file: File | null) => {
    if (!file) return;
    setSaveMessage(null);
    setSaveError(null);

    try {
      const iconDataUrl = await compressIconToDataUrl(file);
      setDraftLinks((prev) =>
        prev.map((slot, i) => (i === idx ? { ...slot, iconDataUrl } : slot))
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    }
  };

  const handleClearSlot = (idx: number) => {
    setSaveMessage(null);
    setSaveError(null);
    setDraftLinks((prev) =>
      prev.map((slot, i) => (i === idx ? { ...slot, url: '', iconDataUrl: '' } : slot))
    );
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setSaveMessage(null);
    setSaveError(null);

    const validated: ControlLinkSlot[] = [];
    for (let i = 0; i < CONTROL_SLOTS_COUNT; i++) {
      const slot = draftLinks[i] ?? { id: i + 1, url: '', iconDataUrl: '' };
      const cleanUrl = sanitizeHttpUrl(slot.url);
      if (cleanUrl === null) {
        setSaveError(
          `الرابط في الخانة ${i + 1} غير صالح. يرجى كتابة رابط صحيح يبدأ بـ https:// أو تركه فارغاً.`
        );
        return;
      }
      if (!isSafeImageDataUrl(slot.iconDataUrl)) {
        setSaveError(`صورة الأيقونة في الخانة ${i + 1} غير صالحة.`);
        return;
      }
      validated.push({
        id: i + 1,
        url: cleanUrl,
        iconDataUrl: slot.iconDataUrl,
      });
    }

    setIsSaving(true);
    try {
      let activeUser = firebaseUser;
      if (!activeUser) {
        adminCloudAttemptedRef.current = true;
        activeUser = await signInControlAdmin();
      }
      const saved = await saveControlLinksToFirestore(validated, activeUser);
      setDraftLinks(saved);
      onLinksUpdated(saved);
      triggerLightHaptic();
      setSaveMessage('تم الحفظ في قاعدة البيانات السحابية وستظهر الأيقونات الآن لجميع الطلاب فوراً.');
    } catch (err) {
      setSaveError(formatFirebaseErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setAnnouncementSuccess(null);
    setAnnouncementError(null);

    const clean = sanitizeAnnouncementMessage(announcementText);
    if (!clean) {
      setAnnouncementError('يرجى كتابة نص الإشعار أولاً قبل الضغط على إرسال.');
      return;
    }

    setIsSendingAnnouncement(true);
    try {
      let activeUser = firebaseUser;
      if (!activeUser) {
        adminCloudAttemptedRef.current = true;
        activeUser = await signInControlAdmin();
      }
      await publishAnnouncementToFirestore(clean, activeUser);
      setAnnouncementText('');
      triggerLightHaptic();
      setAnnouncementSuccess(
        'تم إرسال الإشعار بنجاح، وسيظهر إشعار جديد في قسم الملزمة لجميع من يمتلك الرابط.'
      );
    } catch (err) {
      setAnnouncementError(formatFirebaseErrorMessage(err));
    } finally {
      setIsSendingAnnouncement(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!authToken) return;
    setAnnouncementSuccess(null);
    setAnnouncementError(null);
    setDeletingAnnouncementId(id);
    try {
      await deleteAnnouncementFromFirestore(id);
    } catch (err) {
      setAnnouncementError(formatFirebaseErrorMessage(err));
    } finally {
      setDeletingAnnouncementId(null);
    }
  };

  const handleGenerateRandomCode = () => {
    triggerLightHaptic();
    setCodeActionError(null);
    setCodeActionMessage(null);
    setNewCodeInput(generateRandomAccessCode());
  };

  const handleCreateAccessCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !firebaseUser) return;
    setCodeActionError(null);
    setCodeActionMessage(null);

    const candidate = newCodeInput.trim() ? newCodeInput.trim() : generateRandomAccessCode();
    setIsSavingCode(true);
    try {
      const created = await createAccessCodeInFirestore(candidate);
      setNewCodeInput('');
      triggerLightHaptic();
      setCodeActionMessage(`تم توليد وحفظ الكود ${created.code} بنجاح وهو جاهز للنسخ والإرسال.`);
    } catch (err) {
      setCodeActionError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : formatFirebaseErrorMessage(err)
      );
    } finally {
      setIsSavingCode(false);
    }
  };

  const handleCopyInviteLink = async (code: string) => {
    const link = buildStudentInviteLink(code);
    triggerLightHaptic();
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const area = document.createElement('textarea');
        area.value = link;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.focus();
        area.select();
        copied = document.execCommand('copy');
        document.body.removeChild(area);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedCode(code);
      if (copyTimeoutRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        copyTimeoutRef.current = null;
        setCopiedCode((prev) => (prev === code ? null : prev));
      }, 2000);
    } else {
      setCodeActionError(`تعذر النسخ التلقائي. يمكنك نسخ الرابط يدوياً: ${link}`);
    }
  };

  const handleResetAccessCode = async (item: AccessCodeRecord) => {
    if (!authToken || !firebaseUser) return;
    setCodeActionError(null);
    setCodeActionMessage(null);
    setBusyCodeId(item.code);
    triggerLightHaptic();
    try {
      await resetAccessCodeInFirestore(item.code, item.uid);
      setCodeActionMessage(`تمت إعادة تعيين الكود ${item.code} ويمكن استخدامه الآن على جهاز جديد.`);
    } catch (err) {
      setCodeActionError(formatFirebaseErrorMessage(err));
    } finally {
      setBusyCodeId(null);
    }
  };

  const handleDeleteAccessCode = async (item: AccessCodeRecord) => {
    if (!authToken || !firebaseUser) return;
    setCodeActionError(null);
    setCodeActionMessage(null);
    setBusyCodeId(item.code);
    triggerLightHaptic();
    try {
      await deleteAccessCodeFromFirestore(item.code, item.uid);
      setCodeActionMessage(`تم حذف الكود ${item.code} نهائياً.`);
    } catch (err) {
      setCodeActionError(formatFirebaseErrorMessage(err));
    } finally {
      setBusyCodeId(null);
    }
  };

  const studentAuthSection = (
    <section
      aria-label="حساب المستخدم"
      data-testid="control-student-auth"
      className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl theme-badge-soft flex items-center justify-center shrink-0">
          <UserCheck className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            حساب المستخدم
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {firebaseUser
              ? 'تم تسجيل دخولك بنجاح في المنصة'
              : 'سجّل الدخول بحساب Google أو Apple (iPhone)'}
          </p>
        </div>
      </div>

      {firebaseUser ? (
        <div className="space-y-3">
          <div className="rounded-xl glass-subtle p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {firebaseUser.photoURL && !avatarFailed ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={firebaseUser.displayName ?? 'صورة المستخدم'}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-11 h-11 rounded-full object-cover border border-white/70 dark:border-white/15 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full theme-badge-soft font-display font-bold text-base flex items-center justify-center shrink-0">
                  {(firebaseUser.displayName || firebaseUser.email || 'م').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {firebaseUser.displayName || firebaseUser.email || 'مستخدم مسجّل'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  {getProviderArabicLabel(firebaseUser)}
                  {firebaseUser.email ? ` · ${firebaseUser.email}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isSigningOutUser}
              data-testid="student-signout-btn"
              onClick={() => void handleStudentSignOut()}
              className="min-h-[44px] px-4 py-2 rounded-xl glass-icon-btn text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 shrink-0 disabled:opacity-60"
            >
              <LogOut className="w-4 h-4" />
              <span>{isSigningOutUser ? 'جارٍ الخروج...' : 'تسجيل الخروج'}</span>
            </button>
          </div>

          {isLimitedAccess && (
            <div className="rounded-xl bg-amber-500/10 dark:bg-amber-500/12 border border-amber-500/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
                <Lock className="w-4 h-4 shrink-0" />
                <span>أنت تتصفح بوضع «تخطي الكود» (الملزمة فقط).</span>
              </div>
              <button
                type="button"
                data-testid="control-activate-code-btn"
                onClick={() => {
                  triggerLightHaptic();
                  onRequestUnlock?.('تفعيل الدخول الكامل');
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl theme-btn-primary text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>إدخال كود التفعيل</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* Google Sign-In */}
          <button
            type="button"
            disabled={signingInProvider !== null}
            data-testid="student-google-signin"
            onClick={() => void handleStudentSignIn('google')}
            className="min-h-[48px] px-3.5 py-2.5 rounded-xl glass-icon-btn text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.41-.18-2.02H12z"
              />
              <path
                fill="#34A853"
                d="M12 22c2.7 0 4.96-.9 6.61-2.43l-3.3-2.56c-.9.6-2.06.96-3.31.96-2.54 0-4.7-1.72-5.47-4.03H3.12v2.64C4.76 19.83 8.12 22 12 22z"
              />
              <path
                fill="#FBBC05"
                d="M6.53 13.94A5.98 5.98 0 0 1 6.22 12c0-.67.11-1.32.31-1.94V7.42H3.12A9.97 9.97 0 0 0 2 12c0 1.61.39 3.14 1.12 4.58l3.41-2.64z"
              />
              <path
                fill="#4285F4"
                d="M12 6.03c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 3.02 14.7 2 12 2 8.12 2 4.76 4.17 3.12 7.42l3.41 2.64c.77-2.31 2.93-4.03 5.47-4.03z"
              />
            </svg>
            <span>{signingInProvider === 'google' ? 'جارٍ الدخول...' : 'حساب Google'}</span>
          </button>

          {/* Apple (iPhone) Sign-In */}
          <button
            type="button"
            disabled={signingInProvider !== null}
            data-testid="student-apple-signin"
            onClick={() => void handleStudentSignIn('apple')}
            className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
            </svg>
            <span>{signingInProvider === 'apple' ? 'جارٍ الدخول...' : 'حساب Apple'}</span>
          </button>
        </div>
      )}

      {studentAuthError && (
        <div
          role="alert"
          className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-3.5 py-2.5 text-xs font-semibold text-red-800 dark:text-red-200"
        >
          {studentAuthError}
        </div>
      )}
    </section>
  );

  const displaySettingsSection = (
    <section
      aria-label="إعدادات العرض والمظهر"
      data-testid="control-display-settings"
      className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl theme-badge-soft flex items-center justify-center shrink-0">
          <Palette className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            إعدادات العرض والمظهر
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            التحكم بوضع ملء الشاشة والوضع الليلي وثيمات الألوان
          </p>
        </div>
      </div>

      {/* Quick Action Toggles: Fullscreen Reading + Night Mode */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          data-testid="control-fullscreen-toggle"
          onClick={() => {
            triggerLightHaptic();
            onToggleFullscreen();
          }}
          className={`min-h-[54px] px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-right transition-all duration-150 active:scale-[0.98] ${
            isFullscreenMode
              ? 'theme-btn-primary shadow-sm'
              : 'glass-subtle hover:bg-white/75 dark:hover:bg-slate-800/75 text-slate-900 dark:text-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {isFullscreenMode ? (
              <Minimize2 className="w-5 h-5 shrink-0" />
            ) : (
              <Maximize2 className="w-5 h-5 shrink-0 theme-text-accent" />
            )}
            <div>
              <span className="block text-xs sm:text-sm font-bold">ملء الشاشة</span>
              <span
                className={`block text-[11px] ${
                  isFullscreenMode ? 'text-white/85' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {isFullscreenMode
                  ? 'مفعّل — اضغط لإرجاع الأزرار'
                  : 'إخفاء كل الأزرار وعرض الملزمة فقط'}
              </span>
            </div>
          </div>
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg ${
              isFullscreenMode ? 'bg-white/20 text-white' : 'theme-badge-soft'
            }`}
          >
            {isFullscreenMode ? 'إيقاف' : 'تفعيل'}
          </span>
        </button>

        <button
          type="button"
          data-testid="control-night-mode-toggle"
          aria-pressed={isDark}
          onClick={() => {
            triggerLightHaptic();
            onToggleTheme();
          }}
          className="min-h-[54px] px-4 py-3 rounded-xl glass-subtle hover:bg-white/75 dark:hover:bg-slate-800/75 text-slate-900 dark:text-slate-100 flex items-center justify-between gap-3 text-right transition-all duration-150 active:scale-[0.98]"
        >
          <div className="flex items-center gap-2.5">
            {isDark ? (
              <Sun className="w-5 h-5 text-amber-500 shrink-0" />
            ) : (
              <Moon className="w-5 h-5 theme-text-accent shrink-0" />
            )}
            <div>
              <span className="block text-xs sm:text-sm font-bold">الوضع الليلي</span>
              <span className="block text-[11px] text-slate-600 dark:text-slate-400">
                {isDark ? 'الوضع الليلي مفعّل حالياً' : 'الوضع النهاري مفعّل حالياً'}
              </span>
            </div>
          </div>
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg ${
              isDark
                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-400/35'
                : 'theme-badge-soft'
            }`}
          >
            {isDark ? 'نهاري' : 'ليلي'}
          </span>
        </button>
      </div>

      {/* 4 Color Themes Picker */}
      <div className="space-y-2.5" data-testid="control-theme-picker">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
            ثيمات الألوان (4 ثيمات)
          </span>
          {isLimitedAccess && (
            <span
              data-testid="control-themes-locked-badge"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/35 text-[11px] font-bold"
            >
              <Lock className="w-3 h-3" />
              <span>مقفل</span>
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {THEME_OPTIONS.map((option) => {
            const isSelected = colorTheme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                data-testid={`theme-option-${option.id}`}
                aria-pressed={!isLimitedAccess && isSelected}
                onClick={() => {
                  triggerLightHaptic();
                  if (isLimitedAccess) {
                    onRequestUnlock?.('تغيير الثيمات مقفل');
                    return;
                  }
                  onSelectColorTheme(option.id);
                }}
                className={`min-h-[58px] p-3 rounded-xl text-right flex items-center justify-between gap-2.5 transition-all duration-150 active:scale-[0.98] ${
                  isLimitedAccess
                    ? 'glass-subtle opacity-80 hover:opacity-100 hover:bg-white/75 dark:hover:bg-slate-800/75'
                    : isSelected
                      ? 'theme-nav-active shadow-xs'
                      : 'glass-subtle hover:bg-white/75 dark:hover:bg-slate-800/75'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex items-center -space-x-1.5 rtl:space-x-reverse shrink-0">
                    {option.swatches.map((hex, idx) => (
                      <span
                        key={idx}
                        style={{ backgroundColor: hex }}
                        className="w-4 h-4 rounded-full border border-white dark:border-slate-900 shadow-2xs"
                      />
                    ))}
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {option.name}
                    </span>
                    <span className="block text-[10.5px] text-slate-600 dark:text-slate-400 truncate">
                      {isLimitedAccess ? 'مقفل — أدخل الكود' : option.description}
                    </span>
                  </div>
                </div>
                {isLimitedAccess ? (
                  <span className="w-6 h-6 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                  </span>
                ) : (
                  isSelected && (
                    <span className="w-6 h-6 rounded-full theme-btn-primary flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );

  const aboutSection = (
    <section
      aria-label="من نحن"
      data-testid="control-about-us"
      className="glass-panel rounded-2xl p-5 sm:p-6 space-y-3"
    >
      <h2
        role={canRevealAdminLogin ? 'button' : undefined}
        tabIndex={canRevealAdminLogin ? 0 : undefined}
        data-testid="control-about-heading"
        onClick={canRevealAdminLogin ? handleAboutHeadingTap : undefined}
        onKeyDown={
          canRevealAdminLogin
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleAboutHeadingTap();
                }
              }
            : undefined
        }
        className="inline-block font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 select-none cursor-default focus:outline-none"
      >
        من نحن
      </h2>
      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        منصة تعليمية ذكية من إعداد وتصميم الأستاذ مصطفى الأعرجي، صُممت خصيصاً لدعم طلاب الصف الثالث المتوسط في مادة الكيمياء وتسهيل مراجعتهم للامتحانات الشهرية والوزارية.
      </p>
      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        لطلب تصميم تطبيقات تعليمية مشابهة: تواصل معنا عبر الحسابات المدرجة في قسم الملزمة.
      </p>
      <p className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
        حقوق النشر: جميع الحقوق محفوظة © 2027.
      </p>
    </section>
  );

  if (!authToken) {
    return (
      <div className="max-w-2xl mx-auto py-4 sm:py-8 space-y-5">
        {studentAuthSection}
        {displaySettingsSection}

        {canRevealAdminLogin && showAdminLogin && (
          <div
            data-testid="control-admin-login-box"
            className="glass-panel rounded-2xl p-6 sm:p-7 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl theme-badge-soft flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    دخول المشرف
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    أدخل البريد الإلكتروني وكلمة المرور للمتابعة
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="إخفاء نافذة دخول المشرف"
                onClick={() => setShowAdminLogin(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl glass-icon-btn text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="control-email-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  البريد الإلكتروني للمشرف
                </label>
                <div className="relative">
                  <input
                    id="control-email-input"
                    data-testid="control-email-input"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setLoginError(null);
                    }}
                    placeholder="name@example.com"
                    className="w-full min-h-[46px] px-3.5 pl-11 rounded-xl glass-subtle border text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus)]"
                  />
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="control-password-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    id="control-password-input"
                    data-testid="control-password-input"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setLoginError(null);
                    }}
                    placeholder="أدخل كلمة المرور"
                    className="w-full min-h-[46px] px-3.5 pl-12 rounded-xl glass-subtle border text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-1 top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 flex items-center justify-center"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {loginError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-3.5 py-2.5 text-xs font-semibold text-red-800 dark:text-red-200"
                >
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoggingIn}
                data-testid="control-login-submit"
                className="w-full min-h-[46px] rounded-xl theme-btn-primary disabled:opacity-60 text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                <span>{isLoggingIn ? 'جارٍ التحقق...' : 'دخول إلى التحكم'}</span>
              </button>
            </form>
          </div>
        )}

        {aboutSection}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {studentAuthSection}
      {displaySettingsSection}

      <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            إعدادات قسم التحكم (المشرف)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            أضف حتى 4 روابط مع أيقونة مخصصة لتُحفظ سحابياً وتظهر أعلى الملزمة لكل من يفتح الرابط
          </p>
        </div>
        <button
          type="button"
          onClick={handleAdminLock}
          data-testid="control-lock-btn"
          className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          <span>قفل التحكم</span>
        </button>
      </div>

      {/* Firebase Cloud Admin Auth Status */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              firebaseUser && isGoogleAdminVerified
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30'
            }`}
          >
            {firebaseUser && isGoogleAdminVerified ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Cloud className="w-5 h-5" />
            )}
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              {firebaseUser && isGoogleAdminVerified
                ? `متصل بالحفظ السحابي (${firebaseUser.email ?? 'حساب المشرف'})`
                : 'إكمال المصادقة بحساب المشرف المعتمد'}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
              {firebaseUser && isGoogleAdminVerified
                ? 'أي تعديل أو إشعار تنشره هنا سينعكس فوراً عند جميع الطلاب.'
                : 'يلزم توثيق حساب Google المعتمد للمشرف لفتح أدوات التعديل وإرسال الإشعارات.'}
            </p>
          </div>
        </div>

        {firebaseUser && isGoogleAdminVerified ? (
          <button
            type="button"
            onClick={() => void signOutControlAdmin()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            تبديل الحساب
          </button>
        ) : (
          <button
            type="button"
            disabled={isAuthorizingCloud}
            data-testid="control-google-signin-btn"
            onClick={() => void handleCloudSignIn()}
            className="min-h-[44px] px-4 py-2 rounded-xl theme-btn-primary disabled:opacity-60 text-xs font-bold flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{isAuthorizingCloud ? 'جارٍ التوثيق...' : 'توثيق بحساب Google'}</span>
          </button>
        )}
      </div>

      {!firebaseUser || !isGoogleAdminVerified ? (
        <div className="space-y-4">
          {saveError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-4 py-3 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200"
            >
              {saveError}
            </div>
          )}
          {aboutSection}
        </div>
      ) : (
        <>
          <form onSubmit={handleSaveAll} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {draftLinks.map((slot, idx) => {
                const hasContent = Boolean(slot.url.trim() || slot.iconDataUrl);
                return (
                  <div
                    key={slot.id}
                    data-testid={`control-slot-${slot.id}`}
                    className="glass-card rounded-2xl p-4 sm:p-5 space-y-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                        المربع {slot.id}
                      </span>
                      {hasContent && (
                        <button
                          type="button"
                          onClick={() => handleClearSlot(idx)}
                          className="min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>مسح</span>
                        </button>
                      )}
                    </div>

                    {/* Preview + Image Upload */}
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-12 rounded-xl glass-subtle border border-white/70 dark:border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                        {slot.iconDataUrl ? (
                          <img
                            src={slot.iconDataUrl}
                            alt={`معاينة أيقونة ${slot.id}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Link2 className="w-5 h-5 text-slate-400" />
                        )}
                      </div>

                      <label className="flex-1 min-h-[44px] px-3 py-2 rounded-xl glass-icon-btn text-xs font-bold theme-text-accent cursor-pointer flex items-center justify-center gap-2 transition-transform active:scale-[0.98]">
                        <ImagePlus className="w-4 h-4 shrink-0" />
                        <span>{slot.iconDataUrl ? 'تغيير صورة الأيقونة' : 'رفع صورة الأيقونة'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          data-testid={`control-slot-file-${slot.id}`}
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            void handleIconFileSelected(idx, file);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {/* URL Input */}
                    <div className="space-y-1">
                      <label
                        htmlFor={`control-url-${slot.id}`}
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        الرابط (URL)
                      </label>
                      <input
                        id={`control-url-${slot.id}`}
                        data-testid={`control-slot-url-${slot.id}`}
                        type="text"
                        dir="ltr"
                        value={slot.url}
                        onChange={(e) => handleUrlChange(idx, e.target.value)}
                        placeholder="https://t.me/..."
                        className="w-full min-h-[44px] px-3 rounded-xl glass-subtle border text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus)]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {saveError && (
              <div
                role="alert"
                className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-4 py-3 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200"
              >
                {saveError}
              </div>
            )}

            {saveMessage && (
              <div
                role="status"
                className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{saveMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSaving}
              data-testid="control-save-btn"
              className="w-full sm:w-auto min-h-[46px] px-7 rounded-xl theme-btn-primary disabled:opacity-60 text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'جارٍ الحفظ والنشر...' : 'حفظ ونشر للجميع'}</span>
            </button>
          </form>

          {/* Broadcast Notifications Composer Section */}
          <section
            aria-label="إرسال إشعارات قناة الملزمة"
            className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl theme-badge-soft flex items-center justify-center shrink-0">
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  إرسال إشعارات للطلاب
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  اكتب الإشعار واضغط إرسال ليظهر عدّاد الإشعارات بجانب شعار الدردشة في قسم الملزمة لجميع الطلاب
                </p>
              </div>
            </div>

            <form onSubmit={handleSendAnnouncement} className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="control-announcement-input"
                    className="text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    نص الإشعار
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {announcementText.length} / {ANNOUNCEMENT_MESSAGE_MAX_LENGTH}
                  </span>
                </div>
                <textarea
                  id="control-announcement-input"
                  data-testid="control-announcement-input"
                  rows={4}
                  maxLength={ANNOUNCEMENT_MESSAGE_MAX_LENGTH}
                  value={announcementText}
                  onChange={(e) => {
                    setAnnouncementText(e.target.value);
                    setAnnouncementError(null);
                    setAnnouncementSuccess(null);
                  }}
                  placeholder="اكتب التبليغ أو الإشعار هنا (مثال: تم إضافة ملخص الفصل الرابع أو موعد الامتحان غداً)..."
                  className="w-full p-3.5 rounded-xl glass-subtle border text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus)] resize-y"
                />
              </div>

              {announcementError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-4 py-2.5 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200"
                >
                  {announcementError}
                </div>
              )}

              {announcementSuccess && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{announcementSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSendingAnnouncement}
                data-testid="control-announcement-send"
                className="w-full sm:w-auto min-h-[46px] px-7 rounded-xl theme-btn-primary disabled:opacity-60 text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>{isSendingAnnouncement ? 'جارٍ الإرسال...' : 'إرسال الإشعار'}</span>
              </button>
            </form>

            {announcements.length > 0 && (
              <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2.5">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  الإشعارات المرسلة ({announcements.length})
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {[...announcements].reverse().map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl glass-subtle p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">
                          {item.message}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.createdAtMs
                            ? new Intl.DateTimeFormat('ar-IQ', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              }).format(new Date(item.createdAtMs))
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={deletingAnnouncementId === item.id}
                        onClick={() => void handleDeleteAnnouncement(item.id)}
                        aria-label="حذف الإشعار"
                        className="min-h-[44px] min-w-[44px] rounded-xl text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-50 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Student Access Codes & Single-Device Binding Manager */}
          <section
            aria-label="توليد وإدارة أكواد روابط الطلاب"
            data-testid="control-access-codes-section"
            className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl theme-badge-soft flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  توليد وإدارة أكواد روابط الطلاب
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  ولّد كود تفعيل لكل طالب يربط الرابط بحساب Google واحد وجهاز واحد فقط لمنع مشاركة الملزمة.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateAccessCode} className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="control-new-code-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  رمز الكود
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="control-new-code-input"
                    data-testid="control-new-code-input"
                    type="text"
                    dir="ltr"
                    maxLength={64}
                    value={newCodeInput}
                    onChange={(e) => {
                      setNewCodeInput(normalizeAccessCode(e.target.value));
                      setCodeActionError(null);
                      setCodeActionMessage(null);
                    }}
                    placeholder="CHEM3-XXXXXX"
                    className="flex-1 min-h-[46px] px-3.5 rounded-xl glass-subtle border font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus)]"
                  />
                  <button
                    type="button"
                    data-testid="control-generate-random-code-btn"
                    onClick={handleGenerateRandomCode}
                    className="min-h-[46px] px-4 rounded-xl glass-icon-btn text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 shrink-0 transition-transform active:scale-[0.98]"
                  >
                    <Sparkles className="w-4 h-4 theme-text-accent" />
                    <span>توليد رمز عشوائي</span>
                  </button>
                </div>
              </div>

              {codeActionError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-4 py-2.5 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200"
                >
                  {codeActionError}
                </div>
              )}

              {codeActionMessage && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{codeActionMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSavingCode}
                data-testid="control-save-code-btn"
                className="w-full sm:w-auto min-h-[46px] px-7 rounded-xl theme-btn-primary disabled:opacity-60 text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingCode ? 'جارٍ التوليد والحفظ...' : 'توليد وحفظ الكود'}</span>
              </button>
            </form>

            <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  الأكواد المولدة ({accessCodes.length})
                </h3>
                {accessCodesLoading && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    جارٍ التحميل...
                  </span>
                )}
              </div>

              {!accessCodesLoading && accessCodes.length === 0 ? (
                <div className="rounded-xl glass-subtle p-4 text-center text-xs text-slate-600 dark:text-slate-400">
                  لا توجد أكواد مولدة بعد. اضغط «توليد وحفظ الكود» لإنشاء أول رابط طالب.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[28rem] overflow-y-auto">
                  {accessCodes.map((item) => {
                    const isUsed = item.status === 'active';
                    const isBusy = busyCodeId === item.code;
                    const isCopied = copiedCode === item.code;
                    return (
                      <div
                        key={item.code}
                        data-testid={`access-code-row-${item.code}`}
                        className="rounded-xl glass-subtle p-3.5 sm:p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                            <span
                              dir="ltr"
                              className="font-mono text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tracking-wide"
                            >
                              {item.code}
                            </span>
                            <span
                              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                                isUsed
                                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/40'
                                  : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-400/40'
                              }`}
                            >
                              {isUsed ? 'مستعمل ومرتبط' : 'غير مستعمل'}
                            </span>
                          </div>

                          {item.createdAtMs > 0 && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {new Intl.DateTimeFormat('ar-IQ', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              }).format(new Date(item.createdAtMs))}
                            </span>
                          )}
                        </div>

                        {isUsed && (
                          <div className="rounded-lg bg-white/55 dark:bg-slate-900/50 border border-white/60 dark:border-white/10 px-3 py-2 text-xs space-y-1">
                            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 min-w-0">
                              <Mail className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span className="font-semibold shrink-0">الحساب:</span>
                              <span dir="ltr" className="truncate font-mono text-[11.5px]">
                                {item.email || item.uid || 'غير متوفر'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 min-w-0">
                              <Smartphone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span className="font-semibold shrink-0">معرّف الجهاز:</span>
                              <span dir="ltr" className="truncate font-mono text-[11.5px]">
                                {item.deviceId || 'غير متوفر'}
                              </span>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid={`copy-code-link-${item.code}`}
                            onClick={() => void handleCopyInviteLink(item.code)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-bold theme-text-accent flex items-center gap-1.5 transition-transform active:scale-[0.97]"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-300">
                                  تم نسخ الرابط
                                </span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>نسخ الرابط</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            data-testid={`reset-code-btn-${item.code}`}
                            onClick={() => void handleResetAccessCode(item)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5 disabled:opacity-50 transition-transform active:scale-[0.97]"
                          >
                            {isBusy ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            <span>إعادة تعيين (Reset)</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            data-testid={`delete-code-btn-${item.code}`}
                            onClick={() => void handleDeleteAccessCode(item)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-500/10 flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {aboutSection}
        </>
      )}
    </div>
  );
};
