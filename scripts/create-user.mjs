#!/usr/bin/env node
// Creates a staff account from the command line (use this for the very first management user).
//
//   npm run create-user -- you@example.com "A-Strong-Password" "Full Name" management
//   npm run create-user -- officer@example.com "Another-Strong-Pass" "HR Officer" hr
//
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

if (existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const [email, password, fullName, roleArg] = process.argv.slice(2);
const role = roleArg === 'management' ? 'management' : 'hr';

if (!email || !password || !fullName) {
  console.error('Usage: npm run create-user -- <email> <password> "<Full Name>" <management|hr>');
  process.exit(1);
}
if (password.length < 10) {
  console.error('Password must be at least 10 characters.');
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.');
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await admin.auth.admin.createUser({
  email, password, email_confirm: true, user_metadata: { full_name: fullName },
});
if (error) {
  console.error('Could not create user:', error.message);
  process.exit(1);
}
const { error: upErr } = await admin.from('profiles').update({ role, full_name: fullName, is_active: true }).eq('id', data.user.id);
if (upErr) {
  console.error('User created but the role could not be set:', upErr.message);
  process.exit(1);
}
console.log(`Created ${role} account for ${email}`);
