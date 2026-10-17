import { NextResponse } from 'next/server';
import { createClient, User } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const revalidate = 30; // cache for 30s

export interface LeaderboardEntry {
    rank: number;
    user_id: string;
    name: string;
    avatar_url: string | null;
    totalLogs: number;
    speciesCount: number;
    recentDate: string;
    recentSpecies: string[];
    badge: string;
    role: string;
}

export async function GET() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
        return NextResponse.json({ success: false, error: 'Database service configuration missing' }, { status: 500 });
    }

    try {
        const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
            auth: { persistSession: false }
        });

        // 1. Fetch identification logs
        const { data: logs, error: logsError } = await serviceClient
            .from('identification_logs')
            .select('*')
            .order('created_at', { ascending: false });

        if (logsError) {
            console.error('[Leaderboard API] Error fetching logs:', logsError);
            return NextResponse.json({ success: false, error: logsError.message }, { status: 500 });
        }

        // 2. Fetch auth users to get accurate profile metadata & avatars
        const { data: userData, error: usersError } = await serviceClient.auth.admin.listUsers();
        if (usersError) {
            console.error('[Leaderboard API] Error fetching users:', usersError);
        }

        // 3. Fetch profiles table for user roles
        const { data: profiles } = await serviceClient
            .from('profiles')
            .select('id, role');

        const roleMap = new Map<string, string>();
        if (profiles) {
            profiles.forEach(p => roleMap.set(p.id, p.role));
        }

        const userMap = new Map<string, User>();
        if (userData?.users) {
            userData.users.forEach(u => userMap.set(u.id, u));
        }

        // 4. Aggregate logs by user_id
        const userStats = new Map<string, {
            user_id: string;
            name: string;
            avatar_url: string | null;
            role: string;
            totalLogs: number;
            speciesSet: Set<string>;
            recentSpeciesList: string[];
            recentDate: string;
        }>();

        for (const log of logs || []) {
            const uid = log.user_id || 'community-contributor';

            if (!userStats.has(uid)) {
                const authUser = userMap.get(uid);
                const role = roleMap.get(uid) || authUser?.user_metadata?.role || 'user';
                
                // Determine display name
                let displayName = 
                    authUser?.user_metadata?.full_name || 
                    authUser?.user_metadata?.name || 
                    log.user_name || 
                    authUser?.user_metadata?.username;

                if (!displayName && authUser?.email) {
                    displayName = authUser.email.split('@')[0];
                }

                if (!displayName) {
                    displayName = uid === 'community-contributor' ? 'Community Birder' : 'SwampWatch Birder';
                }

                const avatar = authUser?.user_metadata?.avatar_url || 
                               authUser?.user_metadata?.picture || 
                               null;

                userStats.set(uid, {
                    user_id: uid,
                    name: displayName,
                    avatar_url: avatar,
                    role,
                    totalLogs: 0,
                    speciesSet: new Set<string>(),
                    recentSpeciesList: [],
                    recentDate: log.created_at,
                });
            }

            const stats = userStats.get(uid)!;
            stats.totalLogs += 1;

            if (log.common_name) {
                stats.speciesSet.add(log.common_name.toLowerCase());
                if (stats.recentSpeciesList.length < 3 && !stats.recentSpeciesList.includes(log.common_name)) {
                    stats.recentSpeciesList.push(log.common_name);
                }
            }

            if (new Date(log.created_at) > new Date(stats.recentDate)) {
                stats.recentDate = log.created_at;
            }
        }

        // 5. Convert to sorted array and assign ranks & badges
        const sorted = Array.from(userStats.values())
            .filter(u => u.totalLogs > 0)
            .sort((a, b) => {
                if (b.totalLogs !== a.totalLogs) return b.totalLogs - a.totalLogs;
                return b.speciesSet.size - a.speciesSet.size;
            });

        // Compute species counts across all community records
        const speciesCounts: Record<string, number> = {};
        for (const log of logs || []) {
            if (log.common_name) {
                const key = log.common_name.toLowerCase().trim();
                speciesCounts[key] = (speciesCounts[key] || 0) + 1;
            }
        }

        const leaderboard: LeaderboardEntry[] = sorted.map((entry, index) => {
            const rank = index + 1;
            let badge = 'Avian Observer';
            if (rank === 1) badge = 'Master Birder';
            else if (rank === 2) badge = 'Falcon Scout';
            else if (rank === 3) badge = 'Heron Watcher';
            else if (rank <= 5) badge = 'Wetland Tracker';
            else if (entry.speciesSet.size >= 5) badge = 'Marsh Naturalist';

            return {
                rank,
                user_id: entry.user_id,
                name: entry.name,
                avatar_url: entry.avatar_url,
                totalLogs: entry.totalLogs,
                speciesCount: entry.speciesSet.size,
                recentDate: entry.recentDate,
                recentSpecies: entry.recentSpeciesList,
                badge,
                role: entry.role,
            };
        });

        return NextResponse.json({
            success: true,
            totalCommunitySightings: logs?.length || 0,
            totalLoggers: leaderboard.length,
            speciesCounts,
            leaderboard,
        }, {
            headers: {
                'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
            }
        });

    } catch (err: unknown) {
        console.error('[Leaderboard API] Unexpected error:', err);
        const msg = err instanceof Error ? err.message : 'Internal Server Error';
        return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
}
