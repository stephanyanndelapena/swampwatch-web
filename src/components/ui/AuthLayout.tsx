import ToastContainer from '@/components/ui/Toast';
import Image from 'next/image';
import bgImg from '@/assets/bg.jpg';
import logoImg from '@/assets/logo.png';

interface AuthLayoutProps {
    children: React.ReactNode;
    title: string;
    subtitle?: string;
}

export default function AuthLayout({ children, title, subtitle }: AuthLayoutProps) {
    return (
        <div className="min-h-screen w-full flex bg-white font-sans">
            <ToastContainer />

            {/* Left Column: Ambient Tinted Image */}
            <div className="hidden md:block w-[45%] lg:w-[50%] relative min-h-screen">
                <Image 
                    src={bgImg} 
                    alt="Candaba Swamp Background" 
                    fill 
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover"
                    priority
                />
                {/* Overlay to give the warm, sepia/maroon tint seen in the mockup */}
                <div className="absolute inset-0 bg-[#7B0000]/12 mix-blend-multiply" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#2c0000]/40 via-transparent to-transparent" />
            </div>

            {/* Right Column: Clean Content Area */}
            <div className="w-full md:w-[55%] lg:w-[50%] flex flex-col justify-center items-center px-4 sm:px-8 py-8 sm:py-12 lg:px-20 min-h-screen bg-white dark:bg-sw-gray-950">
                <div className="w-full max-w-md animate-fade-in-up">
                    
                    {/* Branding Header */}
                    <div className="flex items-center gap-3 sm:gap-5 mb-6 sm:mb-10">
                        <div className="w-14 h-16 sm:w-20 sm:h-24 md:w-24 md:h-28 flex-shrink-0 relative">
                            <Image 
                                src={logoImg} 
                                alt="SwampWatch Logo" 
                                className="w-full h-full object-contain" 
                                priority
                            />
                        </div>
                        <div className="flex flex-col justify-center min-w-0">
                            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-brand-title leading-none tracking-tight">
                                SwampWatch
                            </h1>
                            <p className="text-[9px] sm:text-[11px] md:text-[12px] font-bold text-sw-gray-500 dark:text-sw-gray-400 tracking-[0.16em] sm:tracking-[0.24em] mt-1.5 sm:mt-2 uppercase leading-none">
                                CANDABA SWAMP
                            </p>
                        </div>
                    </div>

                    {/* Page Title & Subtitle (Restored for non-login auth pages) */}
                    {title && title !== "Welcome Back" && (
                        <div className="mb-6 animate-fade-in">
                            <h2 className="text-xl sm:text-2xl font-bold text-sw-gray-900 dark:text-white tracking-tight">{title}</h2>
                            {subtitle && (
                                <p className="text-xs sm:text-sm text-sw-gray-500 dark:text-sw-gray-400 mt-1">{subtitle}</p>
                            )}
                        </div>
                    )}

                    {/* Form Fields (Children) */}
                    <div>
                        {children}
                    </div>

                    {/* Footer */}
                    <p className="text-center text-xs text-sw-gray-400 dark:text-sw-gray-500 mt-8 sm:mt-12" suppressHydrationWarning>
                        &copy; {new Date().getFullYear()} SwampWatch &mdash; Candaba, Pampanga, Philippines
                    </p>
                </div>
            </div>
        </div>
    );
}
