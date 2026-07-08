import { NextResponse } from 'next/server';
import { initializeGEE, getLandCoverDistribution } from '@/lib/gee/indices';

// Cache for 7 days — land cover classification changes slowly
export const revalidate = 604800;

export async function GET() {
    try {
        await initializeGEE();
        const classes = await getLandCoverDistribution();
        return NextResponse.json(classes);
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'GEE land cover computation failed';
        console.error('Land cover error:', message);
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
