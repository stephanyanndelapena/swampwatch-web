'use client';

import { useState } from 'react';
import Link from 'next/link';
import AuthLayout from '@/components/ui/AuthLayout';
import FormInput from '@/components/ui/FormInput';
import PasswordStrengthIndicator from '@/components/ui/PasswordStrength';
import GoogleSignInButton from '@/components/ui/GoogleSignInButton';
import DataPrivacyModal from '@/components/ui/DataPrivacyModal';
import { showToast } from '@/components/ui/Toast';
import { createClient } from '@/app/lib/supabase/client';
import {
    validateFullName,
    validateEmail,
    validatePassword,
    validateConfirmPassword,
    getPasswordStrength,
    getSupabaseErrorMessage,
} from '@/utils/validation';
import { type FieldValidation } from '@/types/auth';

export default function RegisterPage() {
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);

    // Data Privacy Modal & Acceptance State
    const [privacyAccepted, setPrivacyAccepted] = useState(false);
    const [showPrivacyModal, setShowPrivacyModal] = useState(false);
    const [pendingGoogleSignIn, setPendingGoogleSignIn] = useState(false);

    const [touched, setTouched] = useState<Record<string, boolean>>({});
    const [validations, setValidations] = useState<Record<string, FieldValidation>>({});

    const passwordStrength = getPasswordStrength(password);

    const validate = (field: string, value?: string) => {
        let result: FieldValidation;
        switch (field) {
            case 'fullName':
                result = validateFullName(value ?? fullName);
                break;
            case 'email':
                result = validateEmail(value ?? email);
                break;
            case 'password':
                result = validatePassword(value ?? password);
                break;
            case 'confirmPassword':
                result = validateConfirmPassword(password, value ?? confirmPassword);
                break;
            default:
                result = { isValid: true, message: '' };
        }
        setValidations((prev) => ({ ...prev, [field]: result }));
        return result;
    };

    const handleBlur = (field: string) => {
        setTouched((prev) => ({ ...prev, [field]: true }));
        validate(field);
    };

    const isFormValid = () => {
        return (
            validateFullName(fullName).isValid &&
            validateEmail(email).isValid &&
            validatePassword(password).isValid &&
            validateConfirmPassword(password, confirmPassword).isValid
        );
    };

    const executeRegistration = async () => {
        setLoading(true);
        try {
            const supabase = createClient();
            const { error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        full_name: fullName.trim(),
                        data_privacy_accepted: true,
                        data_privacy_accepted_at: new Date().toISOString(),
                    },
                    emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
                },
            });

            if (error) {
                showToast('error', getSupabaseErrorMessage(error));
                setLoading(false);
                return;
            }

            setSuccess(true);
            setTimeout(() => {
                window.location.href = '/login';
            }, 3000);
        } catch {
            showToast('error', 'An unexpected error occurred. Please try again.');
            setLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        // Touch all fields
        const allFields = ['fullName', 'email', 'password', 'confirmPassword'];
        const newTouched: Record<string, boolean> = {};
        allFields.forEach((f) => (newTouched[f] = true));
        setTouched(newTouched);
        allFields.forEach((f) => validate(f));

        if (!isFormValid()) return;

        // If data privacy hasn't been accepted yet, show the Data Privacy modal
        if (!privacyAccepted) {
            setShowPrivacyModal(true);
            return;
        }

        await executeRegistration();
    };

    const handleAcceptPrivacy = async () => {
        setPrivacyAccepted(true);
        setShowPrivacyModal(false);

        if (pendingGoogleSignIn) {
            setPendingGoogleSignIn(false);
            // Initiate Google sign in
            const supabase = createClient();
            await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
                },
            });
            return;
        }

        // If form fields are ready, execute registration directly
        if (isFormValid()) {
            await executeRegistration();
        } else {
            showToast('info', 'Data privacy accepted. Please complete the form to create your account.');
        }
    };

    if (success) {
        return (
            <AuthLayout title="Check Your Email" subtitle="We&rsquo;ve sent a verification link">
                <div className="text-center py-4">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-50 mb-4">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                            <polyline points="22,6 12,13 2,6" />
                        </svg>
                    </div>
                    <p className="text-sw-gray-600 text-sm mb-2">
                        Check your email to verify your account.
                    </p>
                    <p className="text-sw-gray-400 text-xs">
                        Redirecting to login in a few seconds...
                    </p>
                </div>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout title="Create Account" subtitle="Join the SwampWatch community">
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <FormInput
                    id="register-fullname"
                    label="Full Name"
                    value={fullName}
                    onChange={(v) => { setFullName(v); if (touched.fullName) validate('fullName', v); }}
                    onBlur={() => handleBlur('fullName')}
                    validation={validations.fullName}
                    touched={touched.fullName}
                    placeholder="Juan Dela Cruz"
                    autoComplete="name"
                />

                <FormInput
                    id="register-email"
                    label="Email Address"
                    type="email"
                    value={email}
                    onChange={(v) => { setEmail(v); if (touched.email) validate('email', v); }}
                    onBlur={() => handleBlur('email')}
                    validation={validations.email}
                    touched={touched.email}
                    placeholder="you@example.com"
                    autoComplete="email"
                />

                <div>
                    <FormInput
                        id="register-password"
                        label="Password"
                        type="password"
                        value={password}
                        onChange={(v) => {
                            setPassword(v);
                            if (touched.password) validate('password', v);
                            if (touched.confirmPassword && confirmPassword) {
                                setValidations((prev) => ({
                                    ...prev,
                                    confirmPassword: validateConfirmPassword(v, confirmPassword),
                                }));
                            }
                        }}
                        onBlur={() => handleBlur('password')}
                        validation={validations.password}
                        touched={touched.password}
                        placeholder="Create a strong password"
                        autoComplete="new-password"
                    />
                    <PasswordStrengthIndicator
                        strength={passwordStrength}
                        show={password.length > 0}
                    />
                </div>

                <FormInput
                    id="register-confirm-password"
                    label="Confirm Password"
                    type="password"
                    value={confirmPassword}
                    onChange={(v) => { setConfirmPassword(v); if (touched.confirmPassword) validate('confirmPassword', v); }}
                    onBlur={() => handleBlur('confirmPassword')}
                    validation={validations.confirmPassword}
                    touched={touched.confirmPassword}
                    placeholder="Confirm your password"
                    autoComplete="new-password"
                />

                {/* Data Privacy Agreement Checkbox */}
                <div className="pt-1 pb-1">
                    <label className="flex items-start gap-2.5 cursor-pointer group select-none">
                        <input
                            id="register-privacy-checkbox"
                            type="checkbox"
                            checked={privacyAccepted}
                            onChange={(e) => setPrivacyAccepted(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-sw-gray-300 dark:border-sw-gray-600 text-sw-primary focus:ring-sw-primary/20 accent-sw-primary cursor-pointer transition-colors"
                        />
                        <span className="text-xs text-sw-gray-600 dark:text-sw-gray-400 leading-normal">
                            I have read and agree to the{' '}
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setShowPrivacyModal(true);
                                }}
                                className="font-semibold text-sw-primary hover:text-sw-primary-dark underline underline-offset-2 transition-colors cursor-pointer"
                            >
                                Data Privacy Notice
                            </button>
                            {' '}under RA 10173.
                        </span>
                    </label>
                </div>

                {/* Submit */}
                <button
                    type="submit"
                    disabled={loading || !isFormValid()}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-sw-primary px-4 py-2.5 text-sm font-semibold text-white transition-all duration-200 hover:bg-sw-primary-dark hover:shadow-lg hover:shadow-red-900/20 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99]"
                >
                    {loading && (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    )}
                    {loading ? 'Creating account...' : 'Create Account'}
                </button>

                {/* Divider */}
                <div className="relative my-6">
                    <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-sw-gray-200 dark:border-sw-gray-700" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                        <span className="bg-white dark:bg-sw-gray-950 px-3 text-sw-gray-400 font-medium">Or continue with</span>
                    </div>
                </div>

                <GoogleSignInButton
                    label="Sign up with Google"
                    onBeforeSignIn={() => {
                        if (!privacyAccepted) {
                            setPendingGoogleSignIn(true);
                            setShowPrivacyModal(true);
                            showToast('info', 'Please review and accept the Data Privacy Notice to sign up.');
                            return false;
                        }
                        return true;
                    }}
                />

                {/* Login link */}
                <p className="text-center text-sm text-sw-gray-500 mt-6">
                    Already have an account?{' '}
                    <Link
                        href="/login"
                        className="font-semibold text-sw-primary hover:text-sw-primary-dark transition-colors"
                    >
                        Sign in
                    </Link>
                </p>
            </form>

            {/* Data Privacy Modal */}
            <DataPrivacyModal
                isOpen={showPrivacyModal}
                onClose={() => {
                    setShowPrivacyModal(false);
                    setPendingGoogleSignIn(false);
                }}
                onAccept={handleAcceptPrivacy}
                isSubmitting={loading}
            />
        </AuthLayout>
    );
}
