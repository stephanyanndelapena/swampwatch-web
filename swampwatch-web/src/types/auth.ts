export type UserRole = 'mdrrmo' | 'tourism' | 'researcher' | 'volunteer';

export const USER_ROLES: { value: UserRole; label: string }[] = [
    { value: 'mdrrmo', label: 'MDRRMO' },
    { value: 'tourism', label: 'Tourism Office' },
    { value: 'researcher', label: 'Researcher' },
    { value: 'volunteer', label: 'Volunteer' },
];

export interface LoginFormData {
    email: string;
    password: string;
    rememberMe: boolean;
}

export interface RegisterFormData {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    role: UserRole | '';
    organization: string;
}

export interface ForgotPasswordFormData {
    email: string;
}

export interface ResetPasswordFormData {
    password: string;
    confirmPassword: string;
}

export interface ValidationError {
    field: string;
    message: string;
}

export type PasswordStrength = 'weak' | 'fair' | 'strong' | 'very-strong';

export interface FieldValidation {
    isValid: boolean;
    message: string;
}
