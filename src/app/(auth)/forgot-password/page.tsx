'use client';

import { useState } from 'react';
import Link from 'next/link';
import AuthLayout from '@/components/ui/AuthLayout';
import FormInput from '@/components/ui/FormInput';
import { showToast } from '@/components/ui/Toast';
import { createClient } from '@/app/lib/supabase/client';
import { validateEmail, getSupabaseErrorMessage } from '@/utils/validation';
import type { FieldValidation } from '@/types/auth';

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);

    const [touched, setTouched] = useState(false);
    const [validation, setValidation] = useState<FieldValidation>({ isValid: false, message: '' });

    const validate = (value: string) => {
        const result = validateEmail(value);
        setValidation(result);
        return result;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setTouched(true);
        const result = validate(email);
        if (!result.isValid) return;

        setLoading(true);
        try {
            const supabase = createClient();
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: `${window.location.origin}/reset-password`,
            });

            if (error) {
                showToast('error', getSupabaseErrorMessage(error));
                setLoading(false);
                return;
            }

            setSuccess(true);
        } catch {
            showToast('error', 'An unexpected error occurred. Please try again.');
            setLoading(false);
        }
    };

    if (success) {
        return (
            <AuthLayout title="Check Your Email" subtitle="Password reset link sent">
                <div className="text-center py-4">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-50 mb-4">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                            <polyline points="22,6 12,13 2,6" />
                        </svg>
                    </div>
                    <p className="text-sw-gray-600 text-sm mb-2">
                        We&apos;ve sent a password reset link to <strong>{email}</strong>.
                    </p>
                    <p className="text-sw-gray-400 text-xs mb-6">
                        Check your inbox and click the link to reset your password.
                    </p>
                    <Link
                        href="/login"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-sw-primary hover:text-sw-primary-dark transition-colors"
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="19" y1="12" x2="5" y2="12" />
                            <polyline points="12 19 5 12 12 5" />
                        </svg>
                        Back to Login
                    </Link>
                </div>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout title="Forgot Password?" subtitle="Enter your email to receive a reset link">
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <FormInput
                    id="forgot-email"
                    label="Email Address"
                    type="email"
                    value={email}
                    onChange={(v) => { setEmail(v); if (touched) validate(v); }}
                    onBlur={() => { setTouched(true); validate(email); }}
                    validation={validation}
                    touched={touched}
                    placeholder="you@example.com"
                    autoComplete="email"
                />

                <button
                    type="submit"
                    disabled={loading || (touched && !validation.isValid)}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-sw-primary px-4 py-2.5 text-sm font-semibold text-white transition-all duration-200 hover:bg-sw-primary-dark hover:shadow-lg hover:shadow-red-900/20 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99]"
                >
                    {loading && (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    )}
                    {loading ? 'Sending...' : 'Send Reset Link'}
                </button>

                <p className="text-center">
                    <Link
                        href="/login"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-sw-gray-500 hover:text-sw-gray-700 transition-colors"
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="19" y1="12" x2="5" y2="12" />
                            <polyline points="12 19 5 12 12 5" />
                        </svg>
                        Back to Login
                    </Link>
                </p>
            </form>
        </AuthLayout>
    );
}
