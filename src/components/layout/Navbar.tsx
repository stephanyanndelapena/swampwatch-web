'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, BarChart2, Map as MapIcon, Bird, Settings, LogOut, Sun, Moon, Activity, User, LogIn, UserPlus } from 'lucide-react';
import { createClient } from '@/app/lib/supabase/client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import logoImg from '@/assets/logo.png';
import { saveUserSettings } from '@/app/lib/settings';

const BASE_MENU_ITEMS = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Environmental Analytics', href: '/environmental-analytics', icon: BarChart2 },
    { name: 'Geospatial Map', href: '/geospatial-map', icon: MapIcon },
    { name: 'AyupTrack', href: '/ayuptrack/identify', icon: Bird },
];

export default function Navbar() {
    const pathname = usePathname();
    const [user, setUser] = useState<any>(null);
    const [userName, setUserName] = useState<string>('Guest');
    const [userEmail, setUserEmail] = useState<string>('');
    const [userRole, setUserRole] = useState<string | null>(null);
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
            const { data: { user: authUser } } = await supabase.auth.getUser();
            if (authUser) {
                setUser(authUser);
                const name = authUser.user_metadata?.full_name || 'SwampWatch User';
                setUserName(name);
                setUserEmail(authUser.email || '');

                const { data: profile } = await supabase
                    .from('profiles')
                    .select('role')
                    .eq('id', authUser.id)
                    .single();
                if (profile) {
                    setUserRole(profile.role);
                }
            } else {
                setUser(null);
                setUserName('Guest');
            }
        };
        fetchUser();
    }, []);

    useEffect(() => {
        if (!user) {
            setQuota(null);
            return;
        }

        const fetchQuota = async () => {
            try {
                const res = await fetch('/api/ayuptrack/quota');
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
        const interval = setInterval(fetchQuota, 8000);
        return () => clearInterval(interval);
    }, [pathname, user]);

    const handleLogout = async () => {
        const supabase = createClient();
        await supabase.auth.signOut();
        window.location.href = '/login';
    };

    const menuItems = user
        ? [...BASE_MENU_ITEMS, { name: 'Settings', href: '/settings', icon: Settings }]
        : BASE_MENU_ITEMS;

    return (
        <header className="w-full bg-white dark:bg-sw-gray-900 border-b border-sw-gray-200 dark:border-sw-gray-800 sticky top-0 z-50 shadow-sm transition-colors duration-300">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
                
                {/* Brand / Logo */}
                <Link href="/dashboard" className="flex items-center gap-3 group shrink-0">
                    <div className="w-10 h-10 flex-shrink-0 relative">
                        <Image
                            src={logoImg}
                            alt="SwampWatch Logo"
                            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                            priority
                        />
                    </div>
                    <div className="flex flex-col justify-center">
                        <span className="font-extrabold text-[#7B0000] dark:text-white text-base tracking-tight leading-none">
                            SwampWatch
                        </span>
                        <span className="text-[9px] font-bold text-sw-gray-500 dark:text-sw-gray-400 tracking-[0.16em] uppercase leading-none mt-1">
                            CANDABA SWAMP
                        </span>
                    </div>
                </Link>

                {/* Center Navigation Links */}
                <nav className="hidden md:flex items-center gap-1 lg:gap-2">
                    {menuItems.map((item) => {
                        const isActive = pathname?.startsWith(item.href) || (pathname === '/dashboard' && item.href === '/dashboard');
                        return (
                            <Link
                                key={item.name}
                                href={item.href}
                                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs lg:text-sm font-semibold transition-all duration-200 ${
                                    isActive
                                        ? 'bg-sw-primary/10 text-sw-primary dark:bg-sw-primary/20 dark:text-red-400'
                                        : 'text-sw-gray-600 dark:text-sw-gray-300 hover:bg-sw-gray-100 dark:hover:bg-sw-gray-800 hover:text-sw-gray-900 dark:hover:text-white'
                                }`}
                            >
                                <item.icon className={`w-4 h-4 ${isActive ? 'text-sw-primary dark:text-red-400' : 'text-sw-gray-400'}`} />
                                <span>{item.name}</span>
                            </Link>
                        );
                    })}
                </nav>

                {/* Right Side Items */}
                <div className="flex items-center gap-3 shrink-0">
                    
                    {/* Quota Panel — ONLY shown if user is logged in */}
                    {user && quota && (
                        <div className="hidden lg:flex items-center gap-2.5 px-3 py-1.5 bg-sw-gray-50 dark:bg-sw-gray-800 border border-sw-gray-200 dark:border-sw-gray-700 rounded-xl text-xs">
                            <Activity className="w-3.5 h-3.5 text-sw-primary animate-pulse" />
                            <div className="flex flex-col text-[10px] font-bold">
                                <span className="text-sw-gray-500 uppercase tracking-wider">AI Quota</span>
                                <span className="text-sw-primary">{Math.max(0, quota.limit - quota.used)} left</span>
                            </div>
                        </div>
                    )}

                    {/* Night Mode Switcher */}
                    <button
                        onClick={toggleTheme}
                        title="Toggle Night Mode"
                        className="p-2 rounded-xl border border-sw-gray-200 dark:border-sw-gray-700 bg-sw-gray-50 dark:bg-sw-gray-800 hover:bg-sw-gray-100 dark:hover:bg-sw-gray-700 transition-colors text-sw-gray-700 dark:text-sw-gray-200 cursor-pointer"
                    >
                        {isDark ? <Moon className="w-4 h-4 text-sw-primary" /> : <Sun className="w-4 h-4 text-sw-accent" />}
                    </button>

                    {/* Authentication Status & Actions */}
                    {user ? (
                        /* Authenticated Profile Dropdown */
                        <div className="relative">
                            <button
                                onClick={() => setShowProfileMenu(!showProfileMenu)}
                                className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-sw-gray-100 dark:hover:bg-sw-gray-800 transition-colors cursor-pointer"
                            >
                                <div className="w-8 h-8 rounded-full bg-sw-primary/20 flex items-center justify-center text-sw-primary font-extrabold text-sm shrink-0">
                                    {userName.charAt(0).toUpperCase()}
                                </div>
                                <span className="hidden sm:block text-xs font-bold text-sw-gray-900 dark:text-white max-w-[100px] truncate">
                                    {userName}
                                </span>
                            </button>

                            {showProfileMenu && (
                                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-sw-gray-800 rounded-xl shadow-xl border border-sw-gray-200 dark:border-sw-gray-700 overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                                    <div className="p-3 border-b border-sw-gray-100 dark:border-sw-gray-700">
                                        <p className="text-xs font-bold text-sw-gray-900 dark:text-white truncate">{userName}</p>
                                        <p className="text-[11px] text-sw-gray-500 dark:text-sw-gray-400 truncate">{userEmail}</p>
                                    </div>
                                    <div className="p-1.5">
                                        <Link
                                            href="/profile"
                                            onClick={() => setShowProfileMenu(false)}
                                            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-sw-gray-700 dark:text-sw-gray-200 hover:bg-sw-gray-50 dark:hover:bg-sw-gray-700 rounded-lg transition-colors"
                                        >
                                            <User className="w-3.5 h-3.5" />
                                            Edit Profile
                                        </Link>
                                        <Link
                                            href="/settings"
                                            onClick={() => setShowProfileMenu(false)}
                                            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-sw-gray-700 dark:text-sw-gray-200 hover:bg-sw-gray-50 dark:hover:bg-sw-gray-700 rounded-lg transition-colors"
                                        >
                                            <Settings className="w-3.5 h-3.5" />
                                            Settings
                                        </Link>
                                        <button
                                            onClick={handleLogout}
                                            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-sw-error hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors text-left"
                                        >
                                            <LogOut className="w-3.5 h-3.5" />
                                            Sign Out
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        /* Guest Action Buttons */
                        <div className="flex items-center gap-2">
                            <Link
                                href="/login"
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-sw-gray-700 dark:text-sw-gray-200 hover:bg-sw-gray-100 dark:hover:bg-sw-gray-800 transition-colors"
                            >
                                <LogIn className="w-3.5 h-3.5" />
                                <span>Sign In</span>
                            </Link>
                            <Link
                                href="/register"
                                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold text-white bg-sw-primary hover:bg-sw-primary/90 shadow-sm transition-all duration-200"
                            >
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>Sign Up</span>
                            </Link>
                        </div>
                    )}
                </div>

            </div>

            {/* Mobile Navigation Row */}
            <div className="md:hidden flex items-center justify-around border-t border-sw-gray-100 dark:border-sw-gray-800 py-2 px-2 bg-sw-gray-50/50 dark:bg-sw-gray-900">
                {menuItems.map((item) => {
                    const isActive = pathname?.startsWith(item.href) || (pathname === '/dashboard' && item.href === '/dashboard');
                    return (
                        <Link
                            key={item.name}
                            href={item.href}
                            className={`flex flex-col items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold ${
                                isActive ? 'text-sw-primary dark:text-red-400' : 'text-sw-gray-500 dark:text-sw-gray-400'
                            }`}
                        >
                            <item.icon className="w-4 h-4" />
                            <span>{item.name}</span>
                        </Link>
                    );
                })}
            </div>
        </header>
    );
}
