'use client';

import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, LayersControl, Polygon, Marker, Popup, LayerGroup, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import { BirdObservation } from '@/lib/ebird/client';
import { CANDABA_BOUNDS, CANDABA_CENTER, CANDABA_SWAMP_BOUNDARY, CANDABA_SUB_SECTORS } from './GeospatialMap';

export interface DashboardMapProps {
    layer: 'truecolor' | 'ndwi' | 'ndvi' | 'lst' | 'none';
    opacity: number;
    showBoundary: boolean;
    recentBirds: BirdObservation[];
    imageDate: string | null;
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

export default function DashboardMap({ layer, opacity, showBoundary, recentBirds, imageDate }: DashboardMapProps) {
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
                setTileUrl(null); // Clear previous overlay while loading the new one to avoid visual lag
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

    return (
        <div className="relative w-full h-full min-h-[420px] rounded-xl overflow-hidden border border-sw-gray-200">
            {loading && (
                <div className="absolute inset-0 z-[1000] bg-white/50 backdrop-blur-sm flex flex-col items-center justify-center">
                    <div className="w-8 h-8 border-4 border-sw-primary border-t-transparent rounded-full animate-spin"></div>
                    <span className="mt-2 text-sm font-medium text-sw-gray-700 shadow-white drop-shadow-md">Loading GEE Overlay...</span>
                </div>
            )}
            
            {imageDate && (
                <div className="absolute bottom-2 right-2 z-[1000] bg-white/90 px-3 py-1.5 rounded shadow text-xs font-medium text-sw-gray-700 pointer-events-none">
                    Data: {imageDate}
                </div>
            )}

            <MapContainer 
                center={CANDABA_CENTER} 
                zoom={12.5} 
                minZoom={12}
                maxZoom={18}
                maxBounds={CANDABA_BOUNDS}
                maxBoundsViscosity={1.0}
                scrollWheelZoom={false} 
                style={{ width: '100%', height: '100%', minHeight: '420px', zIndex: 1 }}
                attributionControl={false}
            >
                <LayersControl position="topright">
                    <LayersControl.BaseLayer checked name="Satellite View">
                        <TileLayer
                            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                            maxZoom={19}
                        />
                    </LayersControl.BaseLayer>
                    <LayersControl.BaseLayer name="Street View">
                        <TileLayer
                            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                            maxZoom={19}
                        />
                    </LayersControl.BaseLayer>
                </LayersControl>

                {/* Candaba Swamp Outer Geographic Boundary & Sub-sectors */}
                {showBoundary && (
                    <LayerGroup>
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
                                    </div>
                                </Tooltip>
                            </Polygon>
                        ))}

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
                                    <p className="text-[10px] text-sw-gray-600 m-0">Important Bird Area (IBA PH006)</p>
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

                {/* Bird Markers */}
                {recentBirds && recentBirds.map((bird, idx) => (
                    <Marker key={idx} position={[bird.lat, bird.lng]}>
                        <Popup>
                            <div className="font-sans">
                                <h4 className="font-bold text-sm m-0">{bird.comName}</h4>
                                <p className="italic text-xs text-gray-600 m-0">{bird.sciName}</p>
                                <div className="mt-2 text-xs">
                                    <strong>Count:</strong> {bird.howMany || 1}<br/>
                                    <strong>Date:</strong> {new Date(bird.obsDt).toLocaleDateString()}
                                </div>
                            </div>
                        </Popup>
                    </Marker>
                ))}
            </MapContainer>
        </div>
    );
}
