import ToastContainer from '@/components/ui/Toast';

interface AuthLayoutProps {
    children: React.ReactNode;
    title: string;
    subtitle?: string;
}

export default function AuthLayout({ children, title, subtitle }: AuthLayoutProps) {
    return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-sw-gray-50 px-4 py-8">
            <ToastContainer />

            <div className="w-full max-w-md animate-fade-in-up">
                {/* Branding */}
                <div className="text-center mb-8">
                    {/* Logo */}
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-sw-primary mb-4 shadow-lg shadow-red-900/20">
                        <svg width="36" height="36" viewBox="0 0 48 48" fill="none">
                            {/* Bird silhouette */}
                            <path
                                d="M12 36C12 36 14 28 20 24C22 22.5 24 22 24 22C24 22 20 20 18 16C16 12 18 8 22 8C24 8 26 10 26 10C26 10 28 8 30 8C34 8 36 12 34 16C32 20 28 22 28 22C28 22 30 22.5 32 24C38 28 40 36 40 36"
                                stroke="white"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                fill="none"
                            />
                            {/* Water ripples */}
                            <path d="M8 40C12 38 16 40 20 38C24 36 28 38 32 36C36 34 40 36 44 34" stroke="white" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
                            <path d="M6 44C10 42 14 44 18 42C22 40 26 42 30 40C34 38 38 40 42 38" stroke="white" strokeWidth="1.5" strokeLinecap="round" opacity="0.3" />
                        </svg>
                    </div>

                    <h1 className="text-2xl font-bold text-sw-gray-900 tracking-tight">
                        SwampWatch
                    </h1>
                    <p className="text-sm text-sw-gray-500 mt-1">
                        Intelligent Ecosystem Monitoring for Candaba Swamp
                    </p>
                </div>

                {/* Card */}
                <div className="bg-white rounded-2xl shadow-xl shadow-black/5 border border-sw-gray-200/60 p-8">
                    <div className="text-center mb-6">
                        <h2 className="text-xl font-semibold text-sw-gray-900">{title}</h2>
                        {subtitle && (
                            <p className="text-sm text-sw-gray-500 mt-1">{subtitle}</p>
                        )}
                    </div>

                    {children}
                </div>

                {/* Footer */}
                <p className="text-center text-xs text-sw-gray-400 mt-6" suppressHydrationWarning>
                    &copy; {new Date().getFullYear()} SwampWatch &mdash; Candaba, Pampanga, Philippines
                </p>
            </div>
        </div>
    );
}
