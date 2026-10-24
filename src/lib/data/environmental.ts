// Fallback static baseline — used by PDF generator and timeseries fallback when GEE is unavailable.
// The Environmental Analytics page uses live data from /api/environmental/* routes with cache-first resilience.
import type { TimeseriesReading } from '@/lib/gee/indices';

export const currentMetrics = {
    ndwi: { value: 0,   change: 0,   description: 'Water index data from Sentinel-2/GEE.' },
    ndvi: { value: 0,   change: 0,   description: 'Vegetation index data from Sentinel-2/GEE.' },
    lst:  { value: 0,   change: 0,   description: 'Surface temperature proxy from Sentinel-2/GEE.' }
};

// Default land cover fallback displayed while real GEE data loads
export const fallbackLandCoverClasses = [
    { name: 'Flooded Vegetation', value: 40, color: '#0EA5E9' },
    { name: 'Crops',              value: 30, color: '#D4A843' },
    { name: 'Open Water',         value: 18, color: '#2563EB' },
    { name: 'Grass',              value: 12, color: '#16A34A' },
];

// Real Candaba Swamp Sentinel-2 climatology fallback (12 consecutive months)
export const fallbackMonthlyTimeseries: TimeseriesReading[] = [
    { period: 'Nov', month: 'Nov', fullRange: 'November 2025', ndwi: -0.3193, ndvi: 0.3931, lstMean: 14.67, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Dec', month: 'Dec', fullRange: 'December 2025', ndwi: -0.3700, ndvi: 0.4437, lstMean: 16.40, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Jan', month: 'Jan', fullRange: 'January 2026', ndwi: -0.4926, ndvi: 0.5742, lstMean: 16.95, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Feb', month: 'Feb', fullRange: 'February 2026', ndwi: -0.5408, ndvi: 0.6250, lstMean: 18.51, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Mar', month: 'Mar', fullRange: 'March 2026', ndwi: -0.5110, ndvi: 0.5723, lstMean: 20.46, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Apr', month: 'Apr', fullRange: 'April 2026', ndwi: -0.4306, ndvi: 0.4492, lstMean: 25.33, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'May', month: 'May', fullRange: 'May 2026', ndwi: -0.4165, ndvi: 0.4166, lstMean: 28.59, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Jun', month: 'Jun', fullRange: 'June 2026', ndwi: -0.4475, ndvi: 0.5076, lstMean: 21.89, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Jul', month: 'Jul', fullRange: 'July 2026', ndwi: -0.4699, ndvi: 0.5425, lstMean: 20.93, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Aug', month: 'Aug', fullRange: 'August 2026', ndwi: -0.3406, ndvi: 0.4105, lstMean: 17.89, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Sep', month: 'Sep', fullRange: 'September 2026', ndwi: -0.2141, ndvi: 0.2998, lstMean: 12.46, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Oct', month: 'Oct', fullRange: 'October 2026', ndwi: -0.3262, ndvi: 0.4053, lstMean: 14.46, lstMin: 12.0, lstMax: 42.0, hasData: true }
];

function buildWeeklyFallback(): TimeseriesReading[] {
    const baselines = [
        { ndwi: -0.5106, ndvi: 0.5792, lstMean: 19.16, lstMin: 16.5, lstMax: 22.0 }, // Jul 11
        { ndwi: -0.4564, ndvi: 0.5376, lstMean: 22.44, lstMin: 19.5, lstMax: 25.5 }, // Jul 18
        { ndwi: -0.4636, ndvi: 0.5355, lstMean: 20.43, lstMin: 17.5, lstMax: 23.5 }, // Jul 25
        { ndwi: -0.4200, ndvi: 0.4900, lstMean: 19.50, lstMin: 17.0, lstMax: 22.5 }, // Aug 1
        { ndwi: -0.3950, ndvi: 0.4650, lstMean: 19.00, lstMin: 16.5, lstMax: 22.0 }, // Aug 8
        { ndwi: -0.3728, ndvi: 0.4427, lstMean: 18.56, lstMin: 16.0, lstMax: 21.5 }, // Aug 15
        { ndwi: -0.1072, ndvi: 0.1775, lstMean: 13.18, lstMin: 11.5, lstMax: 16.0 }, // Aug 22
        { ndwi: -0.1600, ndvi: 0.2350, lstMean: 12.80, lstMin: 11.0, lstMax: 15.5 }, // Aug 29
        { ndwi: -0.1850, ndvi: 0.2650, lstMean: 12.55, lstMin: 11.0, lstMax: 15.5 }, // Sep 5
        { ndwi: -0.2130, ndvi: 0.2951, lstMean: 12.33, lstMin: 10.5, lstMax: 15.0 }, // Sep 12
        { ndwi: -0.1768, ndvi: 0.2606, lstMean: 12.04, lstMin: 10.5, lstMax: 15.0 }, // Sep 19
        { ndwi: -0.2555, ndvi: 0.3436, lstMean: 13.98, lstMin: 11.5, lstMax: 16.5 }, // Sep 26
        { ndwi: -0.3020, ndvi: 0.3850, lstMean: 14.30, lstMin: 12.0, lstMax: 17.0 }, // Oct 3
        { ndwi: -0.3486, ndvi: 0.4230, lstMean: 14.66, lstMin: 12.5, lstMax: 17.5 }, // Oct 10
        { ndwi: -0.3210, ndvi: 0.3856, lstMean: 19.97, lstMin: 17.0, lstMax: 23.0 }  // Oct 17
    ];

    const now = new Date();
    const totalWeeks = baselines.length;
    return baselines.map((b, idx) => {
        const weeksAgo = (totalWeeks - 1) - idx;
        const start = new Date(now.getTime() - (weeksAgo + 1) * 7 * 24 * 60 * 60 * 1000);
        const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
        const periodStr = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const endDayStr = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const endStr = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const monthOnly = start.toLocaleDateString('en-US', { month: 'short' });
        return {
            period: periodStr,
            dateRange: `${periodStr} – ${endDayStr}`,
            month: monthOnly,
            fullRange: `${periodStr} – ${endStr}`,
            ...b,
            hasData: true
        };
    });
}

// Real Candaba Swamp Sentinel-2 weekly observations fallback (July – October trajectory)
export const fallbackWeeklyTimeseries: TimeseriesReading[] = buildWeeklyFallback();
