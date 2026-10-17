import { NextResponse } from 'next/server';

export const revalidate = 3600; // Cache for 1 hour

export async function GET() {
    try {
        const url = 'https://api.ebird.org/v2/ref/hotspot/info/L1121295';
        const response = await fetch(url, {
            headers: {
                'X-eBirdApiToken': process.env.NEXT_PUBLIC_EBIRD_API_KEY || '',
            },
            next: { revalidate: 3600 },
        });

        if (!response.ok) {
            throw new Error('Failed to fetch hotspot info');
        }

        const data = await response.json();
        
        return NextResponse.json({
            total: data.numSpeciesAllTime || 216,
            newToday: 0 // Mocked for UI since we are using all-time stats
        }, {
            headers: {
                'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
            }
        });
    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
