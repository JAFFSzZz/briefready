import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cx } from '../utils/helpers';

const ToastCtx = createContext(null);

const TONES = {
  success: { icon: CheckCircle2, cls: 'border-[#25D98A]/35 bg-[#17171B] text-[#F5F5F7]', iconCls: 'text-[#25D98A]' },
  error: { icon: AlertCircle, cls: 'border-[#F21D36]/50 bg-[#17171B] text-[#F5F5F7]', iconCls: 'text-[#F21D36]' },
  warning: { icon: AlertCircle, cls: 'border-[#F4B544]/40 bg-[#17171B] text-[#F5F5F7]', iconCls: 'text-[#F4B544]' },
  info: { icon: Info, cls: 'border-[#29292F] bg-[#17171B] text-[#F5F5F7]', iconCls: 'text-[#FF5266]' },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((title, options = {}) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const item = {
      id,
      title,
      description: options.description || '',
      tone: options.tone || 'success',
    };
    setToasts((prev) => [...prev.slice(-3), item]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, options.duration || 3200);
    return id;
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((t) => {
          const cfg = TONES[t.tone] || TONES.info;
          const Icon = cfg.icon;
          return (
            <div
              key={t.id}
              className={cx(
                'pointer-events-auto flex items-start gap-3 rounded-xl border px-3.5 py-3 shadow-2xl animate-fade-up',
                cfg.cls
              )}
            >
              <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', cfg.iconCls)} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-tight">{t.title}</p>
                {t.description && (
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">{t.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-0.5 text-[#A1A1AA] transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) return { toast: () => {}, dismiss: () => {} };
  return ctx;
}
