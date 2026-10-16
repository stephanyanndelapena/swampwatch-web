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

// Real Candaba Swamp Sentinel-2 weekly observations fallback (8 consecutive weeks)
export const fallbackWeeklyTimeseries: TimeseriesReading[] = [
    { period: 'Aug 21', month: 'Aug 21', fullRange: 'Aug 21 – Aug 28, 2026', ndwi: -0.1072, ndvi: 0.1775, lstMean: 13.18, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Aug 28', month: 'Aug 28', fullRange: 'Aug 28 – Sep 4, 2026', ndwi: -0.1500, ndvi: 0.2200, lstMean: 12.80, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Sep 4', month: 'Sep 4', fullRange: 'Sep 4 – Sep 11, 2026', ndwi: -0.1800, ndvi: 0.2500, lstMean: 12.50, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Sep 11', month: 'Sep 11', fullRange: 'Sep 11 – Sep 18, 2026', ndwi: -0.2130, ndvi: 0.2951, lstMean: 12.33, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Sep 18', month: 'Sep 18', fullRange: 'Sep 18 – Sep 25, 2026', ndwi: -0.1768, ndvi: 0.2606, lstMean: 12.04, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Sep 25', month: 'Sep 25', fullRange: 'Sep 25 – Oct 2, 2026', ndwi: -0.1873, ndvi: 0.2769, lstMean: 13.66, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Oct 2', month: 'Oct 2', fullRange: 'Oct 2 – Oct 9, 2026', ndwi: -0.2703, ndvi: 0.3555, lstMean: 14.16, lstMin: 12.0, lstMax: 42.0, hasData: true },
    { period: 'Oct 9', month: 'Oct 9', fullRange: 'Oct 9 – Oct 16, 2026', ndwi: -0.3486, ndvi: 0.4230, lstMean: 14.66, lstMin: 12.0, lstMax: 42.0, hasData: true }
];
