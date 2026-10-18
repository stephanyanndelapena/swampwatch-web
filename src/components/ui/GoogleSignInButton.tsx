'use client';

import { createClient } from '@/app/lib/supabase/client';
import { useState } from 'react';
import { showToast } from './Toast';
import DataPrivacyModal from './DataPrivacyModal';

interface GoogleSignInButtonProps {
    label?: string;
    onBeforeSignIn?: () => boolean | Promise<boolean>;
    requirePrivacyConsent?: boolean;
    onPrivacyAccepted?: () => void;
    showPrivacyCaption?: boolean;
}

export default function GoogleSignInButton({
    label = 'Sign in with Google',
    onBeforeSignIn,
    requirePrivacyConsent = false,
    onPrivacyAccepted,
    showPrivacyCaption = true,
}: GoogleSignInButtonProps) {
    const [loading, setLoading] = useState(false);
    const [showPrivacyModal, setShowPrivacyModal] = useState(false);

    const startOAuth = async () => {
        setLoading(true);
        try {
            const supabase = createClient();
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
                },
            });
            if (error) {
                showToast('error', error.message);
                setLoading(false);
            }
        } catch {
            showToast('error', 'Failed to connect to Google. Please try again.');
            setLoading(false);
        }
    };

    const handleClick = async () => {
        if (onBeforeSignIn) {
            const canProceed = await onBeforeSignIn();
            if (!canProceed) return;
        } else if (requirePrivacyConsent) {
            setShowPrivacyModal(true);
            return;
        }

        await startOAuth();
    };

    const handleAcceptPrivacy = async () => {
        setShowPrivacyModal(false);
        // Record client-side pre-consent cookie so /auth/callback knows consent was granted during sign-up
        try {
            document.cookie = 'swampwatch_privacy_accepted=true; path=/; max-age=600; SameSite=Lax';
        } catch (e) {
            console.warn('Could not set pre-consent cookie:', e);
        }

        if (onPrivacyAccepted) {
            onPrivacyAccepted();
        }
        await startOAuth();
    };

    return (
        <div className="w-full">
            <button
                type="button"
                onClick={handleClick}
                disabled={loading}
                className="w-full flex items-center justify-center gap-3 rounded-lg border border-sw-gray-300 dark:border-sw-gray-700 bg-white dark:bg-sw-gray-800 px-4 py-2.5 text-sm font-medium text-sw-gray-700 dark:text-sw-gray-200 transition-all duration-200 hover:bg-sw-gray-50 dark:hover:bg-sw-gray-700 hover:border-sw-gray-400 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99] cursor-pointer"
            >
                {loading ? (
                    <div className="w-5 h-5 border-2 border-sw-gray-300 border-t-sw-gray-600 rounded-full animate-spin" />
                ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                    </svg>
                )}
                <span>{loading ? 'Connecting...' : label}</span>
            </button>

            {showPrivacyCaption && (
                <p className="text-[11px] text-center text-sw-gray-500 dark:text-sw-gray-400 mt-2 leading-relaxed">
                    Protected under the Philippine{' '}
                    <button
                        type="button"
                        onClick={() => setShowPrivacyModal(true)}
                        className="font-medium text-sw-primary dark:text-red-400 hover:underline underline-offset-2 cursor-pointer"
                    >
                        Data Privacy Act of 2012 (RA 10173)
                    </button>
                    .
                </p>
            )}

            <DataPrivacyModal
                isOpen={showPrivacyModal}
                onClose={() => setShowPrivacyModal(false)}
                onAccept={handleAcceptPrivacy}
                authMethod="google"
                isSubmitting={loading}
            />
        </div>
    );
}
