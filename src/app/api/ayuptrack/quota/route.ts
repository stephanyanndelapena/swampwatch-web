import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(_request: NextRequest) {
    let used = 0;
    const limit = 1500;
    const todayStr = new Date().toISOString().split('T')[0];

    // 1. Try querying Supabase for persistent usage count across serverless instances
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (supabaseUrl && supabaseServiceKey) {
        try {
            const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
                auth: { persistSession: false }
            });

            // Try reading from gemini_usage table first
            const { data: usageData, error: usageErr } = await serviceClient
                .from('gemini_usage')
                .select('count')
                .eq('date', todayStr)
                .maybeSingle();

            if (!usageErr && usageData && typeof usageData.count === 'number') {
                used = usageData.count;
            } else {
                // Fallback: count identification logs created today in Supabase
                const startOfDay = new Date();
                startOfDay.setUTCHours(0, 0, 0, 0);

                const { count: logCount, error: countErr } = await serviceClient
                    .from('identification_logs')
                    .select('*', { count: 'exact', head: true })
                    .gte('created_at', startOfDay.toISOString());

                if (!countErr && typeof logCount === 'number') {
                    used = logCount;
                }
            }
        } catch (dbErr) {
            console.error('[Quota API] Error querying Supabase usage:', dbErr);
        }
    }

    // 2. Fallback / supplement with local file if used is 0
    if (used === 0) {
        try {
            const usageFilePath = path.join(process.cwd(), 'scratch', 'gemini_usage.json');
            if (fs.existsSync(usageFilePath)) {
                const data = JSON.parse(fs.readFileSync(usageFilePath, 'utf8'));
                if (data.date === todayStr) {
                    used = Math.max(used, data.count || 0);
                }
            }
        } catch (e) {
            console.error('[Quota API] Error reading local usage log:', e);
        }
    }

    return NextResponse.json(
        {
            success: true,
            used,
            limit,
            remaining: Math.max(0, limit - used)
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

