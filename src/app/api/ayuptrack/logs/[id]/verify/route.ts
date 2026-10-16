import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return NextResponse.json({ error: 'Unauthorized: Missing token' }, { status: 401 });
    }
    const token = authHeader.split(' ')[1];

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 });
    }

    // Verify admin privileges from profiles table or user metadata
    const { data: profile } = await userClient
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

    const isAdmin = profile?.role === 'admin' || user.user_metadata?.role === 'admin';
    if (!isAdmin) {
        return NextResponse.json({ error: 'Forbidden: Admin access required to resolve or verify reports' }, { status: 403 });
    }

    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { persistSession: false, autoRefreshToken: false }
    });

    try {
        const resolvedParams = await params;
        const logId = resolvedParams.id;
        const body = await request.json();
        const { status, common_name, scientific_name, description } = body;

        if (!status || !['accepted', 'rejected', 'pending'].includes(status)) {
            return NextResponse.json({ error: 'Invalid status. Must be accepted, rejected, or pending.' }, { status: 400 });
        }

        // Retrieve existing log to preserve details and format description
        const { data: currentLog } = await serviceClient
            .from('identification_logs')
            .select('*')
            .eq('id', logId)
            .maybeSingle();

        const nowIso = new Date().toISOString();
        const updateData: Record<string, unknown> = { 
            status,
            updated_at: nowIso
        };

        if (status === 'accepted') {
            // When an admin edits/approves a report, bump created_at to now
            // so it appears as the newest/latest item on the public identification feed
            updateData.created_at = nowIso;

            // Format admin edited and verified note
            const dateStr = new Date().toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric'
            });

            let baseDescription = description !== undefined 
                ? description 
                : (currentLog?.description || '');
            
            // Clean out old automated warning notes (e.g., low confidence or checklist warnings)
            baseDescription = baseDescription.replace(/^\[NOTE:[^\]]+\]\s*/i, '').trim();

            updateData.description = `[NOTE: Edited & Verified by Admin on ${dateStr}] ${baseDescription}`.trim();

            // Set high confidence for admin-verified records if currently low
            if (currentLog?.confidence && Number(currentLog.confidence) < 90) {
                updateData.confidence = 96.0;
            }
        } else if (description) {
            updateData.description = description;
        }

        if (common_name) updateData.common_name = common_name;
        if (scientific_name) updateData.scientific_name = scientific_name;

        const { data, error } = await serviceClient
            .from('identification_logs')
            .update(updateData)
            .eq('id', logId)
            .select()
            .single();

        if (error) {
            console.error('Verify Sighting DB Error:', error);
            return NextResponse.json({ error: `Database update failed: ${error.message}` }, { status: 500 });
        }

        return NextResponse.json({ success: true, log: data });
    } catch (err: unknown) {
        console.error('Verify Sighting Route Error:', err);
        const msg = err instanceof Error ? err.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
