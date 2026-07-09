'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, BarChart2, Map as MapIcon, Bird, Settings, LogOut } from 'lucide-react';
import { createClient } from '@/app/lib/supabase/client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import logoImg from '@/assets/logo.png';

const MENU_ITEMS = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Environmental Analytics', href: '/environmental-analytics', icon: BarChart2 },
    { name: 'Geospatial Map', href: '/geospatial-map', icon: MapIcon },
    { name: 'AyupTrack', href: '/ayuptrack/identify', icon: Bird },
    { name: 'Settings', href: '/settings', icon: Settings },
];

export default function Sidebar() {
    const pathname = usePathname();
    const [userName, setUserName] = useState<string>('Loading...');
    const [userEmail, setUserEmail] = useState<string>('');
    const [userRole, setUserRole] = useState<string | null>(null);
    const [showProfileMenu, setShowProfileMenu] = useState(false);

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



    const handleLogout = async () => {
        const supabase = createClient();
        await supabase.auth.signOut();
        window.location.href = '/login';
    };

    return (
        <aside className="w-64 h-screen bg-white border-r border-sw-gray-200 flex flex-col fixed left-0 top-0">
            <div className="p-6 border-b border-sw-gray-100 flex items-center gap-4">
                <div className="w-14 h-16 flex-shrink-0">
                    <Image
                        src={logoImg}
                        alt="SwampWatch Logo"
                        className="w-full h-full object-contain"
                        priority
                    />
                </div>
                <div className="flex flex-col justify-center">
                    <h1 className="font-extrabold text-[#7B0000] leading-none text-1xl tracking-tight">SwampWatch</h1>
                    <p className="text-[10px] font-bold text-sw-gray-500 tracking-[0.16em] mt-1.5 uppercase leading-none">CANDABA SWAMP</p>
                </div>
            </div>

            {/* Navigation */}
            <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
                {MENU_ITEMS.map((item) => {
                    const isActive = pathname?.startsWith(item.href) || (pathname === '/dashboard' && item.href === '/dashboard');
                    return (
                        <Link
                            key={item.name}
                            href={item.href}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${isActive
                                ? 'bg-sw-primary/10 text-sw-primary'
                                : 'text-sw-gray-600 hover:bg-sw-gray-50 hover:text-sw-gray-900'
                                }`}
                        >
                            <item.icon className={`w-5 h-5 ${isActive ? 'text-sw-primary' : 'text-sw-gray-400'}`} />
                            {item.name}
                        </Link>
                    );
                })}
            </nav>

            {/* Footer / User Profile */}
            <div className="p-4 border-t border-sw-gray-100 relative">
                {showProfileMenu && (
                    <div className="absolute bottom-full left-4 mb-2 w-56 bg-white rounded-xl shadow-lg border border-sw-gray-100 overflow-hidden z-50">
                        <div className="p-2">
                            <Link
                                href="/profile"
                                onClick={() => setShowProfileMenu(false)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-sw-gray-700 hover:bg-sw-gray-50 rounded-lg transition-colors text-left"
                            >
                                <Settings className="w-4 h-4" />
                                Edit Profile
                            </Link>
                            <button
                                onClick={handleLogout}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-sw-error hover:bg-red-50 rounded-lg transition-colors text-left"
                            >
                                <LogOut className="w-4 h-4" />
                                Sign Out
                            </button>
                        </div>
                    </div>
                )}

                <button
                    onClick={() => setShowProfileMenu(!showProfileMenu)}
                    className="w-full flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-sw-gray-50 transition-colors text-left"
                >
                    <div className="w-9 h-9 rounded-full bg-sw-primary/20 flex items-center justify-center text-sw-primary font-bold shrink-0">
                        {userName.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0 justify-between">
                            <p className="text-sm font-semibold text-sw-gray-900 truncate flex-1 min-w-0">{userName}</p>
                            {userRole === 'admin' ? (
                                <span className="bg-sw-primary/10 text-sw-primary text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                    Admin
                                </span>
                            ) : userRole === 'user' ? (
                                <span className="bg-sw-gray-100 text-sw-gray-600 text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                    User
                                </span>
                            ) : null}
                        </div>
                        <p className="text-xs text-sw-gray-500 truncate">{userEmail}</p>
                    </div>
                </button>
            </div>
        </aside>
    );
}
