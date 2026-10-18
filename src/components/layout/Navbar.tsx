'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, Sun, Moon, Activity, User, LogIn, UserPlus, Settings } from 'lucide-react';
import { createClient } from '@/app/lib/supabase/client';
import { useEffect, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import Image from 'next/image';
import logoImg from '@/assets/logo.png';
import { saveUserSettings } from '@/app/lib/settings';

const MENU_ITEMS = [
    { name: 'Dashboard', href: '/dashboard' },
    { name: 'Environmental Analytics', href: '/environmental-analytics' },
    { name: 'Geospatial Map', href: '/geospatial-map' },
    { name: 'AyupTrack', href: '/ayuptrack/identify' },
];

export default function Navbar() {
    const pathname = usePathname();
    const [user, setUser] = useState<SupabaseUser | null>(null);
    const [userName, setUserName] = useState<string>('Guest');
    const [userEmail, setUserEmail] = useState<string>('');
    const [showProfileMenu, setShowProfileMenu] = useState(false);
    const [isDark, setIsDark] = useState(false);
    const [quota, setQuota] = useState<{ used: number; limit: number; remaining: number } | null>(null);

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
            const { data: { session } } = await supabase.auth.getSession();
            const authUser = session?.user;
            if (authUser) {
                setUser(authUser);
                const name = authUser.user_metadata?.full_name || 'SwampWatch User';
                setUserName(name);
                setUserEmail(authUser.email || '');
            } else {
                setUser(null);
                setQuota(null);
                setUserName('Guest');
                setUserEmail('');
            }
        };
        fetchUser();
    }, []);

    useEffect(() => {
        if (!user) return;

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
        const interval = setInterval(fetchQuota, 45000); // 45s throttle

        const handleSightingLogged = () => {
            void fetchQuota();
        };
        window.addEventListener('swampwatch_sighting_logged', handleSightingLogged);

        return () => {
            clearInterval(interval);
            window.removeEventListener('swampwatch_sighting_logged', handleSightingLogged);
        };
    }, [pathname, user]);

    const handleLogout = async () => {
        const supabase = createClient();
        await supabase.auth.signOut();
        setUser(null);
        setQuota(null);
        setUserName('Guest');
        setUserEmail('');
        window.location.href = '/dashboard';
    };

    return (
        <header className="w-full bg-white dark:bg-[#1a1e26] border-b border-sw-gray-200 dark:border-white/10 sticky top-0 z-50 shadow-sm transition-colors duration-300">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">

                {/* Brand / Logo */}
                <Link href="/dashboard" className="flex items-center gap-2 sm:gap-3 group shrink-0">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 flex-shrink-0 relative">
                        <Image
                            src={logoImg}
                            alt="SwampWatch Logo"
                            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                            priority
                        />
                    </div>
                    <div className="flex flex-col justify-center">
                        <span
                            className="font-extrabold text-brand-title text-sm sm:text-base tracking-tight leading-none transition-colors"
                            style={{ color: isDark ? '#ffffff' : undefined }}
                        >
                            SwampWatch
                        </span>
                        <span className="text-[8px] sm:text-[9px] font-bold text-sw-gray-500 dark:text-sw-gray-400 tracking-[0.14em] sm:tracking-[0.16em] uppercase leading-none mt-0.5 sm:mt-1">
                            CANDABA SWAMP
                        </span>
                    </div>
                </Link>

                {/* Center Navigation Links — Only text, uniform single line, no icons, no Settings */}
                <nav className="hidden md:flex items-center gap-1 lg:gap-2">
                    {MENU_ITEMS.map((item) => {
                        const isActive = pathname?.startsWith(item.href) || (pathname === '/dashboard' && item.href === '/dashboard');
                        return (
                            <Link
                                key={item.name}
                                href={item.href}
                                className={`whitespace-nowrap px-3.5 py-2 rounded-xl text-xs lg:text-sm font-semibold transition-all duration-200 ${isActive
                                        ? 'bg-sw-primary/10 text-sw-primary dark:bg-sw-primary/20 dark:text-red-300 font-bold border border-sw-primary/20'
                                        : 'text-sw-gray-600 dark:text-sw-gray-300 hover:bg-sw-gray-100 dark:hover:bg-white/5 hover:text-sw-gray-900 dark:hover:text-white'
                                    }`}
                            >
                                {item.name}
                            </Link>
                        );
                    })}
                </nav>

                {/* Right Side Items */}
                <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">

                    {/* Quota Panel — ONLY shown if user is logged in */}
                    {user && quota && (
                        <div className="hidden lg:flex items-center gap-2.5 px-3.5 py-1.5 bg-sw-gray-50 dark:bg-white/5 border border-sw-gray-200 dark:border-white/10 rounded-xl text-xs">
                            <Activity className="w-3.5 h-3.5 text-sw-primary animate-pulse" />
                            <div className="flex flex-col text-[10px] font-bold">
                                <span className="text-sw-gray-500 dark:text-sw-gray-400 uppercase tracking-wider">AI QUOTA</span>
                                <span className="text-sw-primary dark:text-red-300">{quota.used} / {quota.limit}</span>
                            </div>
                        </div>
                    )}

                    {/* Night Mode Switcher */}
                    <button
                        onClick={toggleTheme}
                        title="Toggle Night Mode"
                        className="p-1.5 sm:p-2 rounded-xl border border-sw-gray-200 dark:border-white/10 bg-sw-gray-50 dark:bg-white/5 hover:bg-sw-gray-100 dark:hover:bg-white/10 transition-colors text-sw-gray-700 dark:text-sw-gray-200 cursor-pointer shrink-0"
                    >
                        {isDark ? <Moon className="w-4 h-4 text-sw-primary" /> : <Sun className="w-4 h-4 text-sw-accent" />}
                    </button>

                    {/* Authentication Status & Actions */}
                    {user ? (
                        /* Authenticated Profile Dropdown */
                        <div className="relative">
                            <button
                                onClick={() => setShowProfileMenu(!showProfileMenu)}
                                className="flex items-center gap-2 p-1 sm:p-1.5 rounded-xl hover:bg-sw-gray-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                            >
                                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-sw-primary/20 flex items-center justify-center text-sw-primary font-extrabold text-xs sm:text-sm shrink-0">
                                    {userName.charAt(0).toUpperCase()}
                                </div>
                                <span className="hidden sm:block text-xs font-bold text-sw-gray-900 dark:text-white max-w-[120px] truncate">
                                    {userName}
                                </span>
                            </button>

                            {showProfileMenu && (
                                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#242a35] rounded-2xl shadow-xl border border-sw-gray-200 dark:border-white/10 overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                                    <div className="p-3 border-b border-sw-gray-100 dark:border-white/10">
                                        <p className="text-xs font-bold text-sw-gray-900 dark:text-white truncate">{userName}</p>
                                        <p className="text-[11px] text-sw-gray-500 dark:text-sw-gray-400 truncate">{userEmail}</p>
                                    </div>
                                    <div className="p-1.5 space-y-0.5">
                                        <Link
                                            href="/profile"
                                            onClick={() => setShowProfileMenu(false)}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-sw-gray-700 dark:text-sw-gray-200 hover:bg-sw-gray-50 dark:hover:bg-white/5 rounded-lg transition-colors"
                                        >
                                            <User className="w-4 h-4 text-sw-gray-500 dark:text-sw-gray-400" />
                                            Edit Profile
                                        </Link>
                                        <Link
                                            href="/settings"
                                            onClick={() => setShowProfileMenu(false)}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-sw-gray-700 dark:text-sw-gray-200 hover:bg-sw-gray-50 dark:hover:bg-white/5 rounded-lg transition-colors"
                                        >
                                            <Settings className="w-4 h-4 text-sw-gray-500 dark:text-sw-gray-400" />
                                            Settings
                                        </Link>
                                        <button
                                            onClick={handleLogout}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-sw-error hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors text-left cursor-pointer"
                                        >
                                            <LogOut className="w-4 h-4 text-sw-error" />
                                            Sign Out
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        /* Guest Action Buttons */
                        <div className="flex items-center gap-1.5 sm:gap-2">
                            <Link
                                href="/login"
                                className="flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 rounded-lg sm:rounded-xl text-xs font-bold text-sw-gray-700 dark:text-sw-gray-200 hover:bg-sw-gray-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
                            >
                                <LogIn className="w-3.5 h-3.5" />
                                <span>Sign In</span>
                            </Link>
                            <Link
                                href="/register"
                                className="flex items-center gap-1 px-2.5 sm:px-4 py-1.5 rounded-lg sm:rounded-xl text-xs font-bold text-white bg-sw-primary hover:bg-sw-primary/90 shadow-sm transition-all duration-200 whitespace-nowrap"
                            >
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>Sign Up</span>
                            </Link>
                        </div>
                    )}
                </div>

            </div>

            {/* Mobile Navigation Row — Text only, single line, smooth horizontal scroll with active pills */}
            <div className="md:hidden flex items-center justify-start gap-1.5 border-t border-sw-gray-100 dark:border-white/10 py-2 px-3 bg-sw-gray-50/80 dark:bg-[#1a1e26] overflow-x-auto no-scrollbar scroll-smooth">
                {MENU_ITEMS.map((item) => {
                    const isActive = pathname?.startsWith(item.href) || (pathname === '/dashboard' && item.href === '/dashboard');
                    return (
                        <Link
                            key={item.name}
                            href={item.href}
                            className={`whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${isActive
                                ? 'text-sw-primary dark:text-red-300 bg-sw-primary/10 dark:bg-sw-primary/20 border border-sw-primary/20'
                                : 'text-sw-gray-600 dark:text-sw-gray-300 hover:text-sw-gray-900 dark:hover:text-white'
                            }`}
                        >
                            {item.name}
                        </Link>
                    );
                })}
            </div>
        </header>
    );
}
