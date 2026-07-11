'use client';

import { useEffect } from 'react';
import { getMergedSettings } from '@/app/lib/settings';

export default function ThemeSyncer() {
    useEffect(() => {
        const applyTheme = (theme: string) => {
            if (typeof window !== 'undefined') {
                if (theme === 'dark') {
                    document.documentElement.classList.add('dark');
                } else {
                    document.documentElement.classList.remove('dark');
                }
            }
        };

        const syncTheme = async () => {
            const settings = await getMergedSettings();
            applyTheme(settings.theme);
        };

        const handleLocalChange = () => {
            if (typeof window !== 'undefined') {
                const local = localStorage.getItem('swampwatch_settings');
                if (local) {
                    try {
                        const settings = JSON.parse(local);
                        applyTheme(settings.theme);
                    } catch (e) {}
                }
            }
        };

        syncTheme();

        if (typeof window !== 'undefined') {
            window.addEventListener('swampwatch_settings_changed', handleLocalChange);
            window.addEventListener('storage', handleLocalChange);
        }

        return () => {
            if (typeof window !== 'undefined') {
                window.removeEventListener('swampwatch_settings_changed', handleLocalChange);
                window.removeEventListener('storage', handleLocalChange);
            }
        };
    }, []);

    return null;
}
