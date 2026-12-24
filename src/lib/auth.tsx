'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase/client';
import { IDLE_TIMEOUT_MINUTES } from './constants';

export type Profile = {
  id: string;
  full_name: string;
  email: string | null;
  role: 'management' | 'hr';
  is_active: boolean;
};

type AuthState = {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isManagement: boolean;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState>({
  user: null, profile: null, loading: true, isManagement: false, signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (uid: string) => {
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    setProfile((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const u = data.session?.user ?? null;
      setUser(u);
      if (u) await loadProfile(u.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (u) void loadProfile(u.id);
      else setProfile(null);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    window.location.href = '/login';
  }, []);

  // Automatic sign-out after a period of inactivity, with a 60-second warning
  const [warn, setWarn] = useState<number | null>(null);
  const lastActive = useRef(Date.now());
  useEffect(() => {
    if (!user) return;
    const limit = IDLE_TIMEOUT_MINUTES * 60 * 1000;
    const bump = () => { lastActive.current = Date.now(); };
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    lastActive.current = Date.now();
    const tick = setInterval(async () => {
      const idle = Date.now() - lastActive.current;
      if (idle >= limit) {
        clearInterval(tick);
        await supabase.auth.signOut();
        window.location.href = '/login?reason=idle';
      } else if (idle >= limit - 60000) {
        setWarn(Math.ceil((limit - idle) / 1000));
      } else {
        setWarn(null);
      }
    }, 1000);
    return () => {
      clearInterval(tick);
      events.forEach((e) => window.removeEventListener(e, bump));
    };
  }, [user]);

  return (
    <Ctx.Provider value={{ user, profile, loading, isManagement: profile?.role === 'management', signOut }}>
      {children}
      {warn !== null && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm" role="alertdialog" aria-live="assertive">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl animate-pop">
            <p className="text-lg font-semibold text-slate-900">Still there?</p>
            <p className="mt-2 text-sm text-slate-600">For security you will be signed out in <b className="tabular-nums">{warn}</b> seconds because of inactivity.</p>
            <button className="btn-primary mt-5 w-full" onClick={() => { lastActive.current = Date.now(); setWarn(null); }}>Stay signed in</button>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
