import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function GET() {
    try {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (!supabaseUrl || !supabaseKey) {
            return NextResponse.json(
                { success: false, error: 'Supabase credentials not configured' },
                { status: 500 }
            );
        }

        const supabase = createClient(supabaseUrl, supabaseKey);

        // Perform a lightweight database ping query to keep Supabase awake
        const { error } = await supabase
            .from('identification_logs')
            .select('id', { count: 'exact', head: true });

        if (error) {
            console.warn('Supabase ping notice:', error.message);
        }

        return NextResponse.json({
            success: true,
            timestamp: new Date().toISOString(),
            message: 'Database keep-alive ping executed successfully',
        });
    } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        console.error('Keep-alive ping exception:', errorMessage);
        return NextResponse.json(
            { success: false, error: errorMessage },
            { status: 500 }
        );
    }
}
