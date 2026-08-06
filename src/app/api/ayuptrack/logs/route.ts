import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function GET(request: NextRequest) {
    const url = new URL(request.url);
    const statusFilter = url.searchParams.get('status') || 'accepted';

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    // Require auth only for non-accepted logs (pending/rejected admin views)
    if (statusFilter !== 'accepted') {
        const authHeader = request.headers.get('authorization');
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return NextResponse.json({ error: 'Unauthorized: Missing token' }, { status: 401 });
        }
        const token = authHeader.split(' ')[1];

        const userClient = createClient(supabaseUrl, supabaseAnonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { headers: { Authorization: `Bearer ${token}` } }
        });

        const { data: { user }, error: authError } = await userClient.auth.getUser();
        if (authError || !user) {
            return NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 });
        }
    }

    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { persistSession: false, autoRefreshToken: false }
    });

    try {
        const { data: logs, error: selectError } = await serviceClient
            .from('identification_logs')
            .select('*')
            .eq('status', statusFilter)
            .order('created_at', { ascending: false });

        if (selectError) {
            console.error('Fetch Logs Error:', selectError);
            return NextResponse.json({ error: selectError.message }, { status: 500 });
        }

        return NextResponse.json(logs);
    } catch (err: unknown) {
        console.error('API logs GET error:', err);
        const msg = err instanceof Error ? err.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}

