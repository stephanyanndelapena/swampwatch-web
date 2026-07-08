'use client';

import { PasswordStrength as PasswordStrengthType } from '@/types/auth';

interface PasswordStrengthProps {
    strength: PasswordStrengthType;
    show: boolean;
}

const strengthConfig: Record<PasswordStrengthType, { segments: number; label: string; colorClass: string }> = {
    weak: { segments: 1, label: 'Weak', colorClass: 'strength-weak' },
    fair: { segments: 2, label: 'Fair', colorClass: 'strength-fair' },
    strong: { segments: 3, label: 'Strong', colorClass: 'strength-strong' },
    'very-strong': { segments: 4, label: 'Very Strong', colorClass: 'strength-very-strong' },
};

export default function PasswordStrengthIndicator({ strength, show }: PasswordStrengthProps) {
    if (!show) return null;

    const config = strengthConfig[strength];

    return (
        <div className="space-y-1.5 mt-2">
            <div className="flex gap-1.5">
                {[1, 2, 3, 4].map((segment) => (
                    <div
                        key={segment}
                        className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                            segment <= config.segments
                                ? config.colorClass
                                : 'bg-sw-gray-200'
                        }`}
                    />
                ))}
            </div>
            <p className={`text-xs font-medium ${
                strength === 'weak' ? 'text-sw-error' :
                strength === 'fair' ? 'text-sw-warning' :
                strength === 'strong' ? 'text-lime-600' :
                'text-sw-success'
            }`}>
                Password strength: {config.label}
            </p>
        </div>
    );
}
