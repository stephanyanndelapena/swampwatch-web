/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Volume2, Calendar, ShieldCheck, Tag, Flag, AlertTriangle, Edit3, Bird } from 'lucide-react';
import { getSafeAudioUrl } from '@/lib/audioUtils';

interface BirdModalData {
    id?: string;
    common_name: string;
    scientific_name: string;
    image_url: string;
    description: string;
    confidence?: number;
    created_at?: string;
    vocal_url?: string;
    audio_url?: string;
    statusLabel?: string; // e.g. "Vulnerable native" for regional trends
    logged_by?: string;
    log_count?: number;
    swampwatch_count?: number;
    ebird_count?: number;
    is_edited?: boolean;
}

interface BirdDetailModalProps {
    isOpen: boolean;
    onClose: () => void;
    data: BirdModalData | null;
    onFlag?: (id: string) => void;
}

export default function BirdDetailModal({ isOpen, onClose, data, onFlag }: BirdDetailModalProps) {
    const [imageError, setImageError] = useState(false);
    const [audioError, setAudioError] = useState(false);
    const [prevData, setPrevData] = useState<BirdModalData | null>(null);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (data !== prevData) {
        setPrevData(data);
        setImageError(false);
        setAudioError(false);
    }

    // No client-side Xeno-Canto requests or calculations. Bound directly to Supabase audio_url property.

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };

        if (isOpen) {
            window.addEventListener('keydown', handleKeyDown);
            // Disable background scrolling
            document.body.style.overflow = 'hidden';
        }

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = 'unset';
        };
    }, [isOpen, onClose]);

    if (!isOpen || !data || !mounted) return null;

    return createPortal(
        <div 
            onClick={onClose}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in"
        >
            <div 
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-3xl overflow-hidden shadow-2xl border border-sw-gray-200 max-w-2xl w-full max-h-[90vh] flex flex-col animate-scale-in"
                style={{ padding: 0, margin: 0, overflow: 'hidden', width: '100%', boxSizing: 'border-box' }}
            >
                {/* Hero Image Container */}
                <div 
                    className="relative h-56 sm:h-72 w-full bg-sw-gray-100 shrink-0" 
                    style={{ width: '100%', margin: 0, padding: 0, overflow: 'hidden', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}
                >
                    {imageError || !data.image_url ? (
                        <div 
                            style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: 0, padding: 0 }} 
                            className="bg-sw-primary/10 text-sw-primary font-bold text-4xl"
                        >
                            {data.common_name ? data.common_name.charAt(0).toUpperCase() : 'B'}
                        </div>
                    ) : (
                        <img 
                            src={data.image_url} 
                            alt={data.common_name} 
                            onError={() => setImageError(true)}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%', display: 'block', margin: 0, padding: 0 }}
                            className="w-full h-full object-cover"
                        />
                    )}
                    
                    {/* Floating Close Button */}
                    <button 
                        onClick={onClose}
                        className="absolute top-4 right-4 bg-black/50 hover:bg-black/70 text-white rounded-full p-2 backdrop-blur-sm transition-colors cursor-pointer"
                        style={{ position: 'absolute', zIndex: 10 }}
                    >
                        <X className="w-5 h-5" />
                    </button>

                    {/* Sourcing Stats/Badges overlaid at the bottom of hero */}
                    <div 
                        className="absolute bottom-3 sm:bottom-4 left-3 sm:left-4 right-3 sm:right-4 flex flex-wrap gap-1.5 sm:gap-2"
                        style={{ position: 'absolute', zIndex: 10 }}
                    >
                        {(data.is_edited || (data.description && (data.description.toLowerCase().includes('edited & verified by admin') || data.description.toLowerCase().includes('edited by admin')))) && (
                            <span className="bg-amber-600/95 text-white text-xs font-bold px-3 py-1 rounded-full shadow-sm flex items-center gap-1.5 backdrop-blur-sm border border-amber-400/40">
                                <Edit3 className="w-3.5 h-3.5" />
                                Edited Bird Log
                            </span>
                        )}

                        {data.log_count !== undefined && (
                            <span className="bg-emerald-600/90 text-white text-xs font-bold px-3 py-1 rounded-full shadow-sm flex items-center gap-1.5 backdrop-blur-sm border border-emerald-400/40">
                                <Bird className="w-3.5 h-3.5" />
                                <span>{data.log_count} {data.log_count === 1 ? 'Sighting Log' : 'Sighting Logs'}</span>
                                {(data.swampwatch_count !== undefined || data.ebird_count !== undefined) && (
                                    <span className="text-[10px] text-emerald-100 font-semibold bg-emerald-700/60 px-1.5 py-0.5 rounded-full ml-1">
                                        {data.swampwatch_count || 0} SW • {data.ebird_count || 0} eBird
                                    </span>
                                )}
                            </span>
                        )}

                        {data.confidence !== undefined ? (
                            <span className="bg-green-500/90 text-white text-xs font-bold px-3 py-1 rounded-full shadow-sm flex items-center gap-1.5 backdrop-blur-sm">
                                <ShieldCheck className="w-4 h-4" />
                                {Math.round(data.confidence)}% Match
                            </span>
                        ) : data.statusLabel ? (
                            <span className="bg-sw-primary/90 text-white text-xs font-bold px-3 py-1 rounded-full shadow-sm flex items-center gap-1.5 backdrop-blur-sm">
                                <Tag className="w-4 h-4" />
                                {data.statusLabel}
                            </span>
                        ) : null}

                        {data.created_at && (
                            <span className="bg-black/60 text-white text-[11px] font-medium px-3 py-1 rounded-full shadow-sm flex items-center gap-1.5 backdrop-blur-sm">
                                <Calendar className="w-3.5 h-3.5" />
                                {new Date(data.created_at).toLocaleDateString(undefined, {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                })}
                            </span>
                        ) }
                    </div>
                </div>

                {/* Modal Body (Scrollable) */}
                <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-6 flex-1 text-left">
                    <div className="flex justify-between items-start">
                        <div>
                            <h2 className="text-2xl font-extrabold text-sw-gray-900 leading-tight">
                                {data.common_name}
                            </h2>
                            <p className="text-sm italic text-sw-gray-500 mt-1">{data.scientific_name}</p>
                            {data.logged_by && (
                                <p className="text-xs text-sw-gray-400 mt-2 font-medium">
                                    Logged by: <span className="text-[#7B2424] font-semibold">{data.logged_by}</span>
                                </p>
                            )}
                        </div>
                        {data.id && onFlag && (
                            <button 
                                onClick={(e) => { e.stopPropagation(); onFlag(data.id!); onClose(); }}
                                className="p-2 text-sw-gray-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors flex items-center gap-1.5"
                                title="Flag as incorrect"
                            >
                                <Flag className="w-5 h-5" />
                            </button>
                        )}
                    </div>

                    {(() => {
                        const getSightingNoteAndDescription = (fullDescription: string) => {
                            if (fullDescription && fullDescription.startsWith('[NOTE:')) {
                                const closeBracketIndex = fullDescription.indexOf(']');
                                if (closeBracketIndex !== -1) {
                                    const note = fullDescription.slice(6, closeBracketIndex).trim();
                                    const description = fullDescription.slice(closeBracketIndex + 1).trim();
                                    return { note, description };
                                }
                            }
                            return { note: null, description: fullDescription || '' };
                        };

                        const { note, description } = getSightingNoteAndDescription(data.description);
                        return (
                            <div className="space-y-4">
                                {note && (
                                    note.toLowerCase().includes('edited') || note.toLowerCase().includes('verified by admin') ? (
                                        <div className="p-4 rounded-2xl border bg-emerald-50 border-emerald-200 text-emerald-950 text-xs leading-relaxed font-semibold flex items-start gap-3 shadow-2xs">
                                            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                                            <div className="space-y-0.5">
                                                <span className="font-extrabold block text-emerald-900 uppercase tracking-wider text-[10px]">
                                                    Verified &amp; Corrected Sighting
                                                </span>
                                                <span className="text-[11px] text-emerald-800">{note}</span>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className={`p-4 rounded-2xl border text-xs leading-relaxed font-semibold flex items-start gap-2.5 ${
                                            note.toLowerCase().includes('low confidence') || note.toLowerCase().includes('uncertain')
                                                ? 'bg-rose-50 border-rose-150 text-rose-800'
                                                : 'bg-amber-50 border-amber-150 text-amber-800'
                                        }`}>
                                            <AlertTriangle className={`w-4.5 h-4.5 shrink-0 mt-0.5 ${
                                                note.toLowerCase().includes('low confidence') || note.toLowerCase().includes('uncertain')
                                                    ? 'text-rose-500'
                                                    : 'text-amber-500'
                                            }`} />
                                            <span>{note}</span>
                                        </div>
                                    )
                                )}
                                <div className="space-y-3">
                                    <h4 className="font-extrabold text-sw-gray-400 uppercase tracking-widest text-[11px]">
                                        ECOLOGICAL BEHAVIOR &amp; HABITAT
                                    </h4>
                                    <p className="text-sm text-sw-gray-700 leading-relaxed bg-sw-gray-50 p-4 rounded-2xl border border-sw-gray-100 whitespace-pre-line">
                                        {description}
                                    </p>
                                </div>
                            </div>
                        );
                    })()}

                    {/* Dynamic Vocal Recording — only shown for feed logs that have an audio source */}
                    {(() => {
                        const safeAudioUrl = getSafeAudioUrl(data.audio_url || data.vocal_url);
                        if (!safeAudioUrl) return null;

                        return (
                            <div className="space-y-2 border-t border-sw-gray-150 pt-5">
                                <span className="text-[10px] font-extrabold text-sw-gray-400 uppercase tracking-widest flex items-center gap-1">
                                    <Volume2 className="w-4 h-4 text-sw-gray-500" />
                                    VOCAL AUDIO RECORDING
                                </span>
                                {!audioError ? (
                                    <audio
                                        controls
                                        playsInline
                                        preload="metadata"
                                        src={safeAudioUrl}
                                        onError={() => setAudioError(true)}
                                        className="w-full mt-1.5"
                                    >
                                        <source src={safeAudioUrl} type="audio/mpeg" />
                                        <source src={safeAudioUrl} type="audio/wav" />
                                        Your browser does not support audio playback.
                                    </audio>
                                ) : (
                                    <div className="flex items-center gap-2 p-3 bg-sw-gray-50 rounded-xl border border-sw-gray-150 text-xs text-sw-gray-500 mt-1.5">
                                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                                        <span>Audio recording stream temporarily unavailable or unsupported on this device.</span>
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                </div>
            </div>
        </div>,
        document.body
    );
}
