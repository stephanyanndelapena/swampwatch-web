import { NextRequest, NextResponse } from 'next/server';
import { getRecentObservations } from '@/lib/ebird/client';

export const revalidate = 3600; // Cache for 1 hour

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const lat = parseFloat(searchParams.get('lat') || '15.104');
    const lng = parseFloat(searchParams.get('lng') || '120.7');
    const dist = parseInt(searchParams.get('dist') || '25', 10);
    const maxResults = parseInt(searchParams.get('maxResults') || '5', 10);
    const back = parseInt(searchParams.get('back') || '30', 10);

    const hotspotOnly = searchParams.get('hotspotOnly') === 'true' || !searchParams.has('dist');

    try {
        const observations = await getRecentObservations(lat, lng, dist, back, maxResults, hotspotOnly);
        return NextResponse.json(observations);
    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
