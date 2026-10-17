import { NextRequest, NextResponse } from 'next/server';
import { initializeGEE, getLatestSentinelImage, computeIndices } from '@/lib/gee/indices';

// In-memory cache for generated GEE tile mapIds (valid for several days in GEE)
const mapTileCache = new Map<string, { mapId: unknown; timestamp: number }>();
const MAP_TILE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const layer = searchParams.get('layer') || 'ndwi'; // ndwi, ndvi, lst

    const now = Date.now();
    const cached = mapTileCache.get(layer);
    if (cached && (now - cached.timestamp < MAP_TILE_TTL_MS)) {
        return NextResponse.json(cached.mapId, {
            headers: {
                'Cache-Control': 'public, s-maxage=7200, stale-while-revalidate=86400',
            }
        });
    }

    try {
        await initializeGEE();
        
        const latestImage = getLatestSentinelImage();
        const indicesImage = computeIndices(latestImage);
        
        let targetBand;
        let visParams;

        if (layer === 'truecolor' || layer === 'tci') {
            targetBand = latestImage.select(['B4', 'B3', 'B2']);
            visParams = { min: 0, max: 3000 };
        } else if (layer === 'ndvi') {
            targetBand = indicesImage.select('NDVI');
            visParams = { min: -0.2, max: 0.8, palette: ['#d73027','#f46d43','#fee08b','#d9ef8b','#91cf60','#1a9850'] };
        } else if (layer === 'lst') {
            targetBand = indicesImage.select('LST');
            visParams = { min: 20, max: 40, palette: ['#4575b4','#74add1','#fee090','#f46d43','#d73027'] };
        } else {
            // default NDWI
            targetBand = indicesImage.select('NDWI');
            visParams = { min: -0.5, max: 0.5, palette: ['#d73027','#f46d43','#74add1','#4575b4'] };
        }

        const mapId = await new Promise((resolve, reject) => {
            targetBand.getMap(visParams, (mapObj: unknown, err: unknown) => {
                if (err) reject(err);
                else resolve(mapObj);
            });
        });

        mapTileCache.set(layer, { mapId, timestamp: Date.now() });

        return NextResponse.json(mapId, {
            headers: {
                'Cache-Control': 'public, s-maxage=7200, stale-while-revalidate=86400',
            }
        });
    } catch (error: unknown) {
        console.error('GEE Tile Error:', error);
        const msg = error instanceof Error ? error.message : 'GEE Tile Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
