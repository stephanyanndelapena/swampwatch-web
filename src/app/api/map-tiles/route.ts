import { NextRequest, NextResponse } from 'next/server';
import { initializeGEE, getLatestSentinelImage, computeIndices } from '@/lib/gee/indices';

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const layer = searchParams.get('layer') || 'ndwi'; // ndwi, ndvi, lst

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

        return NextResponse.json(mapId);
    } catch (error: unknown) {
        console.error('GEE Tile Error:', error);
        const msg = error instanceof Error ? error.message : 'GEE Tile Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
