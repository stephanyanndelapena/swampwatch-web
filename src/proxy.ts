import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    });

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value)
                    );
                    supabaseResponse = NextResponse.next({
                        request,
                    });
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    );
                },
            },
        }
    );

    // Refresh the session
    const {
        data: { user },
    } = await supabase.auth.getUser();

    const { pathname } = request.nextUrl;
    const authCode = request.nextUrl.searchParams.get('code');

    // If an OAuth code arrives on root or login, forward to callback handler
    if (authCode && !pathname.startsWith('/auth/callback')) {
        const next = request.nextUrl.searchParams.get('next') ?? '/dashboard';
        const url = request.nextUrl.clone();
        url.pathname = '/auth/callback';
        url.search = `?code=${authCode}&next=${encodeURIComponent(next)}`;
        return NextResponse.redirect(url);
    }

    // Auth pages that logged-in users should be redirected away from
    const authPages = ['/login', '/register', '/forgot-password', '/reset-password'];
    const isAuthPage = authPages.some((page) => pathname.startsWith(page));

    // Protected routes requiring user login
    const protectedPaths = ['/settings', '/profile', '/admin', '/reports'];
    const isProtected = protectedPaths.some((path) => pathname.startsWith(path));

    // Redirect unauthenticated users trying to access protected paths to login
    if (!user && isProtected) {
        const url = request.nextUrl.clone();
        url.pathname = '/login';
        return NextResponse.redirect(url);
    }

    // Redirect authenticated users away from auth pages
    if (user && isAuthPage) {
        const url = request.nextUrl.clone();
        url.pathname = '/dashboard';
        return NextResponse.redirect(url);
    }

    return supabaseResponse;
}

export const config = {
    matcher: [
        /*
         * Match all request paths except for:
         * - _next/static (static files)
         * - _next/image (image optimization files)
         * - favicon.ico (favicon file)
         * - public assets
         */
        '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    ],
};
