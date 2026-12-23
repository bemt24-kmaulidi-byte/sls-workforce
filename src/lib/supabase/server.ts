import { createServerClient } from '@supabase/ssr';
type CookieToSet = { name: string; value: string; options?: Parameters<ReturnType<typeof import('next/server').NextResponse.next>['cookies']['set']>[2] };
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

/** Supabase client acting as the logged-in user (reads the session cookie). */
export async function getUserClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list: CookieToSet[]) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            /* called from a read-only context - safe to ignore */
          }
        },
      },
    },
  );
}

/** Admin client using the service role key. SERVER ONLY. */
export function getAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set on the server');
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Returns the caller's profile when they are an active user, otherwise null. */
export async function getCaller() {
  const supabase = await getUserClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', auth.user.id).maybeSingle();
  if (!profile || !profile.is_active) return null;
  return profile as { id: string; role: 'management' | 'hr'; full_name: string; email: string; is_active: boolean };
}
