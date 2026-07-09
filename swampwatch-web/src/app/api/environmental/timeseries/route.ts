import { NextResponse } from 'next/server';
import { initializeGEE, getMonthlyTimeseries } from '@/lib/gee/indices';

// Tell Next.js this route is allowed up to 60 seconds (Vercel Pro/hobby max)
export const maxDuration = 60;

// Cache for 24 hours — GEE computation is slow; Next.js serves cached result to users
export const revalidate = 86400;

export async function GET() {
    try {
        await initializeGEE();
        console.log('[timeseries] GEE initialized — starting monthly computation...');

        // Race GEE computation against a 55-second deadline so the route never hangs
        const timeseries = await Promise.race([
            getMonthlyTimeseries(),
            new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('GEE computation timed out after 55s')), 55_000)
            ),
        ]);

        console.log(`[timeseries] Done — ${timeseries.length} months, ${timeseries.filter(m => m.hasData).length} with data`);
        return NextResponse.json(timeseries);
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'GEE timeseries computation failed';
        console.error('[timeseries] ERROR:', message);
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
