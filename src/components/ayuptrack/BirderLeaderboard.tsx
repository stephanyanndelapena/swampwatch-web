/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { 
    Trophy, 
    Award, 
    Medal, 
    Crown, 
    Compass, 
    TreePine, 
    Bird, 
    Sparkles, 
    RefreshCw, 
    Calendar, 
    CheckCircle2,
    ArrowRight
} from 'lucide-react';
import SkeletonLoader from '@/components/ui/SkeletonLoader';

export interface LeaderboardBirder {
    rank: number;
    user_id: string;
    name: string;
    avatar_url: string | null;
    totalLogs: number;
    speciesCount: number;
    recentDate: string;
    recentSpecies: string[];
    badge: string;
    role: string;
}

interface BirderLeaderboardProps {
    compact?: boolean;
    maxEntries?: number;
    showHeader?: boolean;
    showAyupTrackLink?: boolean;
    showPodium?: boolean;
}

// Strip Unicode emojis from any legacy or cached badge strings
function cleanBadgeTitle(badge: string): string {
    if (!badge) return 'Avian Observer';
    return badge
        .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
        .trim() || 'Avian Observer';
}

function getBadgeIcon(badgeName: string) {
    const clean = cleanBadgeTitle(badgeName).toLowerCase();
    if (clean.includes('master')) return <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
    if (clean.includes('scout') || clean.includes('falcon')) return <Medal className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
    if (clean.includes('heron') || clean.includes('watcher')) return <Award className="w-3.5 h-3.5 text-amber-700 shrink-0" />;
    if (clean.includes('tracker') || clean.includes('wetland')) return <Compass className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
    if (clean.includes('naturalist') || clean.includes('marsh')) return <TreePine className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
    return <Bird className="w-3.5 h-3.5 text-sw-gray-500 shrink-0" />;
}

export default function BirderLeaderboard({
    compact = false,
    maxEntries,
    showHeader = true,
    showAyupTrackLink = false,
    showPodium = true,
}: BirderLeaderboardProps) {
    const [leaderboard, setLeaderboard] = useState<LeaderboardBirder[]>([]);
    const [totalSightings, setTotalSightings] = useState<number>(0);
    const [ebirdSightingsCount, setEbirdSightingsCount] = useState<number>(0);
    const [totalLoggers, setTotalLoggers] = useState<number>(0);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    const fetchLeaderboard = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [res, ebirdRes] = await Promise.allSettled([
                fetch('/api/ayuptrack/leaderboard'),
                fetch('/api/ebird/recent?dist=25&lat=15.104&lng=120.7&maxResults=100')
            ]);

            if (res.status === 'fulfilled') {
                const data = await res.value.json();
                if (data.success && Array.isArray(data.leaderboard)) {
                    setLeaderboard(data.leaderboard);
                    setTotalSightings(data.totalCommunitySightings || 0);
                    setTotalLoggers(data.totalLoggers || 0);
                } else {
                    setError(data.error || 'Failed to load leaderboard data.');
                }
            } else {
                setError('Failed to load leaderboard data.');
            }

            if (ebirdRes.status === 'fulfilled' && ebirdRes.value.ok) {
                const eData = await ebirdRes.value.json();
                if (Array.isArray(eData)) {
                    setEbirdSightingsCount(eData.length);
                }
            }
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Error fetching leaderboard.';
            setError(msg);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let isMounted = true;
        const load = async () => {
            if (isMounted) {
                await fetchLeaderboard();
            }
        };
        void load();

        const handleLogEvent = () => {
            if (isMounted) {
                void fetchLeaderboard();
            }
        };
        window.addEventListener('swampwatch_sighting_logged', handleLogEvent);

        return () => { 
            isMounted = false;
            window.removeEventListener('swampwatch_sighting_logged', handleLogEvent);
        };
    }, [fetchLeaderboard]);

    const displayedList = maxEntries ? leaderboard.slice(0, maxEntries) : leaderboard;
    const topThree = leaderboard.slice(0, 3);

    // Rank metadata with clean icons and refined palette
    const getRankMeta = (rank: number) => {
        switch (rank) {
            case 1:
                return {
                    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300 ring-1 ring-amber-400/40 font-black',
                    icon: <Crown className="w-3.5 h-3.5 text-amber-600" />,
                    title: 'Rank 1 • Champion',
                };
            case 2:
                return {
                    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300 ring-1 ring-slate-400/40 font-black',
                    icon: <Medal className="w-3.5 h-3.5 text-slate-600" />,
                    title: 'Rank 2',
                };
            case 3:
                return {
                    badgeClass: 'bg-amber-50/90 text-amber-900 border-amber-300/80 ring-1 ring-amber-500/30 font-black',
                    icon: <Award className="w-3.5 h-3.5 text-amber-800" />,
                    title: 'Rank 3',
                };
            default:
                return {
                    badgeClass: 'bg-sw-gray-100 text-sw-gray-700 border-sw-gray-200 font-bold',
                    icon: <span className="text-[11px] font-bold text-sw-gray-500">#{rank}</span>,
                    title: `#${rank}`,
                };
        }
    };

    // Compact Sidebar Widget Layout
    if (compact) {
        return (
            <div className="bg-gradient-to-r from-sw-primary to-sw-primary-dark rounded-3xl shadow-xl p-5 sm:p-6 text-white relative overflow-hidden space-y-4 border border-red-950/40">
                {/* Decorative background watermark */}
                <div className="absolute right-0 top-0 opacity-10 pointer-events-none translate-x-8 -translate-y-8">
                    <svg width="200" height="200" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z" />
                    </svg>
                </div>

                {showHeader && (
                    <div className="flex items-center justify-between pb-3 border-b border-white/15 relative z-10">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-lg bg-white/20 text-white border border-white/20">
                                <Trophy className="w-4 h-4 text-amber-300" />
                            </div>
                            <div>
                                <h4 className="text-sm font-bold text-white leading-tight">Top Avian Observers</h4>
                                <span className="text-[10px] font-medium text-white/70">
                                    {totalSightings + ebirdSightingsCount} Bird Logs • {totalLoggers} Birders
                                </span>
                            </div>
                        </div>
                        {showAyupTrackLink && (
                            <Link
                                href="/ayuptrack/identify"
                                className="text-[11px] font-bold text-white bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-xl transition-colors flex items-center gap-1 border border-white/20"
                            >
                                <span>Hub</span>
                                <ArrowRight className="w-3 h-3" />
                            </Link>
                        )}
                    </div>
                )}

                {loading ? (
                    <div className="space-y-2.5 relative z-10">
                        {[1, 2, 3].map(i => (
                            <div key={i} className="flex items-center gap-3 p-3 bg-white rounded-2xl">
                                <SkeletonLoader className="w-7 h-7 rounded-full" />
                                <div className="flex-1 space-y-1">
                                    <SkeletonLoader className="h-3 w-28" />
                                    <SkeletonLoader className="h-2.5 w-16" />
                                </div>
                                <SkeletonLoader className="h-5 w-12 rounded-full" />
                            </div>
                        ))}
                    </div>
                ) : error ? (
                    <div className="p-4 text-center text-xs text-white/80 relative z-10">
                        <p>{error}</p>
                        <button onClick={fetchLeaderboard} className="text-amber-300 font-bold hover:underline mt-1 cursor-pointer">
                            Retry
                        </button>
                    </div>
                ) : displayedList.length === 0 ? (
                    <div className="p-4 text-center text-xs text-white/70 relative z-10">
                        No bird sightings logged yet.
                    </div>
                ) : (
                    <ul className="space-y-2 relative z-10">
                        {displayedList.map(entry => {
                            const meta = getRankMeta(entry.rank);
                            const cleanBadge = cleanBadgeTitle(entry.badge);
                            return (
                                <li key={entry.user_id} className="p-3 bg-white rounded-2xl flex items-center justify-between gap-3 text-sw-gray-800 shadow-sm border border-white/30 hover:border-amber-300 transition-colors">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] border shrink-0 ${meta.badgeClass}`}>
                                            {entry.rank <= 3 ? meta.icon : entry.rank}
                                        </div>
                                        {entry.avatar_url ? (
                                            <img
                                                src={entry.avatar_url}
                                                alt={entry.name}
                                                className="w-7 h-7 rounded-full object-cover border border-sw-gray-200 shrink-0"
                                            />
                                        ) : (
                                            <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-800 font-bold text-xs flex items-center justify-center border border-amber-200 shrink-0">
                                                {entry.name.charAt(0).toUpperCase()}
                                            </div>
                                        )}
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-sw-gray-900 truncate flex items-center gap-1.5">
                                                <span>{entry.name}</span>
                                                {entry.role === 'admin' && (
                                                    <span className="text-[9px] bg-red-50 text-red-600 px-1 py-0.2 rounded font-bold uppercase border border-red-200/60">
                                                        Admin
                                                    </span>
                                                )}
                                            </p>
                                            <p className="text-[10px] text-sw-gray-400 truncate flex items-center gap-1">
                                                {getBadgeIcon(entry.badge)}
                                                <span>{cleanBadge}</span>
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-50 text-amber-800 border border-amber-200/70">
                                            <Bird className="w-3 h-3 text-amber-600" />
                                            {entry.totalLogs}
                                        </span>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        );
    }

    // Full Community Dashboard View
    return (
        <div className="bg-gradient-to-r from-sw-primary to-sw-primary-dark rounded-3xl shadow-xl p-6 sm:p-8 text-white relative overflow-hidden animate-fade-in space-y-7 border border-red-950/40">
            {/* Decorative background watermark identical to Gemini Insight */}
            <div className="absolute right-0 top-0 opacity-10 pointer-events-none translate-x-12 -translate-y-12">
                <svg width="280" height="280" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z" />
                </svg>
            </div>

            {/* Header */}
            {showHeader && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/15 relative z-10">
                    <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-white text-xs font-bold uppercase tracking-wider backdrop-blur-md border border-white/20">
                            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                            <span>Candaba Wetland Naturalists</span>
                        </div>
                        <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center gap-2.5 pt-1">
                            <Trophy className="w-7 h-7 text-amber-300 shrink-0" />
                            <span>Birder Leaderboard</span>
                        </h2>
                        <p className="text-xs sm:text-sm text-white/90 font-medium">
                            Recognizing community observers actively documenting Candaba Swamp avian biodiversity.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 self-stretch sm:self-auto justify-between sm:justify-start">
                        <div className="flex items-center gap-3 sm:gap-4 bg-white/10 backdrop-blur-md px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-2xl border border-white/20 text-center">
                            <div>
                                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-white/70">Total Bird Logs</span>
                                <span className="text-base font-black text-white">{totalSightings + ebirdSightingsCount}</span>
                                <span className="block text-[9px] text-white/70 font-semibold">{totalSightings} SW • {ebirdSightingsCount} eBird</span>
                            </div>
                            <div className="w-px h-8 bg-white/20" />
                            <div>
                                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-white/70">Active Birders</span>
                                <span className="text-base font-black text-white">{totalLoggers}</span>
                                <span className="block text-[9px] text-white/70 font-semibold">Community Naturalists</span>
                            </div>
                        </div>

                        {showAyupTrackLink && (
                            <Link
                                href="/ayuptrack/identify"
                                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl border border-white/20 bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm backdrop-blur-md"
                                title="Open Full AyupTrack Birder Hub"
                            >
                                <span>AyupTrack Hub</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                        )}

                        <button
                            onClick={fetchLeaderboard}
                            disabled={loading}
                            title="Refresh Leaderboard"
                            className="p-2.5 rounded-2xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
                        >
                            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                        </button>
                    </div>
                </div>
            )}

            {/* Content States */}
            {loading ? (
                <div className="space-y-6">
                    {showPodium && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <SkeletonLoader className="h-44 rounded-2xl" />
                            <SkeletonLoader className="h-48 rounded-2xl" />
                            <SkeletonLoader className="h-44 rounded-2xl" />
                        </div>
                    )}
                    <SkeletonLoader className="h-64 rounded-2xl" />
                </div>
            ) : error ? (
                <div className="py-12 text-center space-y-3">
                    <p className="text-sm font-semibold text-red-500">{error}</p>
                    <button
                        onClick={fetchLeaderboard}
                        className="px-4 py-2 bg-sw-primary text-white text-xs font-bold rounded-lg shadow-sm cursor-pointer"
                    >
                        Retry Loading
                    </button>
                </div>
            ) : leaderboard.length === 0 ? (
                <div className="py-12 text-center text-sw-gray-400 space-y-2">
                    <Bird className="w-10 h-10 mx-auto text-sw-gray-300" />
                    <p className="font-bold text-sm text-sw-gray-600">No bird sightings logged yet</p>
                    <p className="text-xs">Be the first to scan and document a bird in Candaba Swamp!</p>
                </div>
            ) : (
                <>
                    {/* Top 3 Podium (Clean, Solid Cards - No Gradients) */}
                    {showPodium && topThree.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end pt-3 relative z-10">
                            {/* 2nd Place - Silver Scout */}
                            {topThree[1] && (
                                <div className="order-2 md:order-1 bg-white border-2 border-slate-200 rounded-3xl p-5 shadow-lg relative flex flex-col items-center text-center hover:border-slate-300 transition-all">
                                    <div className="absolute -top-3.5 bg-slate-100 text-slate-800 px-3.5 py-0.5 rounded-full text-[11px] font-black border border-slate-300 shadow-2xs flex items-center gap-1.5 ring-2 ring-white">
                                        <Medal className="w-3.5 h-3.5 text-slate-600" />
                                        <span>Rank 2</span>
                                    </div>
                                    
                                    <div className="relative mt-2 mb-3">
                                        {topThree[1].avatar_url ? (
                                             <img
                                                src={topThree[1].avatar_url}
                                                alt={topThree[1].name}
                                                className="w-16 h-16 rounded-full object-cover border-3 border-slate-300 shadow-sm"
                                            />
                                        ) : (
                                            <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-700 font-black text-xl flex items-center justify-center border-3 border-slate-300 shadow-sm">
                                                {topThree[1].name.charAt(0).toUpperCase()}
                                            </div>
                                        )}
                                        <div className="absolute -bottom-1 -right-1 bg-slate-700 text-white p-1 rounded-full shadow-sm ring-2 ring-white flex items-center justify-center">
                                            <Medal className="w-3 h-3 text-slate-200" />
                                        </div>
                                    </div>

                                    <h4 className="font-extrabold text-sw-gray-900 text-sm max-w-full truncate">
                                        {topThree[1].name}
                                    </h4>
                                    
                                    <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
                                        {getBadgeIcon(topThree[1].badge)}
                                        <span>{cleanBadgeTitle(topThree[1].badge)}</span>
                                    </div>

                                    <div className="mt-4 pt-3 border-t border-slate-150 w-full grid grid-cols-2 gap-2 text-center">
                                        <div>
                                            <span className="block text-[10px] text-sw-gray-400 font-bold uppercase tracking-wider">Sightings</span>
                                            <span className="text-base font-black text-sw-gray-900 flex items-center justify-center gap-1 mt-0.5">
                                                <Bird className="w-3.5 h-3.5 text-slate-500" />
                                                {topThree[1].totalLogs}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="block text-[10px] text-sw-gray-400 font-bold uppercase tracking-wider">Species</span>
                                            <span className="text-base font-black text-sw-gray-900 flex items-center justify-center gap-1 mt-0.5">
                                                <CheckCircle2 className="w-3.5 h-3.5 text-slate-500" />
                                                {topThree[1].speciesCount}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* 1st Place - Gold Champion */}
                            {topThree[0] && (
                                <div className="order-1 md:order-2 bg-white border-2 border-amber-300 rounded-3xl p-6 shadow-xl relative flex flex-col items-center text-center md:-translate-y-2 hover:border-amber-400 transition-all">
                                    <div className="absolute -top-4 bg-amber-600 text-white px-4 py-1 rounded-full text-xs font-black shadow-sm flex items-center gap-1.5 ring-2 ring-white">
                                        <Crown className="w-3.5 h-3.5 fill-amber-200 text-amber-200" />
                                        <span>Rank 1 • Top Birder</span>
                                    </div>

                                    <div className="relative mt-2 mb-3">
                                        {topThree[0].avatar_url ? (
                                            <img
                                                src={topThree[0].avatar_url}
                                                alt={topThree[0].name}
                                                className="w-20 h-20 rounded-full object-cover border-4 border-amber-400 shadow-md ring-2 ring-amber-200"
                                            />
                                        ) : (
                                            <div className="w-20 h-20 rounded-full bg-amber-100 text-amber-900 font-black text-2xl flex items-center justify-center border-4 border-amber-400 shadow-md ring-2 ring-amber-200">
                                                {topThree[0].name.charAt(0).toUpperCase()}
                                            </div>
                                        )}
                                        <div className="absolute -bottom-1 -right-1 bg-amber-600 text-white p-1.5 rounded-full shadow-sm ring-2 ring-white flex items-center justify-center">
                                            <Crown className="w-3.5 h-3.5 fill-white text-white" />
                                        </div>
                                    </div>

                                    <h4 className="font-black text-sw-gray-900 text-base max-w-full truncate">
                                        {topThree[0].name}
                                    </h4>

                                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-black text-amber-900 bg-amber-100 px-3 py-0.5 rounded-full border border-amber-300/80">
                                        <Crown className="w-3.5 h-3.5 text-amber-700" />
                                        <span>{cleanBadgeTitle(topThree[0].badge)}</span>
                                    </div>

                                    <div className="mt-4 pt-3 border-t border-amber-200/70 w-full grid grid-cols-2 gap-2 text-center bg-amber-50 p-2.5 rounded-2xl border border-amber-200/60">
                                        <div>
                                            <span className="block text-[10px] text-amber-800 font-bold uppercase tracking-wider">Sightings</span>
                                            <span className="text-xl font-black text-amber-950 flex items-center justify-center gap-1 mt-0.5">
                                                <Bird className="w-4 h-4 text-amber-600" />
                                                {topThree[0].totalLogs}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="block text-[10px] text-amber-800 font-bold uppercase tracking-wider">Species</span>
                                            <span className="text-xl font-black text-amber-950 flex items-center justify-center gap-1 mt-0.5">
                                                <CheckCircle2 className="w-4 h-4 text-amber-600" />
                                                {topThree[0].speciesCount}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* 3rd Place - Bronze Watcher */}
                            {topThree[2] && (
                                <div className="order-3 bg-white border-2 border-amber-200/90 rounded-3xl p-5 shadow-lg relative flex flex-col items-center text-center hover:border-amber-300 transition-all">
                                    <div className="absolute -top-3.5 bg-amber-50 text-amber-900 px-3.5 py-0.5 rounded-full text-[11px] font-black border border-amber-200 shadow-2xs flex items-center gap-1.5 ring-2 ring-white">
                                        <Award className="w-3.5 h-3.5 text-amber-700" />
                                        <span>Rank 3</span>
                                    </div>

                                    <div className="relative mt-2 mb-3">
                                        {topThree[2].avatar_url ? (
                                            <img
                                                src={topThree[2].avatar_url}
                                                alt={topThree[2].name}
                                                className="w-16 h-16 rounded-full object-cover border-3 border-amber-300/80 shadow-sm"
                                            />
                                        ) : (
                                            <div className="w-16 h-16 rounded-full bg-amber-100/70 text-amber-900 font-black text-xl flex items-center justify-center border-3 border-amber-300/80 shadow-sm">
                                                {topThree[2].name.charAt(0).toUpperCase()}
                                            </div>
                                        )}
                                        <div className="absolute -bottom-1 -right-1 bg-amber-800 text-white p-1 rounded-full shadow-sm ring-2 ring-white flex items-center justify-center">
                                            <Award className="w-3 h-3 text-amber-200" />
                                        </div>
                                    </div>

                                    <h4 className="font-extrabold text-sw-gray-900 text-sm max-w-full truncate">
                                        {topThree[2].name}
                                    </h4>

                                    <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-200">
                                        {getBadgeIcon(topThree[2].badge)}
                                        <span>{cleanBadgeTitle(topThree[2].badge)}</span>
                                    </div>

                                    <div className="mt-4 pt-3 border-t border-amber-150 w-full grid grid-cols-2 gap-2 text-center">
                                        <div>
                                            <span className="block text-[10px] text-sw-gray-400 font-bold uppercase tracking-wider">Sightings</span>
                                            <span className="text-base font-black text-sw-gray-900 flex items-center justify-center gap-1 mt-0.5">
                                                <Bird className="w-3.5 h-3.5 text-amber-700" />
                                                {topThree[2].totalLogs}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="block text-[10px] text-sw-gray-400 font-bold uppercase tracking-wider">Species</span>
                                            <span className="text-base font-black text-sw-gray-900 flex items-center justify-center gap-1 mt-0.5">
                                                <CheckCircle2 className="w-3.5 h-3.5 text-amber-700" />
                                                {topThree[2].speciesCount}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Rankings Table */}
                    <div className="overflow-x-auto rounded-3xl border border-white/20 bg-white shadow-xl relative z-10 text-sw-gray-800">
                        <table className="w-full text-left text-xs min-w-[640px]">
                            <thead className="bg-sw-gray-100/95 border-b border-sw-gray-200 text-[11px] font-extrabold uppercase tracking-wider text-sw-gray-600">
                                <tr>
                                    <th className="py-3.5 px-4 w-16 text-center">Rank</th>
                                    <th className="py-3.5 px-4">Birder Name</th>
                                    <th className="py-3.5 px-4">Recognition Tier</th>
                                    <th className="py-3.5 px-4 text-center">Total Sightings</th>
                                    <th className="py-3.5 px-4 text-center">Species Diversity</th>
                                    <th className="py-3.5 px-4">Latest Observation</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-sw-gray-150 font-medium text-sw-gray-700">
                                {displayedList.map(entry => {
                                    const meta = getRankMeta(entry.rank);
                                    const cleanBadge = cleanBadgeTitle(entry.badge);
                                    return (
                                        <tr key={entry.user_id} className="hover:bg-sw-gray-50/80 transition-colors">
                                            <td className="py-3.5 px-4 text-center">
                                                <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs border ${meta.badgeClass}`}>
                                                    {entry.rank <= 3 ? meta.icon : `#${entry.rank}`}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4">
                                                <div className="flex items-center gap-3">
                                                    {entry.avatar_url ? (
                                                        <img
                                                            src={entry.avatar_url}
                                                            alt={entry.name}
                                                            className="w-8 h-8 rounded-full object-cover border border-sw-gray-200 shrink-0"
                                                        />
                                                    ) : (
                                                        <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 font-black text-xs flex items-center justify-center border border-amber-200 shrink-0">
                                                            {entry.name.charAt(0).toUpperCase()}
                                                        </div>
                                                    )}
                                                    <div>
                                                        <div className="font-bold text-sw-gray-900 flex items-center gap-1.5">
                                                            <span>{entry.name}</span>
                                                            {entry.role === 'admin' && (
                                                                <span className="text-[9px] bg-red-50 text-red-700 font-black px-1.5 py-0.2 rounded uppercase border border-red-200">
                                                                    Admin
                                                                </span>
                                                            )}
                                                        </div>
                                                        {entry.recentSpecies.length > 0 && (
                                                            <div className="text-[10px] text-sw-gray-400 mt-0.5 truncate max-w-[200px]">
                                                                Recent: {entry.recentSpecies.join(', ')}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4">
                                                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sw-gray-100 text-sw-gray-700 border border-sw-gray-200">
                                                    {getBadgeIcon(entry.badge)}
                                                    <span>{cleanBadge}</span>
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 text-center font-black text-sm text-sw-gray-900">
                                                <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-200/80 px-2.5 py-1 rounded-full">
                                                    <Bird className="w-3.5 h-3.5 text-amber-600" />
                                                    {entry.totalLogs}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 text-center font-bold text-sw-gray-900">
                                                <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-2.5 py-1 rounded-full">
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                                    {entry.speciesCount} species
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 text-sw-gray-400 text-[11px]">
                                                <div className="flex items-center gap-1.5">
                                                    <Calendar className="w-3.5 h-3.5 text-sw-gray-400" />
                                                    {new Date(entry.recentDate).toLocaleDateString(undefined, {
                                                        year: 'numeric',
                                                        month: 'short',
                                                        day: 'numeric'
                                                    })}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}
