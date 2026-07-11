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
            <div className="w-full md:w-[55%] lg:w-[50%] flex flex-col justify-center items-center px-8 py-12 lg:px-20 min-h-screen bg-white">
                <div className="w-full max-w-md animate-fade-in-up">
                    
                    {/* Branding Header */}
                    <div className="flex items-center gap-5 mb-10">
                        <div className="w-24 h-28 flex-shrink-0">
                            <Image 
                                src={logoImg} 
                                alt="SwampWatch Logo" 
                                className="w-full h-full object-contain" 
                                priority
                            />
                        </div>
                        <div className="flex flex-col justify-center">
                            <h1 className="text-5xl font-extrabold text-[#7B0000] dark:text-[#ffffff] leading-none tracking-tight">SwampWatch</h1>
                            <p className="text-[12px] font-bold text-sw-gray-500 tracking-[0.24em] mt-2 uppercase leading-none">CANDABA SWAMP</p>
                        </div>
                    </div>

                    {/* Page Title & Subtitle (Restored for non-login auth pages) */}
                    {title && title !== "Welcome Back" && (
                        <div className="mb-6 animate-fade-in">
                            <h2 className="text-2xl font-bold text-sw-gray-900 tracking-tight">{title}</h2>
                            {subtitle && (
                                <p className="text-sm text-sw-gray-500 mt-1">{subtitle}</p>
                            )}
                        </div>
                    )}

                    {/* Form Fields (Children) */}
                    <div>
                        {children}
                    </div>

                    {/* Footer */}
                    <p className="text-center text-xs text-sw-gray-400 mt-12" suppressHydrationWarning>
                        &copy; {new Date().getFullYear()} SwampWatch &mdash; Candaba, Pampanga, Philippines
                    </p>
                </div>
            </div>
        </div>
    );
}
