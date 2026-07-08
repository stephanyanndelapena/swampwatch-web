export type HealthStatus = 'STABLE' | 'MODERATE' | 'DEGRADED' | 'CRITICAL';

export interface HealthScoreResult {
    score: number;
    status: HealthStatus;
    color: string;
}

/**
 * Normalizes an environmental index to a 0-100 scale.
 * NDVI typical range: -1 to 1 (Healthy vegetation usually > 0.3)
 * NDWI typical range: -1 to 1 (Water usually > 0.0)
 * LST typical range: 15 to 45 Celsius
 */
function normalizeMetric(value: number, type: 'NDVI' | 'NDWI' | 'LST'): number {
    switch (type) {
        case 'NDVI':
            // Scale -1 to 1 into 0 to 100. Actually, let's map 0 to 1 to 0-100.
            return Math.max(0, Math.min(100, ((value + 1) / 2) * 100));
        case 'NDWI':
            return Math.max(0, Math.min(100, ((value + 1) / 2) * 100));
        case 'LST':
            // Lower temperature is generally better for a swamp (less drying). 
            // Mapping 20C to 100 score, 40C to 0 score.
            return Math.max(0, Math.min(100, 100 - ((value - 20) / 20) * 100));
        default:
            return 0;
    }
}

export function calculateHealthScore(ndvi: number, ndwi: number, lst: number): HealthScoreResult {
    const normNDVI = normalizeMetric(ndvi, 'NDVI');
    const normNDWI = normalizeMetric(ndwi, 'NDWI');
    const normLST = normalizeMetric(lst, 'LST');

    // Formula weights: NDVI 40%, NDWI 35%, LST 25%
    const score = Math.round((normNDVI * 0.40) + (normNDWI * 0.35) + (normLST * 0.25));

    let status: HealthStatus;
    let color: string;

    if (score >= 80) {
        status = 'STABLE';
        color = '#16A34A'; // green
    } else if (score >= 60) {
        status = 'MODERATE';
        color = '#F59E0B'; // yellow
    } else if (score >= 40) {
        status = 'DEGRADED';
        color = '#F97316'; // orange
    } else {
        status = 'CRITICAL';
        color = '#DC2626'; // red
    }

    return { score, status, color };
}
