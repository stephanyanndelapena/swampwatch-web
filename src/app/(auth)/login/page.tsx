'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthLayout from '@/components/ui/AuthLayout';
import FormInput from '@/components/ui/FormInput';
import GoogleSignInButton from '@/components/ui/GoogleSignInButton';
import { showToast } from '@/components/ui/Toast';
import { createClient } from '@/app/lib/supabase/client';
import { validateEmail, getSupabaseErrorMessage } from '@/utils/validation';
import type { FieldValidation } from '@/types/auth';

export default function LoginPage() {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [rememberMe, setRememberMe] = useState(false);
    const [loading, setLoading] = useState(false);

    const [touched, setTouched] = useState<Record<string, boolean>>({});
    const [validations, setValidations] = useState<Record<string, FieldValidation>>({});

    const validate = (field: string, value: string) => {
        let result: FieldValidation;
        switch (field) {
            case 'email':
                result = validateEmail(value);
                break;
            case 'password':
                result = value ? { isValid: true, message: '' } : { isValid: false, message: 'Password is required' };
                break;
            default:
                result = { isValid: true, message: '' };
        }
        setValidations((prev) => ({ ...prev, [field]: result }));
        return result;
    };

    const handleBlur = (field: string, value: string) => {
        setTouched((prev) => ({ ...prev, [field]: true }));
        validate(field, value);
    };

    const isFormValid = () => {
        const emailValid = validateEmail(email).isValid;
        const passwordValid = password.length > 0;
        return emailValid && passwordValid;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        // Touch all fields
        setTouched({ email: true, password: true });
        const emailResult = validate('email', email);
        const passwordResult = validate('password', password);

        if (!emailResult.isValid || !passwordResult.isValid) return;

        setLoading(true);
        try {
            const supabase = createClient();
            const { error } = await supabase.auth.signInWithPassword({
                email,
                password,
            });

            if (error) {
                showToast('error', getSupabaseErrorMessage(error));
                setLoading(false);
                return;
            }

            router.push('/dashboard');
        } catch {
            showToast('error', 'An unexpected error occurred. Please try again.');
            setLoading(false);
        }
    };

    return (
        <AuthLayout title="Welcome Back" subtitle="Sign in to your account">
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <FormInput
                    id="login-email"
                    label="Email Address"
                    type="email"
                    value={email}
                    onChange={(v) => { setEmail(v); if (touched.email) validate('email', v); }}
                    onBlur={() => handleBlur('email', email)}
                    validation={validations.email}
                    touched={touched.email}
                    placeholder="you@example.com"
                    autoComplete="email"
                />

                <FormInput
                    id="login-password"
                    label="Password"
                    type="password"
                    value={password}
                    onChange={(v) => { setPassword(v); if (touched.password) validate('password', v); }}
                    onBlur={() => handleBlur('password', password)}
                    validation={validations.password}
                    touched={touched.password}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                />

                {/* Remember me + Forgot password */}
                <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={rememberMe}
                            onChange={(e) => setRememberMe(e.target.checked)}
                            className="w-4 h-4 rounded border-sw-gray-300 text-sw-primary focus:ring-sw-primary cursor-pointer accent-sw-primary"
                        />
                        <span className="text-sm text-sw-gray-600">Remember me</span>
                    </label>
                    <Link
                        href="/forgot-password"
                        className="text-sm font-medium text-sw-primary hover:text-sw-primary-dark transition-colors"
                    >
                        Forgot password?
                    </Link>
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
                    {loading ? 'Logging in...' : 'Log in'}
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

                <GoogleSignInButton label="Sign in with Google" />

                {/* Register link */}
                <p className="text-center text-sm text-sw-gray-500 mt-6">
                    Don&apos;t have an account?{' '}
                    <Link
                        href="/register"
                        className="font-semibold text-sw-primary hover:text-sw-primary-dark transition-colors"
                    >
                        Sign up
                    </Link>
                </p>
            </form>
        </AuthLayout>
    );
}
