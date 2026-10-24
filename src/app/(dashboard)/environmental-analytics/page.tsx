'use client';

import { useState, useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import {
    BarChart2, FileDown, Loader2, MapPin, TrendingUp, TrendingDown,
    Calendar, Info, Layers, Thermometer, Droplets, Leaf
} from 'lucide-react';
import {
    ResponsiveContainer, ComposedChart, Area, XAxis, YAxis, CartesianGrid,
    Tooltip, Legend, Line, PieChart, Pie, Cell
} from 'recharts';
import { createClient } from '@/app/lib/supabase/client';
import { showToast } from '@/components/ui/Toast';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { User } from '@supabase/supabase-js';
import type { TimeseriesReading, LandCoverClass } from '@/lib/gee/indices';
import { fallbackMonthlyTimeseries, fallbackWeeklyTimeseries } from '@/lib/data/environmental';

interface LiveMetrics {
    ndwi: number;
    ndvi: number;
    lst: number;
    ndwi_change: number;
    ndvi_change: number;
    lst_change: number;
    image_date: string;
    cloud_cover: number;
}

const emptySubscribe = () => () => {};
function useIsClient() {
    return useSyncExternalStore(
        emptySubscribe,
        () => true,
        () => false
    );
}

interface TooltipPayloadItem {
    payload?: TimeseriesReading;
    value?: number;
    name?: string;
    color?: string;
}

interface CustomTooltipProps {
    active?: boolean;
    payload?: TooltipPayloadItem[];
    label?: string;
}

// Helper to resolve the display date for tooltips
// For weekly view: displays the full composite range date (e.g. "Aug 29 – Sep 5, 2026")
// For monthly view: displays the month and year (e.g. "July 2026")
const getTooltipDate = (item?: TimeseriesReading, label?: string): string => {
    if (!item) return label || '';
    if (item.fullRange && (item.fullRange.includes('–') || item.fullRange.includes('-'))) {
        return item.fullRange;
    }
    if (item.dateRange && (item.dateRange.includes('–') || item.dateRange.includes('-'))) {
        return /\d{4}/.test(item.dateRange) ? item.dateRange : `${item.dateRange}, 2026`;
    }
    return item.fullRange || (item.dateRange ? `${item.dateRange}, 2026` : null) || item.period || label || '';
};

// ── Custom Tooltip for NDWI & NDVI Inversion Chart ──
const CustomInversionTooltip = ({ active, payload, label }: CustomTooltipProps) => {
    if (active && payload && payload.length) {
        const item = payload[0]?.payload;
        const ndviVal = item?.ndvi != null ? Number(item.ndvi).toFixed(3) : null;
        const ndwiVal = item?.ndwi != null ? Number(item.ndwi).toFixed(3) : null;
        const exactDate = getTooltipDate(item, label);

        return (
            <div className="bg-white/95 dark:bg-sw-gray-900/95 backdrop-blur-md border border-sw-gray-200 dark:border-white/10 p-3.5 rounded-xl shadow-xl text-xs space-y-2.5 min-w-[220px]">
                <div className="font-extrabold text-sw-gray-900 dark:text-white border-b border-sw-gray-100 dark:border-white/10 pb-2 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-bold text-sw-gray-900 dark:text-white">
                        <Calendar className="w-3.5 h-3.5 text-sw-primary shrink-0" />
                        {exactDate}
                    </span>
                    <span className="text-[9px] font-bold text-sw-gray-400 uppercase tracking-widest bg-sw-gray-50 dark:bg-white/5 px-1.5 py-0.5 rounded shrink-0">
                        GEE Sentinel-2
                    </span>
                </div>
                <div className="space-y-2">
                    <div>
                        <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-sw-gray-700 dark:text-sw-gray-300 font-semibold">
                                <span className="w-2.5 h-2.5 rounded-full bg-sw-success inline-block"></span>
                                Vegetation (NDVI):
                            </span>
                            <span className="font-black text-sw-success">
                                {ndviVal ?? '—'}
                            </span>
                        </div>
                        {ndviVal ? (
                            <p className="text-[10px] text-sw-gray-400 pl-4 mt-0.5">
                                {Number(ndviVal) > 0.45 ? '🌿 Lush swamp vegetation' : Number(ndviVal) > 0.25 ? '🌱 Moderate ground cover' : '🍂 Sparse / Bare soil'}
                            </p>
                        ) : null}
                    </div>

                    <div className="pt-1.5 border-t border-sw-gray-100 dark:border-white/5">
                        <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-sw-gray-700 dark:text-sw-gray-300 font-semibold">
                                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block"></span>
                                Water Index (NDWI):
                            </span>
                            <span className="font-black text-blue-600">
                                {ndwiVal ?? '—'}
                            </span>
                        </div>
                        {ndwiVal ? (
                            <p className="text-[10px] text-sw-gray-400 pl-4 mt-0.5">
                                {Number(ndwiVal) >= 0 ? '🌊 Flooded marshland / Open water' : '🌾 Dry season low water level'}
                            </p>
                        ) : null}
                    </div>

                    {!item?.hasData && (
                        <div className="pt-1 text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 p-1.5 rounded-md font-medium">
                            ☁️ Heavy cloud cover obscured satellite pass — no clear surface reading for this period.
                        </div>
                    )}
                </div>
            </div>
        );
    }
    return null;
};

// ── Custom Tooltip for LST Climatology Chart ──
const CustomLSTTooltip = ({ active, payload, label }: CustomTooltipProps) => {
    if (active && payload && payload.length) {
        const item = payload[0]?.payload;
        const meanVal = item?.lstMean != null ? `${Number(item.lstMean).toFixed(1)}°C` : null;
        const minVal = item?.lstMin != null ? `${Number(item.lstMin).toFixed(1)}°C` : null;
        const maxVal = item?.lstMax != null ? `${Number(item.lstMax).toFixed(1)}°C` : null;
        const exactDate = getTooltipDate(item, label);

        return (
            <div className="bg-white/95 dark:bg-sw-gray-900/95 backdrop-blur-md border border-sw-gray-200 dark:border-white/10 p-3.5 rounded-xl shadow-xl text-xs space-y-2.5 min-w-[220px]">
                <div className="font-extrabold text-sw-gray-900 dark:text-white border-b border-sw-gray-100 dark:border-white/10 pb-2 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-bold text-sw-gray-900 dark:text-white">
                        <Calendar className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        {exactDate}
                    </span>
                    <span className="text-[9px] font-bold uppercase tracking-widest bg-amber-50 dark:bg-amber-950/30 text-amber-700 px-1.5 py-0.5 rounded shrink-0">
                        SWIR Proxy
                    </span>
                </div>
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-sw-gray-700 dark:text-sw-gray-300 font-semibold">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                            Mean Basin Temp:
                        </span>
                        <span className="font-black text-amber-600 text-sm">
                            {meanVal ?? '—'}
                        </span>
                    </div>

                    {(minVal || maxVal) && (
                        <div className="bg-amber-50/60 dark:bg-amber-950/20 p-2 rounded-lg text-[11px] border border-amber-100 dark:border-amber-900/30 flex items-center justify-between">
                            <span className="text-sw-gray-500 dark:text-sw-gray-400 font-medium">Estimated Range:</span>
                            <span className="font-bold text-sw-gray-900 dark:text-sw-gray-200">
                                {minVal ?? '—'} to {maxVal ?? '—'}
                            </span>
                        </div>
                    )}

                    {!item?.hasData && (
                        <div className="pt-1 text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 p-1.5 rounded-md font-medium">
                            ☁️ Heavy cloud cover obscured satellite pass — no thermal proxy reading for this period.
                        </div>
                    )}
                </div>
            </div>
        );
    }
    return null;
};

export default function EnvironmentalAnalyticsPage() {
    const [user, setUser]               = useState<User | null>(null);
    const [role, setRole]               = useState<string | null>(null);
    const [loadingUser, setLoadingUser] = useState(true);
    const [liveMetrics, setLiveMetrics] = useState<LiveMetrics | null>(null);
    const [loadingMetrics, setLoadingMetrics]       = useState(true);
    
    // Timeseries view state (weekly or monthly) — default to weekly (8 Wks)
    const [timeseriesInterval, setTimeseriesInterval] = useState<'monthly' | 'weekly'>('weekly');
    const [timeseries, setTimeseries]               = useState<TimeseriesReading[]>([]);
    const [monthlyData, setMonthlyData]             = useState<TimeseriesReading[]>([]);
    const [weeklyData, setWeeklyData]               = useState<TimeseriesReading[]>([]);
    const [loadingTimeseries, setLoadingTimeseries] = useState(true);
    const [timeseriesError, setTimeseriesError]     = useState<string | null>(null);

    const [landCover, setLandCover]                 = useState<LandCoverClass[]>([]);
    const [loadingLandCover, setLoadingLandCover]   = useState(true);
    const [exporting, setExporting]     = useState(false);
    const isClient                      = useIsClient();
    const [aiInsight, setAiInsight]     = useState<string | null>(null);
    const [loadingInsight, setLoadingInsight] = useState(true);
    const [reportInterval, setReportInterval] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');

    // ── Fetch live GEE indices (same as dashboard) ──
    const fetchMetrics = useCallback(async () => {
        try {
            const res = await fetch('/api/environmental');
            if (res.ok) setLiveMetrics(await res.json());
        } catch (e) { console.error('Failed to fetch live metrics:', e); }
        finally { setLoadingMetrics(false); }
    }, []);

    // ── Fetch timeseries (supports both weekly and monthly with caching) ──
    const fetchTimeseries = useCallback(async (targetInterval: 'monthly' | 'weekly', signal?: AbortSignal) => {
        // Fast instant switch if already cached
        if (targetInterval === 'monthly' && monthlyData.length > 0) {
            setTimeseries(monthlyData);
            setLoadingTimeseries(false);
            return;
        }
        if (targetInterval === 'weekly' && weeklyData.length > 0) {
            setTimeseries(weeklyData);
            setLoadingTimeseries(false);
            return;
        }

        setTimeseriesError(null);
        setLoadingTimeseries(true);
        try {
            const res = await fetch(`/api/environmental/timeseries?interval=${targetInterval}`, { signal });
            const data = await res.json();
            if (res.ok && Array.isArray(data) && data.length > 0) {
                // Ensure dateRange is populated for each item (e.g. "Aug 27 – Sep 3") and month has no numbers (e.g. "Aug")
                const normalizedData: TimeseriesReading[] = data.map((d: TimeseriesReading) => {
                    const hasDash = Boolean(d.fullRange && (d.fullRange.includes('–') || d.fullRange.includes('-')));
                    const dateRange = d.dateRange || (hasDash && d.fullRange
                        ? d.fullRange.replace(/, \d{4}/, '').trim()
                        : d.period);
                    const monthOnly = (d.month && isNaN(Number(d.month)) && !/\d/.test(d.month))
                        ? d.month
                        : (d.period?.match(/^[A-Za-z]+/)?.[0] || d.dateRange?.match(/^[A-Za-z]+/)?.[0] || '—');
                    return {
                        ...d,
                        dateRange,
                        month: monthOnly,
                        fullRange: d.fullRange || (dateRange && (dateRange.includes('–') || dateRange.includes('-')) ? `${dateRange}, 2026` : d.period),
                    };
                });
                const hasAnyData = normalizedData.some((d: TimeseriesReading) => d.hasData);
                const dataset = hasAnyData ? normalizedData : (targetInterval === 'weekly' ? fallbackWeeklyTimeseries : fallbackMonthlyTimeseries);
                setTimeseries(dataset);
                if (targetInterval === 'monthly') {
                    setMonthlyData(dataset);
                } else {
                    setWeeklyData(dataset);
                }
            } else {
                console.warn('[timeseries] Unexpected response, displaying baseline climatology.');
                const fallback = targetInterval === 'weekly' ? fallbackWeeklyTimeseries : fallbackMonthlyTimeseries;
                setTimeseries(fallback);
                if (targetInterval === 'monthly') setMonthlyData(fallback);
                else setWeeklyData(fallback);
            }
        } catch (e: unknown) {
            if (e instanceof Error && (e.name === 'AbortError' || e.message.includes('abort') || signal?.aborted)) {
                return;
            }
            console.warn('[timeseries] Fetch issue, displaying baseline climatology:', e);
            const fallback = targetInterval === 'weekly' ? fallbackWeeklyTimeseries : fallbackMonthlyTimeseries;
            setTimeseries(fallback);
            if (targetInterval === 'monthly') setMonthlyData(fallback);
            else setWeeklyData(fallback);
        } finally {
            setLoadingTimeseries(false);
        }
    }, [monthlyData, weeklyData]);

    const handleIntervalChange = (newInterval: 'monthly' | 'weekly') => {
        if (newInterval === timeseriesInterval) return;
        setTimeseriesInterval(newInterval);
        fetchTimeseries(newInterval);
    };

    // ── Fetch real land cover from Google Dynamic World ──
    const fetchLandCover = useCallback(async () => {
        try {
            const res = await fetch('/api/environmental/landcover');
            if (res.ok) {
                const data: LandCoverClass[] = await res.json();
                if (Array.isArray(data) && data.length > 0) setLandCover(data);
            }
        } catch (e) { console.error('Failed to fetch land cover:', e); }
        finally { setLoadingLandCover(false); }
    }, []);

    // ── Fetch Gemini AI insight ──
    const fetchInsight = useCallback(async () => {
        try {
            const res = await fetch('/api/gemini/insight');
            if (res.ok) {
                const data = await res.json();
                setAiInsight(data.insight);
            }
        } catch (e) {
            console.error('Failed to fetch Gemini insight:', e);
        } finally {
            setLoadingInsight(false);
        }
    }, []);

    useEffect(() => {
        const controller = new AbortController();

        const loadData = async () => {
            try {
                const supabase = createClient();
                const { data: { user } } = await supabase.auth.getUser();
                if (user) {
                    const { data: profile } = (await supabase
                        .from('profiles')
                        .select('role')
                        .eq('id', user.id)
                        .single()) as { data: { role: string } | null, error: unknown };
                    setUser(user);
                    setRole(profile?.role || 'user');
                    setLoadingUser(false);
                } else {
                    setLoadingUser(false);
                }
            } catch {
                setLoadingUser(false);
            }

            await fetchMetrics();
            await fetchTimeseries('weekly', controller.signal);
            await fetchLandCover();
            await fetchInsight();
        };

        void loadData();

        return () => {
            controller.abort();
        };
    }, [fetchMetrics, fetchLandCover, fetchInsight, fetchTimeseries]);

    // ── PDF Export ──
    const handleExport = async () => {
        if (!user) return;
        setExporting(true);
        try {
            const supabase = createClient();
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            if (!token) {
                showToast('error', 'Authentication token missing. Please sign in again.');
                setExporting(false);
                return;
            }
            const res = await fetch('/api/admin/generate-report', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    reportName: `Candaba Swamp — ${reportInterval.charAt(0).toUpperCase() + reportInterval.slice(1)} Environmental Report`,
                    liveMetrics,  // pass real GEE readings so PDF matches the page exactly
                    interval: reportInterval,
                    timeseries,
                    landCover
                })
            });
            const result = await res.json();
            if (res.status === 200) {
                showToast('success', 'PDF Report exported successfully!');
                if (result.reportUrl) {
                    const link = document.createElement('a');
                    link.href = result.reportUrl;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                }
            } else {
                showToast('error', result.error || 'Failed to export report.');
            }
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'An unexpected error occurred.');
        } finally {
            setExporting(false);
        }
    };

    // Build sparkline from real GEE timeseries — last 9 months + current live value
    // Falls back to a flat line at the live value while timeseries is still loading
    const getSparkline = (key: 'ndwi' | 'ndvi' | 'lst', live: number | undefined) => {
        const fallback = live ?? 0;
        if (timeseries.length === 0) {
            // Timeseries not yet loaded — show flat line so chart always renders
            return Array.from({ length: 10 }, () => ({ value: fallback }));
        }
        // Extract up to 9 historical points from real GEE monthly data
        const field = key === 'lst' ? 'lstMean' : key;
        const history = timeseries
            .slice(-9)  // last 9 months
            .map(m => ({ value: (m[field as keyof typeof m] as number | null) ?? fallback }));
        return [...history, { value: fallback }];
    };

    const fmt = (v: number | undefined) =>
        v !== undefined ? `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` : '—';

    const ndwi = liveMetrics?.ndwi;
    const ndvi = liveMetrics?.ndvi;
    const lst  = liveMetrics?.lst;

    // Computed overall date range for the active timeseries view (e.g. "Aug 27 – Oct 22, 2026")
    const timeseriesDateRange = useMemo(() => {
        if (!timeseries || timeseries.length === 0) return null;
        const first = timeseries[0];
        const last = timeseries[timeseries.length - 1];
        if (timeseriesInterval === 'weekly') {
            const start = first?.period;
            // Extract the end date from fullRange (e.g. "Oct 15 – Oct 22, 2026" -> "Oct 22, 2026")
            const hasDash = (str?: string) => Boolean(str && (str.includes('–') || str.includes('-')));
            const endPart = hasDash(last?.fullRange)
                ? last!.fullRange!.split(/[–-]/)[1]?.trim()
                : hasDash(last?.dateRange)
                ? last!.dateRange!.split(/[–-]/)[1]?.trim()
                : last?.period;
            if (start && endPart) return `${start} – ${endPart}`;
        } else {
            if (first?.fullRange && last?.fullRange) {
                return `${first.fullRange} – ${last.fullRange}`;
            }
            if (first?.period && last?.period) {
                return `${first.period} – ${last.period}`;
            }
        }
        return null;
    }, [timeseries, timeseriesInterval]);

    return (
        <div className="space-y-8 pb-16 animate-fade-in-up">

            {/* ── Header ── */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sw-gray-150 pb-5">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-sw-gray-900 tracking-tight flex items-center gap-2">
                        <BarChart2 className="text-sw-primary w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
                        Environmental Analytics
                    </h1>
                    <div className="inline-flex flex-wrap items-center gap-1.5 bg-sw-gray-100 border border-sw-gray-200 text-sw-gray-600 rounded-2xl sm:rounded-full px-3 py-1 text-xs font-semibold mt-2">
                        <MapPin className="w-3.5 h-3.5 text-sw-primary shrink-0" />
                        <span>Candaba Swamp, PH | 15°04&apos;26.7&quot;N 120°52&apos;49.0&quot;E</span>
                        {liveMetrics && (
                            <span className="text-sw-gray-400">
                                · {liveMetrics.image_date} · Cloud {liveMetrics.cloud_cover.toFixed(0)}%
                            </span>
                        )}
                    </div>
                </div>
                {loadingUser ? (
                    <SkeletonLoader className="h-10 w-64 rounded-lg" />
                ) : user && role === 'admin' ? (
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                        <select
                            value={reportInterval}
                            onChange={(e) => setReportInterval(e.target.value as 'weekly' | 'monthly' | 'yearly')}
                            className="border border-sw-gray-200 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold text-sw-gray-700 bg-white outline-none focus:ring-2 focus:ring-sw-primary/20 shadow-sm cursor-pointer"
                        >
                            <option value="weekly">Weekly Report</option>
                            <option value="monthly">Monthly Report</option>
                            <option value="yearly">Yearly Report</option>
                        </select>
                        <button
                            onClick={handleExport}
                            disabled={exporting || loadingMetrics}
                            className="bg-sw-primary hover:bg-sw-primary-dark text-white font-bold py-2 sm:py-2.5 px-4 sm:px-5 rounded-lg shadow-md transition-all duration-300 flex items-center gap-2 text-xs sm:text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                            {exporting
                                ? <><Loader2 className="w-4 h-4 animate-spin" /> Exporting...</>
                                : <><FileDown className="w-4 h-4" /> Export PDF</>
                            }
                        </button>
                    </div>
                ) : null}
            </div>

            {/* ── Gemini AI Insight callout banner ── */}
            {loadingInsight ? (
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-6 flex flex-col gap-3 animate-fade-in">
                    <div className="flex items-center gap-2">
                        <span className="bg-sw-primary/10 text-sw-primary px-2.5 py-1 rounded text-xs font-bold uppercase tracking-wider">
                            Gemini AI Insight
                        </span>
                    </div>
                    <div className="space-y-2">
                        <SkeletonLoader className="h-4 w-full" />
                        <SkeletonLoader className="h-4 w-5/6" />
                    </div>
                </div>
            ) : aiInsight ? (
                <div className="bg-gradient-to-r from-sw-primary to-sw-primary-dark rounded-xl shadow-md p-6 text-white relative overflow-hidden animate-fade-in">
                    <div className="absolute right-0 top-0 opacity-10 pointer-events-none translate-x-10 -translate-y-10">
                        <svg width="200" height="200" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z" />
                        </svg>
                    </div>
                    <div className="relative z-10">
                        <div className="flex items-center justify-between mb-3">
                            <span className="bg-white/20 px-2.5 py-1 rounded text-xs font-bold uppercase tracking-wider">
                                Gemini AI Ecosystem Health Insight
                            </span>
                        </div>
                        <p className="text-base/relaxed text-white/95 font-medium leading-relaxed">
                            {aiInsight}
                        </p>
                    </div>
                </div>
            ) : null}

            {/* ── Metric Cards ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">

                {/* NDWI */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 flex flex-col gap-3">
                    <div className="flex justify-between items-start">
                        <span className="text-xs font-semibold text-sw-gray-400 uppercase tracking-wider">Water Index (NDWI)</span>
                        {liveMetrics && (
                            <span className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${liveMetrics.ndwi_change >= 0 ? 'text-sw-success bg-green-50' : 'text-sw-error bg-red-50'}`}>
                                {liveMetrics.ndwi_change >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                                {fmt(liveMetrics.ndwi_change)}
                            </span>
                        )}
                    </div>
                    {loadingMetrics ? <SkeletonLoader className="h-8 w-20 rounded" /> : (
                        <div className="text-3xl font-extrabold text-sw-gray-900">{ndwi?.toFixed(2) ?? '—'}</div>
                    )}
                    <div className="h-10">
                        {isClient && ndwi !== undefined && (
                            <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={getSparkline('ndwi', ndwi)} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                                    <Area type="monotone" dataKey="value" stroke="#2563EB" fill="#2563EB" fillOpacity={0.1} strokeWidth={1.5} dot={false} />
                                </ComposedChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                    <p className="text-xs text-sw-gray-500 border-t border-sw-gray-50 pt-2">
                        {ndwi !== undefined && ndwi >= 0
                            ? 'Above zero — elevated surface water extent detected.'
                            : 'Below zero — dry season low water coverage.'}
                    </p>
                </div>

                {/* NDVI */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 flex flex-col gap-3">
                    <div className="flex justify-between items-start">
                        <span className="text-xs font-semibold text-sw-gray-400 uppercase tracking-wider">Vegetation (NDVI)</span>
                        {liveMetrics && (
                            <span className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${liveMetrics.ndvi_change >= 0 ? 'text-sw-success bg-green-50' : 'text-sw-error bg-red-50'}`}>
                                {liveMetrics.ndvi_change >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                                {fmt(liveMetrics.ndvi_change)}
                            </span>
                        )}
                    </div>
                    {loadingMetrics ? <SkeletonLoader className="h-8 w-20 rounded" /> : (
                        <div className="text-3xl font-extrabold text-sw-gray-900">{ndvi?.toFixed(2) ?? '—'}</div>
                    )}
                    <div className="h-10">
                        {isClient && ndvi !== undefined && (
                            <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={getSparkline('ndvi', ndvi)} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                                    <Area type="monotone" dataKey="value" stroke="#16A34A" fill="#16A34A" fillOpacity={0.1} strokeWidth={1.5} dot={false} />
                                </ComposedChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                    <p className="text-xs text-sw-gray-500 border-t border-sw-gray-50 pt-2">
                        Vegetation density index — Sentinel-2 B8/B4 ratio.
                    </p>
                </div>

                {/* LST */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 flex flex-col gap-3">
                    <div className="flex justify-between items-start">
                        <span className="text-xs font-semibold text-sw-gray-400 uppercase tracking-wider">Surface Temp (LST)</span>
                        {liveMetrics && (
                            <span className={`flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${liveMetrics.lst_change >= 0 ? 'text-red-600 bg-red-50' : 'text-blue-600 bg-blue-50'}`}>
                                {liveMetrics.lst_change >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                                {fmt(liveMetrics.lst_change)}
                            </span>
                        )}
                    </div>
                    {loadingMetrics ? <SkeletonLoader className="h-8 w-20 rounded" /> : (
                        <div className="text-3xl font-extrabold text-sw-gray-900">
                            {lst !== undefined ? `${lst.toFixed(1)}°C` : '—'}
                        </div>
                    )}
                    <div className="h-10">
                        {isClient && lst !== undefined && (
                            <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={getSparkline('lst', lst)} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                                    <Area type="monotone" dataKey="value" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.1} strokeWidth={1.5} dot={false} />
                                </ComposedChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                    <p className="text-xs text-sw-gray-500 border-t border-sw-gray-50 pt-2">
                        SWIR proxy (B11/100) — consistent with dashboard readings.
                    </p>
                </div>

                {/* Land Cover Donut */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 flex flex-col gap-2">
                    <div className="flex justify-between items-center">
                        <span className="text-xs font-semibold text-sw-gray-400 uppercase tracking-wider">Land Cover</span>
                        <span className="text-[9px] text-sw-gray-400 font-semibold uppercase tracking-widest bg-sw-gray-50 px-1.5 py-0.5 rounded">
                            Dynamic World
                        </span>
                    </div>

                    {loadingLandCover ? (
                        <div className="h-32 flex items-center justify-center">
                            <Loader2 className="w-6 h-6 animate-spin text-sw-gray-300" />
                        </div>
                    ) : (
                        <>
                            <div style={{ width: '100%', height: 120 }}>
                                {isClient && landCover.length > 0 && (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie data={landCover} cx="50%" cy="50%" innerRadius={30} outerRadius={48} paddingAngle={0} stroke="none" strokeWidth={0} dataKey="value">
                                                {landCover.map((entry, i) => (
                                                    <Cell key={`cell-${i}`} fill={entry.color} />
                                                ))}
                                            </Pie>
                                            <Tooltip contentStyle={{ fontSize: '10px', borderRadius: '6px' }} formatter={(v) => [`${v}%`]} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center border-t border-sw-gray-50 pt-2">
                                {landCover.map(d => (
                                    <span key={d.name} className="flex items-center gap-1 text-[9px] font-bold text-sw-gray-600">
                                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                                        {d.name} ({d.value}%)
                                    </span>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* ── Deep-Dive Charts Section ── */}
            <div className="space-y-6">
                {/* Interval Switcher Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-2xl border border-sw-gray-150 p-4 sm:p-5 shadow-xs">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="p-1.5 rounded-lg bg-sw-primary/10 text-sw-primary">
                                <Layers className="w-4 h-4" />
                            </span>
                            <h2 className="text-base sm:text-lg font-black text-sw-gray-900 tracking-tight">
                                Wetland Temporal History &amp; Climatology
                            </h2>
                        </div>
                        <p className="text-xs text-sw-gray-500 mt-1">
                            {timeseriesInterval === 'weekly'
                                ? `Showing weekly satellite revisit trajectory from July through October${timeseriesDateRange ? ` (${timeseriesDateRange})` : ''} · Candaba Swamp Basin`
                                : 'Toggle between weekly satellite revisit cycles and long-term 12-month seasonal climatology.'}
                        </p>
                    </div>

                    {/* Weekly vs Monthly Toggle — for both Users and Admins */}
                    <div className="flex items-center bg-sw-gray-100 p-1 rounded-xl shrink-0 self-start sm:self-auto border border-sw-gray-200">
                        <button
                            type="button"
                            onClick={() => handleIntervalChange('monthly')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                timeseriesInterval === 'monthly'
                                    ? 'bg-white text-sw-primary shadow-xs ring-1 ring-sw-gray-200'
                                    : 'text-sw-gray-600 hover:text-sw-gray-900'
                            }`}
                        >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Monthly</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => handleIntervalChange('weekly')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                timeseriesInterval === 'weekly'
                                    ? 'bg-white text-sw-primary shadow-xs ring-1 ring-sw-gray-200'
                                    : 'text-sw-gray-600 hover:text-sw-gray-900'
                            }`}
                        >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Weekly</span>
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Chart 1: NDWI & NDVI Seasonal Inversion */}
                    <div className="bg-white rounded-2xl shadow-xs border border-sw-gray-150 p-6 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <h3 className="text-base font-black text-sw-gray-900">
                                    NDWI &amp; NDVI {timeseriesInterval === 'weekly' ? 'Weekly Trajectory' : 'Seasonal Inversion'}
                                </h3>
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-sw-primary/10 text-sw-primary border border-sw-primary/20 uppercase tracking-wider flex items-center gap-1">
                                        <Calendar className="w-3 h-3" />
                                        {timeseriesDateRange || (timeseriesInterval === 'weekly' ? 'July – October' : 'Last 12 Months')}
                                    </span>
                                </div>
                            </div>
                            <p className="text-xs text-sw-gray-400">
                                {timeseriesInterval === 'weekly'
                                    ? `Consecutive 7-day cloud-masked composites · ${timeseriesDateRange ? `Window: ${timeseriesDateRange}` : 'Candaba Swamp Basin'}`
                                    : 'Monthly median cloud-masked Sentinel-2 composites · Candaba Swamp Basin'}
                            </p>
                        </div>

                        <div className="mt-4">
                            {loadingTimeseries ? (
                                <div className="h-72 flex flex-col items-center justify-center gap-3">
                                    <Loader2 className="w-7 h-7 animate-spin text-sw-primary" />
                                    <span className="text-xs text-sw-gray-400 font-medium">Computing GEE {timeseriesInterval} composites…</span>
                                </div>
                            ) : timeseriesError ? (
                                <div className="h-72 flex flex-col items-center justify-center gap-3 text-sw-gray-400">
                                    <p className="text-xs font-semibold text-red-500">{timeseriesError}</p>
                                    <button 
                                        onClick={() => fetchTimeseries(timeseriesInterval)} 
                                        className="text-xs font-bold text-sw-primary hover:underline cursor-pointer"
                                    >
                                        ↩ Retry Computation
                                    </button>
                                </div>
                            ) : timeseries.length === 0 ? (
                                <div className="h-72 flex flex-col items-center justify-center gap-3 text-sw-gray-400">
                                    <p className="text-xs">No satellite coverage available for this timeframe.</p>
                                    <button 
                                        onClick={() => fetchTimeseries(timeseriesInterval)} 
                                        className="text-xs font-bold text-sw-primary hover:underline cursor-pointer"
                                    >
                                        ↩ Refresh
                                    </button>
                                </div>
                            ) : (
                                <div style={{ width: '100%', height: 300 }}>
                                    {isClient && (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <ComposedChart data={timeseries} margin={{ top: 15, right: 24, left: 10, bottom: timeseriesInterval === 'weekly' ? 30 : 25 }}>
                                                <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                                                <XAxis 
                                                    dataKey={timeseriesInterval === 'weekly' ? 'dateRange' : 'period'} 
                                                    stroke="#9CA3AF" 
                                                    fontSize={11} 
                                                    tickLine={false} 
                                                    interval={0}
                                                    dy={8}
                                                    tickFormatter={(value, index) => {
                                                        if (timeseriesInterval === 'weekly') {
                                                            const item = timeseries[index];
                                                            if (item?.month && !/\d/.test(item.month)) return item.month;
                                                            const match = String(value).match(/^[A-Za-z]+/);
                                                            return match ? match[0] : value;
                                                        }
                                                        return value;
                                                    }}
                                                />
                                                <YAxis 
                                                    yAxisId="left" 
                                                    stroke="#16A34A" 
                                                    fontSize={11} 
                                                    tickLine={false} 
                                                    domain={[-0.8, 1]}
                                                    tickFormatter={v => v.toFixed(1)} 
                                                    dx={-4}
                                                />
                                                <YAxis 
                                                    yAxisId="right" 
                                                    orientation="right" 
                                                    stroke="#2563EB" 
                                                    fontSize={11} 
                                                    tickLine={false} 
                                                    domain={[-0.8, 1]}
                                                    tickFormatter={v => v.toFixed(1)} 
                                                    dx={4}
                                                />
                                                <Tooltip content={<CustomInversionTooltip />} />
                                                <Legend 
                                                    wrapperStyle={{ fontSize: '11px', paddingTop: '16px' }} 
                                                    iconType="circle"
                                                />
                                                <Area 
                                                    yAxisId="left" 
                                                    type="monotone" 
                                                    dataKey="ndvi" 
                                                    stroke="#16A34A" 
                                                    strokeWidth={2.5} 
                                                    fill="#16A34A" 
                                                    fillOpacity={0.08} 
                                                    name="Vegetation Index (NDVI)" 
                                                    dot={{ r: 3.5, fill: '#16A34A', strokeWidth: 1.5, stroke: '#FFFFFF' }} 
                                                    activeDot={{ r: 5.5 }}
                                                    connectNulls 
                                                />
                                                <Area 
                                                    yAxisId="right" 
                                                    type="monotone" 
                                                    dataKey="ndwi" 
                                                    stroke="#2563EB" 
                                                    strokeWidth={2.5} 
                                                    strokeDasharray="5 4" 
                                                    fill="#2563EB" 
                                                    fillOpacity={0.06} 
                                                    name="Water Index (NDWI)" 
                                                    dot={{ r: 3.5, fill: '#2563EB', strokeWidth: 1.5, stroke: '#FFFFFF' }} 
                                                    activeDot={{ r: 5.5 }}
                                                    connectNulls 
                                                />
                                            </ComposedChart>
                                        </ResponsiveContainer>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Chart 2: LST Climatology */}
                    <div className="bg-white rounded-2xl shadow-xs border border-sw-gray-150 p-6 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <h3 className="text-base font-black text-sw-gray-900">
                                    Land Surface Temperature {timeseriesInterval === 'weekly' ? 'Trajectory' : 'Climatology'}
                                </h3>
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-sw-gray-100 text-sw-gray-700 border border-sw-gray-200 uppercase tracking-wider flex items-center gap-1">
                                        <Calendar className="w-3 h-3" />
                                        {timeseriesDateRange || (timeseriesInterval === 'weekly' ? 'July – October' : 'Last 12 Months')}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200/50 uppercase tracking-wider">
                                        SWIR Thermal Proxy
                                    </span>
                                </div>
                            </div>
                            <p className="text-xs text-sw-gray-400">
                                {timeseriesInterval === 'weekly'
                                    ? `Sentinel-2 SWIR B11/100 · 7-day mean temperature curve ± basin range · ${timeseriesDateRange ? `Window: ${timeseriesDateRange}` : 'Candaba Swamp'}`
                                    : 'Sentinel-2 SWIR B11/100 · Mean temperature curve ± estimated basin range'}
                            </p>
                        </div>

                        <div className="mt-4">
                            {loadingTimeseries ? (
                                <div className="h-72 flex flex-col items-center justify-center gap-3">
                                    <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
                                    <span className="text-xs text-sw-gray-400 font-medium">Computing GEE thermal composites…</span>
                                </div>
                            ) : timeseriesError ? (
                                <div className="h-72 flex flex-col items-center justify-center gap-3 text-sw-gray-400">
                                    <p className="text-xs font-semibold text-red-500">{timeseriesError}</p>
                                    <button 
                                        onClick={() => fetchTimeseries(timeseriesInterval)} 
                                        className="text-xs font-bold text-sw-primary hover:underline cursor-pointer"
                                    >
                                        ↩ Retry Computation
                                    </button>
                                </div>
                            ) : timeseries.length === 0 ? (
                                <div className="h-72 flex flex-col items-center justify-center gap-3 text-sw-gray-400">
                                    <p className="text-xs">No thermal readings returned for this timeframe.</p>
                                    <button 
                                        onClick={() => fetchTimeseries(timeseriesInterval)} 
                                        className="text-xs font-bold text-sw-primary hover:underline cursor-pointer"
                                    >
                                        ↩ Refresh
                                    </button>
                                </div>
                            ) : (
                                <div style={{ width: '100%', height: 300 }}>
                                    {isClient && (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <ComposedChart data={timeseries} margin={{ top: 15, right: 24, left: 10, bottom: timeseriesInterval === 'weekly' ? 30 : 25 }}>
                                                <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                                                <XAxis 
                                                    dataKey={timeseriesInterval === 'weekly' ? 'dateRange' : 'period'} 
                                                    stroke="#9CA3AF" 
                                                    fontSize={11} 
                                                    tickLine={false} 
                                                    interval={0}
                                                    dy={8}
                                                    tickFormatter={(value, index) => {
                                                        if (timeseriesInterval === 'weekly') {
                                                            const item = timeseries[index];
                                                            if (item?.month && !/\d/.test(item.month)) return item.month;
                                                            const match = String(value).match(/^[A-Za-z]+/);
                                                            return match ? match[0] : value;
                                                        }
                                                        return value;
                                                    }}
                                                />
                                                <YAxis 
                                                    stroke="#D97706" 
                                                    fontSize={11} 
                                                    tickLine={false} 
                                                    domain={timeseriesInterval === 'weekly' ? [10, 32] : [10, 42]}
                                                    tickFormatter={v => `${v}°C`} 
                                                    dx={-4}
                                                />
                                                <Tooltip content={<CustomLSTTooltip />} />
                                                <Legend 
                                                    wrapperStyle={{ fontSize: '11px', paddingTop: '16px' }} 
                                                    iconType="circle"
                                                />
                                                {/* Min–Max envelope */}
                                                <Area 
                                                    type="monotone" 
                                                    dataKey="lstMax" 
                                                    stroke="#F59E0B" 
                                                    strokeWidth={1}
                                                    strokeDasharray="4 3"
                                                    fill="#FEF3C7" 
                                                    fillOpacity={0.45} 
                                                    name="Temperature Envelope (Min–Max Range)" 
                                                    connectNulls 
                                                />
                                                {/* Mean trendline */}
                                                <Line 
                                                    type="monotone" 
                                                    dataKey="lstMean" 
                                                    stroke="#D97706" 
                                                    strokeWidth={2.5} 
                                                    dot={{ r: 3.5, fill: '#D97706', strokeWidth: 1.5, stroke: '#FFFFFF' }} 
                                                    activeDot={{ r: 5.5, strokeWidth: 2, stroke: '#FFFFFF' }} 
                                                    name="Mean Surface Temp (°C)" 
                                                    connectNulls 
                                                />
                                            </ComposedChart>
                                        </ResponsiveContainer>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* ── Graph Understanding Reference Guide for Users & Admins ── */}
                <div className="bg-sw-gray-50/80 rounded-2xl border border-sw-gray-200/80 p-5 space-y-4">
                    <div className="flex items-center gap-2 text-sw-gray-900 font-extrabold text-sm">
                        <Info className="w-4 h-4 text-sw-primary" />
                        <span>How To Read &amp; Interpret These Graphs (Guide for Users &amp; Admins)</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {/* NDWI Guide */}
                        <div className="bg-white p-4 rounded-xl border border-sw-gray-200/70 shadow-xs space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-blue-600 flex items-center gap-1.5">
                                    <Droplets className="w-3.5 h-3.5" /> Water Index (NDWI)
                                </span>
                                <span className="text-[10px] font-bold text-sw-gray-400 bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                                    Range: -1 to +1
                                </span>
                            </div>
                            <p className="text-[11px] text-sw-gray-600 leading-relaxed">
                                Measures surface water extent. Values <strong className="text-blue-700">&gt; 0.0</strong> indicate flooded marshland and open standing water. Values <strong className="text-sw-gray-800">&lt; 0.0</strong> reflect dry soil, mudflats, and low dry-season waterline.
                            </p>
                        </div>

                        {/* NDVI Guide */}
                        <div className="bg-white p-4 rounded-xl border border-sw-gray-200/70 shadow-xs space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-sw-success flex items-center gap-1.5">
                                    <Leaf className="w-3.5 h-3.5" /> Vegetation (NDVI)
                                </span>
                                <span className="text-[10px] font-bold text-sw-gray-400 bg-green-50 text-green-700 px-1.5 py-0.5 rounded">
                                    Range: -1 to +1
                                </span>
                            </div>
                            <p className="text-[11px] text-sw-gray-600 leading-relaxed">
                                Quantifies photosynthetic canopy density. Values <strong className="text-sw-success">&gt; 0.45</strong> indicate lush swamp vegetation and bird foraging habitat; values <strong className="text-sw-gray-800">&lt; 0.25</strong> reflect exposed soil or cleared basins.
                            </p>
                        </div>

                        {/* LST Guide */}
                        <div className="bg-white p-4 rounded-xl border border-sw-gray-200/70 shadow-xs space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-amber-600 flex items-center gap-1.5">
                                    <Thermometer className="w-3.5 h-3.5" /> Surface Temp (LST)
                                </span>
                                <span className="text-[10px] font-bold text-sw-gray-400 bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded">
                                    SWIR Band 11
                                </span>
                            </div>
                            <p className="text-[11px] text-sw-gray-600 leading-relaxed">
                                Tracks thermal dynamics across the marshland. Higher temperatures peak during dry season (March–May), driving wetland evaporation, water drop, and seasonal avian migration patterns.
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Data source footer */}
            <p className="text-xs text-sw-gray-400 text-right">
                Sources: Sentinel-2 SR Harmonized (COPERNICUS/S2_SR_HARMONIZED) · Google Dynamic World V1 · Google Earth Engine
            </p>
        </div>
    );
}
