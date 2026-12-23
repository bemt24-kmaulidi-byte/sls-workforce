import { createBrowserClient } from '@supabase/ssr';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// One shared browser client. Placeholder values keep the build working when the
// environment variables are missing; the login page shows a clear warning in that case.
export const supabase = createBrowserClient(
  SUPABASE_URL || 'http://localhost:54321',
  SUPABASE_KEY || 'missing-anon-key',
);
