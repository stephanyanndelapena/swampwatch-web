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

// Bounding box for Candaba Swamp: west: 120.65, south: 15.05, east: 120.75, north: 15.16
export const CANDABA_BBOX = [120.65, 15.05, 120.75, 15.16];

export function getLatestSentinelImage() {
    const geometry = ee.Geometry.Rectangle(CANDABA_BBOX);

    // Expand search to last 180 days and relax cloud threshold to 50% for high availability in tropical regions
    const collection = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
        .filterBounds(geometry)
        .filterDate(ee.Date(Date.now() - 180 * 24 * 60 * 60 * 1000), ee.Date(Date.now()))
        .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 50))
        .sort('system:time_start', false);

    return collection.first().clip(geometry);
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
            scale: 10,
            maxPixels: 1e9,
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

// ─────────────────────────────────────────────────────────────────────────────
// Real historical monthly timeseries — Sentinel-2 median composites
// Uses a single server-side FeatureCollection.evaluate() to avoid timeouts
// ─────────────────────────────────────────────────────────────────────────────
export interface MonthlyReading {
    month: string;
    ndwi: number | null;
    ndvi: number | null;
    lstMean: number | null;
    lstMin: number | null;
    lstMax: number | null;
    hasData: boolean;
}

// SCL cloud mask helper — masks clouds/shadows at pixel level using Sentinel-2 SCL band
// SCL values: 3=cloud shadow, 8=cloud medium, 9=cloud high, 10=thin cirrus, 11=snow
function maskS2Clouds(image: ReturnType<typeof ee.Image>) {
    const scl = image.select('SCL');
    const cloudMask = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10));
    return image.updateMask(cloudMask);
}

export async function getMonthlyTimeseries(): Promise<MonthlyReading[]> {
    const geometry = ee.Geometry.Rectangle(CANDABA_BBOX);
    const now = ee.Date(Date.now());

    // Offsets: [11, 10, ..., 0] months ago — oldest first so chart reads left→right
    const offsets = ee.List.sequence(11, 0, -1);

    // Single combined reducer: mean + minMax in ONE reduceRegion call per month
    // This replaces 36 GEE operations (3 reducers × 12 months) with just 12
    const combinedReducer = ee.Reducer.mean().combine({
        reducer2: ee.Reducer.minMax(),
        sharedInputs: true,
    });

    const features = offsets.map((offset: unknown) => {
        const monthStart = now
            .advance(ee.Number(offset as ReturnType<typeof ee.Number>).multiply(-1), 'month')
            .update(null, null, 1);
        const monthEnd = monthStart.advance(1, 'month');

        // Keep all images in the month — mask only cloudy pixels via SCL
        const monthCol = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
            .filterBounds(geometry)
            .filterDate(monthStart, monthEnd)
            .map(maskS2Clouds);

        const hasData = monthCol.size().gt(0);

        // Pixel-masked median composite for the month
        const composite = monthCol.median().clip(geometry);

        // Compute the three index bands
        const ndwi = composite.normalizedDifference(['B3', 'B8']).rename('NDWI');
        const ndvi = composite.normalizedDifference(['B8', 'B4']).rename('NDVI');
        const lst  = composite.select('B11').divide(100).rename('LST');
        const withBands = composite.addBands([ndwi, ndvi, lst]);

        // ONE reduce call — returns keys like: mean_NDWI, mean_NDVI, mean_LST, min_LST, max_LST …
        const stats = withBands.select(['NDWI', 'NDVI', 'LST']).reduceRegion({
            reducer: combinedReducer,
            geometry,
            scale: 20,        // 20m instead of 10m — ~4× fewer pixels, much faster
            maxPixels: 1e8,
            bestEffort: true,
        });

        return ee.Feature(null, {
            month:   monthStart.format('MMM'),
            ndwi:    stats.get('NDWI_mean'),
            ndvi:    stats.get('NDVI_mean'),
            lstMean: stats.get('LST_mean'),
            lstMin:  stats.get('LST_min'),
            lstMax:  stats.get('LST_max'),
            hasData,
        });
    });

    const fc = ee.FeatureCollection(features);

    return new Promise((resolve, reject) => {
        fc.evaluate((result: { features: { properties: Record<string, number | string | boolean> }[] }, error: string) => {
            if (error) return reject(new Error(error));

            // Reverse because offsets run 11→0 (oldest→newest in list order)
            const readings: MonthlyReading[] = result.features
                .map(f => f.properties)
                .reverse()
                .map(p => ({
                    month:   String(p.month ?? ''),
                    ndwi:    p.ndwi   != null ? Number((p.ndwi   as number).toFixed(4)) : null,
                    ndvi:    p.ndvi   != null ? Number((p.ndvi   as number).toFixed(4)) : null,
                    lstMean: p.lstMean != null ? Number((p.lstMean as number).toFixed(2)) : null,
                    lstMin:  p.lstMin  != null ? Number((p.lstMin  as number).toFixed(2)) : null,
                    lstMax:  p.lstMax  != null ? Number((p.lstMax  as number).toFixed(2)) : null,
                    hasData: Boolean(p.hasData),
                }));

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
    const geometry = ee.Geometry.Rectangle(CANDABA_BBOX);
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
