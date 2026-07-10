import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import 'leaflet/dist/leaflet.css';


const inter = Inter({
    variable: "--font-inter",
    subsets: ["latin"],
    weight: ["300", "400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
    title: "SwampWatch — Intelligent Ecosystem Monitoring",
    description:
        "SwampWatch: Intelligent Ecosystem Monitoring and Image-Based Bird Tracking System for Candaba Swamp, Pampanga, Philippines.",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en" className={`${inter.variable} h-full antialiased`}>
            <body className="min-h-full flex flex-col font-sans">{children}</body>
        </html>
    );
}
