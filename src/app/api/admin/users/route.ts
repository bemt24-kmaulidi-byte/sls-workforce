import { NextResponse } from 'next/server';
import { getAdminClient, getCaller } from '@/lib/supabase/server';

// Management-only account administration. Uses the service role key, which never reaches the browser.

async function requireManagement() {
  const caller = await getCaller();
  if (!caller || caller.role !== 'management') return null;
  return caller;
}

export async function POST(req: Request) {
  const caller = await requireManagement();
  if (!caller) return NextResponse.json({ error: 'Only management can create users.' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');
  const fullName = String(body?.full_name ?? '').trim();
  const role = body?.role === 'management' ? 'management' : 'hr';

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  if (fullName.length < 2) return NextResponse.json({ error: 'Enter the full name.' }, { status: 400 });
  if (password.length < 10) return NextResponse.json({ error: 'Password must be at least 10 characters.' }, { status: 400 });

  const admin = getAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: fullName },
  });
  if (error || !data.user) return NextResponse.json({ error: error?.message ?? 'Could not create user' }, { status: 400 });

  // the database trigger created the profile (as HR); apply the chosen role and name
  const { error: upErr } = await admin.from('profiles').update({ role, full_name: fullName, is_active: true }).eq('id', data.user.id);
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
  return NextResponse.json({ id: data.user.id });
}

export async function PATCH(req: Request) {
  const caller = await requireManagement();
  if (!caller) return NextResponse.json({ error: 'Only management can change users.' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const id = String(body?.id ?? '');
  if (!id) return NextResponse.json({ error: 'Missing user id.' }, { status: 400 });
  if (id === caller.id && (body?.role === 'hr' || body?.is_active === false)) {
    return NextResponse.json({ error: 'You cannot remove your own management access.' }, { status: 400 });
  }

  const admin = getAdminClient();
  const update: Record<string, unknown> = {};
  if (body?.role === 'management' || body?.role === 'hr') update.role = body.role;
  if (typeof body?.is_active === 'boolean') update.is_active = body.is_active;
  if (typeof body?.full_name === 'string' && body.full_name.trim().length > 1) update.full_name = body.full_name.trim();

  if (Object.keys(update).length) {
    const { error } = await admin.from('profiles').update(update).eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (typeof update.is_active === 'boolean') {
      // block sign-in for deactivated accounts, restore for reactivated ones
      await admin.auth.admin.updateUserById(id, { ban_duration: update.is_active ? 'none' : '876000h' });
    }
  }
  if (body?.password) {
    if (String(body.password).length < 10) return NextResponse.json({ error: 'Password must be at least 10 characters.' }, { status: 400 });
    const { error } = await admin.auth.admin.updateUserById(id, { password: String(body.password) });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
