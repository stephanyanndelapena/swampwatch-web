import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'SwampWatch — Authentication',
    description: 'Sign in or create an account to access SwampWatch ecosystem monitoring tools.',
};

export default function AuthGroupLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return <>{children}</>;
}
