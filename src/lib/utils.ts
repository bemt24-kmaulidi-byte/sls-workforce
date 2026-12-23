export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

const TZ = 'Africa/Blantyre';

export function fmtDate(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value.length === 10 ? value + 'T00:00:00' : value);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: value.length === 10 ? undefined : TZ });
}

export function fmtDateTime(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TZ,
  });
}

/** Today's date (YYYY-MM-DD) in Malawi time. */
export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

export function addDays(iso: string, days: number) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isPast(iso?: string | null) {
  return !!iso && iso < todayISO();
}

export function digits(s: string) {
  return (s || '').replace(/\D/g, '');
}

/** Same rule as the database: 0999123456 / 999123456 / +265999123456 are one number. */
export function normalizePhone(p: string) {
  const d = digits(p);
  if (d.startsWith('265') && d.length >= 12) return '0' + d.slice(3);
  if (d.length === 9) return '0' + d;
  return d;
}

/** Link that opens the phone's dialler with the number filled in. */
export function telHref(phone: string) {
  const n = normalizePhone(phone);
  if (n.startsWith('0') && n.length === 10) return 'tel:+265' + n.slice(1);
  return 'tel:' + (phone.trim().startsWith('+') ? '+' : '') + n;
}

export function waHref(phone: string, text?: string) {
  const n = normalizePhone(phone);
  const intl = n.startsWith('0') && n.length === 10 ? '265' + n.slice(1) : digits(phone);
  return `https://wa.me/${intl}${text ? '?text=' + encodeURIComponent(text) : ''}`;
}

/** Remove characters that break PostgREST filter strings. */
export function cleanSearch(s: string) {
  return s.replace(/[,()%*\\"'`:]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function errMsg(e: unknown): string {
  if (!e) return 'Something went wrong';
  const err = e as { message?: string; code?: string; details?: string };
  if (err.code === '23505') return 'That record already exists (duplicate).';
  if (err.code === '42501') return 'You do not have permission to do that.';
  if (err.code === '23503') return 'This record is linked to other records and cannot be changed this way.';
  return err.message || String(e);
}

export function plural(n: number, one: string, many?: string) {
  return `${n} ${n === 1 ? one : many ?? one + 's'}`;
}

export function titleCase(s: string) {
  return s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}
