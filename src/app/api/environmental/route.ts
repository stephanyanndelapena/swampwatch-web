import { NextResponse } from 'next/server';
import { initializeGEE, getLiveEnvironmentalData } from '@/lib/gee/indices';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
    try {
        await initializeGEE();
        const result = await getLiveEnvironmentalData();
        return NextResponse.json(result, {
            headers: {
                'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400',
            }
        });
    } catch (error: unknown) {
        console.error('GEE Authentication or Computation Error:', error);
        const msg = error instanceof Error ? error.message : 'GEE Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
