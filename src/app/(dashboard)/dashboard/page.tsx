'use client';

import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { useState, useEffect, useMemo } from 'react';
import { MapPin, Bell, Leaf, Bird, AlertTriangle, TrendingUp, TrendingDown, User as UserIcon, Droplets, Thermometer, ShieldAlert } from 'lucide-react';
import BirderLeaderboard from '@/components/ayuptrack/BirderLeaderboard';
import { ResponsiveContainer, ComposedChart, Area } from 'recharts';
import HealthScoreRing from '@/components/ui/HealthScoreRing';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { calculateHealthScore } from '@/lib/utils/healthScore';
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

interface NotificationItem {
    id: string;
    type: 'env' | 'alert' | 'ebird' | 'swampwatch';
    title: string;
    description: string;
    date: string;
    timestamp: number;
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

    // Fetch local database sighting logs immediately for public accepted feed
    const { data: dbLogs } = useSWR<DatabaseSightingLog[]>(
        `/api/ayuptrack/logs?status=accepted&refresh=${refreshTrigger}`,
        fetcher,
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

    // Memoize unified pin layer array to avoid re-aggregating on every render tick
    const unifiedPins = useMemo<UnifiedPin[]>(() => {
        const pins: UnifiedPin[] = [];
        // 1. Process eBird sightings
        if (Array.isArray(recentBirds)) {
            recentBirds.forEach((bird, idx) => {
                pins.push({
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
                    pins.push({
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
        return pins;
    }, [recentBirds, dbLogs]);

    const pinsCount = unifiedPins.length;
    const threatZonesCount = unifiedPins.filter(p => p.count >= alertThreshold).length;
    const heatmapCount = pinsCount;

    // Memoize sorted observations list to eliminate sorting computations on each render
    const sortedObservations = useMemo(() => {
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

        return unifiedObs.sort((a, b) => {
            const dateA = new Date(a.date).getTime();
            const dateB = new Date(b.date).getTime();
            return dateB - dateA;
        });
    }, [recentBirds, dbLogs]);

    const loadingObservations = !recentBirds && !dbLogs;

    // Fetch active alert zones from Supabase
    const { data: alertZones, isValidating: loadingAlertZones } = useSWR<AlertZone[]>('alerts', async () => {
        const { createClient } = await import('@/app/lib/supabase/client');
        const supabase = createClient();
        const { data, error } = await supabase.from('alert_zones').select('*').eq('is_active', true).limit(5);
        if (error) throw error;
        return data || [];
    }, { refreshInterval: 1800000 });

    // ── Dynamic Environmental Alerts (Derived from live Sentinel-2 satellite indices + bird density) ──
    const dynamicAlerts = useMemo(() => {
        const alerts: {
            id: string;
            zone_name: string;
            alert_title: string;
            description: string;
            severity: 'low' | 'moderate' | 'high' | 'critical';
            icon_type: 'water' | 'heat' | 'bird' | 'veg' | 'hazard';
            date: string;
            timestamp: number;
        }[] = [];

        // 1. Dynamic Satellite Alerts (Sentinel-2)
        if (envData) {
            // Water Index (NDWI) — High water / flood risk
            if (envData.ndwi >= 0.40) {
                alerts.push({
                    id: `sat-water-${envData.image_date}`,
                    zone_name: 'Candaba Wetland Basin (All Sectors)',
                    alert_title: 'Elevated Water Extent / Flood Inundation',
                    description: `Sentinel-2 NDWI is ${envData.ndwi.toFixed(2)} (${envData.ndwi_change >= 0 ? '+' : ''}${envData.ndwi_change.toFixed(1)}%). Significant water coverage detected across low-lying flood retention basins.`,
                    severity: envData.ndwi >= 0.50 ? 'high' : 'moderate',
                    icon_type: 'water',
                    date: envData.image_date,
                    timestamp: 9999999999998
                });
            } else if (envData.ndwi <= -0.10) {
                alerts.push({
                    id: `sat-drought-${envData.image_date}`,
                    zone_name: 'Core Marshland & Mudflats',
                    alert_title: 'Dry Season Low Moisture Warning',
                    description: `Sentinel-2 NDWI is ${envData.ndwi.toFixed(2)} (${envData.ndwi_change >= 0 ? '+' : ''}${envData.ndwi_change.toFixed(1)}%). Surface moisture levels have dropped below seasonal retention baseline.`,
                    severity: 'moderate',
                    icon_type: 'water',
                    date: envData.image_date,
                    timestamp: 9999999999998
                });
            }

            // Surface Temperature (LST) — Thermal heat stress
            if (envData.lst >= 30.0) {
                alerts.push({
                    id: `sat-heat-${envData.image_date}`,
                    zone_name: 'Candaba Open Marsh Flats',
                    alert_title: 'High Land Surface Temperature Alert',
                    description: `Sentinel-2 thermal SWIR proxy is ${envData.lst.toFixed(1)}°C. Elevated solar heating detected across exposed mudflats.`,
                    severity: envData.lst >= 35.0 ? 'high' : 'moderate',
                    icon_type: 'heat',
                    date: envData.image_date,
                    timestamp: 9999999999997
                });
            }
        }

        // 2. Dynamic Avian Density Threat Zones (eBird / AyupTrack)
        if (Array.isArray(unifiedPins)) {
            const highDensityPins = unifiedPins.filter(p => p.count >= alertThreshold).slice(0, 3);
            highDensityPins.forEach(pin => {
                alerts.push({
                    id: `threat-pin-${pin.id}`,
                    zone_name: pin.location || 'Candaba Marsh Roosting Area',
                    alert_title: `High Avian Density: ${pin.commonName}`,
                    description: `Flock aggregation of ${pin.count} birds recorded (Threshold: ${alertThreshold}). Active feeding/roosting buffer zone.`,
                    severity: pin.count >= alertThreshold * 2 ? 'high' : 'moderate',
                    icon_type: 'bird',
                    date: pin.date,
                    timestamp: new Date(pin.date).getTime()
                });
            });
        }

        // 3. Database Alert Zones (Custom Admin Alerts)
        if (Array.isArray(alertZones)) {
            alertZones.forEach(alert => {
                const desc = alertDescriptions[alert.alert_type as string] || `Active ${alert.alert_type || 'environmental'} alert detected in this zone.`;
                alerts.push({
                    id: `db-alert-${alert.id}`,
                    zone_name: alert.zone_name,
                    alert_title: `Geospatial Hazard: ${alert.zone_name}`,
                    description: `${desc} Severity level is ${alert.severity}.`,
                    severity: (alert.severity as 'low' | 'moderate' | 'high' | 'critical') || 'moderate',
                    icon_type: 'hazard',
                    date: 'Active',
                    timestamp: 9999999999999
                });
            });
        }

        return alerts;
    }, [envData, unifiedPins, alertThreshold, alertZones]);

    const notifications = useMemo(() => {
        const list: NotificationItem[] = [];

        // 1. Environmental Analytics
        if (envData) {
            list.push({
                id: `env-${envData.image_date}`,
                type: 'env',
                title: 'Environmental Data Updated',
                description: `Latest Sentinel-2 imagery processed across 32k ha. Water Index (NDWI) is ${envData.ndwi.toFixed(2)}, Vegetation Index (NDVI) is ${envData.ndvi.toFixed(2)}, Land Surface Temp is ${envData.lst.toFixed(1)}°C.`,
                date: envData.image_date,
                timestamp: new Date(envData.image_date).getTime()
            });
        }

        // 2. Active Environmental & Satellite Alerts
        dynamicAlerts.forEach(alert => {
            list.push({
                id: `alert-${alert.id}`,
                type: 'alert',
                title: alert.alert_title,
                description: `${alert.zone_name}: ${alert.description}`,
                date: alert.date,
                timestamp: alert.timestamp
            });
        });

        // 3. AyupTrack - eBird logs
        if (Array.isArray(recentBirds) && recentBirds.length > 0) {
            const latestBird = recentBirds[0];
            list.push({
                id: `ebird-${latestBird.speciesCode}-${latestBird.obsDt}`,
                type: 'ebird',
                title: 'New eBird Observation',
                description: `A ${latestBird.comName} (${latestBird.sciName}) was logged in the surrounding Candaba region.`,
                date: latestBird.obsDt,
                timestamp: new Date(latestBird.obsDt).getTime()
            });
        }

        // 4. AyupTrack - SwampWatch logs (user logged bird)
        if (Array.isArray(dbLogs) && dbLogs.length > 0) {
            const sortedDbLogs = [...dbLogs].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
            const latestDbLog = sortedDbLogs[0];
            list.push({
                id: `swampwatch-${latestDbLog.id}`,
                type: 'swampwatch',
                title: 'User Sighting Logged',
                description: `${latestDbLog.user_name || 'A user'} logged a ${latestDbLog.common_name} (${latestDbLog.scientific_name}) in AyupTrack with ${Math.round(latestDbLog.confidence)}% confidence.`,
                date: latestDbLog.created_at,
                timestamp: new Date(latestDbLog.created_at).getTime()
            });
        }

        return list;
    }, [envData, dynamicAlerts, recentBirds, dbLogs]);

    // Sort notifications by timestamp descending
    const sortedNotifications = [...notifications].sort((a, b) => b.timestamp - a.timestamp);

    const unreadCount = sortedNotifications.filter(n => !readNotifications[n.id]).length;
    const hasUnread = unreadCount > 0;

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
            sortedNotifications.forEach(n => {
                updated[n.id] = true;
            });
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
                        <div className="absolute right-0 mt-2 w-[calc(100vw-2rem)] sm:w-80 max-w-sm bg-white rounded-xl shadow-lg border border-sw-gray-100 z-[2000] overflow-hidden">
                            <div className="p-4 border-b border-sw-gray-100 flex justify-between items-center bg-sw-gray-50/50">
                                <h3 className="font-semibold text-sw-gray-900">Notifications</h3>
                                <button 
                                    onClick={markAllAsRead}
                                    className="text-xs text-sw-primary font-medium cursor-pointer hover:underline focus:outline-none"
                                >
                                    Mark all read
                                </button>
                            </div>
                            <div className="max-h-[300px] overflow-y-auto divide-y divide-sw-gray-50">
                                {sortedNotifications.map((n) => {
                                    const isUnread = !readNotifications[n.id];
                                    
                                    // Choose icon color & element based on type
                                    let iconColor = 'text-blue-500 bg-blue-50';
                                    let IconComponent = Bird;
                                    if (n.type === 'env') {
                                        iconColor = 'text-green-500 bg-green-50';
                                        IconComponent = Leaf;
                                    } else if (n.type === 'alert') {
                                        iconColor = 'text-red-500 bg-red-50';
                                        IconComponent = AlertTriangle;
                                    } else if (n.type === 'swampwatch') {
                                        iconColor = 'text-sw-primary bg-red-50';
                                        IconComponent = UserIcon;
                                    }

                                    return (
                                        <div 
                                            key={n.id}
                                            onClick={() => markAsRead(n.id)}
                                            className={`p-4 hover:bg-sw-gray-50/80 transition-colors cursor-pointer flex gap-3 items-start ${isUnread ? '' : 'opacity-65'}`}
                                        >
                                            <div className={`p-1.5 rounded-lg ${iconColor} shrink-0`}>
                                                <IconComponent className="w-4 h-4" />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex justify-between items-start mb-0.5">
                                                    <p className="text-xs font-bold text-sw-gray-900 leading-snug truncate pr-2">{n.title}</p>
                                                    {isUnread && <span className="w-2 h-2 rounded-full bg-sw-primary mt-1.5 shrink-0"></span>}
                                                </div>
                                                <p className="text-[11px] text-sw-gray-500 leading-normal line-clamp-2">{n.description}</p>
                                                <p className="text-[9px] text-sw-gray-405 mt-1.5 font-medium">
                                                    {new Date(n.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}
                                {sortedNotifications.length === 0 && (
                                    <div className="p-6 text-center text-xs text-sw-gray-500">
                                        No active notifications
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
                        <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-6 h-full flex flex-col justify-between relative overflow-hidden group hover:border-orange-200 transition-all">
                            {/* Decorative ambient bird icon watermark in background */}
                            <div className="absolute -right-3 -bottom-3 text-orange-500/10 pointer-events-none group-hover:scale-110 transition-transform duration-500">
                                <Bird className="w-28 h-28" />
                            </div>

                            <div className="flex justify-between items-start mb-4 relative z-10">
                                <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-orange-50 to-orange-100 text-orange-500 border border-orange-200/80 shadow-sm flex items-center justify-center">
                                    <Bird className="w-10 h-10 sm:w-12 sm:h-12" />
                                </div>
                                <span className="bg-orange-50 text-orange-600 border border-orange-200/60 text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider">
                                    eBird Data
                                </span>
                            </div>
                            <div className="relative z-10">
                                <h3 className="text-sw-gray-500 text-sm font-semibold mb-1">Species Recorded</h3>
                                <div className="text-3xl sm:text-4xl font-extrabold text-sw-gray-900 tracking-tight">{birdCount.total}</div>
                                <p className="text-xs text-sw-gray-400 mt-2 font-medium">All time (Candaba Marsh)</p>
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
                        <AlertsList alerts={dynamicAlerts} loading={!envData && !alertZones} />
                    </div>
                </div>
            </div>

            {/* Row 5: Top Avian Loggers Leaderboard (Full Showcase, consistent with AyupTrack, podium omitted on dashboard) */}
            <BirderLeaderboard showAyupTrackLink={true} showPodium={false} />
        </div>
    );
}

// Note: AlertZone and alertDescriptions moved to top of file to be shared with notifications feed.

interface DynamicAlertItem {
    id: string;
    zone_name: string;
    alert_title: string;
    description: string;
    severity: 'low' | 'moderate' | 'high' | 'critical';
    icon_type: 'water' | 'heat' | 'bird' | 'veg' | 'hazard';
    date: string;
    timestamp: number;
}

// Component to render dynamic satellite + telemetry + database alert cards
function AlertsList({ alerts, loading }: { alerts: DynamicAlertItem[]; loading: boolean }) {
    if (loading) return (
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

    if (alerts.length === 0) {
        return (
            <div className="p-8 text-center flex flex-col items-center justify-center text-sw-gray-500">
                <div className="w-12 h-12 bg-green-50 text-green-500 rounded-full flex items-center justify-center mb-3">
                    <Leaf className="w-6 h-6" />
                </div>
                <p className="text-sm font-medium text-sw-gray-900">All Clear</p>
                <p className="text-xs mt-1">No active environmental or ecological hazards in Candaba Swamp.</p>
            </div>
        );
    }

    return (
        <ul className="divide-y divide-sw-gray-100">
            {alerts.map((alert) => {
                const colors: Record<string, string> = {
                    low: 'bg-green-100 text-green-700',
                    moderate: 'bg-yellow-100 text-yellow-700',
                    high: 'bg-orange-100 text-orange-700',
                    critical: 'bg-red-100 text-red-700',
                };
                const colorClasses = colors[alert.severity] || 'bg-sw-gray-100 text-sw-gray-700';

                let IconComponent = AlertTriangle;
                let iconBg = 'bg-orange-50 text-orange-500';
                if (alert.icon_type === 'water') {
                    IconComponent = Droplets;
                    iconBg = alert.severity === 'high' || alert.severity === 'critical' ? 'bg-blue-100 text-blue-600' : 'bg-blue-50 text-blue-500';
                } else if (alert.icon_type === 'heat') {
                    IconComponent = Thermometer;
                    iconBg = 'bg-red-50 text-red-500';
                } else if (alert.icon_type === 'bird') {
                    IconComponent = Bird;
                    iconBg = 'bg-amber-50 text-amber-600';
                } else if (alert.icon_type === 'hazard') {
                    IconComponent = ShieldAlert;
                    iconBg = 'bg-red-50 text-red-600';
                }

                return (
                    <li key={alert.id} className="p-4 bg-white hover:bg-sw-gray-50 transition-colors flex gap-4 items-start">
                        <div className={`p-2 rounded-lg ${iconBg} shrink-0 mt-0.5`}>
                            <IconComponent className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-start mb-1 gap-2">
                                <p className="text-sm font-bold text-sw-gray-900 leading-snug">{alert.alert_title}</p>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide shrink-0 ${colorClasses}`}>
                                    {alert.severity}
                                </span>
                            </div>
                            <p className="text-[11px] font-medium text-sw-primary mb-0.5">{alert.zone_name}</p>
                            <p className="text-xs text-sw-gray-500 leading-relaxed">{alert.description}</p>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
