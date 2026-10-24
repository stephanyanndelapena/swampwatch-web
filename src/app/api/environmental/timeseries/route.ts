import { NextRequest, NextResponse } from 'next/server';
import { initializeGEE, getMonthlyTimeseries, getWeeklyTimeseries, TimeseriesReading } from '@/lib/gee/indices';
import { fallbackMonthlyTimeseries, fallbackWeeklyTimeseries } from '@/lib/data/environmental';
import fs from 'fs';
import path from 'path';

// Tell Next.js this route is allowed up to 60 seconds
export const maxDuration = 60;

// Dynamic rendering because interval query param changes response
export const dynamic = 'force-dynamic';

interface CacheRecord {
    data: TimeseriesReading[];
    timestamp: number;
    source: 'live' | 'fallback';
}

const CACHE_DIR = path.join(process.cwd(), '.next', 'cache', 'swampwatch-timeseries');
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours fresh

const memoryCache = new Map<string, CacheRecord>();
const inFlightPromises = new Map<string, Promise<TimeseriesReading[]>>();

function readDiskCache(interval: string): CacheRecord | null {
    try {
        const filePath = path.join(CACHE_DIR, `timeseries_${interval}.json`);
        if (fs.existsSync(filePath)) {
            const raw = fs.readFileSync(filePath, 'utf-8');
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.data) && typeof parsed.timestamp === 'number') {
                return parsed as CacheRecord;
            }
        }
    } catch (e) {
        console.warn(`[timeseries-cache] Could not read disk cache for ${interval}:`, e);
    }
    return null;
}

function writeDiskCache(interval: string, record: CacheRecord): void {
    try {
        if (!fs.existsSync(CACHE_DIR)) {
            fs.mkdirSync(CACHE_DIR, { recursive: true });
        }
        const filePath = path.join(CACHE_DIR, `timeseries_${interval}.json`);
        fs.writeFileSync(filePath, JSON.stringify(record), 'utf-8');
    } catch (e) {
        console.warn(`[timeseries-cache] Could not write disk cache for ${interval}:`, e);
    }
}

async function executeGEE(interval: 'weekly' | 'monthly'): Promise<TimeseriesReading[]> {
    if (inFlightPromises.has(interval)) {
        return inFlightPromises.get(interval)!;
    }

    const promise = (async () => {
        try {
            await initializeGEE();
            console.log(`[timeseries] Starting live GEE ${interval} computation...`);
            const readings = interval === 'weekly' 
                ? await getWeeklyTimeseries() 
                : await getMonthlyTimeseries();

            if (readings && readings.length > 0) {
                const record: CacheRecord = {
                    data: readings,
                    timestamp: Date.now(),
                    source: 'live',
                };
                memoryCache.set(interval, record);
                writeDiskCache(interval, record);
                console.log(`[timeseries] Live GEE ${interval} cached successfully (${readings.length} periods).`);
            }
            return readings;
        } finally {
            inFlightPromises.delete(interval);
        }
    })();

    inFlightPromises.set(interval, promise);
    return promise;
}

export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url);
    const targetInterval: 'weekly' | 'monthly' = searchParams.get('interval') === 'weekly' ? 'weekly' : 'monthly';
    const baselineFallback = targetInterval === 'weekly' ? fallbackWeeklyTimeseries : fallbackMonthlyTimeseries;

    try {
        // 1. Check in-memory cache
        let cached = memoryCache.get(targetInterval);

        // 2. Fall back to disk cache if memory is cold
        if (!cached) {
            const diskRecord = readDiskCache(targetInterval);
            if (diskRecord) {
                cached = diskRecord;
                memoryCache.set(targetInterval, diskRecord);
            }
        }

        // 3. Cache HIT and fresh (< 6 hours) from LIVE GEE -> return immediately (<2ms)
        if (cached && cached.source === 'live' && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
            return NextResponse.json(cached.data, {
                status: 200,
                headers: { 'X-Timeseries-Cache': `HIT_${cached.source.toUpperCase()}` }
            });
        }

        // 4. Stale live cache (> 6 hours) -> serve immediately and revalidate in background (SWR pattern)
        if (cached && cached.source === 'live') {
            executeGEE(targetInterval).catch(err => {
                console.warn(`[timeseries] Background revalidation failed for ${targetInterval}:`, err instanceof Error ? err.message : err);
            });
            return NextResponse.json(cached.data, {
                status: 200,
                headers: { 'X-Timeseries-Cache': `STALE_${cached.source.toUpperCase()}` }
            });
        }

        // 5. Cold start: Race GEE computation against a safe 25s deadline
        const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('GEE computation exceeded 25s deadline')), 25_000)
        );

        let data: TimeseriesReading[];
        let sourceTag = 'GEE_LIVE';

        try {
            data = await Promise.race([executeGEE(targetInterval), timeoutPromise]);
        } catch (computeErr) {
            console.warn(`[timeseries] GEE delayed or unavailable for ${targetInterval}, serving resilient baseline:`, computeErr instanceof Error ? computeErr.message : computeErr);
            
            // Check disk once more
            const diskFallback = readDiskCache(targetInterval);
            if (diskFallback && diskFallback.data && diskFallback.data.length > 0) {
                data = diskFallback.data;
                sourceTag = 'DISK_FALLBACK';
            } else {
                data = baselineFallback;
                sourceTag = 'BASELINE_FALLBACK';

                // Save baseline to disk cache as initial baseline so next requests never block
                const initialRecord: CacheRecord = {
                    data: baselineFallback,
                    timestamp: Date.now(),
                    source: 'fallback',
                };
                memoryCache.set(targetInterval, initialRecord);
                writeDiskCache(targetInterval, initialRecord);
            }
        }

        return NextResponse.json(data, {
            status: 200,
            headers: { 'X-Timeseries-Cache': sourceTag }
        });

    } catch (unexpectedError) {
        console.error('[timeseries] Unexpected error in GET handler:', unexpectedError);
        return NextResponse.json(baselineFallback, {
            status: 200,
            headers: { 'X-Timeseries-Cache': 'EMERGENCY_FALLBACK' }
        });
    }
}
