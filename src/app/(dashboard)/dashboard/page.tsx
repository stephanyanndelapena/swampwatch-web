'use client';

import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { useState, useEffect } from 'react';
import { MapPin, Bell, Leaf, Bird, AlertTriangle, TrendingUp, TrendingDown, Eye, Sliders, Layers, Radio } from 'lucide-react';
import { ResponsiveContainer, ComposedChart, Area } from 'recharts';
import HealthScoreRing from '@/components/ui/HealthScoreRing';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { calculateHealthScore } from '@/lib/utils/healthScore';
import { BirdObservation } from '@/lib/ebird/client';
import { createClient } from '@/app/lib/supabase/client';
import { User } from '@supabase/supabase-js';
import { UnifiedPin } from '@/components/map/GeospatialMap';

// Dynamically import GeospatialMap with no SSR to prevent Leaflet window errors
const GeospatialMap = dynamic(() => import('@/components/map/GeospatialMap'), {
    ssr: false,
    loading: () => (
        <div className="w-full h-full min-h-[420px] bg-sw-gray-50 border border-sw-gray-200 rounded-xl flex items-center justify-center">
            <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-4 border-sw-primary border-t-transparent rounded-full animate-spin"></div>
                <span className="text-xs font-semibold text-sw-gray-500">Initializing Interactive Map Viewport...</span>
            </div>
        </div>
    )
});

const fetcher = (url: string) => fetch(url).then((res) => res.json());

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
    image_url: string;
    common_name: string;
    scientific_name: string;
    confidence: number;
    description: string;
    vocal_url: string;
    status: 'pending' | 'accepted' | 'rejected';
    created_at: string;
}

interface UnifiedObservation {
    id: string;
    source: 'ebird' | 'swampwatch';
    commonName: string;
    scientificName: string;
    date: string;
    count?: number;
    imageUrl?: string;
    confidence?: number;
}

export default function DashboardPage() {
    const [mapLayer, setMapLayer] = useState<'truecolor' | 'ndwi' | 'ndvi' | 'lst' | 'none'>('truecolor');
    const [mapOpacity, setMapOpacity] = useState(0.65);
    const [showBoundary, setShowBoundary] = useState(true);
    const [radius, setRadius] = useState<number>(25);
    const [alertThreshold, setAlertThreshold] = useState<number>(5);
    const [refreshTrigger, setRefreshTrigger] = useState<number>(0);

    // Auth State
    const [user, setUser] = useState<User | null>(null);
    const [token, setToken] = useState<string>('');
    const [loadingUser, setLoadingUser] = useState(true);

    const [showNotifications, setShowNotifications] = useState(false);
    const [isClient, setIsClient] = useState(false);

    // Notification read tracking state
    const [readNotifications, setReadNotifications] = useState<Record<string, boolean>>({});

    // Load from localStorage on client mount & Auth session loading
    useEffect(() => {
        Promise.resolve().then(() => setIsClient(true));
        
        // Fetch user token for API calls
        const fetchUserAndRole = async () => {
            try {
                const supabase = createClient();
                const { data: { user } } = await supabase.auth.getUser();
                if (user) {
                    setUser(user);
                    const { data: { session } } = await supabase.auth.getSession();
                    if (session) {
                        setToken(session.access_token);
                    }
                }
            } catch (err) {
                console.error('Error fetching user profile:', err);
            } finally {
                setLoadingUser(false);
            }
        };
        fetchUserAndRole();

        const stored = localStorage.getItem('sw-read-notifications');
        if (stored) {
            try {
                const parsed = JSON.parse(stored);
                Promise.resolve().then(() => {
                    setReadNotifications(parsed);
                });
            } catch (e) {
                console.error('Error parsing notifications read state', e);
            }
        }
    }, []);

    // Fetchers
    const { data: envData, error: envError } = useSWR('/api/environmental', fetcher, { refreshInterval: 1800000 });
    const { data: birdCount } = useSWR('/api/ebird/species-count', fetcher, { refreshInterval: 1800000 });
    
    // Fetch eBird sightings within radius (same as geospatial page)
    const ebirdQueryUrl = `/api/ebird/recent?dist=${radius}&lat=15.104&lng=120.7&maxResults=100&refresh=${refreshTrigger}`;
    const { data: recentBirds } = useSWR(
        ebirdQueryUrl,
        fetcher,
        { refreshInterval: 1800000 }
    );

    // Fetch local database sighting logs (same as geospatial page)
    const { data: dbLogs } = useSWR<DatabaseSightingLog[]>(
        token ? [`/api/ayuptrack/logs?status=accepted&refresh=${refreshTrigger}`, token] : null,
        fetcherWithToken,
        {
            revalidateOnFocus: false,
            refreshInterval: 0
        }
    );
    
    // Gemini 
    const { data: geminiInsight, error: geminiError } = useSWR('/api/gemini/insight', fetcher, { refreshInterval: 1800000 });

    const healthScore = envData 
        ? calculateHealthScore(envData.ndvi, envData.ndwi, envData.lst)
        : null;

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
            const coords = getCoordsFromLogId(log.id);
            unifiedPins.push({
                id: `swampwatch-${log.id}-${idx}`,
                source: 'swampwatch',
                lat: coords.lat,
                lng: coords.lng,
                commonName: log.common_name,
                scientificName: log.scientific_name,
                count: 1,
                date: log.created_at,
                location: 'Candaba Swamp Sighting',
                imageUrl: log.image_url,
                confidence: Number(log.confidence) || 0,
                description: log.description
            });
        });
    }

    const pinsCount = unifiedPins.length;
    const threatZonesCount = unifiedPins.filter(p => p.count >= alertThreshold).length;
    const heatmapCount = pinsCount;

    // Merge observations into a unified list
    const unifiedObs: UnifiedObservation[] = [];

    // 1. Process eBird sightings
    if (Array.isArray(recentBirds)) {
        recentBirds.forEach((bird, idx) => {
            unifiedObs.push({
                id: `ebird-${bird.subId || 's'}-${idx}`,
                source: 'ebird',
                commonName: bird.comName,
                scientificName: bird.sciName,
                date: bird.obsDt,
                count: bird.howMany || 1
            });
        });
    }

    // 2. Process local database sighting logs
    if (Array.isArray(dbLogs)) {
        dbLogs.forEach((log, idx) => {
            const coords = getCoordsFromLogId(log.id);
            unifiedObs.push({
                id: `swampwatch-${log.id}-${idx}`,
                source: 'swampwatch',
                commonName: log.common_name,
                scientificName: log.scientific_name,
                date: log.created_at,
                count: 1,
                imageUrl: log.image_url,
                confidence: Number(log.confidence) || 0
            });
        });
    }

    // Sort unified observations by date descending
    const sortedObservations = [...unifiedObs].sort((a, b) => {
        const dateA = new Date(a.date).getTime();
        const dateB = new Date(b.date).getTime();
        return dateB - dateA;
    });

    const loadingObservations = !recentBirds && (token ? !dbLogs : false);

    // Notification IDs and statuses
    const birdNotifId = recentBirds && recentBirds.length > 0 ? `bird-${recentBirds[0].speciesCode}-${recentBirds[0].obsDt}` : '';
    const envNotifId = envData ? `env-${envData.image_date}` : '';

    const isBirdUnread = birdNotifId ? !readNotifications[birdNotifId] : false;
    const isEnvUnread = envNotifId ? !readNotifications[envNotifId] : false;

    const hasUnread = isBirdUnread || isEnvUnread;

    const markAsRead = (id: string) => {
        if (!id) return;
        setReadNotifications(prev => {
            const updated = { ...prev, [id]: true };
            localStorage.setItem('sw-read-notifications', JSON.stringify(updated));
            return updated;
        });
    };

    const markAllAsRead = () => {
        setReadNotifications(prev => {
            const updated = { ...prev };
            if (birdNotifId) updated[birdNotifId] = true;
            if (envNotifId) updated[envNotifId] = true;
            localStorage.setItem('sw-read-notifications', JSON.stringify(updated));
            return updated;
        });
    };

    return (
        <div className="space-y-6 pb-12">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-sw-gray-900 flex items-center gap-2">
                        <MapPin className="text-sw-primary w-6 h-6" />
                        Candaba Swamp, PH
                    </h1>
                    <p className="text-sm text-sw-gray-500 mt-1 ml-8">15°04&apos;26.7&quot;N 120°52&apos;49.0&quot;E</p>
                </div>
                <div className="relative">
                    <button 
                        onClick={() => setShowNotifications(!showNotifications)}
                        className="relative p-2 bg-white rounded-full border border-sw-gray-200 text-sw-gray-600 hover:bg-sw-gray-50 transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-sw-primary/20"
                    >
                        <Bell className="w-5 h-5" />
                        {hasUnread && (
                            <span className="absolute top-0 right-0 w-2.5 h-2.5 bg-sw-error rounded-full border-2 border-white"></span>
                        )}
                    </button>

                    {showNotifications && (
                        <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-lg border border-sw-gray-100 z-[2000] overflow-hidden">
                            <div className="p-4 border-b border-sw-gray-100 flex justify-between items-center bg-sw-gray-50/50">
                                <h3 className="font-semibold text-sw-gray-900">Notifications</h3>
                                <button 
                                    onClick={markAllAsRead}
                                    className="text-xs text-sw-primary font-medium cursor-pointer hover:underline focus:outline-none"
                                >
                                    Mark all read
                                </button>
                            </div>
                            <div className="max-h-[300px] overflow-y-auto">
                                {recentBirds && recentBirds.length > 0 && (
                                    <div 
                                        onClick={() => markAsRead(birdNotifId)}
                                        className={`p-4 border-b border-sw-gray-50 hover:bg-sw-gray-50 transition-colors cursor-pointer ${isBirdUnread ? '' : 'opacity-70'}`}
                                    >
                                        <div className="flex justify-between items-start mb-1">
                                            <p className="text-sm font-semibold text-sw-gray-900">Recent Bird Sighting</p>
                                            {isBirdUnread && <span className="w-2 h-2 rounded-full bg-sw-primary mt-1"></span>}
                                        </div>
                                        <p className="text-xs text-sw-gray-500 line-clamp-2">A {recentBirds[0].comName} was recently logged in the Candaba Marsh hotspot on {new Date(recentBirds[0].obsDt).toLocaleDateString()}.</p>
                                        <p className="text-[10px] text-sw-gray-400 mt-2">Latest data</p>
                                    </div>
                                )}
                                {envData && (
                                    <div 
                                        onClick={() => markAsRead(envNotifId)}
                                        className={`p-4 hover:bg-sw-gray-50 transition-colors cursor-pointer ${isEnvUnread ? '' : 'opacity-70'}`}
                                    >
                                        <div className="flex justify-between items-start mb-1">
                                            <p className="text-sm font-semibold text-sw-gray-900">Environmental Data Updated</p>
                                            {isEnvUnread && <span className="w-2 h-2 rounded-full bg-sw-primary mt-1"></span>}
                                        </div>
                                        <p className="text-xs text-sw-gray-500 line-clamp-2">Latest Sentinel-2 satellite imagery processed. Current Water Index (NDWI) is {envData.ndwi.toFixed(2)}.</p>
                                        <p className="text-[10px] text-sw-gray-400 mt-2">From {envData.image_date}</p>
                                    </div>
                                )}
                                {(!recentBirds || recentBirds.length === 0) && !envData && (
                                    <div className="p-4 text-center text-sm text-sw-gray-500">
                                        No new notifications
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Row 1: Environmental Analytics */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">

                {/* Swamp Health Score — unchanged */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-6 flex flex-col items-center justify-center">
                    <h3 className="text-sw-gray-500 text-sm font-medium mb-4 self-start">Swamp Health Score</h3>
                    {envData && healthScore ? (
                        <>
                            <HealthScoreRing score={healthScore.score} status={healthScore.status} color={healthScore.color} />
                            <div className="w-full flex justify-between mt-6 pt-4 border-t border-sw-gray-100 text-xs text-sw-gray-500">
                                <div>
                                    <span className="block font-medium text-sw-gray-900">72 / 100</span>
                                    Prev. Month
                                </div>
                                <div className="text-right">
                                    <span className="block font-medium text-sw-gray-900">74 / 100</span>
                                    Annual Avg
                                </div>
                            </div>
                        </>
                    ) : envError ? (
                        <div className="text-sm text-sw-error text-center my-auto">Failed to load</div>
                    ) : (
                        <SkeletonLoader className="w-32 h-32 rounded-full my-auto" />
                    )}
                </div>

                {/* NDWI Card */}
                {envData ? (
                    <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 flex flex-col gap-3">
                        <div className="flex justify-between items-start">
                            <span className="text-xs font-semibold text-sw-gray-400 uppercase tracking-wider">Water Index (NDWI)</span>
                            <span className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${
                                envData.ndwi_change >= 0 ? 'text-green-700 bg-green-50' : 'text-red-700 bg-red-50'
                            }`}>
                                {envData.ndwi_change >= 0
                                    ? <TrendingUp className="w-3.5 h-3.5" />
                                    : <TrendingDown className="w-3.5 h-3.5" />}
                                {envData.ndwi_change >= 0 ? '+' : ''}{envData.ndwi_change.toFixed(1)}%
                            </span>
                        </div>
                        <div className="text-3xl font-extrabold text-sw-gray-900">{envData.ndwi.toFixed(2)}</div>
                        <div className="h-10">
                            {isClient && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={[{v:0.48},{v:-0.12},{v:-0.08},{v:-0.15},{v:-0.20},{v:0.10},{v:0.38},{v:0.50},{v:0.58},{v:envData.ndwi}]} margin={{top:0,right:0,left:0,bottom:0}}>
                                        <Area type="monotone" dataKey="v" stroke="#2563EB" fill="#2563EB" fillOpacity={0.1} strokeWidth={1.5} dot={false} />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                        <p className="text-xs text-sw-gray-500 border-t border-sw-gray-50 pt-2">
                            {envData.ndwi >= 0 ? 'Above zero — elevated surface water extent detected.' : 'Below zero — dry season low water coverage.'}
                        </p>
                    </div>
                ) : <SkeletonLoader className="h-full min-h-[200px] rounded-xl" />}

                {/* NDVI Card */}
                {envData ? (
                    <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 flex flex-col gap-3">
                        <div className="flex justify-between items-start">
                            <span className="text-xs font-semibold text-sw-gray-400 uppercase tracking-wider">Vegetation (NDVI)</span>
                            <span className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${
                                envData.ndvi_change >= 0 ? 'text-green-700 bg-green-50' : 'text-red-700 bg-red-50'
                            }`}>
                                {envData.ndvi_change >= 0
                                    ? <TrendingUp className="w-3.5 h-3.5" />
                                    : <TrendingDown className="w-3.5 h-3.5" />}
                                {envData.ndvi_change >= 0 ? '+' : ''}{envData.ndvi_change.toFixed(1)}%
                            </span>
                        </div>
                        <div className="text-3xl font-extrabold text-sw-gray-900">{envData.ndvi.toFixed(2)}</div>
                        <div className="h-10">
                            {isClient && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={[{v:0.70},{v:0.72},{v:0.75},{v:0.80},{v:0.82},{v:0.65},{v:0.42},{v:0.38},{v:0.45},{v:envData.ndvi}]} margin={{top:0,right:0,left:0,bottom:0}}>
                                        <Area type="monotone" dataKey="v" stroke="#16A34A" fill="#16A34A" fillOpacity={0.1} strokeWidth={1.5} dot={false} />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                        <p className="text-xs text-sw-gray-500 border-t border-sw-gray-50 pt-2">
                            Vegetation density index — Sentinel-2 B8/B4 ratio.
                        </p>
                    </div>
                ) : <SkeletonLoader className="h-full min-h-[200px] rounded-xl" />}

                {/* LST Card */}
                {envData ? (
                    <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 flex flex-col gap-3">
                        <div className="flex justify-between items-start">
                            <span className="text-xs font-semibold text-sw-gray-400 uppercase tracking-wider">Surface Temp (LST)</span>
                            <span className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${
                                envData.lst_change >= 0 ? 'text-red-600 bg-red-50' : 'text-blue-600 bg-blue-50'
                            }`}>
                                {envData.lst_change >= 0
                                    ? <TrendingUp className="w-3.5 h-3.5" />
                                    : <TrendingDown className="w-3.5 h-3.5" />}
                                {envData.lst_change >= 0 ? '+' : ''}{envData.lst_change.toFixed(1)}%
                            </span>
                        </div>
                        <div className="text-3xl font-extrabold text-sw-gray-900">{envData.lst.toFixed(1)}°C</div>
                        <div className="h-10">
                            {isClient && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={[{v:20.5},{v:22.1},{v:25.4},{v:28.8},{v:31.2},{v:29.5},{v:27.8},{v:27.2},{v:27.0},{v:envData.lst}]} margin={{top:0,right:0,left:0,bottom:0}}>
                                        <Area type="monotone" dataKey="v" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.1} strokeWidth={1.5} dot={false} />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                        <p className="text-xs text-sw-gray-500 border-t border-sw-gray-50 pt-2">
                            SWIR proxy (B11/100) — consistent with dashboard readings.
                        </p>
                    </div>
                ) : <SkeletonLoader className="h-full min-h-[200px] rounded-xl" />}
            </div>

            {/* Source Label */}
            <div className="text-right text-xs text-sw-gray-400 -mt-4 pr-2">
                {envData
                    ? `Source: Sentinel-2/GEE · Image: ${envData.image_date} · Cloud cover: ${Math.round(envData.cloud_cover)}%`
                    : 'Loading source data...'}
            </div>

            {/* Row 2: AI & Biodiversity Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-1">
                    {birdCount ? (
                        <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 h-full flex flex-col justify-between">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-2 rounded-lg bg-orange-50 text-orange-500">
                                    <Bird className="w-5 h-5" />
                                </div>
                            </div>
                            <div>
                                <h3 className="text-sw-gray-500 text-sm font-medium mb-1">Species Recorded</h3>
                                <div className="text-2xl font-bold text-sw-gray-900">{birdCount.total}</div>
                                <p className="text-xs text-sw-gray-400 mt-2">All time (Candaba Marsh)</p>
                            </div>
                        </div>
                    ) : <SkeletonLoader className="h-full min-h-[160px]" />}
                </div>

                <div className="md:col-span-2">
                    <div className="bg-gradient-to-r from-sw-primary to-sw-primary-dark rounded-xl shadow-md p-6 h-full text-white flex flex-col justify-between relative overflow-hidden">
                        <div className="absolute right-0 top-0 opacity-10">
                            <svg width="200" height="200" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z" />
                            </svg>
                        </div>
                        
                        <div className="relative z-10 flex flex-col h-full">
                            <div className="flex justify-between items-start mb-3">
                                <span className="bg-white/20 px-2 py-1 rounded text-xs font-bold uppercase tracking-wider">Gemini AI Insight</span>
                            </div>
                            
                            {geminiInsight ? (
                                <>
                                    <p className="text-sm/relaxed text-white/90 font-medium flex-1">
                                        {geminiInsight.insight}
                                    </p>
                                    <div className="mt-4 text-[10px] text-white/70">
                                        Based on GEE data from {geminiInsight.basedOn?.imageDate || 'unknown date'} and {geminiInsight.basedOn?.birdSpecies?.length || 0} bird species from eBird
                                    </div>
                                </>
                            ) : geminiError ? (
                                <p className="text-sm text-red-200 flex-1">AI insight temporarily unavailable. Please check back later.</p>
                            ) : (
                                <div className="space-y-2 w-full mt-2 flex-1">
                                    <SkeletonLoader className="h-4 w-full bg-white/20" />
                                    <SkeletonLoader className="h-4 w-11/12 bg-white/20" />
                                    <SkeletonLoader className="h-4 w-4/5 bg-white/20" />
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Row 3: Full Width Map */}
            <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 pb-3 border-b border-sw-gray-100 gap-4">
                    <h3 className="text-base font-semibold text-sw-gray-900 flex items-center gap-2">
                        <MapPin className="text-sw-primary w-5 h-5 shrink-0" />
                        Interactive Geospatial Map
                    </h3>
                    
                    <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-sw-gray-600">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                            <input 
                                type="checkbox" 
                                checked={showBoundary} 
                                onChange={e => setShowBoundary(e.target.checked)} 
                                className="w-3.5 h-3.5 text-sw-primary border-sw-gray-300 rounded focus:ring-sw-primary/20 accent-sw-primary" 
                            />
                            <span>Basin Boundary</span>
                        </label>

                        <div className="flex items-center gap-1.5">
                            <label htmlFor="map-layer" className="text-sw-gray-400">Overlay:</label>
                            <select 
                                id="map-layer"
                                value={mapLayer} 
                                onChange={(e) => setMapLayer(e.target.value as 'truecolor' | 'ndwi' | 'ndvi' | 'lst' | 'none')}
                                className="border border-sw-gray-200 rounded-lg px-2 py-1 text-sw-gray-900 bg-sw-gray-50 outline-none focus:ring-2 focus:ring-sw-primary/20 font-bold"
                            >
                                <option value="truecolor">True Color SR</option>
                                <option value="ndwi">Water Index (NDWI)</option>
                                <option value="ndvi">Vegetation (NDVI)</option>
                                <option value="lst">Temperature (LST)</option>
                                <option value="none">None</option>
                            </select>
                        </div>

                        {mapLayer !== 'none' && (
                            <div className="flex items-center gap-1.5">
                                <label htmlFor="map-opacity" className="text-sw-gray-400">Opacity:</label>
                                <input 
                                    id="map-opacity"
                                    type="range" 
                                    min="0"
                                    max="1"
                                    step="0.05" 
                                    value={mapOpacity}
                                    onChange={(e) => setMapOpacity(parseFloat(e.target.value))}
                                    className="w-20 h-1.5 bg-sw-gray-150 rounded-lg appearance-none cursor-pointer accent-sw-primary"
                                />
                                <span className="w-8 text-right text-[10px] text-sw-gray-500">{Math.round(mapOpacity * 100)}%</span>
                            </div>
                        )}
                    </div>
                </div>

                <div className="relative min-h-[450px] rounded-xl overflow-hidden border border-sw-gray-200">
                    {isClient && (
                        <GeospatialMap
                            layer={mapLayer}
                            opacity={mapOpacity}
                            showBoundary={showBoundary}
                            showPins={true}
                            showThreatZones={true}
                            showHeatmap={true}
                            pins={unifiedPins}
                            alertThreshold={5}
                        />
                    )}
                </div>
            </div>

            {/* Row 4: Bird Observations & Alerts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Recent Bird Observations */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 overflow-hidden flex flex-col">
                    <div className="p-5 border-b border-sw-gray-100">
                        <h3 className="text-base font-semibold text-sw-gray-900">Recent Bird Observations</h3>
                    </div>
                    <div className="p-0 flex-1">
                        {!loadingObservations ? (
                            <ul className="divide-y divide-sw-gray-100">
                                {sortedObservations.slice(0, 5).map((obs: UnifiedObservation) => (
                                    <li key={obs.id} className="p-4 hover:bg-sw-gray-50 transition-colors flex justify-between items-center gap-4">
                                        <div className="flex items-center gap-3">
                                            {obs.imageUrl ? (
                                                <div className="w-10 h-10 rounded-lg bg-sw-gray-100 overflow-hidden border border-sw-gray-150 shrink-0">
                                                    <img src={obs.imageUrl} alt={obs.commonName} className="w-full h-full object-cover" />
                                                </div>
                                            ) : (
                                                <div className="w-10 h-10 rounded-lg bg-sw-gray-50 flex items-center justify-center border border-sw-gray-100 text-sw-gray-400 shrink-0">
                                                    <Bird className="w-5 h-5 text-sw-gray-400" />
                                                </div>
                                            )}
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <p className="text-sm font-semibold text-sw-gray-900 leading-tight">{obs.commonName}</p>
                                                    {obs.source === 'ebird' ? (
                                                        <span className="bg-blue-50 text-blue-700 text-[9px] font-bold px-1.5 py-0.5 rounded border border-blue-100 uppercase tracking-wider animate-fade-in">
                                                            eBird
                                                        </span>
                                                    ) : (
                                                        <span className="bg-red-50 text-sw-primary text-[9px] font-bold px-1.5 py-0.5 rounded border border-red-100 uppercase tracking-wider animate-fade-in">
                                                            SwampWatch
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-sw-gray-500 italic mt-0.5">{obs.scientificName}</p>
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <div className="text-xs text-sw-gray-500">
                                                {new Date(obs.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                            </div>
                                            <div className="text-[10px] text-sw-gray-400 mt-0.5">
                                                {new Date(obs.date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                                            </div>
                                        </div>
                                    </li>
                                ))}
                                {sortedObservations.length === 0 && (
                                    <li className="p-6 text-center text-sm text-sw-gray-500">No recent observations found.</li>
                                )}
                            </ul>
                        ) : (
                            <div className="p-5 space-y-4">
                                {[...Array(5)].map((_, i) => (
                                    <div key={i} className="flex justify-between items-center">
                                        <div className="space-y-2">
                                            <SkeletonLoader className="h-4 w-32" />
                                            <SkeletonLoader className="h-3 w-24" />
                                        </div>
                                        <SkeletonLoader className="h-3 w-16" />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Environmental Alerts */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 overflow-hidden flex flex-col">
                    <div className="p-5 border-b border-sw-gray-100">
                        <h3 className="text-base font-semibold text-sw-gray-900">Environmental Alerts</h3>
                    </div>
                    <div className="p-0 flex-1 bg-sw-gray-50/50">
                        {/* Mocking the Alerts fetching for now as per instructions "Fetch from Supabase alert_zones" 
                            but we'll show static/mock since that API wasn't explicitly requested to be built yet.
                            The user said: "Fetch from Supabase alert_zones where is_active = true". 
                            We will implement a quick Supabase fetch inline here. */}
                        <AlertsList />
                    </div>
                </div>
            </div>
        </div>
    );
}

interface AlertZone {
    id: string;
    zone_name: string;
    alert_type?: string;
    severity: string;
    latitude?: number;
    longitude?: number;
    radius_meters?: number;
    is_active: boolean;
}

const alertDescriptions: Record<string, string> = {
    drought: "Severe drought conditions detected. Water indices are dropping below critical levels.",
    flood: "High water indices detected in basin areas. Extreme risk of overflowing and flooding.",
};

// Inline component to fetch alerts using SWR + Supabase
function AlertsList() {
    const { data, error } = useSWR<AlertZone[]>('alerts', async () => {
        // Simple direct fetch from Supabase JS client
        const { createClient } = await import('@/app/lib/supabase/client');
        const supabase = createClient();
        const { data, error } = await supabase.from('alert_zones').select('*').eq('is_active', true).limit(5);
        if (error) throw error;
        return data || [];
    });

    if (error) return <div className="p-6 text-center text-sm text-sw-error">Failed to load alerts</div>;
    if (!data) return (
        <div className="p-5 space-y-4">
            {[...Array(3)].map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                    <SkeletonLoader className="h-10 w-10 rounded-full" />
                    <div className="space-y-2 flex-1">
                        <SkeletonLoader className="h-4 w-1/2" />
                        <SkeletonLoader className="h-3 w-1/4" />
                    </div>
                </div>
            ))}
        </div>
    );

    if (data.length === 0) {
        return (
            <div className="p-8 text-center flex flex-col items-center justify-center text-sw-gray-500">
                <div className="w-12 h-12 bg-green-50 text-green-500 rounded-full flex items-center justify-center mb-3">
                    <Leaf className="w-6 h-6" />
                </div>
                <p className="text-sm font-medium text-sw-gray-900">All Clear</p>
                <p className="text-xs mt-1">No active environmental alerts in Candaba Swamp.</p>
            </div>
        );
    }

    return (
        <ul className="divide-y divide-sw-gray-100">
            {data.map((alert) => {
                const colors: Record<string, string> = {
                    low: 'bg-green-100 text-green-700',
                    moderate: 'bg-yellow-100 text-yellow-700',
                    high: 'bg-orange-100 text-orange-700',
                    critical: 'bg-red-100 text-red-700',
                };
                const colorClasses = colors[alert.severity as string] || 'bg-sw-gray-100 text-sw-gray-700';
                const desc = alertDescriptions[alert.alert_type as string] || `Active ${alert.alert_type || 'environmental'} alert detected in this zone.`;

                return (
                    <li key={alert.id} className="p-4 bg-white hover:bg-sw-gray-50 transition-colors flex gap-4 items-start">
                        <div className={`p-2 rounded-lg ${alert.severity === 'critical' ? 'bg-red-50 text-red-500' : 'bg-orange-50 text-orange-500'}`}>
                            <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div className="flex-1">
                            <div className="flex justify-between items-start mb-1">
                                <p className="text-sm font-semibold text-sw-gray-900">{alert.zone_name}</p>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${colorClasses}`}>
                                    {alert.severity}
                                </span>
                            </div>
                            <p className="text-xs text-sw-gray-500">{desc}</p>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
