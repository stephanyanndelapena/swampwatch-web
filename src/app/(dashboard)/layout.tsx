'use client';

import { ReactNode, useEffect, useState } from 'react';
import Sidebar from '@/components/layout/Sidebar';
import Navbar from '@/components/layout/Navbar';
import { createClient } from '@/app/lib/supabase/client';

export default function DashboardLayout({ children }: { children: ReactNode }) {
    const [userRole, setUserRole] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const checkRole = async () => {
            try {
                const supabase = createClient();
                const { data: { user } } = await supabase.auth.getUser();
                if (user) {
                    const { data: profile } = await supabase
                        .from('profiles')
                        .select('role')
                        .eq('id', user.id)
                        .single();
                    if (profile) {
                        setUserRole(profile.role);
                    }
                }
            } catch (e) {
                console.error('Error checking user role for layout:', e);
            } finally {
                setLoading(false);
            }
        };
        checkRole();
    }, []);

    // If admin, keep the classic left sidebar layout
    if (!loading && userRole === 'admin') {
        return (
            <div className="min-h-screen bg-sw-gray-50 dark:bg-sw-gray-950 flex">
                <Sidebar />
                <main className="flex-1 ml-64 min-w-0">
                    <div className="w-full p-8">
                        {children}
                    </div>
                </main>
            </div>
        );
    }

    // Default for regular users and unauthenticated guests: Top Navbar layout
    return (
        <div className="min-h-screen bg-sw-gray-50 dark:bg-sw-gray-950 flex flex-col">
            <Navbar />
            <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 min-w-0">
                {children}
            </main>
        </div>
    );
}
