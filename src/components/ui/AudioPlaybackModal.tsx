'use client';

import { useEffect, useRef } from 'react';
import { X, Volume2, Music } from 'lucide-react';
import { getSafeAudioUrl } from '@/lib/audioUtils';

interface AudioPlaybackModalProps {
    isOpen: boolean;
    onClose: () => void;
    commonName: string;
    scientificName: string;
    vocalUrl: string | null;
    isLoading: boolean;
}

export default function AudioPlaybackModal({
    isOpen,
    onClose,
    commonName,
    scientificName,
    vocalUrl,
    isLoading
}: AudioPlaybackModalProps) {
    const audioRef = useRef<HTMLAudioElement | null>(null);

    // Escape key listener
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };
        if (isOpen) {
            window.addEventListener('keydown', handleKeyDown);
            document.body.style.overflow = 'hidden';
        }
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = 'unset';
        };
    }, [isOpen, onClose]);

    // Explicit memory safety teardown on unmount or URL change
    useEffect(() => {
        return () => {
            if (audioRef.current) {
                console.log('AudioPlaybackModal: Pausing and clearing audio buffer stream for memory safety.');
                try {
                    audioRef.current.pause();
                    audioRef.current.src = '';
                    audioRef.current.load();
                } catch (e) {
                    console.error('AudioPlaybackModal: Teardown error:', e);
                }
            }
        };
    }, [isOpen, vocalUrl]);

    if (!isOpen) return null;

    return (
        <div 
            onClick={onClose}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[8px] animate-fade-in"
        >
            <div 
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-3xl p-6 shadow-2xl border border-sw-gray-200 max-w-md w-full flex flex-col items-center space-y-6 animate-scale-in"
            >
                {/* Header */}
                <div className="w-full flex justify-between items-center pb-3 border-b border-sw-gray-100 shrink-0">
                    <div className="text-left min-w-0">
                        <div className="text-[10px] font-extrabold text-[#7B0000] uppercase tracking-widest flex items-center gap-1.5 leading-normal py-0.5">
                            <Volume2 className="w-3.5 h-3.5 text-[#7B0000] shrink-0" />
                            <span>Audio Auditing Mode</span>
                        </div>
                        <h3 className="text-lg font-extrabold text-sw-gray-900 leading-tight mt-1 truncate">{commonName}</h3>
                        <p className="italic text-xs text-sw-gray-500 truncate">{scientificName}</p>
                    </div>
                    <button 
                        onClick={onClose}
                        className="bg-sw-gray-50 hover:bg-sw-gray-100 border border-sw-gray-150 text-sw-gray-600 rounded-full p-2 transition-colors cursor-pointer shrink-0 ml-4"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Body / Audio Player */}
                <div className="w-full bg-sw-gray-50/50 rounded-2xl border border-sw-gray-150 p-6 flex flex-col items-center justify-center min-h-[160px]">
                    {isLoading ? (
                        <div className="flex flex-col items-center gap-3">
                            <div className="w-8 h-8 border-4 border-[#7B0000] border-t-transparent rounded-full animate-spin"></div>
                            <span className="text-xs font-semibold text-sw-gray-500">Querying avian telemetry stream...</span>
                        </div>
                    ) : vocalUrl ? (
                        <div className="w-full space-y-5 text-center">
                            {/* Simple animated waveform */}
                            <div className="flex justify-center items-end gap-1.5 h-8">
                                <span className="w-1 bg-[#7B0000]/80 rounded-full animate-pulse h-5" />
                                <span className="w-1 bg-[#7B0000]/80 rounded-full animate-pulse h-7 delay-100" />
                                <span className="w-1 bg-[#7B0000]/80 rounded-full animate-pulse h-4 delay-200" />
                                <span className="w-1 bg-[#7B0000]/80 rounded-full animate-pulse h-8 delay-300" />
                                <span className="w-1 bg-[#7B0000]/80 rounded-full animate-pulse h-5 delay-500" />
                            </div>
                            {(() => {
                                const safeUrl = getSafeAudioUrl(vocalUrl);
                                return (
                                    <audio 
                                        ref={audioRef}
                                        src={safeUrl || undefined} 
                                        controls 
                                        playsInline
                                        preload="metadata"
                                        className="w-full h-9"
                                    >
                                        {safeUrl && <source src={safeUrl} type="audio/mpeg" />}
                                        {safeUrl && <source src={safeUrl} type="audio/wav" />}
                                        Your browser does not support audio playback.
                                    </audio>
                                );
                            })()}
                        </div>
                    ) : (
                        <div className="flex flex-col items-center text-center gap-2">
                            <Music className="w-8 h-8 text-sw-gray-300" />
                            <span className="text-xs text-sw-gray-400 font-medium">Vocal recording currently unavailable.</span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
