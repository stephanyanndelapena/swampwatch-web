'use client';

import { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Polygon, Marker, Popup, Circle, LayerGroup, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertTriangle, ShieldAlert } from 'lucide-react';

export interface UnifiedPin {
    id: string;
    source: 'ebird' | 'swampwatch';
    lat: number;
    lng: number;
    commonName: string;
    scientificName: string;
    count: number;
    date: string;
    location: string;
    imageUrl?: string;
    confidence?: number;
    description?: string;
}

interface GeospatialMapProps {
    layer: 'truecolor' | 'ndwi' | 'ndvi' | 'lst' | 'none';
    opacity: number;
    showBoundary: boolean;
    showPins: boolean;
    showThreatZones: boolean;
    showHeatmap: boolean;
    pins: UnifiedPin[];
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

// Custom anchor pin layouts
let eBirdIcon: L.DivIcon | undefined;
let swampWatchIcon: L.DivIcon | undefined;

if (typeof window !== 'undefined') {
    eBirdIcon = L.divIcon({
        html: `<div class="w-8 h-8 rounded-full bg-blue-500 border-2 border-white flex items-center justify-center shadow-lg text-white animate-fade-in">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-map-pin"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
        </div>`,
        className: 'custom-pin-ebird',
        iconSize: [32, 32],
        iconAnchor: [16, 32],
        popupAnchor: [0, -32]
    });

    swampWatchIcon = L.divIcon({
        html: `<div class="w-8 h-8 rounded-full bg-[#7B0000] border-2 border-white flex items-center justify-center shadow-lg text-white animate-fade-in">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-database"><path d="M3 5V19c0 1.66 4 3 9 3s9-1.34 9-3V5"/><path d="M21 5c0 1.66-4 3-9 3S3 6.66 3 5"/><path d="M21 12c0 1.66-4 3-9 3S3 13.66 3 12"/></svg>
        </div>`,
        className: 'custom-pin-swampwatch',
        iconSize: [32, 32],
        iconAnchor: [16, 32],
        popupAnchor: [0, -32]
    });
}

export const CANDABA_BOUNDS: [[number, number], [number, number]] = [
    [14.96, 120.66], // Southwest coordinates
    [15.22, 120.91]  // Northeast coordinates
];
export const CANDABA_CENTER: [number, number] = [15.095, 120.785];

// Detailed outer perimeter boundary covering the entire Candaba Swamp / Pinac Wetland Basin
export const CANDABA_SWAMP_BOUNDARY: [number, number][] = [
    [15.168, 120.725],
    [15.182, 120.742],
    [15.191, 120.768],
    [15.196, 120.785],
    [15.192, 120.808],
    [15.181, 120.835],
    [15.169, 120.856],
    [15.155, 120.872],
    [15.138, 120.884],
    [15.115, 120.888],
    [15.092, 120.885],
    [15.074, 120.876],
    [15.053, 120.869],
    [15.032, 120.858],
    [15.012, 120.842],
    [14.998, 120.824],
    [14.992, 120.802],
    [14.996, 120.778],
    [15.008, 120.755],
    [15.025, 120.732],
    [15.044, 120.712],
    [15.068, 120.698],
    [15.092, 120.692],
    [15.118, 120.696],
    [15.139, 120.708],
    [15.155, 120.718],
    [15.168, 120.725]
];

// Internal ecological and administrative sectors within Candaba Swamp (sub-boundary divisions)
export interface WetlandSector {
    id: string;
    name: string;
    classification: string;
    description: string;
    polygon: [number, number][];
}

export const CANDABA_SUB_SECTORS: WetlandSector[] = [
    {
        id: 'central-pinac',
        name: 'Pinac Core Bird Sanctuary',
        classification: 'Core Protected Marshland',
        description: 'Primary roosting and foraging basin for migratory waterbirds and endemic waterfowl.',
        polygon: [
            [15.080, 120.730],
            [15.140, 120.730],
            [15.140, 120.820],
            [15.080, 120.820],
            [15.080, 120.730]
        ]
    },
    {
        id: 'north-marsh',
        name: 'North Marsh & Cabiao Floodplain',
        classification: 'Upper Wetland Catchment',
        description: 'Seasonal flood retention basin & wetland-agricultural transition corridor.',
        polygon: [
            [15.140, 120.730],
            [15.168, 120.725],
            [15.182, 120.742],
            [15.191, 120.768],
            [15.196, 120.785],
            [15.192, 120.808],
            [15.181, 120.835],
            [15.169, 120.856],
            [15.140, 120.820],
            [15.140, 120.730]
        ]
    },
    {
        id: 'east-pinac',
        name: 'East Pinac & Maasim River Buffer',
        classification: 'Eastern Lowland Siltation Zone',
        description: 'Natural siltation traps, freshwater marshes, and eastern avian feeding flats.',
        polygon: [
            [15.080, 120.820],
            [15.140, 120.820],
            [15.169, 120.856],
            [15.155, 120.872],
            [15.138, 120.884],
            [15.115, 120.888],
            [15.092, 120.885],
            [15.074, 120.876],
            [15.053, 120.869],
            [15.045, 120.820],
            [15.080, 120.820]
        ]
    },
    {
        id: 'south-paligui',
        name: 'South Paligui & Baliuag Floodway',
        classification: 'Southern Drainage & Marsh Spillway',
        description: 'Southern flood discharge channel into Pampanga River delta.',
        polygon: [
            [15.045, 120.730],
            [15.080, 120.730],
            [15.080, 120.820],
            [15.045, 120.820],
            [15.032, 120.858],
            [15.012, 120.842],
            [14.998, 120.824],
            [14.992, 120.802],
            [14.996, 120.778],
            [15.008, 120.755],
            [15.025, 120.732],
            [15.045, 120.730]
        ]
    },
    {
        id: 'west-pampanga',
        name: 'Poblacion - Pampanga Riverine Belt',
        classification: 'Riverine Embankment Zone',
        description: 'Western dyke perimeter, aquaculture ponds, and community conservation areas.',
        polygon: [
            [15.045, 120.730],
            [15.080, 120.730],
            [15.140, 120.730],
            [15.168, 120.725],
            [15.155, 120.718],
            [15.139, 120.708],
            [15.118, 120.696],
            [15.092, 120.692],
            [15.068, 120.698],
            [15.044, 120.712],
            [15.045, 120.730]
        ]
    }
];

function AutoFitBounds({ pins }: { pins: UnifiedPin[] }) {
    const map = useMap();
    const hasFitRef = useRef(false);
    const prevPinsLengthRef = useRef(pins.length);

    useEffect(() => {
        if (!map) return;

        // Reset fits if pins length changes
        if (pins.length !== prevPinsLengthRef.current) {
            hasFitRef.current = false;
            prevPinsLengthRef.current = pins.length;
        }

        if (pins && pins.length > 0 && !hasFitRef.current) {
            const validPins = pins.filter(p => 
                typeof p.lat === 'number' && !isNaN(p.lat) && 
                typeof p.lng === 'number' && !isNaN(p.lng) &&
                p.lat >= 14.96 && p.lat <= 15.22 &&
                p.lng >= 120.66 && p.lng <= 120.91
            );

            const timer = setTimeout(() => {
                try {
                    const container = map.getContainer();
                    if (!container || !container.parentElement) return;

                    if (validPins.length > 0) {
                        const bounds = L.latLngBounds(validPins.map(p => [p.lat, p.lng]));
                        if (bounds.isValid()) {
                            map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14, animate: false });
                            hasFitRef.current = true;
                            return;
                        }
                    }
                    map.setView(CANDABA_CENTER, 12.5, { animate: false });
                    hasFitRef.current = true;
                } catch (err) {
                    console.warn("AutoFitBounds caught error:", err);
                }
            }, 100);

            return () => clearTimeout(timer);
        }
    }, [pins, map]);

    return null;
}

const clientTileUrlCache = new Map<string, string>();

export default function GeospatialMap({
    layer,
    opacity,
    showBoundary,
    showPins,
    showThreatZones,
    showHeatmap,
    pins,
    alertThreshold
}: GeospatialMapProps) {
    const [tileUrl, setTileUrl] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let isMounted = true;

        if (layer === 'none') {
            setTileUrl(null);
            setLoading(false);
            return;
        }

        // Instant switch if already cached on client
        if (clientTileUrlCache.has(layer)) {
            setTileUrl(clientTileUrlCache.get(layer)!);
            setLoading(false);
            return;
        }

        setLoading(true);

        fetch(`/api/map-tiles?layer=${layer}`)
            .then(res => res.json())
            .then(data => {
                if (isMounted && data.urlFormat) {
                    clientTileUrlCache.set(layer, data.urlFormat);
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
                center={CANDABA_CENTER}
                zoom={13}
                minZoom={12}
                maxZoom={18}
                maxBounds={CANDABA_BOUNDS}
                maxBoundsViscosity={1.0}
                scrollWheelZoom={true}
                style={{ width: '100%', height: '100%', minHeight: '500px', zIndex: 1 }}
                attributionControl={false}
            >
                {/* Auto center and fit bounds of existing pins */}
                <AutoFitBounds pins={pins} />

                {/* ESRI World Imagery Base Layer */}
                <TileLayer
                    url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                    maxZoom={19}
                />

                {/* Candaba Swamp Outer Geographic Boundary & Sub-sector Divisions (Red Contour Line) */}
                {showBoundary && (
                    <LayerGroup>
                        {/* Internal Sub-sector Divisions */}
                        {CANDABA_SUB_SECTORS.map((sector) => (
                            <Polygon
                                key={sector.id}
                                positions={sector.polygon}
                                pathOptions={{
                                    color: '#475569',
                                    weight: 1.2,
                                    fillOpacity: 0.03,
                                    fillColor: '#3B82F6',
                                    dashArray: '4, 4'
                                }}
                            >
                                <Tooltip sticky direction="top">
                                    <div className="font-sans text-xs p-1">
                                        <p className="font-bold text-sw-gray-900 m-0">{sector.name}</p>
                                        <p className="text-[10px] text-blue-600 font-semibold m-0">{sector.classification}</p>
                                        <p className="text-[9px] text-sw-gray-500 m-0 mt-0.5 max-w-[200px] leading-tight">{sector.description}</p>
                                    </div>
                                </Tooltip>
                            </Polygon>
                        ))}

                        {/* Outer Red Perimeter Boundary Line */}
                        <Polygon
                            positions={CANDABA_SWAMP_BOUNDARY}
                            pathOptions={{
                                color: '#DC2626',
                                weight: 3,
                                opacity: 0.95,
                                fillOpacity: 0.02,
                                fillColor: '#DC2626'
                            }}
                        >
                            <Tooltip sticky direction="top">
                                <div className="font-sans text-xs p-1">
                                    <p className="font-bold text-red-600 m-0">Candaba Swamp Wetland Basin</p>
                                    <p className="text-[10px] text-sw-gray-600 m-0">Important Bird Area (IBA PH006) · 32,000 ha</p>
                                </div>
                            </Tooltip>
                        </Polygon>
                    </LayerGroup>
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
                {showPins && (() => {
                    const coordCounts: Record<string, number> = {};
                    const jitteredPins = (pins || []).map((pin) => {
                        const key = `${pin.lat.toFixed(5)},${pin.lng.toFixed(5)}`;
                        if (coordCounts[key] === undefined) {
                            coordCounts[key] = 0;
                            return pin;
                        }
                        coordCounts[key]++;
                        
                        // Jitter overlapping pins in circular spread (~15 meters offset)
                        const offset = 0.00015;
                        const angle = (coordCounts[key] * 2 * Math.PI) / 8;
                        return {
                            ...pin,
                            lat: pin.lat + Math.sin(angle) * offset,
                            lng: pin.lng + Math.cos(angle) * offset
                        };
                    });

                    return jitteredPins.map((pin) => {
                        const markerIcon = pin.source === 'ebird' ? eBirdIcon : swampWatchIcon;
                        return (
                            <Marker 
                                key={pin.id} 
                                position={[pin.lat, pin.lng]}
                                icon={markerIcon}
                            >
                                <Popup>
                                    {pin.source === 'ebird' ? (
                                        <div className="font-sans p-1.5 min-w-[200px]">
                                            <div className="flex items-center gap-1.5 mb-1.5">
                                                <span className="bg-blue-100 text-blue-800 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider">
                                                    eBird Registry
                                                </span>
                                            </div>
                                            <h4 className="font-bold text-sm text-sw-gray-900 m-0 leading-tight">{pin.commonName}</h4>
                                            <p className="italic text-[11px] text-sw-gray-500 m-0 mt-0.5">{pin.scientificName}</p>
                                            <div className="mt-3 pt-2 border-t border-sw-gray-100 text-[11px] text-sw-gray-600 space-y-1">
                                                <div><strong>Observed Count:</strong> {pin.count} birds</div>
                                                <div><strong>Date:</strong> {new Date(pin.date).toLocaleDateString()}</div>
                                                <div><strong>Location:</strong> {pin.location}</div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="font-sans p-0 min-w-[240px] max-w-[280px]">
                                            <div className="flex items-center gap-1.5 px-3 py-2 border-b border-sw-gray-100">
                                                <span className="bg-[#7B0000]/10 text-[#7B0000] text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider">
                                                    SwampWatch Sighting
                                                </span>
                                            </div>
                                            {pin.imageUrl && (
                                                <div className="w-full h-28 bg-sw-gray-150 relative overflow-hidden">
                                                    <img 
                                                        src={pin.imageUrl} 
                                                        alt={pin.commonName}
                                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                    />
                                                    <span className="absolute top-2 left-2 bg-green-500/90 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                                                        {pin.confidence}% match
                                                    </span>
                                                </div>
                                            )}
                                            <div className="p-3">
                                                <h4 className="font-bold text-sm text-sw-gray-900 m-0 leading-tight">{pin.commonName}</h4>
                                                <p className="italic text-[11px] text-sw-gray-500 m-0 mt-0.5">{pin.scientificName}</p>
                                                <div className="mt-3 pt-2 border-t border-sw-gray-100 text-[11px] text-sw-gray-600 space-y-1">
                                                    <div><strong>Observed Count:</strong> {pin.count || 1} bird(s)</div>
                                                    <div><strong>Date:</strong> {new Date(pin.date).toLocaleDateString()}</div>
                                                    <div><strong>Location:</strong> {pin.location}</div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </Popup>
                            </Marker>
                        );
                    });
                })()}

                {/* Threat Alert Zones */}
                {showThreatZones && pins && pins
                    .filter(pin => pin.count >= alertThreshold)
                    .map((pin) => (
                        <Circle
                            key={`threat-${pin.id}`}
                            center={[pin.lat, pin.lng]}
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
                                    <div><strong>Species:</strong> {pin.commonName}</div>
                                    <div><strong>Count:</strong> {pin.count} birds (&ge; Threshold {alertThreshold})</div>
                                </div>
                            </Popup>
                        </Circle>
                    ))}

                {/* Bird Hotspot Heatmap */}
                {showHeatmap && pins && pins.map((pin) => {
                    const count = pin.count || 1;
                    const color = getHeatColor(count);
                    const outerRadius = 500 + count * 50;
                    const innerRadius = 200 + count * 20;

                    return (
                        <LayerGroup key={`heatmap-group-${pin.id}`}>
                            {/* Outer Glow Heat Circle */}
                            <Circle
                                center={[pin.lat, pin.lng]}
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
                                center={[pin.lat, pin.lng]}
                                radius={innerRadius}
                                pathOptions={{
                                    color: color,
                                    fillColor: color,
                                    fillOpacity: 0.38,
                                    weight: 1.5,
                                    interactive: false
                                }}
                            />
                        </LayerGroup>
                    );
                })}
            </MapContainer>
        </div>
    );
}
