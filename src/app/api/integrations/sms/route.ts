import { NextResponse } from 'next/server';
import { getCaller } from '@/lib/supabase/server';

// SMS gateway hook. The app is not tied to one provider: configure SMS_WEBHOOK_URL (and
// SMS_API_KEY) in the server environment and this route forwards { to, message } to it.
// Until then the route reports "not configured" and nothing is sent.

export async function GET() {
  const caller = await getCaller();
  if (!caller) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  return NextResponse.json({ configured: Boolean(process.env.SMS_WEBHOOK_URL) });
}

export async function POST(req: Request) {
  const caller = await getCaller();
  if (!caller) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const url = process.env.SMS_WEBHOOK_URL;
  if (!url) return NextResponse.json({ error: 'SMS is not configured. Set SMS_WEBHOOK_URL on the server.' }, { status: 501 });

  const body = await req.json().catch(() => null);
  const to = String(body?.to ?? '').trim();
  const message = String(body?.message ?? '').trim();
  if (!to || !message) return NextResponse.json({ error: 'Recipient and message are required.' }, { status: 400 });
  if (message.length > 480) return NextResponse.json({ error: 'Message is too long.' }, { status: 400 });

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.SMS_API_KEY ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` } : {}),
    },
    body: JSON.stringify({ to, message }),
  });
  if (!res.ok) return NextResponse.json({ error: `SMS gateway returned ${res.status}` }, { status: 502 });
  return NextResponse.json({ ok: true });
}
