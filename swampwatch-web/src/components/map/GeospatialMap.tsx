'use client';

import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Polygon, Marker, Popup, Circle } from 'react-leaflet';
import L from 'leaflet';
import { BirdObservation } from '@/lib/ebird/client';
import { AlertTriangle, ShieldAlert } from 'lucide-react';

interface GeospatialMapProps {
    layer: 'truecolor' | 'ndwi' | 'ndvi' | 'lst' | 'none';
    opacity: number;
    showBoundary: boolean;
    showPins: boolean;
    showThreatZones: boolean;
    showHeatmap: boolean;
    recentBirds: BirdObservation[];
    alertThreshold: number;
}

// Fix missing marker icons
const DefaultIcon = L.icon({
    iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
    iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
    shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

const CANDABA_POLYGON: [number, number][] = [
    [15.16, 120.65],
    [15.16, 120.75],
    [15.05, 120.75],
    [15.05, 120.65],
    [15.16, 120.65]
];

export default function GeospatialMap({
    layer,
    opacity,
    showBoundary,
    showPins,
    showThreatZones,
    showHeatmap,
    recentBirds,
    alertThreshold
}: GeospatialMapProps) {
    const [tileUrl, setTileUrl] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let isMounted = true;

        if (layer === 'none') {
            Promise.resolve().then(() => {
                if (isMounted) setTileUrl(null);
            });
            return;
        }

        Promise.resolve().then(() => {
            if (isMounted) {
                setLoading(true);
                setTileUrl(null); // Clear previous overlay to avoid visual lag
            }
        });

        fetch(`/api/map-tiles?layer=${layer}`)
            .then(res => res.json())
            .then(data => {
                if (isMounted && data.urlFormat) {
                    setTileUrl(data.urlFormat);
                }
            })
            .catch(err => console.error("Map tile error:", err))
            .finally(() => {
                if (isMounted) setLoading(false);
            });

        return () => { isMounted = false; };
    }, [layer]);

    const getHeatColor = (count: number) => {
        if (count >= alertThreshold * 2) return '#FF007F'; // Neon Pink (High)
        if (count >= alertThreshold) return '#FFEA00'; // Neon Yellow (Medium)
        return '#00FFFF'; // Neon Cyan (Low)
    };

    return (
        <div className="relative w-full h-full min-h-[500px] md:min-h-[600px] rounded-2xl overflow-hidden border border-sw-gray-200 shadow-sm">
            {loading && (
                <div className="absolute inset-0 z-[1000] bg-white/50 backdrop-blur-sm flex flex-col items-center justify-center">
                    <div className="w-9 h-9 border-4 border-sw-primary border-t-transparent rounded-full animate-spin"></div>
                    <span className="mt-2 text-sm font-semibold text-sw-gray-800 drop-shadow-md">Streaming GEE Raster Overlay...</span>
                </div>
            )}

            {/* Neon Intensity Scale Legend */}
            {showHeatmap && (
                <div className="absolute bottom-4 left-4 z-[1000] bg-white/95 p-3 rounded-lg shadow-md border border-sw-gray-200 backdrop-blur-sm max-w-[180px]">
                    <h5 className="text-[10px] font-bold text-sw-gray-900 uppercase tracking-wider mb-2 flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-sw-primary animate-pulse" />
                        Neon Hotspot Intensity
                    </h5>
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-[9px] font-bold text-sw-gray-600">
                            <span className="w-3.5 h-3.5 rounded bg-[#FF007F] opacity-90 inline-block border border-white shrink-0" />
                            High (&ge; {alertThreshold * 2} birds)
                        </div>
                        <div className="flex items-center gap-2 text-[9px] font-bold text-sw-gray-600">
                            <span className="w-3.5 h-3.5 rounded bg-[#FFEA00] opacity-90 inline-block border border-white shrink-0" />
                            Medium ({alertThreshold} - {alertThreshold * 2 - 1})
                        </div>
                        <div className="flex items-center gap-2 text-[9px] font-bold text-sw-gray-600">
                            <span className="w-3.5 h-3.5 rounded bg-[#00FFFF] opacity-90 inline-block border border-white shrink-0" />
                            Low (1 - {alertThreshold - 1})
                        </div>
                    </div>
                </div>
            )}

            <MapContainer
                center={[15.104, 120.7]}
                zoom={12}
                scrollWheelZoom={true}
                style={{ width: '100%', height: '100%', minHeight: '500px', zIndex: 1 }}
                attributionControl={false}
            >
                {/* ESRI World Imagery Base Layer */}
                <TileLayer
                    url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                    maxZoom={19}
                />

                {/* Candaba Swamp Boundary Polygon */}
                {showBoundary && (
                    <Polygon
                        positions={CANDABA_POLYGON}
                        pathOptions={{
                            color: '#2563EB',
                            weight: 2,
                            fillOpacity: 0.05,
                            fillColor: '#2563EB',
                            dashArray: '6, 6'
                        }}
                    />
                )}

                {/* Earth Engine Overlay */}
                {tileUrl && (
                    <TileLayer
                        key={tileUrl}
                        url={tileUrl}
                        opacity={opacity}
                        maxZoom={19}
                        zIndex={100}
                    />
                )}

                {/* Validated Bird-Sighting Pins */}
                {showPins && recentBirds && recentBirds.map((bird, idx) => (
                    <Marker key={`pin-${idx}`} position={[bird.lat, bird.lng]}>
                        <Popup>
                            <div className="font-sans p-1">
                                <h4 className="font-bold text-sm text-sw-gray-900 m-0">{bird.comName}</h4>
                                <p className="italic text-xs text-sw-gray-500 m-0">{bird.sciName}</p>
                                <div className="mt-2 pt-1 border-t border-sw-gray-100 text-xs text-sw-gray-600 space-y-0.5">
                                    <div><strong>Observed Count:</strong> {bird.howMany || 1} birds</div>
                                    <div><strong>Date:</strong> {new Date(bird.obsDt).toLocaleDateString()}</div>
                                    <div><strong>Location:</strong> {bird.locName}</div>
                                </div>
                            </div>
                        </Popup>
                    </Marker>
                ))}

                {/* Threat Alert Zones */}
                {showThreatZones && recentBirds && recentBirds
                    .filter(bird => (bird.howMany || 1) >= alertThreshold)
                    .map((bird, idx) => (
                        <Circle
                            key={`threat-${idx}`}
                            center={[bird.lat, bird.lng]}
                            radius={800} // fixed radius 800m
                            pathOptions={{
                                color: '#EF4444',
                                fillColor: '#EF4444',
                                fillOpacity: 0.15,
                                weight: 1.5,
                                dashArray: '4, 4'
                            }}
                        >
                            <Popup>
                                <div className="font-sans text-xs text-sw-gray-700">
                                    <div className="flex items-center gap-1.5 text-sw-error font-bold mb-1">
                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                        High Density Threat Alert
                                    </div>
                                    <div><strong>Species:</strong> {bird.comName}</div>
                                    <div><strong>Count:</strong> {bird.howMany} birds (&ge; Threshold {alertThreshold})</div>
                                </div>
                            </Popup>
                        </Circle>
                    ))}

                {/* Bird Hotspot Heatmap */}
                {showHeatmap && recentBirds && recentBirds.map((bird, idx) => {
                    const count = bird.howMany || 1;
                    const color = getHeatColor(count);
                    const outerRadius = 500 + count * 50;
                    const innerRadius = 200 + count * 20;

                    return (
                        <div key={`heatmap-group-${idx}`}>
                            {/* Outer Glow Heat Circle */}
                            <Circle
                                center={[bird.lat, bird.lng]}
                                radius={outerRadius}
                                pathOptions={{
                                    color: 'transparent',
                                    fillColor: color,
                                    fillOpacity: 0.12,
                                    interactive: false
                                }}
                            />
                            {/* Inner Heat Core Circle */}
                            <Circle
                                center={[bird.lat, bird.lng]}
                                radius={innerRadius}
                                pathOptions={{
                                    color: color,
                                    fillColor: color,
                                    fillOpacity: 0.38,
                                    weight: 1.5,
                                    interactive: false
                                }}
                            />
                        </div>
                    );
                })}
            </MapContainer>
        </div>
    );
}
