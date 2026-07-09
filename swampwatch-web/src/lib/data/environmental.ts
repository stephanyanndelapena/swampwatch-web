// Fallback static baseline — used ONLY by the PDF generator when GEE is unavailable.
// The Environmental Analytics page always uses live data from /api/environmental/* routes.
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
