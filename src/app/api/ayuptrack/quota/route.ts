import { NextRequest, NextResponse } from 'next/server';
import { createClient as createSupabaseClient, User } from '@supabase/supabase-js';
import { createClient as createServerClient } from '@/app/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

    // 1. Resolve Authenticated User (from Bearer token, session cookies, or explicit query param)
    let user: User | null = null;
    const authHeader = request.headers.get('authorization');
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

    if (token && supabaseUrl && supabaseAnonKey) {
        try {
            const tokenClient = createSupabaseClient(supabaseUrl, supabaseAnonKey, {
                auth: { persistSession: false, autoRefreshToken: false }
            });
            const { data } = await tokenClient.auth.getUser(token);
            user = data?.user || null;
        } catch {
            user = null;
        }
    }

    // Fallback to cookie-based session if no bearer token
    if (!user) {
        try {
            const serverSupabase = await createServerClient();
            const { data } = await serverSupabase.auth.getUser();
            user = data?.user || null;
        } catch {
            user = null;
        }
    }

    // Optional user_id from query params for admin/service queries
    const queryUserId = request.nextUrl.searchParams.get('user_id');
    const targetUserId = user?.id || queryUserId || null;

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    // Determine account-specific limit
    const role = user?.user_metadata?.role || '';
    const isAdmin = role === 'admin' || user?.email?.toLowerCase().includes('admin');
    const customLimit = Number(user?.user_metadata?.daily_quota || user?.user_metadata?.quota_limit);
    // Regular users receive 50 bird identification scans per day; admins receive 1500
    const limit = customLimit > 0 ? customLimit : (isAdmin ? 1500 : 50);

    let used = 0;

    if (supabaseUrl && supabaseServiceKey) {
        try {
            const serviceClient = createSupabaseClient(supabaseUrl, supabaseServiceKey, {
                auth: { persistSession: false, autoRefreshToken: false }
            });

            if (targetUserId) {
                // Query user's personal identification scans created today
                const { count: userTodayCount, error: userLogErr } = await serviceClient
                    .from('identification_logs')
                    .select('*', { count: 'exact', head: true })
                    .eq('user_id', targetUserId)
                    .gte('created_at', startOfDay.toISOString());

                if (!userLogErr && typeof userTodayCount === 'number') {
                    used = userTodayCount;
                }
            } else {
                // Anonymous/Guest quota fallback
                const { count: publicTodayCount } = await serviceClient
                    .from('identification_logs')
                    .select('*', { count: 'exact', head: true })
                    .gte('created_at', startOfDay.toISOString());

                used = publicTodayCount || 0;
            }
        } catch (dbErr) {
            console.error('[Quota API] Error querying account usage:', dbErr);
        }
    }

    const remaining = Math.max(0, limit - used);

    return NextResponse.json(
        {
            success: true,
            used,
            limit,
            remaining,
            user_id: targetUserId,
            is_per_account: Boolean(targetUserId)
        },
        {
            headers: {
                'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
                'Pragma': 'no-cache',
                'Expires': '0'
            }
        }
    );
}
