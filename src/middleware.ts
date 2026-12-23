import { createServerClient } from '@supabase/ssr';
type CookieToSet = { name: string; value: string; options?: Parameters<ReturnType<typeof import('next/server').NextResponse.next>['cookies']['set']>[2] };
import { NextResponse, type NextRequest } from 'next/server';

// Every page except /login requires a signed-in user. Real authorisation is enforced
// again in the database (row level security), so this is only the first gate.
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const path = request.nextUrl.pathname;

  if (!url || !key) {
    // Not configured yet: send everything to the login page, which explains what to do.
    if (!path.startsWith('/login')) return NextResponse.redirect(new URL('/login', request.url));
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list: CookieToSet[]) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getUser();
  const user = data.user;

  if (!user && !path.startsWith('/login')) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  if (user && path.startsWith('/login')) {
    return NextResponse.redirect(new URL('/', request.url));
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|icon.png|manifest.webmanifest|sw.js|offline.html|icons/.*|.*\\.(?:png|svg|jpg|ico)$).*)'],
};
