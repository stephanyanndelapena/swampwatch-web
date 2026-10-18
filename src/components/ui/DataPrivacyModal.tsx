'use client';

import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, X, FileText, CheckCircle2, Lock, Eye, AlertCircle, ArrowDown } from 'lucide-react';

interface DataPrivacyModalProps {
    isOpen: boolean;
    onClose: () => void;
    onAccept: () => void;
    isSubmitting?: boolean;
    authMethod?: 'general' | 'register' | 'google';
    actionLabel?: string;
}

export default function DataPrivacyModal({
    isOpen,
    onClose,
    onAccept,
    isSubmitting = false,
    authMethod = 'general',
    actionLabel,
}: DataPrivacyModalProps) {
    const [mounted, setMounted] = useState(false);
    const [hasScrolledToBottom, setHasScrolledToBottom] = useState(false);
    const [acknowledged, setAcknowledged] = useState(false);
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setMounted(true);
    }, []);

    // Handle scroll check to encourage reading
    const handleScroll = () => {
        if (!scrollContainerRef.current) return;
        const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
        if (scrollTop + clientHeight >= scrollHeight - 30) {
            setHasScrolledToBottom(true);
        }
    };

    // Close on Escape key and lock body scroll
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isSubmitting) {
                onClose();
            }
        };

        if (isOpen) {
            window.addEventListener('keydown', handleKeyDown);
            document.body.style.overflow = 'hidden';
        }

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = 'unset';
        };
    }, [isOpen, onClose, isSubmitting]);

    if (!isOpen || !mounted) return null;

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="data-privacy-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-black/60 backdrop-blur-sm animate-fade-in"
            onClick={() => {
                if (!isSubmitting) onClose();
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-sw-gray-900 border border-sw-gray-200 dark:border-sw-gray-800 rounded-2xl sm:rounded-3xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col animate-scale-in overflow-hidden"
            >
                {/* Header */}
                <div className="relative px-5 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-sw-gray-150 dark:border-sw-gray-800 bg-gradient-to-r from-red-50/60 via-white to-amber-50/40 dark:from-sw-gray-900 dark:via-sw-gray-900 dark:to-sw-gray-900">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-sw-primary/10 dark:bg-sw-primary/20 text-sw-primary dark:text-red-400 flex items-center justify-center flex-shrink-0 shadow-xs">
                                <ShieldCheck className="w-6 h-6" />
                            </div>
                            <div>
                                <h2
                                    id="data-privacy-title"
                                    className="text-lg sm:text-xl font-bold text-sw-gray-900 dark:text-white leading-snug"
                                >
                                    Data Privacy Notice & Consent
                                </h2>
                                <p className="text-xs text-sw-gray-500 dark:text-sw-gray-400 mt-0.5">
                                    SwampWatch &bull; Republic Act No. 10173 (Data Privacy Act of 2012)
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSubmitting}
                            className="p-1.5 rounded-lg text-sw-gray-400 hover:text-sw-gray-700 dark:hover:text-sw-gray-200 hover:bg-sw-gray-100 dark:hover:bg-sw-gray-800 transition-colors disabled:opacity-50"
                            aria-label="Close Data Privacy Modal"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Highlights Cards */}
                    <div className="grid grid-cols-3 gap-2 mt-4 pt-1">
                        <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-sw-gray-800/80 border border-sw-gray-200/70 dark:border-sw-gray-700 text-[11px] sm:text-xs font-medium text-sw-gray-700 dark:text-sw-gray-300">
                            <Lock className="w-3.5 h-3.5 text-sw-primary dark:text-red-400 flex-shrink-0" />
                            <span className="truncate">SSL Encrypted</span>
                        </div>
                        <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-sw-gray-800/80 border border-sw-gray-200/70 dark:border-sw-gray-700 text-[11px] sm:text-xs font-medium text-sw-gray-700 dark:text-sw-gray-300">
                            <Eye className="w-3.5 h-3.5 text-sw-accent flex-shrink-0" />
                            <span className="truncate">No Data Selling</span>
                        </div>
                        <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-sw-gray-800/80 border border-sw-gray-200/70 dark:border-sw-gray-700 text-[11px] sm:text-xs font-medium text-sw-gray-700 dark:text-sw-gray-300">
                            <CheckCircle2 className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />
                            <span className="truncate">Your Rights Protected</span>
                        </div>
                    </div>
                </div>

                {/* Scrollable Privacy Content */}
                <div
                    ref={scrollContainerRef}
                    onScroll={handleScroll}
                    className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 text-sw-gray-700 dark:text-sw-gray-300 text-xs sm:text-sm space-y-5 leading-relaxed"
                >
                    <div className="rounded-xl p-3.5 bg-sw-gray-50 dark:bg-sw-gray-800/60 border border-sw-gray-200 dark:border-sw-gray-700/60 flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-sw-primary dark:text-red-400 flex-shrink-0 mt-0.5" />
                        <p className="text-xs text-sw-gray-600 dark:text-sw-gray-300 leading-normal">
                            Please review this Data Privacy Notice before continuing. In compliance with the
                            Philippine <strong>Data Privacy Act of 2012 (RA 10173)</strong>, your consent is required to process
                            your personal information for the SwampWatch platform.
                        </p>
                    </div>

                    {/* Google OAuth specific notice */}
                    {authMethod === 'google' && (
                        <div className="rounded-xl p-3.5 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 flex items-start gap-3">
                            <div className="w-5 h-5 flex-shrink-0 mt-0.5">
                                <svg width="20" height="20" viewBox="0 0 24 24">
                                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                                </svg>
                            </div>
                            <div className="text-xs text-blue-950 dark:text-blue-100 leading-relaxed">
                                <strong className="font-semibold text-blue-900 dark:text-blue-200">Google Sign-In Consent:</strong> Continuing with Google authorizes SwampWatch to receive your Google account name, verified email address, and profile avatar for secure authentication. All personal data is processed strictly in accordance with Republic Act No. 10173 (Data Privacy Act of 2012).
                            </div>
                        </div>
                    )}

                    {/* Section 1 */}
                    <section className="space-y-1.5">
                        <h3 className="font-bold text-sw-gray-900 dark:text-white flex items-center gap-2 text-sm sm:text-base">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-sw-primary/10 text-sw-primary dark:text-red-400 text-xs font-bold">1</span>
                            Introduction & Purpose
                        </h3>
                        <p className="text-sw-gray-600 dark:text-sw-gray-300 pl-7 text-xs sm:text-sm">
                            <strong>SwampWatch</strong> is a dedicated environmental and biodiversity monitoring platform for the
                            <strong> Candaba Swamp (Candaba, Pampanga, Philippines)</strong>. By registering, you participate in citizen
                            science and ecological conservation. We are committed to safeguarding your privacy and ensuring your personal
                            data is processed fairly, transparently, and securely.
                        </p>
                    </section>

                    {/* Section 2 */}
                    <section className="space-y-1.5">
                        <h3 className="font-bold text-sw-gray-900 dark:text-white flex items-center gap-2 text-sm sm:text-base">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-sw-primary/10 text-sw-primary dark:text-red-400 text-xs font-bold">2</span>
                            Information We Collect
                        </h3>
                        <p className="text-sw-gray-600 dark:text-sw-gray-300 pl-7 text-xs sm:text-sm">
                            When creating an account and interacting with the system, we may collect the following data:
                        </p>
                        <ul className="list-disc pl-12 space-y-1 text-sw-gray-600 dark:text-sw-gray-300 text-xs sm:text-sm">
                            <li><strong>Account Identifiers:</strong> Your full name, email address, encrypted authentication credentials, and user role.</li>
                            <li><strong>AyupTrack Wildlife Logs:</strong> Bird and wildlife observations, avian audio recordings, uploaded species photos, identification feedback, and verification stamps.</li>
                            <li><strong>Geospatial Data:</strong> Marsh observation coordinates (latitude/longitude), site tags, and timestamp logs corresponding to field submissions.</li>
                            <li><strong>Technical Logs:</strong> Session metadata, browser user-agent, and system telemetry used exclusively for system security and abuse prevention.</li>
                        </ul>
                    </section>

                    {/* Section 3 */}
                    <section className="space-y-1.5">
                        <h3 className="font-bold text-sw-gray-900 dark:text-white flex items-center gap-2 text-sm sm:text-base">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-sw-primary/10 text-sw-primary dark:text-red-400 text-xs font-bold">3</span>
                            Purpose of Processing
                        </h3>
                        <p className="text-sw-gray-600 dark:text-sw-gray-300 pl-7 text-xs sm:text-sm">
                            Your personal information and research submissions are processed strictly for:
                        </p>
                        <ul className="list-disc pl-12 space-y-1 text-sw-gray-600 dark:text-sw-gray-300 text-xs sm:text-sm">
                            <li>Managing and authenticating your SwampWatch user profile.</li>
                            <li>Cataloging wetland avian species through our AI-assisted AyupTrack identification pipeline.</li>
                            <li>Analyzing ecological time-series trends and generating scientific biodiversity reports for Candaba Swamp.</li>
                            <li>Preventing unauthorized platform access, fraud, and maintaining data authenticity.</li>
                        </ul>
                    </section>

                    {/* Section 4 */}
                    <section className="space-y-1.5">
                        <h3 className="font-bold text-sw-gray-900 dark:text-white flex items-center gap-2 text-sm sm:text-base">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-sw-primary/10 text-sw-primary dark:text-red-400 text-xs font-bold">4</span>
                            Data Protection & Security
                        </h3>
                        <p className="text-sw-gray-600 dark:text-sw-gray-300 pl-7 text-xs sm:text-sm">
                            We employ industry-standard organizational, physical, and technical safeguards. All data is transferred
                            using HTTPS / TLS encryption and stored in secure cloud infrastructure (Supabase) protected by Row-Level
                            Security (RLS). Access to sensitive logs is restricted exclusively to authorized researchers and system administrators.
                        </p>
                    </section>

                    {/* Section 5 */}
                    <section className="space-y-1.5">
                        <h3 className="font-bold text-sw-gray-900 dark:text-white flex items-center gap-2 text-sm sm:text-base">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-sw-primary/10 text-sw-primary dark:text-red-400 text-xs font-bold">5</span>
                            Data Sharing & Confidentiality
                        </h3>
                        <p className="text-sw-gray-600 dark:text-sw-gray-300 pl-7 text-xs sm:text-sm">
                            <strong>We never sell, lease, or monetize your personal information.</strong> Ecological observation data
                            (such as bird sighting frequencies and habitat water metrics) may be shared in anonymized or aggregated format
                            with accredited academic partners, DENR (Department of Environment and Natural Resources), and local conservation
                            stakeholders solely for wetland protection.
                        </p>
                    </section>

                    {/* Section 6 */}
                    <section className="space-y-1.5">
                        <h3 className="font-bold text-sw-gray-900 dark:text-white flex items-center gap-2 text-sm sm:text-base">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-sw-primary/10 text-sw-primary dark:text-red-400 text-xs font-bold">6</span>
                            Your Rights as a Data Subject
                        </h3>
                        <p className="text-sw-gray-600 dark:text-sw-gray-300 pl-7 text-xs sm:text-sm">
                            Pursuant to the Philippine Data Privacy Act of 2012, you possess the right to:
                        </p>
                        <ul className="list-disc pl-12 space-y-1 text-sw-gray-600 dark:text-sw-gray-300 text-xs sm:text-sm">
                            <li><strong>Right to be Informed:</strong> Understand how your personal data is collected and utilized.</li>
                            <li><strong>Right to Access:</strong> Request a copy of your stored personal details and activity records.</li>
                            <li><strong>Right to Rectification:</strong> Correct or update any inaccurate or outdated information.</li>
                            <li><strong>Right to Erasure or Blocking:</strong> Request deletion or suspension of your account and related data upon valid grounds.</li>
                            <li><strong>Right to Withdraw Consent:</strong> Revoke consent for optional features at any time via account settings.</li>
                        </ul>
                    </section>

                    {/* Section 7 */}
                    <section className="space-y-1.5">
                        <h3 className="font-bold text-sw-gray-900 dark:text-white flex items-center gap-2 text-sm sm:text-base">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-sw-primary/10 text-sw-primary dark:text-red-400 text-xs font-bold">7</span>
                            Contact & Data Inquiries
                        </h3>
                        <p className="text-sw-gray-600 dark:text-sw-gray-300 pl-7 text-xs sm:text-sm">
                            If you have questions, concerns, or requests regarding your personal data or wish to exercise your rights,
                            please reach out to our team at <strong>privacy@swampwatch.org</strong> or contact the SwampWatch Administration,
                            Candaba Swamp Conservation Project, Pampanga, Philippines.
                        </p>
                    </section>
                </div>

                {/* Footer / Acceptance Actions */}
                <div className="px-5 sm:px-7 py-4 border-t border-sw-gray-150 dark:border-sw-gray-800 bg-sw-gray-50/80 dark:bg-sw-gray-950/80 flex flex-col gap-3.5">
                    {/* Checkbox Acknowledgment */}
                    <label className="flex items-start gap-2.5 cursor-pointer group">
                        <input
                            type="checkbox"
                            checked={acknowledged}
                            onChange={(e) => setAcknowledged(e.target.checked)}
                            className="mt-0.5 w-4 h-4 rounded border-sw-gray-300 dark:border-sw-gray-600 text-sw-primary focus:ring-sw-primary/20 accent-sw-primary cursor-pointer transition-colors"
                        />
                        <span className="text-xs text-sw-gray-700 dark:text-sw-gray-300 select-none leading-snug">
                            I confirm that I have read, understood, and voluntarily accept the{' '}
                            <span className="font-semibold text-sw-gray-900 dark:text-white">SwampWatch Data Privacy Notice</span>{' '}
                            and consent to the processing of my personal data under RA 10173.
                        </span>
                    </label>

                    {/* Buttons */}
                    <div className="flex items-center justify-end gap-2.5 pt-1">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSubmitting}
                            className="px-4 py-2 rounded-lg border border-sw-gray-300 dark:border-sw-gray-700 bg-white dark:bg-sw-gray-800 text-xs sm:text-sm font-medium text-sw-gray-700 dark:text-sw-gray-300 hover:bg-sw-gray-100 dark:hover:bg-sw-gray-700 transition-colors disabled:opacity-60"
                        >
                            Decline & Cancel
                        </button>

                        <button
                            type="button"
                            onClick={onAccept}
                            disabled={!acknowledged || isSubmitting}
                            className="flex items-center gap-2 px-5 py-2 rounded-lg bg-sw-primary text-white text-xs sm:text-sm font-semibold shadow-md hover:bg-sw-primary-dark transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
                        >
                            {isSubmitting ? (
                                <>
                                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    <span>Processing...</span>
                                </>
                            ) : (
                                <>
                                    <ShieldCheck className="w-4 h-4" />
                                    <span>
                                        {actionLabel ? actionLabel : authMethod === 'google' ? 'I Accept & Continue with Google' : 'I Accept & Continue'}
                                    </span>
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}
