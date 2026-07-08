'use client';

import { useState } from 'react';
import { FieldValidation } from '@/types/auth';

interface FormInputProps {
    id: string;
    label: string;
    type?: string;
    value: string;
    onChange: (value: string) => void;
    onBlur?: () => void;
    validation?: FieldValidation;
    touched?: boolean;
    placeholder?: string;
    autoComplete?: string;
    disabled?: boolean;
}

export default function FormInput({
    id,
    label,
    type = 'text',
    value,
    onChange,
    onBlur,
    validation,
    touched = false,
    placeholder,
    autoComplete,
    disabled = false,
}: FormInputProps) {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === 'password';
    const inputType = isPassword && showPassword ? 'text' : type;

    const showError = touched && validation && !validation.isValid;
    const showValid = touched && validation?.isValid && value.length > 0;

    return (
        <div className="space-y-1.5">
            <label
                htmlFor={id}
                className="block text-sm font-medium text-sw-gray-700"
            >
                {label}
            </label>
            <div className="relative">
                <input
                    id={id}
                    type={inputType}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={onBlur}
                    placeholder={placeholder}
                    autoComplete={autoComplete}
                    disabled={disabled}
                    className={`w-full rounded-lg border px-4 py-2.5 text-sm text-sw-gray-900 transition-all duration-200 outline-none placeholder:text-sw-gray-400 disabled:cursor-not-allowed disabled:bg-sw-gray-100 disabled:text-sw-gray-400 ${showError ? 'border-sw-error bg-red-50/50 focus:border-sw-error focus:ring-2 focus:ring-red-100' : showValid ? 'border-sw-success bg-green-50/30 focus:border-sw-success focus:ring-2 focus:ring-green-100' : 'border-sw-gray-300 bg-white focus:border-sw-primary focus:ring-2 focus:ring-red-50'} ${isPassword ? 'pr-20' : 'pr-10'}`}
                />

                {/* Valid checkmark */}
                {showValid && (
                    <span className={`absolute ${isPassword ? 'right-10' : 'right-3'} top-1/2 -translate-y-1/2 text-sw-success`}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                        </svg>
                    </span>
                )}

                {/* Error icon */}
                {showError && !isPassword && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sw-error">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="15" y1="9" x2="9" y2="15" />
                            <line x1="9" y1="9" x2="15" y2="15" />
                        </svg>
                    </span>
                )}

                {/* Password toggle */}
                {isPassword && (
                    <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-sw-gray-400 hover:text-sw-gray-600 transition-colors p-0.5"
                        tabIndex={-1}
                    >
                        {showPassword ? (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
                                <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
                                <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                        ) : (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                            </svg>
                        )}
                    </button>
                )}
            </div>

            {/* Error message */}
            {showError && (
                <p className="text-xs text-sw-error mt-1 flex items-center gap-1">
                    {validation.message}
                </p>
            )}
        </div>
    );
}
