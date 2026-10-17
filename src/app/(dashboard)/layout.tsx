'use client';

import { ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Menu } from 'lucide-react';
import Sidebar from '@/components/layout/Sidebar';
import Navbar from '@/components/layout/Navbar';
import { createClient } from '@/app/lib/supabase/client';
import logoImg from '@/assets/logo.png';

export default function DashboardLayout({ children }: { children: ReactNode }) {
    const [userRole, setUserRole] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

    useEffect(() => {
        // Fast-path: read cached role synchronously on mount
        const cachedRole = sessionStorage.getItem('sw_user_role');
        if (cachedRole) {
            setUserRole(cachedRole);
            setLoading(false);
        }
        const checkRole = async () => {
            try {
                const supabase = createClient();
                const { data: { session } } = await supabase.auth.getSession();
                const user = session?.user;
                if (user) {
                    const metaRole = user.user_metadata?.role;
                    if (metaRole) {
                        setUserRole(metaRole);
                        sessionStorage.setItem('sw_user_role', metaRole);
                        setLoading(false);
                    }
                    const { data: profile } = await supabase
                        .from('profiles')
                        .select('role')
                        .eq('id', user.id)
                        .maybeSingle();
                    if (profile?.role) {
                        setUserRole(profile.role);
                        sessionStorage.setItem('sw_user_role', profile.role);
                    }
                } else {
                    sessionStorage.removeItem('sw_user_role');
                    setUserRole(null);
                }
            } catch (e) {
                console.error('Error checking user role for layout:', e);
            } finally {
                setLoading(false);
            }
        };
        checkRole();
    }, []);

    // If admin, keep the classic left sidebar layout with mobile drawer toggle
    if (!loading && userRole === 'admin') {
        return (
            <div className="min-h-screen bg-sw-gray-50 dark:bg-sw-gray-950 flex flex-col lg:flex-row" suppressHydrationWarning>
                {/* Mobile Admin Top Header */}
                <div className="lg:hidden w-full bg-white dark:bg-[#1a1e26] border-b border-sw-gray-200 dark:border-white/10 px-4 h-16 flex items-center justify-between sticky top-0 z-40">
                    <Link href="/dashboard" className="flex items-center gap-2.5">
                        <div className="w-8 h-8 relative">
                            <Image src={logoImg} alt="SwampWatch Logo" className="w-full h-full object-contain" priority />
                        </div>
                        <div className="flex flex-col">
                            <span className="font-extrabold text-brand-title text-sm">SwampWatch</span>
                            <span className="text-[8px] font-bold text-sw-gray-500 dark:text-sw-gray-400 uppercase tracking-widest">Admin</span>
                        </div>
                    </Link>
                    <button
                        onClick={() => setMobileSidebarOpen(true)}
                        className="p-2 rounded-xl bg-sw-gray-50 dark:bg-white/10 text-sw-gray-700 dark:text-sw-gray-200 border border-sw-gray-200 dark:border-white/10 cursor-pointer"
                        aria-label="Open Navigation Menu"
                    >
                        <Menu className="w-5 h-5" />
                    </button>
                </div>

                <Sidebar mobileOpen={mobileSidebarOpen} onCloseMobile={() => setMobileSidebarOpen(false)} />

                <main className="flex-1 lg:ml-64 min-w-0">
                    <div className="w-full p-4 sm:p-6 lg:p-8">
                        {children}
                    </div>
                </main>
            </div>
        );
    }

    // Default for regular users and unauthenticated guests: Top Navbar layout
    return (
        <div className="min-h-screen bg-sw-gray-50 dark:bg-sw-gray-950 flex flex-col" suppressHydrationWarning>
            <Navbar />
            <main className="flex-1 w-full max-w-7xl mx-auto p-3 sm:p-6 lg:p-8 min-w-0">
                {children}
            </main>
        </div>
    );
}

