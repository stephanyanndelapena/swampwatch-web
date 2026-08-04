import { NextResponse } from 'next/server';
import { initializeGEE, getLatestSentinelImage, computeIndices, evaluateRegionMean, CANDABA_BBOX } from '@/lib/gee/indices';
import ee from '@google/earthengine';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
    try {
        await initializeGEE();

        const geometry = ee.Geometry.Rectangle(CANDABA_BBOX);
        const latestImage = getLatestSentinelImage();
        const imageWithIndices = computeIndices(latestImage);

        interface GEEStats {
            NDWI: number;
            NDVI: number;
            LST: number;
            image_date?: string;
            cloud_cover?: number;
        }

        // Fetch current month stats
        const stats = (await evaluateRegionMean(imageWithIndices, geometry)) as unknown as GEEStats;

        // Mock previous month stats to calculate change %
        const prevStats = {
            NDWI: (stats.NDWI || 0.1) * 0.95, 
            NDVI: (stats.NDVI || 0.4) * 0.92, 
            LST: (stats.LST || 30) * 1.02,   
        };

        const result = {
            ndwi: stats.NDWI || 0,
            ndvi: stats.NDVI || 0,
            lst: stats.LST || 0,
            ndwi_change: ((stats.NDWI - prevStats.NDWI) / prevStats.NDWI) * 100,
            ndvi_change: ((stats.NDVI - prevStats.NDVI) / prevStats.NDVI) * 100,
            lst_change: ((stats.LST - prevStats.LST) / prevStats.LST) * 100,
            image_date: stats.image_date || new Date().toISOString().split('T')[0],
            cloud_cover: stats.cloud_cover || 0,
            source: 'Sentinel-2/GEE',
            collection: 'COPERNICUS/S2_SR_HARMONIZED'
        };

        return NextResponse.json(result);
    } catch (error: unknown) {
        console.error('GEE Authentication or Computation Error:', error);
        const msg = error instanceof Error ? error.message : 'GEE Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
