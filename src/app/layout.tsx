import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
    variable: "--font-inter",
    subsets: ["latin"],
    weight: ["300", "400", "500", "600", "700", "800"],
    display: "swap",
});

export const metadata: Metadata = {
    title: "SwampWatch — Intelligent Ecosystem Monitoring",
    description:
        "SwampWatch: Intelligent Ecosystem Monitoring and Image-Based Bird Tracking System for Candaba Swamp, Pampanga, Philippines.",
    icons: {
        icon: "/assets/logo.png",
        shortcut: "/assets/logo.png",
        apple: "/assets/logo.png",
    },
};

import Script from "next/script";
import ThemeSyncer from "@/components/layout/ThemeSyncer";

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
            <head>
                <Script
                    id="swampwatch-theme-init"
                    strategy="beforeInteractive"
                    dangerouslySetInnerHTML={{
                        __html: `
                            try {
                                var local = localStorage.getItem('swampwatch_settings');
                                if (local) {
                                    var settings = JSON.parse(local);
                                    if (settings.theme === 'dark') {
                                        document.documentElement.classList.add('dark');
                                    } else {
                                        document.documentElement.classList.remove('dark');
                                    }
                                }
                            } catch (e) {}
                        `
                    }}
                />
            </head>
            <body className="min-h-full flex flex-col font-sans">
                <ThemeSyncer />
                {children}
            </body>
        </html>
    );
}
