'use client';

import { useEffect } from 'react';
import { getMergedSettings } from '@/app/lib/settings';

export default function ThemeSyncer() {
    useEffect(() => {
        const syncTheme = async () => {
            const settings = await getMergedSettings();
            if (typeof window !== 'undefined') {
                if (settings.theme === 'dark') {
                    document.documentElement.classList.add('dark');
                } else {
                    document.documentElement.classList.remove('dark');
                }
            }
        };
        syncTheme();

        if (typeof window !== 'undefined') {
            window.addEventListener('swampwatch_settings_changed', syncTheme);
            window.addEventListener('storage', syncTheme);
        }

        return () => {
            if (typeof window !== 'undefined') {
                window.removeEventListener('swampwatch_settings_changed', syncTheme);
                window.removeEventListener('storage', syncTheme);
            }
        };
    }, []);

    return null;
}
