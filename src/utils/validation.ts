import { FieldValidation, PasswordStrength } from '@/types/auth';

export function validateFullName(value: string): FieldValidation {
    if (!value.trim()) {
        return { isValid: false, message: 'Full name is required' };
    }
    if (value.trim().length < 2) {
        return { isValid: false, message: 'Full name must be at least 2 characters' };
    }
    if (value.trim().length > 50) {
        return { isValid: false, message: 'Full name must be less than 50 characters' };
    }
    if (/[^a-zA-Z\s\-\.]/.test(value)) {
        return { isValid: false, message: 'Full name can only contain letters, spaces, hyphens, and periods' };
    }
    return { isValid: true, message: '' };
}

export function validateEmail(value: string): FieldValidation {
    if (!value.trim()) {
        return { isValid: false, message: 'Email is required' };
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(value)) {
        return { isValid: false, message: 'Please enter a valid email address' };
    }
    return { isValid: true, message: '' };
}

export function validatePassword(value: string): FieldValidation {
    if (!value) {
        return { isValid: false, message: 'Password is required' };
    }
    if (value.length < 8) {
        return { isValid: false, message: 'Password must be at least 8 characters' };
    }
    if (!/[A-Z]/.test(value)) {
        return { isValid: false, message: 'Password must contain at least one uppercase letter' };
    }
    if (!/[0-9]/.test(value)) {
        return { isValid: false, message: 'Password must contain at least one number' };
    }
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(value)) {
        return { isValid: false, message: 'Password must contain at least one special character' };
    }
    return { isValid: true, message: '' };
}

export function validateConfirmPassword(password: string, confirmPassword: string): FieldValidation {
    if (!confirmPassword) {
        return { isValid: false, message: 'Please confirm your password' };
    }
    if (password !== confirmPassword) {
        return { isValid: false, message: 'Passwords do not match' };
    }
    return { isValid: true, message: '' };
}

export function validateRole(value: string): FieldValidation {
    const validRoles = ['mdrrmo', 'tourism', 'researcher', 'volunteer'];
    if (!value) {
        return { isValid: false, message: 'Please select a role' };
    }
    if (!validRoles.includes(value)) {
        return { isValid: false, message: 'Please select a valid role' };
    }
    return { isValid: true, message: '' };
}

export function validateOrganization(value: string): FieldValidation {
    if (!value.trim()) {
        return { isValid: false, message: 'Organization is required' };
    }
    if (value.trim().length < 3) {
        return { isValid: false, message: 'Organization must be at least 3 characters' };
    }
    if (value.trim().length > 100) {
        return { isValid: false, message: 'Organization must be less than 100 characters' };
    }
    return { isValid: true, message: '' };
}

export function getPasswordStrength(value: string): PasswordStrength {
    if (!value) return 'weak';

    let score = 0;
    if (value.length >= 8) score++;
    if (value.length >= 12) score++;
    if (/[A-Z]/.test(value)) score++;
    if (/[a-z]/.test(value)) score++;
    if (/[0-9]/.test(value)) score++;
    if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(value)) score++;

    if (score <= 2) return 'weak';
    if (score <= 3) return 'fair';
    if (score <= 5) return 'strong';
    return 'very-strong';
}

export function getSupabaseErrorMessage(error: { message: string; status?: number }): string {
    const msg = error.message.toLowerCase();

    if (msg.includes('invalid login credentials') || msg.includes('invalid email or password')) {
        return 'Invalid email or password';
    }
    if (msg.includes('user already registered') || msg.includes('already been registered')) {
        return 'Email already registered';
    }
    if (msg.includes('rate limit') || msg.includes('too many requests')) {
        return 'Too many requests, please try again later';
    }
    if (msg.includes('email not confirmed')) {
        return 'Please verify your email before logging in';
    }
    if (msg.includes('new password should be different')) {
        return 'New password must be different from your current password';
    }

    return error.message || 'An unexpected error occurred. Please try again.';
}
