import { NextRequest, NextResponse } from 'next/server';
import { getRecentObservations } from '@/lib/ebird/client';

export const revalidate = 3600; // Cache for 1 hour

const ebirdCache = new Map<string, { data: unknown; timestamp: number }>();
const EBIRD_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const lat = parseFloat(searchParams.get('lat') || '15.104');
    const lng = parseFloat(searchParams.get('lng') || '120.7');
    const dist = parseInt(searchParams.get('dist') || '25', 10);
    const maxResults = parseInt(searchParams.get('maxResults') || '5', 10);
    const back = parseInt(searchParams.get('back') || '30', 10);
    const hotspotOnly = searchParams.get('hotspotOnly') === 'true' || !searchParams.has('dist');

    const cacheKey = `${lat}_${lng}_${dist}_${maxResults}_${back}_${hotspotOnly}`;
    const now = Date.now();
    const cached = ebirdCache.get(cacheKey);
    if (cached && (now - cached.timestamp < EBIRD_CACHE_TTL_MS)) {
        return NextResponse.json(cached.data, {
            headers: {
                'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400',
            }
        });
    }

    try {
        const observations = await getRecentObservations(lat, lng, dist, back, maxResults, hotspotOnly);
        ebirdCache.set(cacheKey, { data: observations, timestamp: Date.now() });
        return NextResponse.json(observations, {
            headers: {
                'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400',
            }
        });
    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
