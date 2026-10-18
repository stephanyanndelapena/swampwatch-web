'use client';

import { Suspense, useEffect, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AuthLayout from '@/components/ui/AuthLayout';
import DataPrivacyModal from '@/components/ui/DataPrivacyModal';
import { createClient } from '@/app/lib/supabase/client';
import { showToast } from '@/components/ui/Toast';
import { ShieldCheck, Lock, Eye, CheckCircle2, User as UserIcon, LogOut, ArrowRight, ExternalLink } from 'lucide-react';
import type { User } from '@supabase/supabase-js';

function ConsentContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const nextPath = searchParams.get('next') || '/dashboard';

    const [user, setUser] = useState<User | null>(null);
    const [loadingUser, setLoadingUser] = useState(true);
    const [acknowledged, setAcknowledged] = useState(false);
    const [showFullModal, setShowFullModal] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [, startTransition] = useTransition();

    useEffect(() => {
        const checkUser = async () => {
            try {
                const supabase = createClient();
                const { data: { user: currentUser } } = await supabase.auth.getUser();

                if (!currentUser) {
                    router.replace('/login');
                    return;
                }

                // If this user already accepted the Data Privacy Act, redirect immediately to their destination
                if (currentUser.user_metadata?.data_privacy_accepted) {
                    router.replace(nextPath);
                    return;
                }

                setUser(currentUser);
            } catch (err) {
                console.error('Error verifying user consent status:', err);
                router.replace('/login');
            } finally {
                setLoadingUser(false);
            }
        };

        checkUser();
    }, [router, nextPath]);

    const handleAcceptAndProceed = async () => {
        if (!acknowledged || isSubmitting) return;

        setIsSubmitting(true);
        try {
            const supabase = createClient();
            const { error } = await supabase.auth.updateUser({
                data: {
                    data_privacy_accepted: true,
                    data_privacy_accepted_at: new Date().toISOString(),
                    data_privacy_consent_method: 'google_oauth_first_login',
                },
            });

            if (error) {
                showToast('error', error.message || 'Failed to save consent. Please try again.');
                setIsSubmitting(false);
                return;
            }

            showToast('success', 'Data privacy agreement accepted. Welcome to SwampWatch!');
            startTransition(() => {
                router.replace(nextPath);
            });
        } catch {
            showToast('error', 'An unexpected error occurred. Please try again.');
            setIsSubmitting(false);
        }
    };

    const handleDeclineAndSignOut = async () => {
        try {
            const supabase = createClient();
            await supabase.auth.signOut();
            router.replace('/login');
        } catch {
            router.replace('/login');
        }
    };

    if (loadingUser) {
        return (
            <AuthLayout title="Loading Account" subtitle="Verifying your account status...">
                <div className="py-12 flex flex-col items-center justify-center gap-3">
                    <div className="w-8 h-8 border-3 border-sw-primary/30 border-t-sw-primary rounded-full animate-spin" />
                    <p className="text-xs text-sw-gray-500">Checking data privacy status...</p>
                </div>
            </AuthLayout>
        );
    }

    const displayName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || 'SwampWatch Member';
    const email = user?.email || '';

    return (
        <AuthLayout
            title="Data Privacy Consent"
            subtitle="Please review and accept the SwampWatch Data Privacy Notice to activate your account."
        >
            <div className="space-y-4">
                {/* Account Details Card */}
                <div className="p-3.5 rounded-xl bg-sw-gray-50 dark:bg-sw-gray-800/70 border border-sw-gray-200 dark:border-sw-gray-700 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-sw-primary/10 text-sw-primary dark:text-red-400 flex items-center justify-center font-bold text-sm flex-shrink-0">
                            {displayName.charAt(0).toUpperCase() || <UserIcon className="w-5 h-5" />}
                        </div>
                        <div className="min-w-0">
                            <p className="text-sm font-semibold text-sw-gray-900 dark:text-white truncate">{displayName}</p>
                            <p className="text-xs text-sw-gray-500 dark:text-sw-gray-400 truncate">{email}</p>
                        </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 flex-shrink-0">
                        New Account
                    </span>
                </div>

                {/* Highlights */}
                <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-sw-gray-800 border border-sw-gray-200 dark:border-sw-gray-700 text-center flex flex-col items-center">
                        <Lock className="w-4 h-4 text-sw-primary dark:text-red-400 mb-1" />
                        <span className="text-[11px] font-semibold text-sw-gray-900 dark:text-white">Encrypted</span>
                        <span className="text-[9px] text-sw-gray-500 dark:text-sw-gray-400">TLS 1.3 Security</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-sw-gray-800 border border-sw-gray-200 dark:border-sw-gray-700 text-center flex flex-col items-center">
                        <Eye className="w-4 h-4 text-sw-accent mb-1" />
                        <span className="text-[11px] font-semibold text-sw-gray-900 dark:text-white">No Selling</span>
                        <span className="text-[9px] text-sw-gray-500 dark:text-sw-gray-400">Strict Non-Sale</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-sw-gray-800 border border-sw-gray-200 dark:border-sw-gray-700 text-center flex flex-col items-center">
                        <CheckCircle2 className="w-4 h-4 text-green-600 mb-1" />
                        <span className="text-[11px] font-semibold text-sw-gray-900 dark:text-white">RA 10173</span>
                        <span className="text-[9px] text-sw-gray-500 dark:text-sw-gray-400">Philippine Law</span>
                    </div>
                </div>

                {/* Summary Notice Box */}
                <div className="p-3.5 rounded-xl bg-sw-gray-50 dark:bg-sw-gray-800/40 border border-sw-gray-200 dark:border-sw-gray-700 text-xs text-sw-gray-600 dark:text-sw-gray-300 space-y-2 leading-relaxed">
                    <p>
                        In compliance with the <strong>Data Privacy Act of 2012 (Republic Act No. 10173)</strong>, SwampWatch processes
                        your name, email address, and wildlife observations strictly for Candaba Swamp ecological monitoring and
                        community science.
                    </p>
                    <button
                        type="button"
                        onClick={() => setShowFullModal(true)}
                        className="inline-flex items-center gap-1.5 font-semibold text-sw-primary hover:text-sw-primary-dark underline underline-offset-2 transition-colors cursor-pointer"
                    >
                        <span>Read complete Data Privacy Policy</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                </div>

                {/* Acceptance Checkbox */}
                <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1">
                    <input
                        type="checkbox"
                        checked={acknowledged}
                        onChange={(e) => setAcknowledged(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-sw-gray-300 dark:border-sw-gray-600 text-sw-primary focus:ring-sw-primary/20 accent-sw-primary cursor-pointer transition-colors"
                    />
                    <span className="text-xs text-sw-gray-700 dark:text-sw-gray-300 leading-normal">
                        I confirm that I have read, understood, and accept the{' '}
                        <strong className="text-sw-gray-900 dark:text-white">SwampWatch Data Privacy Notice</strong> and consent
                        to the processing of my account data under RA 10173.
                    </span>
                </label>

                {/* Action Buttons */}
                <div className="pt-2 space-y-2.5">
                    <button
                        type="button"
                        onClick={handleAcceptAndProceed}
                        disabled={!acknowledged || isSubmitting}
                        className="w-full flex items-center justify-center gap-2 rounded-lg bg-sw-primary px-4 py-2.5 text-sm font-semibold text-white transition-all duration-200 hover:bg-sw-primary-dark hover:shadow-lg hover:shadow-red-900/20 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99] cursor-pointer"
                    >
                        {isSubmitting ? (
                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                            <ShieldCheck className="w-4 h-4" />
                        )}
                        <span>{isSubmitting ? 'Activating account...' : 'Accept & Continue to Dashboard'}</span>
                        {!isSubmitting && <ArrowRight className="w-4 h-4 ml-0.5" />}
                    </button>

                    <button
                        type="button"
                        onClick={handleDeclineAndSignOut}
                        disabled={isSubmitting}
                        className="w-full flex items-center justify-center gap-2 rounded-lg border border-sw-gray-300 dark:border-sw-gray-700 bg-white dark:bg-sw-gray-800 px-4 py-2 text-xs font-medium text-sw-gray-600 dark:text-sw-gray-300 hover:bg-sw-gray-50 dark:hover:bg-sw-gray-700 transition-colors cursor-pointer"
                    >
                        <LogOut className="w-3.5 h-3.5 text-sw-gray-400" />
                        <span>Decline & Sign Out</span>
                    </button>
                </div>
            </div>

            {/* Comprehensive Policy Modal */}
            <DataPrivacyModal
                isOpen={showFullModal}
                onClose={() => setShowFullModal(false)}
                onAccept={() => {
                    setAcknowledged(true);
                    setShowFullModal(false);
                }}
                actionLabel="I Understand & Agree"
            />
        </AuthLayout>
    );
}

export default function ConsentPage() {
    return (
        <Suspense fallback={
            <AuthLayout title="Loading Account" subtitle="Verifying your account status...">
                <div className="py-12 flex flex-col items-center justify-center gap-3">
                    <div className="w-8 h-8 border-3 border-sw-primary/30 border-t-sw-primary rounded-full animate-spin" />
                    <p className="text-xs text-sw-gray-500">Checking data privacy status...</p>
                </div>
            </AuthLayout>
        }>
            <ConsentContent />
        </Suspense>
    );
}
