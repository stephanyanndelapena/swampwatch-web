'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, BarChart2, Map as MapIcon, Bird, Settings, LogOut, Sun, Moon, Activity, X } from 'lucide-react';
import { createClient } from '@/app/lib/supabase/client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import logoImg from '@/assets/logo.png';
import { saveUserSettings } from '@/app/lib/settings';

const MENU_ITEMS = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Environmental Analytics', href: '/environmental-analytics', icon: BarChart2 },
    { name: 'Geospatial Map', href: '/geospatial-map', icon: MapIcon },
    { name: 'AyupTrack', href: '/ayuptrack/identify', icon: Bird },
    { name: 'Settings', href: '/settings', icon: Settings },
];

interface SidebarProps {
    mobileOpen?: boolean;
    onCloseMobile?: () => void;
}

export default function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
    const pathname = usePathname();
    const [userName, setUserName] = useState<string>('Loading...');
    const [userEmail, setUserEmail] = useState<string>('');
    const [userRole, setUserRole] = useState<string | null>(null);
    const [showProfileMenu, setShowProfileMenu] = useState(false);
    const [isDark, setIsDark] = useState(false);

    useEffect(() => {
        const updateDarkState = () => {
            if (typeof window !== 'undefined') {
                const dark = document.documentElement.classList.contains('dark');
                setIsDark(dark);
            }
        };
        updateDarkState();

        if (typeof window !== 'undefined') {
            window.addEventListener('swampwatch_settings_changed', updateDarkState);
            window.addEventListener('storage', updateDarkState);
        }

        return () => {
            if (typeof window !== 'undefined') {
                window.removeEventListener('swampwatch_settings_changed', updateDarkState);
                window.removeEventListener('storage', updateDarkState);
            }
        };
    }, []);

    const toggleTheme = async () => {
        const newDark = !isDark;
        setIsDark(newDark);
        
        if (typeof window !== 'undefined') {
            if (newDark) {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }
        }

        try {
            await saveUserSettings({ theme: newDark ? 'dark' : 'light' });
        } catch (e) {
            console.error('Error saving theme preference', e);
        }
    };

    useEffect(() => {
        const fetchUser = async () => {
            const supabase = createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const name = user.user_metadata?.full_name || 'SwampWatch User';
                setUserName(name);
                setUserEmail(user.email || '');

                // Fetch role from profiles table
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('role')
                    .eq('id', user.id)
                    .single();
                if (profile) {
                    setUserRole(profile.role);
                }
            } else {
                setUserName('Guest');
            }
        };
        fetchUser();
    }, []);

    const [quota, setQuota] = useState<{ used: number; limit: number; remaining: number } | null>(null);

    useEffect(() => {
        const fetchQuota = async () => {
            try {
                const supabase = createClient();
                const { data: { session } } = await supabase.auth.getSession();
                const headers: Record<string, string> = { 'Cache-Control': 'no-cache' };
                if (session?.access_token) {
                    headers['Authorization'] = `Bearer ${session.access_token}`;
                }
                const res = await fetch('/api/ayuptrack/quota', { headers });
                const data = await res.json();
                if (data.success) {
                    setQuota({
                        used: data.used,
                        limit: data.limit,
                        remaining: data.remaining
                    });
                }
            } catch (e) {
                console.error('Error fetching quota', e);
            }
        };

        fetchQuota();
        const interval = setInterval(fetchQuota, 8000); // refresh every 8s

        const handleSightingLogged = () => {
            void fetchQuota();
        };
        window.addEventListener('swampwatch_sighting_logged', handleSightingLogged);

        return () => {
            clearInterval(interval);
            window.removeEventListener('swampwatch_sighting_logged', handleSightingLogged);
        };
    }, [pathname]);

    const handleLogout = async () => {
        const supabase = createClient();
        await supabase.auth.signOut();
        window.location.href = '/dashboard';
    };

    return (
        <>
            {/* Mobile Backdrop */}
            {mobileOpen && (
                <div
                    className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 lg:hidden transition-opacity duration-300"
                    onClick={onCloseMobile}
                />
            )}

            <aside
                className={`w-64 h-screen bg-white dark:bg-[#1a1e26] border-r border-sw-gray-200 dark:border-white/10 flex flex-col fixed left-0 top-0 z-50 transition-transform duration-300 ${
                    mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
                }`}
            >
                <div className="px-6 py-4 border-b border-sw-gray-100 dark:border-white/10 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 flex-shrink-0 relative">
                            <Image
                                src={logoImg}
                                alt="SwampWatch Logo"
                                className="w-full h-full object-contain"
                                priority
                            />
                        </div>
                        <div className="flex flex-col justify-center">
                            <h1
                                className="font-extrabold text-brand-title leading-none text-base tracking-tight transition-colors"
                                style={{ color: isDark ? '#ffffff' : undefined }}
                            >
                                SwampWatch
                            </h1>
                            <p className="text-[9px] font-bold text-sw-gray-500 dark:text-sw-gray-400 tracking-[0.16em] mt-1 uppercase leading-none">CANDABA SWAMP</p>
                        </div>
                    </div>
                    {/* Mobile Close Button */}
                    <button
                        onClick={onCloseMobile}
                        className="lg:hidden p-1.5 rounded-lg text-sw-gray-500 hover:text-sw-gray-900 dark:hover:text-white hover:bg-sw-gray-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        aria-label="Close Sidebar"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Navigation */}
                <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
                    {MENU_ITEMS.map((item) => {
                        const isActive = pathname?.startsWith(item.href) || (pathname === '/dashboard' && item.href === '/dashboard');
                        return (
                            <Link
                                key={item.name}
                                href={item.href}
                                onClick={() => onCloseMobile?.()}
                                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${isActive
                                    ? 'bg-sw-primary/10 text-sw-primary dark:bg-sw-primary/20 dark:text-red-300 border border-sw-primary/20 font-bold'
                                    : 'text-sw-gray-600 dark:text-sw-gray-300 hover:bg-sw-gray-50 dark:hover:bg-white/5 hover:text-sw-gray-900 dark:hover:text-white'
                                    }`}
                            >
                                <item.icon className={`w-5 h-5 ${isActive ? 'text-sw-primary dark:text-red-300' : 'text-sw-gray-400 dark:text-sw-gray-400'}`} />
                                {item.name}
                            </Link>
                        );
                    })}
                </nav>

            {/* Quota Panel */}
            {quota && (
                <div className="mx-4 my-2 p-3.5 bg-sw-gray-50/50 dark:bg-white/5 border border-sw-gray-150 dark:border-white/10 rounded-xl space-y-2">
                    <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-wider text-sw-gray-500 dark:text-sw-gray-400">
                        <span className="flex items-center gap-1.5">
                            <Activity className="w-3.5 h-3.5 text-sw-primary animate-pulse" />
                            AI API Quota
                        </span>
                        <span className="text-sw-gray-700 dark:text-sw-gray-200">{quota.used} / {quota.limit}</span>
                    </div>
                    <div className="w-full bg-sw-gray-200 dark:bg-white/10 h-1.5 rounded-full overflow-hidden">
                        <div 
                            className="bg-sw-primary h-full transition-all duration-500" 
                            style={{ width: `${Math.min(100, (quota.used / quota.limit) * 100)}%` }}
                        />
                    </div>
                    <div className="flex justify-between items-center text-[9px] font-bold text-sw-gray-400 dark:text-sw-gray-500">
                        <span>Daily Free Tier Limit</span>
                        <span className="text-sw-primary dark:text-red-400">{Math.max(0, quota.limit - quota.used)} left</span>
                    </div>
                </div>
            )}

            {/* Footer / User Profile */}
            <div className="p-4 border-t border-sw-gray-100 dark:border-white/10 space-y-3 relative">
                {/* Night Mode Switcher Button */}
                <button
                    onClick={toggleTheme}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-sw-gray-150 dark:border-white/10 bg-sw-gray-50/50 hover:bg-sw-gray-50 dark:bg-white/5 dark:hover:bg-white/10 transition-all duration-200 text-left text-xs font-bold text-sw-gray-700 dark:text-sw-gray-200 cursor-pointer"
                >
                    <div className="flex items-center gap-2.5">
                        {isDark ? <Moon className="w-4 h-4 text-sw-primary" /> : <Sun className="w-4 h-4 text-sw-accent" />}
                        <span>Night Mode</span>
                    </div>
                    <div className={`w-8 h-4.5 rounded-full p-0.5 transition-colors duration-200 ${isDark ? 'bg-sw-success' : 'bg-sw-gray-200'}`}>
                        <div className={`w-3.5 h-3.5 rounded-full bg-white transition-transform duration-200 transform ${isDark ? 'translate-x-3.5' : 'translate-x-0'}`} />
                    </div>
                </button>
                {showProfileMenu && (
                    <div className="absolute bottom-full left-4 mb-2 w-56 bg-white dark:bg-[#242a35] rounded-xl shadow-xl border border-sw-gray-100 dark:border-white/10 overflow-hidden z-50">
                        <div className="p-2 space-y-1">
                            <Link
                                href="/profile"
                                onClick={() => setShowProfileMenu(false)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-sw-gray-700 dark:text-sw-gray-200 hover:bg-sw-gray-50 dark:hover:bg-white/10 rounded-lg transition-colors text-left"
                            >
                                <Settings className="w-4 h-4" />
                                Edit Profile
                            </Link>
                            <button
                                onClick={handleLogout}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-sw-error hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors text-left cursor-pointer"
                            >
                                <LogOut className="w-4 h-4" />
                                Sign Out
                            </button>
                        </div>
                    </div>
                )}

                <button
                    onClick={() => setShowProfileMenu(!showProfileMenu)}
                    className="w-full flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-sw-gray-50 dark:hover:bg-white/5 transition-colors text-left cursor-pointer"
                >
                    <div className="w-9 h-9 rounded-full bg-sw-primary/20 flex items-center justify-center text-sw-primary font-bold shrink-0">
                        {userName.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0 justify-between">
                            <p className="text-sm font-semibold text-sw-gray-900 dark:text-white truncate flex-1 min-w-0">{userName}</p>
                            {userRole === 'admin' ? (
                                <span className="bg-sw-primary/10 text-sw-primary dark:bg-sw-primary/20 dark:text-red-300 text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                    Admin
                                </span>
                            ) : userRole === 'user' ? (
                                <span className="bg-sw-gray-100 dark:bg-white/10 text-sw-gray-600 dark:text-sw-gray-300 text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                    User
                                </span>
                            ) : null}
                        </div>
                        <p className="text-xs text-sw-gray-500 dark:text-sw-gray-400 truncate">{userEmail}</p>
                    </div>
                </button>
            </div>
        </aside>
        </>
    );
}
