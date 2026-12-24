'use client';
import Link from 'next/link';
import { QuickPhrases } from './quick-phrases';
import { usePathname } from 'next/navigation';
import {
  cloneElement, createContext, isValidElement, useCallback, useId, useContext, useEffect, useState, type ChangeEvent, type ComponentType,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertCircle, CheckCircle2, Loader2, Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Tone } from '@/lib/constants';

/* ------------------------------------------------------------------ buttons & fields */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  small?: boolean;
  loading?: boolean;
};
export function Button({ variant = 'primary', small, loading, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(`btn-${variant}`, small && 'btn-sm', className)}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function LinkButton({
  href, variant = 'primary', small, className, children,
}: { href: string; variant?: 'primary' | 'secondary' | 'ghost'; small?: boolean; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn(`btn-${variant}`, small && 'btn-sm', className)}>
      {children}
    </Link>
  );
}

export function Field({
  label, error, hint, required, children, className,
}: { label: string; error?: string | null; hint?: string; required?: boolean; children: ReactNode; className?: string }) {
  const id = useId();
  const child = isValidElement(children) && typeof children.type !== 'string' || (isValidElement(children) && ['input', 'select', 'textarea'].includes(children.type as string))
    ? cloneElement(children as React.ReactElement<{ id?: string }>, { id: (children as React.ReactElement<{ id?: string }>).props.id ?? id })
    : children;
  return (
    <div className={className}>
      <label className="label" htmlFor={id}>
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {child}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn('input', props.className)} />;
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn('input', props.className)} />;
}
export function Textarea({ phrases = 'general', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { phrases?: string | false }) {
  const value = typeof props.value === 'string' ? props.value : '';
  const canInsert = phrases !== false && typeof props.value === 'string' && !!props.onChange && !props.readOnly && !props.disabled;
  return (
    <div>
      <textarea rows={3} {...props} className={cn('input', props.className)} />
      {canInsert && (
        <QuickPhrases
          context={phrases as string}
          value={value}
          onInsert={(t) => props.onChange?.({ target: { value: t }, currentTarget: { value: t } } as unknown as ChangeEvent<HTMLTextAreaElement>)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ cards, badges */
export function Card({
  title, actions, children, className, bodyClass,
}: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn('card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={cn('p-4', bodyClass)}>{children}</div>
    </section>
  );
}

const TONES: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  purple: 'bg-purple-50 text-purple-700 ring-purple-200',
  teal: 'bg-teal-50 text-teal-700 ring-teal-200',
  rose: 'bg-rose-100 text-rose-800 ring-rose-300',
};
export function Badge({ tone = 'slate', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', TONES[tone], className)}>
      {children}
    </span>
  );
}

export function StatCard({
  label, value, href, tone = 'slate', hint, icon: Icon,
}: { label: string; value: ReactNode; href?: string; tone?: Tone; hint?: string; icon?: ComponentType<{ className?: string }> }) {
  const tile: Record<Tone, string> = {
    slate: 'bg-slate-100 text-slate-600', green: 'bg-emerald-100 text-emerald-700', amber: 'bg-amber-100 text-amber-700',
    red: 'bg-red-100 text-red-700', blue: 'bg-sky-100 text-sky-700', indigo: 'bg-indigo-100 text-indigo-700',
    purple: 'bg-sls-100 text-sls-700', teal: 'bg-teal-100 text-teal-700', rose: 'bg-rose-100 text-rose-700',
  };
  const bar: Record<Tone, string> = {
    slate: 'bg-slate-300', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500', blue: 'bg-sky-500',
    indigo: 'bg-indigo-500', purple: 'bg-sls-500', teal: 'bg-teal-500', rose: 'bg-rose-500',
  };
  const inner = (
    <div className={cn('card relative overflow-hidden p-4 transition duration-200 animate-fade-up active:scale-[.98]', href && 'hover:-translate-y-0.5 hover:shadow-lg')}>
      <span className={cn('absolute inset-x-0 top-0 h-1', bar[tone])} />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1.5 text-3xl font-semibold tracking-tight text-slate-900">{typeof value === 'number' ? <CountUp value={value} /> : value}</p>
          {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        </div>
        {Icon && (
          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', tile[tone])}>
            <Icon className="h-5 w-5" />
          </span>
        )}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block">{inner}</Link> : inner;
}

/* ------------------------------------------------------------------ layout helpers */
export function PageHeader({
  title, subtitle, actions,
}: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SubNav({ items }: { items: { href: string; label: string; badge?: number }[] }) {
  const path = usePathname();
  return (
    <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Section">
      {items.map((it) => {
        const active = it.href === path || (it.href.split('/').length > 2 && path.startsWith(it.href));
        return (
          <Link
            key={it.href}
            href={it.href}
            className={cn(
              'flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium',
              active ? 'border-sls-600 text-sls-800' : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            {it.label}
            {!!it.badge && (
              <span className="rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">{it.badge}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function Tabs({
  tabs, value, onChange,
}: { tabs: { key: string; label: string; count?: number }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={cn(
            'whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition',
            value === t.key ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-xs text-slate-400">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex animate-fade-up flex-col items-center justify-center rounded-xl border border-dashed border-sls-200 bg-gradient-to-b from-sls-50/50 to-white px-4 py-10 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sls-100 text-sls-600"><Sparkles className="h-6 w-6" /></span>
      <p className="text-sm font-medium text-slate-700">{title}</p>
      {hint && <p className="mt-1 max-w-md text-sm text-slate-500">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="space-y-3 py-4" role="status" aria-label={label}>
      <div className="h-6 w-1/3 animate-pulse rounded-lg bg-slate-200/80" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 rounded-xl bg-gradient-to-r from-slate-100 via-slate-200/70 to-slate-100 bg-[length:800px_100%] animate-shimmer" style={{ animationDelay: `${i * 120}ms` }} />
        ))}
      </div>
      <div className="h-40 rounded-xl bg-gradient-to-r from-slate-100 via-slate-200/70 to-slate-100 bg-[length:800px_100%] animate-shimmer" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Number that counts up when it first appears. */
export function CountUp({ value }: { value: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t0 = performance.now(); let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      setN(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{n}</>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <button onClick={onRetry} className="font-medium underline">
          Retry
        </button>
      )}
    </div>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">{children}</div>;
}

export function Pager({
  page, pageSize, total, onChange,
}: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-slate-600">
      <span>
        Page {page + 1} of {pages} ({total} records)
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" small disabled={page === 0} onClick={() => onChange(page - 1)}>
          Previous
        </Button>
        <Button variant="secondary" small disabled={page + 1 >= pages} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ modal */
export function Modal({
  open, title, onClose, children, wide, footer,
}: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 px-2 pb-20 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={cn(
          'animate-pop',
          'flex max-h-[calc(100dvh-6rem)] w-full flex-col rounded-2xl bg-white shadow-xl sm:max-h-[92vh]',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ toasts */
type Toast = { id: number; kind: 'success' | 'error'; text: string };
const ToastCtx = createContext<{ success: (t: string) => void; error: (t: string) => void }>({
  success: () => {}, error: () => {},
});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((l) => [...l, { id, kind, text }]);
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={{ success: (t) => push('success', t), error: (t) => push('error', t) }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-16 z-[60] sm:bottom-4 sm:top-auto flex flex-col items-center gap-2 px-4" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto flex max-w-md items-start gap-2 rounded-lg px-4 py-3 text-sm text-white shadow-lg',
              t.kind === 'success' ? 'bg-emerald-700' : 'bg-red-700',
            )}
          >
            {t.kind === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ------------------------------------------------------------------ confirm */
export function ConfirmModal({
  open, title, message, confirmLabel = 'Confirm', danger, loading, onConfirm, onClose,
}: {
  open: boolean; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean;
  loading?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="text-sm text-slate-700">{message}</div>
    </Modal>
  );
}
