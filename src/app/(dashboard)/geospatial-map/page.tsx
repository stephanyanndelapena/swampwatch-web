'use client';

import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import {
    MapPin, ShieldCheck, ShieldAlert, Sliders, RefreshCw, Layers,
    Eye, Radio, Info
} from 'lucide-react';
import { createClient } from '@/app/lib/supabase/client';
import { User } from '@supabase/supabase-js';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { showToast } from '@/components/ui/Toast';
import { UnifiedPin } from '@/components/map/GeospatialMap';
import { getMergedSettings } from '@/app/lib/settings';

// Dynamically import GeospatialMap with no SSR to prevent Leaflet window errors
const GeospatialMap = dynamic(() => import('@/components/map/GeospatialMap'), {
    ssr: false,
    loading: () => (
        <div className="w-full h-full min-h-[500px] md:min-h-[600px] bg-sw-gray-50 border border-sw-gray-200 rounded-2xl flex items-center justify-center">
            <div className="flex flex-col items-center gap-3">
                <div className="w-10 h-10 border-4 border-sw-primary border-t-transparent rounded-full animate-spin"></div>
                <span className="text-sm font-semibold text-sw-gray-500">Initializing Interactive Map Viewport...</span>
            </div>
        </div>
    )
});

const fetcher = (url: string) => fetch(url).then(res => res.json());

const fetcherWithToken = async ([url, token]: [string, string]) => {
    const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    return res.json();
};

function getCoordsFromLogId(id: string): { lat: number; lng: number } {
    let hashLat = 0;
    let hashLng = 0;
    for (let i = 0; i < id.length; i++) {
        const char = id.charCodeAt(i);
        if (i % 2 === 0) hashLat += char;
        else hashLng += char;
    }
    
    // Deterministic offset bounded to Candaba swamp region
    // Lat: 15.06 to 15.15
    // Lng: 120.66 to 120.74
    const lat = 15.06 + (hashLat % 100) * 0.0009;
    const lng = 120.66 + (hashLng % 100) * 0.0008;
    return { lat, lng };
}

interface DatabaseSightingLog {
    id: string;
    user_id: string;
    user_name?: string;
    image_url: string;
    common_name: string;
    scientific_name: string;
    confidence: number;
    description: string;
    vocal_url: string;
    status: 'pending' | 'accepted' | 'rejected';
    created_at: string;
    latitude?: number | null;
    longitude?: number | null;
}

export default function GeospatialMapPage() {
    // Auth State
    const [user, setUser] = useState<User | null>(null);
    const [role, setRole] = useState<string | null>(null);
    const [token, setToken] = useState<string>('');
    const [loadingUser, setLoadingUser] = useState(true);

    // Sidebar States
    const [rasterLayer, setRasterLayer] = useState<'truecolor' | 'ndwi' | 'ndvi' | 'lst' | 'none'>('truecolor');
    const [layerOpacity, setLayerOpacity] = useState<number>(0.65);

    const [showPins, setShowPins] = useState<boolean>(true);
    const [showThreatZones, setShowThreatZones] = useState<boolean>(true);
    const [showBoundary, setShowBoundary] = useState<boolean>(true);
    const [showHeatmap, setShowHeatmap] = useState<boolean>(true);

    const [radius, setRadius] = useState<number>(25); // in km
    const [alertThreshold, setAlertThreshold] = useState<number>(5); // ebird counts
    const [refreshTrigger, setRefreshTrigger] = useState<number>(0);
    const [mobileTab, setMobileTab] = useState<'map' | 'controls'>('map');

    // Load User and Profile Role & Session Token & Custom Defaults
    useEffect(() => {
        const fetchUserAndRole = async () => {
            try {
                const supabase = createClient();
                const { data: { user } } = await supabase.auth.getUser();
                if (user) {
                    const { data: profile } = await supabase
                        .from('profiles')
                        .select('role')
                        .eq('id', user.id)
                        .single();
                    setUser(user);
                    setRole(profile?.role || 'user');
                    
                    const { data: { session } } = await supabase.auth.getSession();
                    if (session) {
                        setToken(session.access_token);
                    }
                }

                // Load and apply map preference defaults from settings
                const userSettings = await getMergedSettings();
                setRasterLayer(userSettings.defaultRasterLayer);
                setLayerOpacity(userSettings.defaultLayerOpacity);
                setShowPins(userSettings.showPins);
                setShowThreatZones(userSettings.showThreatZones);
                setShowBoundary(userSettings.showBoundary);
                setShowHeatmap(userSettings.showHeatmap);
                setRadius(userSettings.defaultRadius);
                setAlertThreshold(userSettings.defaultAlertThreshold);
            } catch (err) {
                console.error('Error fetching user profile or settings:', err);
            } finally {
                setLoadingUser(false);
            }
        };
        fetchUserAndRole();
    }, []);

    // SWR Data Fetching (eBird sightings within radius)
    const ebirdQueryUrl = `/api/ebird/recent?dist=${radius}&lat=15.104&lng=120.7&maxResults=100&refresh=${refreshTrigger}`;
    const { data: recentBirds, mutate: mutateBirds, isValidating: loadingBirds } = useSWR(
        ebirdQueryUrl,
        fetcher,
        {
            revalidateOnFocus: false,
            refreshInterval: 0 // manual refresh
        }
    );

    // SWR Data Fetching (SwampWatch Database Logs)
    const { data: dbLogs, mutate: mutateLogs } = useSWR<DatabaseSightingLog[]>(
        `/api/ayuptrack/logs?status=accepted&refresh=${refreshTrigger}`,
        fetcher,
        {
            revalidateOnFocus: false,
            refreshInterval: 0
        }
    );

    const handleRefresh = useCallback(() => {
        setRefreshTrigger(prev => prev + 1);
        mutateBirds();
        mutateLogs();
        showToast('success', 'Refreshed geospatial map layers and eBird telemetry.');
    }, [mutateBirds, mutateLogs]);

    const isAdmin = role === 'admin';

    // Merge telemetry feeds into a unified pin layer array
    const unifiedPins: UnifiedPin[] = [];

    // 1. Process eBird sightings
    if (Array.isArray(recentBirds)) {
        recentBirds.forEach((bird, idx) => {
            unifiedPins.push({
                id: `ebird-${bird.subId || 's'}-${idx}`,
                source: 'ebird',
                lat: Number(bird.lat),
                lng: Number(bird.lng),
                commonName: bird.comName,
                scientificName: bird.sciName,
                count: bird.howMany || 1,
                date: bird.obsDt,
                location: bird.locName,
            });
        });
    }

    // 2. Process local database sighting logs
    if (Array.isArray(dbLogs)) {
        dbLogs.forEach((log, idx) => {
            if (log.latitude !== null && log.latitude !== undefined && log.longitude !== null && log.longitude !== undefined) {
                const lat = Number(log.latitude);
                const lng = Number(log.longitude);
                unifiedPins.push({
                    id: `swampwatch-${log.id}-${idx}`,
                    source: 'swampwatch',
                    lat: lat,
                    lng: lng,
                    commonName: log.common_name,
                    scientificName: log.scientific_name,
                    count: 1,
                    date: log.created_at,
                    location: `Candaba Swamp (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
                    imageUrl: log.image_url,
                    confidence: Number(log.confidence) || 0,
                    description: log.description
                });
            }
        });
    }

    // Badge calculation logic
    const pinsCount = unifiedPins.length;
    const threatZonesCount = unifiedPins.filter(p => p.count >= alertThreshold).length;
    const boundaryCount = 1;
    const heatmapCount = pinsCount; // total density hotspots

    return (
        <div className="space-y-6 pb-12 animate-fade-in-up">
            {/* Header Area */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-sw-gray-150 pb-5">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-sw-gray-900 tracking-tight flex items-center gap-2">
                        <MapPin className="text-sw-primary w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
                        Interactive Geospatial Map
                    </h1>
                    <p className="text-xs sm:text-sm text-sw-gray-500 mt-1 sm:mt-2">
                        Configure Earth Engine indices, eBird telemetry grids, and administrative vector buffers.
                    </p>
                </div>

                {loadingUser ? (
                    <SkeletonLoader className="h-10 w-44 rounded-lg self-start sm:self-auto" />
                ) : (
                    <div className="flex items-center gap-2 bg-white px-3.5 py-2 rounded-xl border border-sw-gray-200 shadow-sm self-start sm:self-auto shrink-0">
                        {isAdmin ? (
                            <>
                                <ShieldAlert className="w-5 h-5 text-sw-primary animate-pulse shrink-0" />
                                <div className="text-left">
                                    <div className="text-xs font-bold text-sw-primary uppercase tracking-wider">Admin Workspace</div>
                                    <div className="text-[10px] text-sw-gray-500 font-semibold leading-none mt-0.5">High-Risk Telemetry Unlocked</div>
                                </div>
                            </>
                        ) : (
                            <>
                                <ShieldCheck className="w-5 h-5 text-sw-success shrink-0" />
                                <div className="text-left">
                                    <div className="text-xs font-bold text-sw-gray-700 uppercase tracking-wider">Standard Access</div>
                                    <div className="text-[10px] text-sw-gray-400 font-semibold leading-none mt-0.5">Public Ecological Layers</div>
                                </div>
                            </>
                        )}
                    </div>
                )}
            </div>

            {/* Mobile View Toggle Bar (Only on small screens < lg) */}
            <div className="lg:hidden flex items-center bg-sw-gray-100 dark:bg-white/5 p-1 rounded-xl border border-sw-gray-200 dark:border-white/10">
                <button
                    onClick={() => setMobileTab('map')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        mobileTab === 'map'
                            ? 'bg-white dark:bg-[#1a1e26] text-sw-primary dark:text-red-300 shadow-sm'
                            : 'text-sw-gray-600 dark:text-sw-gray-400 hover:text-sw-gray-900 dark:hover:text-white'
                    }`}
                >
                    <Eye className="w-3.5 h-3.5" />
                    Interactive Map
                </button>
                <button
                    onClick={() => setMobileTab('controls')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        mobileTab === 'controls'
                            ? 'bg-white dark:bg-[#1a1e26] text-sw-primary dark:text-red-300 shadow-sm'
                            : 'text-sw-gray-600 dark:text-sw-gray-400 hover:text-sw-gray-900 dark:hover:text-white'
                    }`}
                >
                    <Sliders className="w-3.5 h-3.5" />
                    Layers &amp; Filters
                </button>
            </div>

            {/* Layout Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
                {/* 1. Left Control Panel Sidebar */}
                <div className={`lg:col-span-4 space-y-6 flex-col ${mobileTab === 'controls' ? 'flex' : 'hidden lg:flex'}`}>
                    <div className="bg-white dark:bg-[#1a1e26] rounded-2xl border border-sw-gray-150 dark:border-white/10 p-5 sm:p-6 shadow-sm space-y-6 flex-1">
                        
                        {/* Control Panel Section Title */}
                        <div className="flex items-center justify-between border-b border-sw-gray-100 dark:border-white/10 pb-3">
                            <span className="font-bold text-sw-gray-900 dark:text-white tracking-tight text-md flex items-center gap-2">
                                <Sliders className="w-4 h-4 text-sw-primary" />
                                Control Sidebar
                            </span>
                            <button
                                onClick={handleRefresh}
                                disabled={loadingBirds}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-sw-primary/10 hover:bg-sw-primary/20 text-sw-primary disabled:opacity-50 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${loadingBirds ? 'animate-spin' : ''}`} />
                                Refresh
                            </button>
                        </div>

                        {/* A. Satellite Raster Layers */}
                        <div className="space-y-3">
                            <h3 className="text-xs font-extrabold text-sw-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                                <Layers className="w-3.5 h-3.5" />
                                Satellite Raster Layers (GEE)
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                                {[
                                    { id: 'truecolor', name: 'True Color SR' },
                                    { id: 'ndwi', name: 'Water (NDWI)' },
                                    { id: 'ndvi', name: 'Vegetation (NDVI)' },
                                    { id: 'lst', name: 'Surface Temp (LST)' },
                                    { id: 'none', name: 'No Overlay' }
                                ].map((layer) => (
                                    <label
                                        key={layer.id}
                                        className={`flex items-center justify-center px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all text-center ${
                                            layer.id === 'none' ? 'col-span-2 sm:col-span-1 lg:col-span-2' : ''
                                        } ${
                                            rasterLayer === layer.id
                                                ? 'bg-sw-primary/10 border-sw-primary text-sw-primary shadow-sm dark:bg-sw-primary/20 dark:text-red-400'
                                                : 'bg-sw-gray-50/50 dark:bg-white/5 border-sw-gray-200 dark:border-white/10 text-sw-gray-600 dark:text-sw-gray-300 hover:bg-sw-gray-50 dark:hover:bg-white/10'
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="raster-layer"
                                            value={layer.id}
                                            checked={rasterLayer === layer.id}
                                            onChange={(e) => setRasterLayer(e.target.value as 'truecolor' | 'ndwi' | 'ndvi' | 'lst' | 'none')}
                                            className="sr-only"
                                        />
                                        {layer.name}
                                    </label>
                                ))}
                            </div>

                            {/* Raster Opacity Control */}
                            {rasterLayer !== 'none' && (
                                <div className="pt-2">
                                    <div className="flex justify-between text-[11px] font-bold text-sw-gray-500 mb-1">
                                        <span>Overlay Opacity</span>
                                        <span>{Math.round(layerOpacity * 100)}%</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="1"
                                        step="0.05"
                                        value={layerOpacity}
                                        onChange={(e) => setLayerOpacity(parseFloat(e.target.value))}
                                        className="w-full h-1.5 bg-sw-gray-150 rounded-lg appearance-none cursor-pointer accent-sw-primary"
                                    />
                                </div>
                            )}
                        </div>

                        {/* B. Bird Vector Layers */}
                        <div className="space-y-3 pt-2">
                            <h3 className="text-xs font-extrabold text-sw-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                                <Radio className="w-3.5 h-3.5" />
                                Vector &amp; Telemetry Layers (eBird)
                            </h3>
                            <div className="space-y-2">
                                {/* Validated Pins Checkbox */}
                                <label className="flex items-center justify-between p-3 rounded-xl border border-sw-gray-150 hover:bg-sw-gray-50/50 transition-colors cursor-pointer">
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="checkbox"
                                            checked={showPins}
                                            onChange={(e) => setShowPins(e.target.checked)}
                                            className="w-4 h-4 text-sw-primary border-sw-gray-300 rounded focus:ring-sw-primary/20 accent-sw-primary"
                                        />
                                        <div className="text-left">
                                            <div className="text-xs font-bold text-sw-gray-700">Validated Sighting Pins</div>
                                            <div className="text-[10px] text-sw-gray-400 font-medium">Telemetry points</div>
                                        </div>
                                    </div>
                                    <span className="bg-sw-gray-100 text-sw-gray-600 text-[10px] font-bold px-2 py-0.5 rounded-full">
                                        {loadingBirds ? '...' : pinsCount}
                                    </span>
                                </label>

                                {/* Threat Zones Checkbox */}
                                <label className="flex items-center justify-between p-3 rounded-xl border border-sw-gray-150 hover:bg-sw-gray-50/50 transition-colors cursor-pointer">
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="checkbox"
                                            checked={showThreatZones}
                                            onChange={(e) => setShowThreatZones(e.target.checked)}
                                            className="w-4 h-4 text-sw-primary border-sw-gray-300 rounded focus:ring-sw-primary/20 accent-sw-primary"
                                        />
                                        <div className="text-left">
                                            <div className="text-xs font-bold text-sw-gray-700">Threat Alert Zones</div>
                                            <div className="text-[10px] text-sw-gray-400 font-medium">Density buffers</div>
                                        </div>
                                    </div>
                                    <span className="bg-red-50 text-sw-error text-[10px] font-bold px-2 py-0.5 rounded-full border border-red-100">
                                        {loadingBirds ? '...' : threatZonesCount}
                                    </span>
                                </label>

                                {/* Wetland Limits Boundaries Checkbox */}
                                <label className="flex items-center justify-between p-3 rounded-xl border border-sw-gray-150 hover:bg-sw-gray-50/50 transition-colors cursor-pointer">
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="checkbox"
                                            checked={showBoundary}
                                            onChange={(e) => setShowBoundary(e.target.checked)}
                                            className="w-4 h-4 text-sw-primary border-sw-gray-300 rounded focus:ring-sw-primary/20 accent-sw-primary"
                                        />
                                        <div className="text-left">
                                            <div className="text-xs font-bold text-sw-gray-700">Wetland Limits Boundaries</div>
                                            <div className="text-[10px] text-sw-gray-400 font-medium">Candaba border</div>
                                        </div>
                                    </div>
                                    <span className="bg-blue-50 text-[#2563EB] text-[10px] font-bold px-2 py-0.5 rounded-full border border-blue-100">
                                        {boundaryCount}
                                    </span>
                                </label>

                                {/* Bird Hotspot Heatmap Checkbox */}
                                {!loadingUser && (
                                    <label className="flex items-center justify-between p-3 rounded-xl border border-sw-gray-150 hover:bg-sw-gray-50/50 transition-colors cursor-pointer animate-fade-in">
                                        <div className="flex items-center gap-3">
                                            <input
                                                type="checkbox"
                                                checked={showHeatmap}
                                                onChange={(e) => setShowHeatmap(e.target.checked)}
                                                className="w-4 h-4 text-sw-primary border-sw-gray-300 rounded focus:ring-sw-primary/20 accent-sw-primary"
                                            />
                                            <div className="text-left">
                                                <div className="text-xs font-bold text-sw-gray-700 flex items-center gap-1">
                                                    Hotspot Heatmap
                                                </div>
                                                <div className="text-[10px] text-sw-gray-400 font-medium">Telemetry intensity</div>
                                            </div>
                                        </div>
                                        <span className="bg-pink-50 text-pink-600 text-[10px] font-bold px-2 py-0.5 rounded-full border border-pink-100">
                                            {loadingBirds ? '...' : heatmapCount}
                                        </span>
                                    </label>
                                )}
                            </div>
                        </div>

                        {/* C. Dynamic Sliders */}
                        <div className="space-y-4 pt-2">
                            <h3 className="text-xs font-extrabold text-sw-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                                <Sliders className="w-3.5 h-3.5" />
                                Dynamic Controls
                            </h3>

                            {/* Radius Slider */}
                            <div className="space-y-1">
                                <div className="flex justify-between text-xs font-bold text-sw-gray-600">
                                    <span>Query Search Radius</span>
                                    <span className="text-sw-primary font-extrabold">{radius} km</span>
                                </div>
                                <input
                                    type="range"
                                    min="5"
                                    max="50"
                                    step="5"
                                    value={radius}
                                    onChange={(e) => setRadius(parseInt(e.target.value, 10))}
                                    className="w-full h-1.5 bg-sw-gray-150 rounded-lg appearance-none cursor-pointer accent-sw-primary"
                                />
                                <div className="flex justify-between text-[9px] font-semibold text-sw-gray-400">
                                    <span>5 km</span>
                                    <span>50 km</span>
                                </div>
                            </div>

                            {/* Alert Threshold Slider */}
                            <div className="space-y-1">
                                <div className="flex justify-between text-xs font-bold text-sw-gray-600">
                                    <span>Sighting Alert Threshold</span>
                                    <span className="text-sw-error font-extrabold">{alertThreshold} birds</span>
                                </div>
                                <input
                                    type="range"
                                    min="1"
                                    max="50"
                                    step="1"
                                    value={alertThreshold}
                                    onChange={(e) => setAlertThreshold(parseInt(e.target.value, 10))}
                                    className="w-full h-1.5 bg-sw-gray-150 rounded-lg appearance-none cursor-pointer accent-sw-primary"
                                />
                                <div className="flex justify-between text-[9px] font-semibold text-sw-gray-400">
                                    <span>1 bird</span>
                                    <span>50 birds</span>
                                </div>
                            </div>
                        </div>

                        {/* Mobile Return to Map Button */}
                        <div className="lg:hidden pt-2 border-t border-sw-gray-100">
                            <button
                                onClick={() => setMobileTab('map')}
                                className="w-full py-2.5 bg-sw-primary text-white text-xs font-bold rounded-xl shadow-sm hover:bg-sw-primary/90 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                            >
                                <Eye className="w-3.5 h-3.5" />
                                Apply &amp; View Map
                            </button>
                        </div>

                    </div>
                </div>

                {/* 2. Right Map Viewport Canvas */}
                <div className={`lg:col-span-8 flex-col ${mobileTab === 'map' ? 'flex' : 'hidden lg:flex'}`}>
                    <div className="bg-white dark:bg-[#1a1e26] rounded-2xl border border-sw-gray-150 dark:border-white/10 p-3 sm:p-4 shadow-sm h-full flex flex-col justify-between">
                        {/* Map View Title & Controls */}
                        <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
                            <span className="text-xs font-extrabold text-sw-gray-400 uppercase tracking-widest flex items-center gap-1.5">
                                <Eye className="w-3.5 h-3.5 text-sw-success shrink-0" />
                                Real-time Map Viewport
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setMobileTab('controls')}
                                    className="lg:hidden text-[11px] font-bold text-sw-primary bg-sw-primary/10 hover:bg-sw-primary/20 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                                >
                                    <Sliders className="w-3 h-3" />
                                    Configure Layers
                                </button>
                                <span className="text-[10px] text-sw-gray-400 font-bold bg-sw-gray-50 dark:bg-white/5 px-2 py-0.5 rounded border border-sw-gray-100 dark:border-white/10">
                                    15.104°N, 120.7°E
                                </span>
                            </div>
                        </div>

                        {/* Interactive Leaflet Map Wrapper */}
                        <div className="flex-1 min-h-[460px] sm:min-h-[520px] md:min-h-[600px] relative rounded-xl overflow-hidden">
                            <GeospatialMap
                                layer={rasterLayer}
                                opacity={layerOpacity}
                                showBoundary={showBoundary}
                                showPins={showPins}
                                showThreatZones={showThreatZones}
                                showHeatmap={showHeatmap}
                                pins={unifiedPins}
                                alertThreshold={alertThreshold}
                            />
                        </div>

                        {/* Information Disclaimer */}
                        <div className="mt-3 flex gap-2 items-start text-[10px] text-sw-gray-400 leading-normal border-t border-sw-gray-100 dark:border-sw-gray-800 pt-3">
                            <Info className="w-3.5 h-3.5 text-sw-primary shrink-0 mt-0.5" />
                            <span>
                                Dynamic Earth Engine raster layers stream live. Telemetry checkpoints are fetched from eBird hotspots and surrounding buffer limits. High-risk telemetry layers (Neon Hotspot Heatmap) are overlayable for visual analysis.
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
