import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

async function checkAdminAuth(request: NextRequest) {
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return { error: 'Unauthorized: Missing token', status: 401 };
    }
    const token = authHeader.split(' ')[1];

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
        return { error: 'Unauthorized: Invalid token', status: 401 };
    }

    const { data: profile } = await userClient
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

    const isAdmin = profile?.role === 'admin' || user.user_metadata?.role === 'admin';
    if (!isAdmin) {
        return { error: 'Forbidden: Admin access required', status: 403 };
    }

    return { user, isAdmin: true };
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const authResult = await checkAdminAuth(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { persistSession: false, autoRefreshToken: false }
    });

    try {
        const resolvedParams = await params;
        const logId = resolvedParams.id;

        const { error: deleteError } = await serviceClient
            .from('identification_logs')
            .delete()
            .eq('id', logId);

        if (deleteError) {
            console.error('Delete Log DB Error:', deleteError);
            return NextResponse.json({ error: `Delete failed: ${deleteError.message}` }, { status: 500 });
        }

        // Also clean up from ayuptrack_logs if present
        try {
            await serviceClient.from('ayuptrack_logs').delete().eq('id', logId);
        } catch (_) {}

        return NextResponse.json({ success: true, message: 'Log deleted permanently.' });
    } catch (err: unknown) {
        console.error('Delete Log Route Error:', err);
        const msg = err instanceof Error ? err.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const authResult = await checkAdminAuth(request);
    if ('error' in authResult) {
        return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { persistSession: false, autoRefreshToken: false }
    });

    try {
        const resolvedParams = await params;
        const logId = resolvedParams.id;
        const body = await request.json();

        const { data, error: updateError } = await serviceClient
            .from('identification_logs')
            .update(body)
            .eq('id', logId)
            .select()
            .single();

        if (updateError) {
            console.error('Update Log DB Error:', updateError);
            return NextResponse.json({ error: `Update failed: ${updateError.message}` }, { status: 500 });
        }

        return NextResponse.json({ success: true, log: data });
    } catch (err: unknown) {
        console.error('Update Log Route Error:', err);
        const msg = err instanceof Error ? err.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
