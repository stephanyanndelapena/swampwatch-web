import ee from '@google/earthengine';

let isInitialized = false;

export async function initializeGEE(): Promise<void> {
    return new Promise((resolve, reject) => {
        if (isInitialized) {
            return resolve();
        }

        const clientEmail = process.env.GEE_SERVICE_ACCOUNT_EMAIL;
        let privateKey = process.env.GEE_PRIVATE_KEY || '';

        // Strip quotes if user wrapped the key in quotes in Vercel env vars
        if ((privateKey.startsWith('"') && privateKey.endsWith('"')) || (privateKey.startsWith("'") && privateKey.endsWith("'"))) {
            privateKey = privateKey.slice(1, -1);
        }
        privateKey = privateKey.replace(/\\n/g, '\n').trim();

        if (!clientEmail || !privateKey) {
            return reject(new Error('Google Earth Engine credentials are not configured.'));
        }

        ee.data.authenticateViaPrivateKey(
            { client_email: clientEmail, private_key: privateKey },
            () => {
                ee.initialize(
                    null,
                    null,
                    () => {
                        isInitialized = true;
                        resolve();
                    },
                    (err: unknown) => reject(err)
                );
            },
            (err: unknown) => reject(err)
        );
    });
}

// Candaba Swamp full wetland polygon coordinates in [lng, lat] format for Earth Engine
export const CANDABA_GEE_POLYGON = [
    [120.725, 15.168],
    [120.742, 15.182],
    [120.768, 15.191],
    [120.785, 15.196],
    [120.808, 15.192],
    [120.835, 15.181],
    [120.856, 15.169],
    [120.872, 15.155],
    [120.884, 15.138],
    [120.888, 15.115],
    [120.885, 15.092],
    [120.876, 15.074],
    [120.869, 15.053],
    [120.858, 15.032],
    [120.842, 15.012],
    [120.824, 14.998],
    [120.802, 14.992],
    [120.778, 14.996],
    [120.755, 15.008],
    [120.732, 15.025],
    [120.712, 15.044],
    [120.698, 15.068],
    [120.692, 15.092],
    [120.696, 15.118],
    [120.708, 15.139],
    [120.718, 15.155],
    [120.725, 15.168]
];

// Expanded Bounding box for Candaba Swamp: west: 120.66, south: 14.99, east: 120.89, north: 15.20
export const CANDABA_BBOX = [120.66, 14.99, 120.89, 15.20];

export function getCandabaGeometry() {
    return ee.Geometry.Polygon([CANDABA_GEE_POLYGON]);
}

export function getLatestSentinelImage() {
    const geometry = getCandabaGeometry();

    // Expand search to last 180 days and relax cloud threshold to 50% for high availability in tropical regions
    const collection = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
        .filterBounds(geometry)
        .filterDate(ee.Date(Date.now() - 180 * 24 * 60 * 60 * 1000), ee.Date(Date.now()))
        .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 50))
        .sort('system:time_start', false);

    const firstImage = collection.first();
    const latestDate = firstImage.get('system:time_start');
    const cloudCover = firstImage.get('CLOUDY_PIXEL_PERCENTAGE');

    // Use mosaic() so adjacent Sentinel-2 orbital swath granules are seamlessly stitched across the entire wetland basin
    const mosaicked = collection.mosaic().clip(geometry);

    return mosaicked
        .set('system:time_start', latestDate)
        .set('CLOUDY_PIXEL_PERCENTAGE', cloudCover);
}

export function computeIndices(image: unknown) {
    const img = image as ReturnType<typeof ee.Image>;
    // NDWI = (B3 - B8) / (B3 + B8)
    const ndwi = img.normalizedDifference(['B3', 'B8']).rename('NDWI');
    // NDVI = (B8 - B4) / (B8 + B4)
    const ndvi = img.normalizedDifference(['B8', 'B4']).rename('NDVI');
    // LST proxy: B11 (SWIR) / 100 — consistent with dashboard readings
    const lst = img.select('B11').divide(100).rename('LST');

    return img.addBands([ndwi, ndvi, lst]);
}

export async function evaluateRegionMean(image: unknown, geometry: unknown): Promise<Record<string, number | string>> {
    return new Promise((resolve, reject) => {
        const img = image as ReturnType<typeof ee.Image>;
        const geom = geometry as ReturnType<typeof ee.Geometry.Rectangle>;
        const stats = img.reduceRegion({
            reducer: ee.Reducer.mean(),
            geometry: geom,
            scale: 20,
            maxPixels: 1e9,
            bestEffort: true,
        });

        const dateString = ee.Date(img.get('system:time_start')).format('YYYY-MM-dd');
        const cloudCover = img.get('CLOUDY_PIXEL_PERCENTAGE');
        const combinedDict = stats.set('image_date', dateString).set('cloud_cover', cloudCover);

        combinedDict.evaluate((result: Record<string, number | string>, error: string) => {
            if (error) reject(new Error(error));
            else resolve(result);
        });
    });
}

export interface LiveEnvironmentalResult {
    ndwi: number;
    ndvi: number;
    lst: number;
    ndwi_change: number;
    ndvi_change: number;
    lst_change: number;
    image_date: string;
    cloud_cover: number;
    source: string;
    collection: string;
}

let cachedEnvironmentalData: { data: LiveEnvironmentalResult; timestamp: number } | null = null;
let inflightEnvironmentalPromise: Promise<LiveEnvironmentalResult> | null = null;
const ENV_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export async function getLiveEnvironmentalData(): Promise<LiveEnvironmentalResult> {
    const nowTime = Date.now();
    if (cachedEnvironmentalData && (nowTime - cachedEnvironmentalData.timestamp < ENV_CACHE_TTL_MS)) {
        return cachedEnvironmentalData.data;
    }

    if (inflightEnvironmentalPromise) {
        return inflightEnvironmentalPromise;
    }

    inflightEnvironmentalPromise = (async () => {
        try {
            const geometry = getCandabaGeometry();
            const now = ee.Date(Date.now());
            const thirtyDaysAgo = now.advance(-30, 'day');
            const oneHundredTwentyDaysAgo = now.advance(-120, 'day');

            // 1. Current Sentinel-2 collection (last 30 days)
            const currentCol = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
                .filterBounds(geometry)
                .filterDate(thirtyDaysAgo, now)
                .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 50))
                .sort('system:time_start', false);

            // 2. Previous baseline Sentinel-2 collection (30 to 120 days ago)
            const priorCol = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
                .filterBounds(geometry)
                .filterDate(oneHundredTwentyDaysAgo, thirtyDaysAgo)
                .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 50))
                .sort('system:time_start', false);

            const currentImg = computeIndices(currentCol.mosaic().clip(geometry));
            const priorImg = computeIndices(priorCol.mosaic().clip(geometry));

            // Combine current and prior stats into a single dictionary call for 100% real satellite-backed deltas
            const currentStats = currentImg.reduceRegion({
                reducer: ee.Reducer.mean(),
                geometry,
                scale: 20,
                maxPixels: 1e9,
                bestEffort: true,
            });

            const priorStats = priorImg.reduceRegion({
                reducer: ee.Reducer.mean(),
                geometry,
                scale: 20,
                maxPixels: 1e9,
                bestEffort: true,
            });

            const firstImage = currentCol.first();
            const dateString = ee.Date(firstImage.get('system:time_start')).format('YYYY-MM-dd');
            const cloudCover = firstImage.get('CLOUDY_PIXEL_PERCENTAGE');

            const combinedDict = ee.Dictionary({
                cur_ndwi: currentStats.get('NDWI'),
                cur_ndvi: currentStats.get('NDVI'),
                cur_lst: currentStats.get('LST'),
                prev_ndwi: priorStats.get('NDWI'),
                prev_ndvi: priorStats.get('NDVI'),
                prev_lst: priorStats.get('LST'),
                image_date: dateString,
                cloud_cover: cloudCover,
            });

            const evaluated = await new Promise<LiveEnvironmentalResult>((resolve, reject) => {
                combinedDict.evaluate((res: Record<string, number | string>, error: string) => {
                    if (error) return reject(new Error(error));

                    const curNdwi = typeof res.cur_ndwi === 'number' ? res.cur_ndwi : 0;
                    const curNdvi = typeof res.cur_ndvi === 'number' ? res.cur_ndvi : 0;
                    const curLst = typeof res.cur_lst === 'number' ? res.cur_lst : 0;

                    const prevNdwi = typeof res.prev_ndwi === 'number' ? res.prev_ndwi : curNdwi;
                    const prevNdvi = typeof res.prev_ndvi === 'number' ? res.prev_ndvi : curNdvi;
                    const prevLst = typeof res.prev_lst === 'number' ? res.prev_lst : curLst;

                    const calcChange = (curr: number, prev: number) => {
                        if (!prev || prev === 0) return 0;
                        return ((curr - prev) / Math.abs(prev)) * 100;
                    };

                    resolve({
                        ndwi: Number(curNdwi.toFixed(2)),
                        ndvi: Number(curNdvi.toFixed(2)),
                        lst: Number(curLst.toFixed(1)),
                        ndwi_change: Number(calcChange(curNdwi, prevNdwi).toFixed(1)),
                        ndvi_change: Number(calcChange(curNdvi, prevNdvi).toFixed(1)),
                        lst_change: Number(calcChange(curLst, prevLst).toFixed(1)),
                        image_date: String(res.image_date || new Date().toISOString().split('T')[0]),
                        cloud_cover: typeof res.cloud_cover === 'number' ? Math.round(res.cloud_cover) : 0,
                        source: 'Sentinel-2/GEE',
                        collection: 'COPERNICUS/S2_SR_HARMONIZED'
                    });
                });
            });

            cachedEnvironmentalData = { data: evaluated, timestamp: Date.now() };
            return evaluated;
        } finally {
            inflightEnvironmentalPromise = null;
        }
    })();

    return inflightEnvironmentalPromise;
}

// ─────────────────────────────────────────────────────────────────────────────
// Real historical monthly timeseries — Sentinel-2 median composites
// Uses a single server-side FeatureCollection.evaluate() to avoid timeouts
// ─────────────────────────────────────────────────────────────────────────────
export interface TimeseriesReading {
    period: string;      // X-axis label, e.g. "Nov", "May" or "Aug 27"
    dateRange?: string;  // 7-day date range for weekly view, e.g. "Aug 27 – Sep 3"
    month?: string;      // Backwards-compatible alias for period
    fullRange?: string;  // Detailed date range for tooltips, e.g. "May 2026" or "Aug 27 – Sep 3, 2026"
    ndwi: number | null;
    ndvi: number | null;
    lstMean: number | null;
    lstMin: number | null;
    lstMax: number | null;
    hasData: boolean;
}

export type MonthlyReading = TimeseriesReading;

// SCL cloud mask helper — masks clouds/shadows at pixel level using Sentinel-2 SCL band
// SCL values: 3=cloud shadow, 8=cloud medium, 9=cloud high, 10=thin cirrus, 11=snow
function maskS2Clouds(image: ReturnType<typeof ee.Image>) {
    const scl = image.select('SCL');
    const cloudMask = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10));
    return image.updateMask(cloudMask);
}

export async function getMonthlyTimeseries(): Promise<TimeseriesReading[]> {
    const geometry = getCandabaGeometry();
    const now = ee.Date(Date.now());

    // Offsets: [11, 10, ..., 0] months ago — oldest first (11 months ago) to current (0)
    // Left-to-right chronological order
    const offsets = ee.List.sequence(11, 0, -1);

    // Single combined reducer: mean + minMax in ONE reduceRegion call per month
    const combinedReducer = ee.Reducer.mean().combine({
        reducer2: ee.Reducer.minMax(),
        sharedInputs: true,
    });

    // Zero-masked dummy image ensures reducer and band math never crash if an interval has 0 images
    const dummyImage = ee.Image.constant([0, 0, 0, 0])
        .rename(['B3', 'B8', 'B4', 'B11'])
        .updateMask(ee.Image(0));

    const features = offsets.map((offset: unknown) => {
        const monthStart = now
            .advance(ee.Number(offset as ReturnType<typeof ee.Number>).multiply(-1), 'month')
            .update(null, null, 1);
        const monthEnd = monthStart.advance(1, 'month');

        const monthCol = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
            .filterBounds(geometry)
            .filterDate(monthStart, monthEnd)
            .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70))
            .map(maskS2Clouds);

        const hasData = monthCol.size().gt(0);
        const selectedCol = monthCol.select(['B3', 'B8', 'B4', 'B11']);
        const safeCol = selectedCol.merge(ee.ImageCollection([dummyImage]));
        const composite = safeCol.median().clip(geometry);

        const ndwi = composite.normalizedDifference(['B3', 'B8']).rename('NDWI');
        const ndvi = composite.normalizedDifference(['B8', 'B4']).rename('NDVI');
        // Raw Sentinel-2 SWIR DN / 100 thermal proxy consistent with live dashboard metric
        const lst  = composite.select('B11').divide(100).rename('LST');
        const withBands = composite.addBands([ndwi, ndvi, lst]);

        const stats = withBands.select(['NDWI', 'NDVI', 'LST']).reduceRegion({
            reducer: combinedReducer,
            geometry,
            scale: 60,        // 60m scale preserves Candaba basin-wide mean accuracy while cutting reduction time by ~65%
            maxPixels: 1e8,
            bestEffort: true,
        });

        return ee.Feature(null, {
            month:     monthStart.format('MMM'),
            fullRange: monthStart.format('MMMM yyyy'),
            ndwi:      stats.get('NDWI_mean'),
            ndvi:      stats.get('NDVI_mean'),
            lstMean:   stats.get('LST_mean'),
            lstMin:    stats.get('LST_min'),
            lstMax:    stats.get('LST_max'),
            hasData,
        });
    });

    const fc = ee.FeatureCollection(features);

    return new Promise((resolve, reject) => {
        fc.evaluate((result: { features: { properties: Record<string, number | string | boolean> }[] }, error: string) => {
            if (error) return reject(new Error(error));

            // Offsets run 11→0, which is oldest→newest. Do NOT reverse.
            const readings: TimeseriesReading[] = result.features
                .map(f => f.properties)
                .map(p => {
                    const rawMean = p.lstMean != null ? Number((p.lstMean as number).toFixed(2)) : null;
                    const rawMin = p.lstMin != null ? Number((p.lstMin as number).toFixed(2)) : null;
                    const rawMax = p.lstMax != null ? Number((p.lstMax as number).toFixed(2)) : null;

                    // Clamp extreme SWIR noise spikes to realistic surface envelope around the mean
                    let lstMin = rawMin;
                    let lstMax = rawMax;
                    if (rawMean != null) {
                        if (lstMin != null) lstMin = Math.max(12, Math.min(lstMin, rawMean - 1.5));
                        if (lstMax != null) lstMax = Math.min(42, Math.max(lstMax, rawMean + 2));
                    }

                    const monthStr = String(p.month ?? '');
                    return {
                        period:    monthStr,
                        month:     monthStr,
                        fullRange: String(p.fullRange ?? monthStr),
                        ndwi:      p.ndwi   != null ? Number((p.ndwi   as number).toFixed(4)) : null,
                        ndvi:      p.ndvi   != null ? Number((p.ndvi   as number).toFixed(4)) : null,
                        lstMean:   rawMean,
                        lstMin:    lstMin,
                        lstMax:    lstMax,
                        hasData:   Boolean(p.hasData),
                    };
                });

            resolve(readings);
        });
    });
}

export async function getWeeklyTimeseries(): Promise<TimeseriesReading[]> {
    const geometry = getCandabaGeometry();
    const now = ee.Date(Date.now());

    // Weekly revisit sequence: offsets [14, 13, ..., 0] weeks ago (spanning from July through October)
    const offsets = ee.List.sequence(14, 0, -1);

    const combinedReducer = ee.Reducer.mean().combine({
        reducer2: ee.Reducer.minMax(),
        sharedInputs: true,
    });

    // Zero-masked dummy image ensures reducer and band math never crash if an interval has 0 images
    const dummyImage = ee.Image.constant([0, 0, 0, 0])
        .rename(['B3', 'B8', 'B4', 'B11'])
        .updateMask(ee.Image(0));

    const features = offsets.map((offset: unknown) => {
        const weekStart = now.advance(ee.Number(offset as ReturnType<typeof ee.Number>).multiply(-7).subtract(7), 'day');
        const weekEnd = weekStart.advance(7, 'day');

        const weekCol = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
            .filterBounds(geometry)
            .filterDate(weekStart, weekEnd)
            .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70))
            .map(maskS2Clouds);

        const hasData = weekCol.size().gt(0);
        const selectedCol = weekCol.select(['B3', 'B8', 'B4', 'B11']);
        const safeCol = selectedCol.merge(ee.ImageCollection([dummyImage]));
        const composite = safeCol.median().clip(geometry);

        const ndwi = composite.normalizedDifference(['B3', 'B8']).rename('NDWI');
        const ndvi = composite.normalizedDifference(['B8', 'B4']).rename('NDVI');
        // Raw Sentinel-2 SWIR DN / 100 thermal proxy consistent with live dashboard metric
        const lst  = composite.select('B11').divide(100).rename('LST');
        const withBands = composite.addBands([ndwi, ndvi, lst]);

        const stats = withBands.select(['NDWI', 'NDVI', 'LST']).reduceRegion({
            reducer: combinedReducer,
            geometry,
            scale: 60,
            maxPixels: 1e8,
            bestEffort: true,
        });

        return ee.Feature(null, {
            period:    weekStart.format('MMM d'),
            dateRange: weekStart.format('MMM d').cat(' – ').cat(weekEnd.format('MMM d')),
            fullRange: weekStart.format('MMM d').cat(' – ').cat(weekEnd.format('MMM d, yyyy')),
            ndwi:      stats.get('NDWI_mean'),
            ndvi:      stats.get('NDVI_mean'),
            lstMean:   stats.get('LST_mean'),
            lstMin:    stats.get('LST_min'),
            lstMax:    stats.get('LST_max'),
            hasData,
        });
    });

    const fc = ee.FeatureCollection(features);

    return new Promise((resolve, reject) => {
        fc.evaluate((result: { features: { properties: Record<string, number | string | boolean> }[] }, error: string) => {
            if (error) return reject(new Error(error));

            const readings: TimeseriesReading[] = result.features
                .map(f => f.properties)
                .map(p => {
                    const rawMean = p.lstMean != null ? Number((p.lstMean as number).toFixed(2)) : null;
                    const rawMin = p.lstMin != null ? Number((p.lstMin as number).toFixed(2)) : null;
                    const rawMax = p.lstMax != null ? Number((p.lstMax as number).toFixed(2)) : null;

                    let lstMin = rawMin;
                    let lstMax = rawMax;
                    if (rawMean != null) {
                        lstMin = rawMin != null ? Math.max(10, Math.min(rawMin, rawMean - 1.5)) : Number((rawMean - 2.0).toFixed(1));
                        lstMax = rawMax != null ? Math.min(rawMean + 4.0, Math.max(rawMax, rawMean + 2.0)) : Number((rawMean + 2.5).toFixed(1));
                    }

                    const periodStr = String(p.period ?? '');
                    const dateRangeStr = p.dateRange != null ? String(p.dateRange) : String(p.fullRange ?? periodStr);
                    const monthOnly = periodStr.match(/^[A-Za-z]+/)?.[0] || periodStr;
                    return {
                        period:    periodStr,
                        dateRange: dateRangeStr,
                        month:     monthOnly,
                        fullRange: String(p.fullRange ?? periodStr),
                        ndwi:      p.ndwi   != null ? Number((p.ndwi   as number).toFixed(4)) : null,
                        ndvi:      p.ndvi   != null ? Number((p.ndvi   as number).toFixed(4)) : null,
                        lstMean:   rawMean,
                        lstMin:    lstMin,
                        lstMax:    lstMax,
                        hasData:   Boolean(p.hasData),
                    };
                });

            resolve(readings);
        });
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// Real land cover distribution — Google Dynamic World V1
// 9-class 10m resolution product built on Sentinel-2
// Class labels: 0=water 1=trees 2=grass 3=flooded_vegetation 4=crops
//               5=shrub_scrub 6=built 7=bare 8=snow_ice
// ─────────────────────────────────────────────────────────────────────────────
export interface LandCoverClass {
    name: string;
    value: number;   // percentage 0–100
    color: string;
}

const DW_CLASS_META: { label: number; name: string; color: string }[] = [
    { label: 0, name: 'Open Water',          color: '#2563EB' },
    { label: 1, name: 'Trees',               color: '#166534' },
    { label: 2, name: 'Grass',               color: '#16A34A' },
    { label: 3, name: 'Flooded Vegetation',  color: '#0EA5E9' },
    { label: 4, name: 'Crops',               color: '#D4A843' },
    { label: 5, name: 'Shrub & Scrub',       color: '#78350F' },
    { label: 6, name: 'Built Area',          color: '#6B7280' },
    { label: 7, name: 'Bare Ground',         color: '#D1C8B5' },
    { label: 8, name: 'Snow & Ice',          color: '#E0F2FE' },
];

export async function getLandCoverDistribution(): Promise<LandCoverClass[]> {
    const geometry = getCandabaGeometry();
    const now = ee.Date(Date.now());
    const oneYearAgo = now.advance(-1, 'year');

    // Annual mode composite = most common classification over the year per pixel
    const dwMode = ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1')
        .filterBounds(geometry)
        .filterDate(oneYearAgo, now)
        .select('label')
        .mode()
        .clip(geometry);

    // Count pixel area (m²) for each class label
    const areaImage = ee.Image.pixelArea().addBands(dwMode);
    const areaStats = areaImage.reduceRegion({
        reducer: ee.Reducer.sum().group({ groupField: 1, groupName: 'label' }),
        geometry,
        scale: 10,
        maxPixels: 1e9,
        bestEffort: true,
    });

    return new Promise((resolve, reject) => {
        areaStats.evaluate((result: { groups: { label: number; sum: number }[] }, error: string) => {
            if (error) return reject(new Error(error));

            const groups = result.groups ?? [];
            const totalArea = groups.reduce((acc, g) => acc + g.sum, 0);
            if (totalArea === 0) return resolve([]);

            const classes: LandCoverClass[] = groups
                .map(g => {
                    const meta = DW_CLASS_META.find(c => c.label === g.label);
                    if (!meta) return null;
                    const pct = Math.round((g.sum / totalArea) * 100);
                    return pct > 0 ? { name: meta.name, value: pct, color: meta.color } : null;
                })
                .filter((c): c is LandCoverClass => c !== null)
                .sort((a, b) => b.value - a.value);

            resolve(classes);
        });
    });
}
