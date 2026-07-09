'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthLayout from '@/components/ui/AuthLayout';
import FormInput from '@/components/ui/FormInput';
import PasswordStrengthIndicator from '@/components/ui/PasswordStrength';
import { showToast } from '@/components/ui/Toast';
import { createClient } from '@/app/lib/supabase/client';
import {
    validatePassword,
    validateConfirmPassword,
    getPasswordStrength,
    getSupabaseErrorMessage,
} from '@/utils/validation';
import type { FieldValidation } from '@/types/auth';

export default function ResetPasswordPage() {
    const router = useRouter();
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);

    const [touched, setTouched] = useState<Record<string, boolean>>({});
    const [validations, setValidations] = useState<Record<string, FieldValidation>>({});

    const passwordStrength = getPasswordStrength(password);

    const validate = (field: string, value?: string) => {
        let result: FieldValidation;
        switch (field) {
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
            validatePassword(password).isValid &&
            validateConfirmPassword(password, confirmPassword).isValid
        );
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setTouched({ password: true, confirmPassword: true });
        const pwResult = validate('password');
        const cpResult = validate('confirmPassword');

        if (!pwResult.isValid || !cpResult.isValid) return;

        setLoading(true);
        try {
            const supabase = createClient();
            const { error } = await supabase.auth.updateUser({
                password,
            });

            if (error) {
                showToast('error', getSupabaseErrorMessage(error));
                setLoading(false);
                return;
            }

            showToast('success', 'Password updated successfully! Redirecting to login...');
            setTimeout(() => {
                router.push('/login');
            }, 2000);
        } catch {
            showToast('error', 'An unexpected error occurred. Please try again.');
            setLoading(false);
        }
    };

    return (
        <AuthLayout title="Reset Password" subtitle="Enter your new password">
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <div>
                    <FormInput
                        id="reset-password"
                        label="New Password"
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
                        placeholder="Enter new password"
                        autoComplete="new-password"
                    />
                    <PasswordStrengthIndicator
                        strength={passwordStrength}
                        show={password.length > 0}
                    />
                </div>

                <FormInput
                    id="reset-confirm-password"
                    label="Confirm New Password"
                    type="password"
                    value={confirmPassword}
                    onChange={(v) => { setConfirmPassword(v); if (touched.confirmPassword) validate('confirmPassword', v); }}
                    onBlur={() => handleBlur('confirmPassword')}
                    validation={validations.confirmPassword}
                    touched={touched.confirmPassword}
                    placeholder="Confirm new password"
                    autoComplete="new-password"
                />

                <button
                    type="submit"
                    disabled={loading || !isFormValid()}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-sw-primary px-4 py-2.5 text-sm font-semibold text-white transition-all duration-200 hover:bg-sw-primary-dark hover:shadow-lg hover:shadow-red-900/20 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99]"
                >
                    {loading && (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    )}
                    {loading ? 'Updating...' : 'Update Password'}
                </button>
            </form>
        </AuthLayout>
    );
}
