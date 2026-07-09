'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    BarChart2, FileDown, Loader2, MapPin, TrendingUp, TrendingDown
} from 'lucide-react';
import {
    ResponsiveContainer, ComposedChart, Area, XAxis, YAxis, CartesianGrid,
    Tooltip, Legend, Line, PieChart, Pie, Cell
} from 'recharts';
import { createClient } from '@/app/lib/supabase/client';
import { showToast } from '@/components/ui/Toast';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { User } from '@supabase/supabase-js';
import type { MonthlyReading, LandCoverClass } from '@/lib/gee/indices';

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



export default function EnvironmentalAnalyticsPage() {
    const [user, setUser]               = useState<User | null>(null);
    const [role, setRole]               = useState<string | null>(null);
    const [loadingUser, setLoadingUser] = useState(true);
    const [liveMetrics, setLiveMetrics] = useState<LiveMetrics | null>(null);
    const [loadingMetrics, setLoadingMetrics]       = useState(true);
    const [timeseries, setTimeseries]               = useState<MonthlyReading[]>([]);
    const [loadingTimeseries, setLoadingTimeseries] = useState(true);
    const [timeseriesError, setTimeseriesError]     = useState<string | null>(null);
    const [landCover, setLandCover]                 = useState<LandCoverClass[]>([]);
    const [loadingLandCover, setLoadingLandCover]   = useState(true);
    const [exporting, setExporting]     = useState(false);
    const [isClient, setIsClient]       = useState(false);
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

    // ── Fetch real monthly timeseries from GEE (60s abort timeout) ──
    const fetchTimeseries = useCallback(async () => {
        setTimeseriesError(null);
        setLoadingTimeseries(true);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 60_000);
        try {
            const res = await fetch('/api/environmental/timeseries', { signal: controller.signal });
            const data = await res.json();
            if (res.ok && Array.isArray(data)) {
                setTimeseries(data.filter((d: MonthlyReading) => d.hasData));
            } else {
                setTimeseriesError(data?.error ?? 'GEE returned an unexpected response.');
                console.error('[timeseries] API error:', data?.error);
            }
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Fetch failed';
            setTimeseriesError(msg.includes('abort') ? 'GEE computation timed out. Click Retry.' : msg);
            console.error('[timeseries] fetch error:', msg);
        } finally {
            clearTimeout(timer);
            setLoadingTimeseries(false);
        }
    }, []);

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
        Promise.resolve().then(() => setIsClient(true));

        const fetchUserAndRole = async () => {
            const supabase = createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data: profile } = (await supabase
                    .from('profiles')
                    .select('role')
                    .eq('id', user.id)
                    .single()) as { data: { role: string } | null, error: unknown };
                Promise.resolve().then(() => {
                    setUser(user);
                    setRole(profile?.role || 'user');
                    setLoadingUser(false);
                });
            } else {
                Promise.resolve().then(() => setLoadingUser(false));
            }
        };

        fetchUserAndRole();
        const run = async () => {
            await fetchMetrics();
        };
        run();
        const runTs = async () => { await fetchTimeseries(); };
        runTs();
        const runLc = async () => { await fetchLandCover(); };
        runLc();
        const runAi = async () => { await fetchInsight(); };
        runAi();
    }, [fetchMetrics, fetchTimeseries, fetchLandCover, fetchInsight]);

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
                    interval: reportInterval
                })
            });
            const result = await res.json();
            if (res.status === 200) {
                showToast('success', 'PDF Report exported successfully!');
                if (result.reportUrl) {
                    try {
                        const blobRes = await fetch(result.reportUrl);
                        const blob = await blobRes.blob();
                        const localUrl = URL.createObjectURL(blob);
                        
                        const link = document.createElement('a');
                        link.href = localUrl;
                        link.download = `candaba_swamp_${reportInterval}_report_${new Date().toISOString().split('T')[0]}.pdf`;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                        
                        setTimeout(() => URL.revokeObjectURL(localUrl), 100);
                    } catch (downloadErr) {
                        console.error('Blob fetch failed, falling back to direct navigation:', downloadErr);
                        window.location.href = result.reportUrl;
                    }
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

    const isAdmin = role === 'admin';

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

    return (
        <div className="space-y-8 pb-16 animate-fade-in-up">

            {/* ── Header ── */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sw-gray-150 pb-5">
                <div>
                    <h1 className="text-3xl font-extrabold text-sw-gray-900 tracking-tight flex items-center gap-2">
                        <BarChart2 className="text-sw-primary w-8 h-8" />
                        Environmental Analytics
                    </h1>
                    <div className="inline-flex items-center gap-1.5 bg-sw-gray-100 border border-sw-gray-200 text-sw-gray-600 rounded-full px-3 py-1 text-xs font-semibold mt-2">
                        <MapPin className="w-3.5 h-3.5 text-sw-primary" />
                        Candaba Swamp, PH | 15°04&apos;26.7&quot;N 120°52&apos;49.0&quot;E
                        {liveMetrics && (
                            <span className="ml-2 text-sw-gray-400">
                                · {liveMetrics.image_date} · Cloud {liveMetrics.cloud_cover.toFixed(0)}%
                            </span>
                        )}
                    </div>
                </div>
                {loadingUser ? (
                    <SkeletonLoader className="h-10 w-64 rounded-lg" />
                ) : user && role === 'admin' ? (
                    <div className="flex items-center gap-3">
                        <select
                            value={reportInterval}
                            onChange={(e) => setReportInterval(e.target.value as 'weekly' | 'monthly' | 'yearly')}
                            className="border border-sw-gray-200 rounded-lg px-3 py-2 text-sm font-semibold text-sw-gray-700 bg-white outline-none focus:ring-2 focus:ring-sw-primary/20 shadow-sm cursor-pointer"
                        >
                            <option value="weekly">Weekly Report</option>
                            <option value="monthly">Monthly Report</option>
                            <option value="yearly">Yearly Report</option>
                        </select>
                        <button
                            onClick={handleExport}
                            disabled={exporting || loadingMetrics}
                            className="bg-sw-primary hover:bg-sw-primary-dark text-white font-bold py-2.5 px-5 rounded-lg shadow-md transition-all duration-300 flex items-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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
                                            <Pie data={landCover} cx="50%" cy="50%" innerRadius={30} outerRadius={48} paddingAngle={3} dataKey="value">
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

            {/* ── Deep-Dive Charts ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">

                {/* Chart 1: NDWI & NDVI Seasonal Inversion */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-6">
                    <div className="mb-4">
                        <h3 className="text-base font-bold text-sw-gray-900">NDWI &amp; NDVI Seasonal Inversion</h3>
                        <p className="text-xs text-sw-gray-400 mt-1">
                            Real monthly Sentinel-2/GEE readings · Median composite per month · Candaba Swamp
                        </p>
                    </div>
                    {loadingTimeseries ? (
                        <div className="flex flex-col items-center justify-center gap-3 py-10">
                            <Loader2 className="w-6 h-6 animate-spin text-sw-gray-300" />
                            <span className="text-xs text-sw-gray-400">Computing from GEE satellite archive… (may take ~30s)</span>
                        </div>
                    ) : timeseriesError ? (
                        <div className="h-56 flex flex-col items-center justify-center gap-3 text-sw-gray-400">
                            <p className="text-sm text-center">{timeseriesError}</p>
                            <button onClick={fetchTimeseries} className="text-xs font-bold text-sw-primary hover:underline cursor-pointer">↩ Retry</button>
                        </div>
                    ) : timeseries.length === 0 ? (
                        <div className="h-56 flex flex-col items-center justify-center gap-3 text-sw-gray-400">
                            <p className="text-sm">No data returned for this period.</p>
                            <button onClick={fetchTimeseries} className="text-xs font-bold text-sw-primary hover:underline cursor-pointer">↩ Retry</button>
                        </div>
                    ) : (
                        <div style={{ width: '100%', height: 288 }}>
                            {isClient && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={timeseries} margin={{ top: 10, right: 16, left: -20, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                                        <XAxis dataKey="month" stroke="#9CA3AF" fontSize={11} tickLine={false} />
                                        <YAxis yAxisId="left" stroke="#16A34A" fontSize={11} tickLine={false} tickFormatter={v => v.toFixed(1)} />
                                        <YAxis yAxisId="right" orientation="right" stroke="#2563EB" fontSize={11} tickLine={false} tickFormatter={v => v.toFixed(1)} />
                                        <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', fontSize: '11px' }} />
                                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                                        <Area yAxisId="left" type="monotone" dataKey="ndvi" stroke="#16A34A" strokeWidth={2.5} fill="#16A34A" fillOpacity={0.04} name="NDVI" dot={{ r: 3, fill: '#16A34A' }} connectNulls />
                                        <Area yAxisId="right" type="monotone" dataKey="ndwi" stroke="#2563EB" strokeWidth={2.5} strokeDasharray="5 4" fill="#2563EB" fillOpacity={0.04} name="NDWI" dot={{ r: 3, fill: '#2563EB' }} connectNulls />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    )}
                </div>

                {/* Chart 2: LST Climatology */}
                <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-6">
                    <div className="mb-4">
                        <h3 className="text-base font-bold text-sw-gray-900">Land Surface Temperature Climatology</h3>
                        <p className="text-xs text-sw-gray-400 mt-1">
                            Real Sentinel-2 B11/100 SWIR proxy · Mean ± min/max range · Candaba Swamp
                        </p>
                    </div>
                    {loadingTimeseries ? (
                        <div className="flex flex-col items-center justify-center gap-3 py-10">
                            <Loader2 className="w-6 h-6 animate-spin text-sw-gray-300" />
                            <span className="text-xs text-sw-gray-400">Computing from GEE satellite archive… (may take ~30s)</span>
                        </div>
                    ) : timeseriesError ? (
                        <div className="h-56 flex flex-col items-center justify-center gap-3 text-sw-gray-400">
                            <p className="text-sm text-center">{timeseriesError}</p>
                            <button onClick={fetchTimeseries} className="text-xs font-bold text-sw-primary hover:underline cursor-pointer">↩ Retry</button>
                        </div>
                    ) : timeseries.length === 0 ? (
                        <div className="h-56 flex flex-col items-center justify-center gap-3 text-sw-gray-400">
                            <p className="text-sm">No data returned for this period.</p>
                            <button onClick={fetchTimeseries} className="text-xs font-bold text-sw-primary hover:underline cursor-pointer">↩ Retry</button>
                        </div>
                    ) : (
                        <div style={{ width: '100%', height: 288 }}>
                            {isClient && (
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={timeseries} margin={{ top: 10, right: 16, left: -20, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                                        <XAxis dataKey="month" stroke="#9CA3AF" fontSize={11} tickLine={false} />
                                        <YAxis stroke="#F59E0B" fontSize={11} tickLine={false} tickFormatter={v => `${v}°`} />
                                        <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', fontSize: '11px' }} formatter={(v) => [`${parseFloat(String(v ?? 0)).toFixed(2)}°C`]} />
                                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                                        {/* Min–Max envelope */}
                                        <Area type="monotone" dataKey="lstMax" stroke="transparent" fill="#FDE68A" fillOpacity={0.6} name="Max °C" connectNulls />
                                        <Area type="monotone" dataKey="lstMin" stroke="transparent" fill="#FFFFFF" fillOpacity={1}   name="Min °C" connectNulls />
                                        {/* Mean trendline */}
                                        <Line type="monotone" dataKey="lstMean" stroke="#F59E0B" strokeWidth={2.5} dot={{ r: 3, fill: '#F59E0B', strokeWidth: 0 }} activeDot={{ r: 5 }} name="Mean °C" connectNulls />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Data source footer */}
            <p className="text-xs text-sw-gray-400 text-right">
                Sources: Sentinel-2 SR Harmonized (COPERNICUS/S2_SR_HARMONIZED) · Google Dynamic World V1 · Google Earth Engine
            </p>
        </div>
    );
}
