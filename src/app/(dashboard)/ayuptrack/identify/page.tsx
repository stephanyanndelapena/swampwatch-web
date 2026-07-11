'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import useSWR from 'swr';
import {
    Bird, Upload, Check, Activity, Clock,
    Database, FileText, Volume2, Music
} from 'lucide-react';
import { createClient } from '@/app/lib/supabase/client';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { showToast } from '@/components/ui/Toast';
import BirdDetailModal from '@/components/ui/BirdDetailModal';
import { resolveMedia } from '@/lib/media/aggregator';

const fetcherWithToken = async ([url, token]: [string, string]) => {
    const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    return res.json();
};

interface IdentificationLog {
    id: string;
    user_id: string;
    user_name?: string;
    image_url: string;
    common_name: string;
    scientific_name: string;
    confidence: number;
    description: string;
    vocal_url: string;
    audio_url?: string;
    status: 'pending' | 'accepted' | 'rejected';
    created_at: string;
    latitude?: number | null;
    longitude?: number | null;
}

// Regional trends mockup cards for Candaba Swamp famous species with high-quality Wikimedia images
const REGIONAL_TRENDS = [
    {
        name: 'Philippine Duck',
        sciName: 'Anas luzonica',
        desc: 'Vulnerable native wild duck endemic to the Philippines, inhabiting marshlands.',
        imageUrl: '/assets/birds/philippine-duck.png',
        statusLabel: 'Vulnerable native'
    },
    {
        name: 'Great Egret',
        sciName: 'Ardea alba',
        desc: 'Majestic white wading bird commonly foraging in shallow wetland margins.',
        imageUrl: '/assets/birds/great-egret.png',
        statusLabel: 'Commonly foraging'
    },
    {
        name: 'Purple Swamphen',
        sciName: 'Porphyrio porphyrio',
        desc: 'Distinctive large blue-purple rail with a bright red bill and frontal shield.',
        imageUrl: '/assets/birds/purple-swamphen.png',
        statusLabel: 'Resident breeder'
    },
    {
        name: 'Black-crowned Night Heron',
        sciName: 'Nycticorax night-heron',
        desc: 'Medium-sized nocturnal heron, roosting in wetland trees during the day.',
        imageUrl: '/assets/birds/black-crowned-night-heron.png',
        statusLabel: 'Nocturnal native'
    }
];

function BirdImageWithFallback({ 
    src, 
    alt, 
    className, 
    style,
    fallbackLetter 
}: { 
    src: string; 
    alt: string; 
    className?: string; 
    style?: React.CSSProperties;
    fallbackLetter: string;
}) {
    const [error, setError] = useState(false);

    if (error || !src) {
        return (
            <div 
                className={`bg-sw-primary/10 text-sw-primary flex items-center justify-center font-bold border border-sw-primary/20 ${className}`}
                style={style}
            >
                {fallbackLetter}
            </div>
        );
    }

    return (
        <img
            src={src}
            alt={alt}
            onError={() => setError(true)}
            className={className}
            style={style}
        />
    );
}

interface SelectedBirdData {
    common_name: string;
    scientific_name: string;
    image_url: string;
    description: string;
    confidence?: number;
    created_at?: string;
    vocal_url?: string;
    audio_url?: string;
    statusLabel?: string;
    logged_by?: string;
}

interface RegionalTrendBird {
    name: string;
    sciName: string;
    desc: string;
    imageUrl: string;
    statusLabel: string;
}

export default function AyupTrackIdentifyPage() {
    // Auth token
    const [token, setToken] = useState<string>('');

    // Modal Control States
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedBird, setSelectedBird] = useState<SelectedBirdData | null>(null);

    // Upload & Pipeline States
    const [dragActive, setDragActive] = useState(false);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [processing, setProcessing] = useState(false);
    const [classificationResult, setClassificationResult] = useState<IdentificationLog | null>(null);

    // Dynamic Regional Trends Images State
    const [trendImages, setTrendImages] = useState<Record<string, string>>({});

    useEffect(() => {
        const fetchTrendImages = async () => {
            const resolved: Record<string, string> = {};
            for (const bird of REGIONAL_TRENDS) {
                try {
                    const media = await resolveMedia(bird.sciName);
                    if (media.photoUrl) {
                        resolved[bird.sciName] = media.photoUrl;
                    }
                } catch (e) {
                    console.error('Failed to resolve trend image for', bird.name, e);
                }
            }
            setTrendImages(resolved);
        };
        fetchTrendImages();
    }, []);
    
    // Geolocation States
    const [latitude, setLatitude] = useState<number | null>(null);
    const [longitude, setLongitude] = useState<number | null>(null);
    
    const fileInputRef = useRef<HTMLInputElement>(null);

    const captureCoordinates = useCallback(() => {
        if (!navigator.geolocation) {
            showToast('info', 'Geolocation is not supported by your browser.');
            return;
        }

        const onSuccess = (position: GeolocationPosition) => {
            setLatitude(position.coords.latitude);
            setLongitude(position.coords.longitude);
            console.log('GPS Coordinates Captured:', position.coords.latitude, position.coords.longitude);
        };

        const onError = (error: GeolocationPositionError) => {
            console.warn('Geolocation capture failed with high accuracy:', error.message);
            // Fallback to low accuracy (IP/Wi-Fi triangulation)
            navigator.geolocation.getCurrentPosition(
                onSuccess,
                (fallbackError) => {
                    console.error('Geolocation capture failed entirely:', fallbackError.message);
                    showToast('info', 'Location access is required to plot your sighting on the map grid. Please allow location permissions.');
                },
                { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
            );
        };

        navigator.geolocation.getCurrentPosition(
            onSuccess,
            onError,
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
        );
    }, []);

    // Pre-fetch device coordinates on mount
    useEffect(() => {
        captureCoordinates();
    }, [captureCoordinates]);

    // Load auth session
    useEffect(() => {
        const fetchSession = async () => {
            try {
                const supabase = createClient();
                const { data: { session } } = await supabase.auth.getSession();
                if (session) {
                    setToken(session.access_token);
                }
            } catch (e) {
                console.error('Error reading auth session:', e);
            }
        };
        fetchSession();
    }, []);

    // SWR Fetching: Accepted Logs
    const { data: acceptedLogs, mutate: mutateAccepted, isValidating: loadingAccepted } = useSWR<IdentificationLog[]>(
        token ? ['/api/ayuptrack/logs?status=accepted', token] : null,
        fetcherWithToken
    );

    // Dynamic metrics calculation
    const todayLogsCount = Array.isArray(acceptedLogs)
        ? acceptedLogs.filter(log => {
            const todayStr = new Date().toISOString().split('T')[0];
            return log.created_at.startsWith(todayStr);
        }).length
        : 0;

    const totalAcceptedCount = Array.isArray(acceptedLogs) ? acceptedLogs.length : 0;
    
    const avgConfidence = Array.isArray(acceptedLogs) && acceptedLogs.length > 0
        ? Math.round(acceptedLogs.reduce((acc, log) => acc + Number(log.confidence), 0) / acceptedLogs.length)
        : 0;

    // Drag and Drop Handlers
    const handleDrag = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'dragenter' || e.type === 'dragover') {
            setDragActive(true);
        } else if (e.type === 'dragleave') {
            setDragActive(false);
        }
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);

        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            const file = e.dataTransfer.files[0];
            if (file.type.startsWith('image/')) {
                setSelectedFile(file);
                setPreviewUrl(URL.createObjectURL(file));
                setClassificationResult(null);
                captureCoordinates();
            } else {
                showToast('error', 'Please upload a valid image file.');
            }
        }
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setSelectedFile(file);
            setPreviewUrl(URL.createObjectURL(file));
            setClassificationResult(null);
            captureCoordinates();
        }
    };

    const triggerFileInput = () => {
        fileInputRef.current?.click();
    };

    // Run AI Classification Pipeline
    const handleIdentify = async () => {
        if (!selectedFile || !token) return;

        setProcessing(true);
        setClassificationResult(null);

        const formData = new FormData();
        formData.append('file', selectedFile);
        if (latitude !== null) formData.append('latitude', String(latitude));
        if (longitude !== null) formData.append('longitude', String(longitude));

        try {
            const res = await fetch('/api/ayuptrack/identify', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });

            const data = await res.json();

            if (res.status === 200 && data.success) {
                setClassificationResult(data.log);
                showToast('success', 'Bird identified successfully! Sighting added to public feed.');
                mutateAccepted(); // immediately refresh public feed
            } else {
                showToast('error', data.error || 'Failed to analyze the bird image.');
            }
        } catch (err) {
            console.error('Classification error:', err);
            showToast('error', 'A network error occurred while running AI analysis.');
        } finally {
            setProcessing(false);
        }
    };

    // Click handler for Regional Trends Cards
    const handleTrendClick = (bird: RegionalTrendBird) => {
        setSelectedBird({
            common_name: bird.name,
            scientific_name: bird.sciName,
            image_url: bird.imageUrl,
            description: bird.desc,
            statusLabel: bird.statusLabel
        });
        setIsModalOpen(true);
    };

    // Click handler for Public Feed Cards
    const handleFeedClick = (log: IdentificationLog) => {
        setSelectedBird({
            common_name: log.common_name,
            scientific_name: log.scientific_name,
            image_url: log.image_url,
            description: log.description,
            confidence: log.confidence,
            created_at: log.created_at,
            vocal_url: log.vocal_url,
            audio_url: log.audio_url,
            logged_by: log.user_name
        });
        setIsModalOpen(true);
    };

    const resetUpload = () => {
        setSelectedFile(null);
        setPreviewUrl(null);
        setClassificationResult(null);
        setLatitude(null);
        setLongitude(null);
    };

    return (
        <div className="space-y-8 pb-16 animate-fade-in-up">
            {/* Header section */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sw-gray-150 pb-5">
                <div>
                    <h1 className="text-3xl font-extrabold text-sw-gray-900 tracking-tight flex items-center gap-2">
                        <Bird className="text-sw-primary w-8 h-8 shrink-0" />
                        AyupTrack AI Sighting Log
                    </h1>
                    <p className="text-sm text-sw-gray-500 mt-2">
                        Upload bird images to run the Gemini multi-modal vision taxonomical classifier pipeline.
                    </p>
                </div>
            </div>

            {/* Main workflow content */}
            <div className="space-y-10">
                
                {/* A. Top Metrics Strip */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Species Documented Today */}
                    <div className="bg-white rounded-xl border border-sw-gray-150 p-5 flex items-center justify-between shadow-sm">
                        <div className="space-y-1">
                            <span className="text-[10px] font-extrabold text-sw-gray-400 uppercase tracking-widest leading-none">Documented Today</span>
                            <div className="text-3xl font-extrabold text-sw-gray-900">{loadingAccepted ? '...' : todayLogsCount}</div>
                            <p className="text-[10px] text-sw-gray-500">Avian records logged today</p>
                        </div>
                        <div className="w-12 h-12 bg-sw-primary/10 rounded-full flex items-center justify-center text-sw-primary shrink-0">
                            <Clock className="w-6 h-6" />
                        </div>
                    </div>

                    {/* Global Database Records */}
                    <div className="bg-white rounded-xl border border-sw-gray-150 p-5 flex items-center justify-between shadow-sm">
                        <div className="space-y-1">
                            <span className="text-[10px] font-extrabold text-sw-gray-400 uppercase tracking-widest leading-none">Ecosystem Records</span>
                            <div className="text-3xl font-extrabold text-sw-gray-900">{loadingAccepted ? '...' : totalAcceptedCount}</div>
                            <p className="text-[10px] text-sw-gray-500">Total approved public logs</p>
                        </div>
                        <div className="w-12 h-12 bg-blue-50 rounded-full flex items-center justify-center text-[#2563EB] shrink-0">
                            <Database className="w-6 h-6" />
                        </div>
                    </div>

                    {/* AI Pipeline Accuracy */}
                    <div className="bg-white rounded-xl border border-sw-gray-150 p-5 flex items-center justify-between shadow-sm">
                        <div className="space-y-1">
                            <span className="text-[10px] font-extrabold text-sw-gray-400 uppercase tracking-widest leading-none">AI Log Accuracy</span>
                            <div className="text-3xl font-extrabold text-sw-gray-900">{loadingAccepted ? '...' : `${avgConfidence}%`}</div>
                            <p className="text-[10px] text-sw-gray-500">Average classification trust</p>
                        </div>
                        <div className="w-12 h-12 bg-green-50 rounded-full flex items-center justify-center text-sw-success shrink-0">
                            <Activity className="w-6 h-6" />
                        </div>
                    </div>
                </div>

                {/* B. Upload Dropzone & AI Pipeline Visualizer */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                    
                    {/* Upload Dropzone Side */}
                    <div className="lg:col-span-7 space-y-6">
                        <div className="bg-white rounded-2xl border border-sw-gray-150 p-6 shadow-sm space-y-6">
                            <div className="border-b border-sw-gray-100 pb-3">
                                <h3 className="font-bold text-sw-gray-900 text-md tracking-tight flex items-center gap-2">
                                    <Upload className="w-4.5 h-4.5 text-sw-primary" />
                                    Upload Specimen Photo
                                </h3>
                            </div>

                            {/* Interactive Drag/Drop Zone */}
                            <div
                                onDragEnter={handleDrag}
                                onDragOver={handleDrag}
                                onDragLeave={handleDrag}
                                onDrop={handleDrop}
                                onClick={triggerFileInput}
                                className={`relative border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center transition-all cursor-pointer min-h-[220px] ${
                                    dragActive
                                        ? 'border-sw-primary bg-sw-primary/5'
                                        : previewUrl
                                            ? 'border-sw-gray-300 bg-sw-gray-50/20'
                                            : 'border-sw-gray-250 hover:bg-sw-gray-50/50'
                                }`}
                            >
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={handleFileChange}
                                    className="hidden"
                                />

                                {previewUrl ? (
                                    <div className="relative w-full max-h-[280px] flex items-center justify-center rounded-xl overflow-hidden shadow-inner">
                                        <img
                                            src={previewUrl}
                                            alt="Preview"
                                            className="max-h-[260px] max-w-full object-contain rounded-lg"
                                        />
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center gap-3 text-center">
                                        <div className="w-12 h-12 bg-sw-primary/10 rounded-full flex items-center justify-center text-sw-primary">
                                            <Upload className="w-6 h-6" />
                                        </div>
                                        <div>
                                            <span className="text-xs font-bold text-sw-gray-800">Drag Specimen Image Here</span>
                                            <p className="text-[10px] text-sw-gray-400 mt-1">Accepts PNG, JPG, or WEBP up to 5MB</p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Active upload actions */}
                            {selectedFile && (
                                <div className="flex items-center gap-3 pt-2">
                                    <button
                                        onClick={handleIdentify}
                                        disabled={processing || !token}
                                        className="flex-1 bg-sw-primary hover:bg-sw-primary-dark text-white font-bold py-2.5 rounded-xl shadow-md transition-all duration-300 flex items-center justify-center gap-2 text-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        {processing ? (
                                            <>
                                                <Activity className="w-4 h-4 animate-spin" />
                                                Running AI Taxonomy Parser...
                                            </>
                                        ) : (
                                            <>
                                                <Bird className="w-4 h-4" />
                                                Execute Identification Pipeline
                                            </>
                                        )}
                                    </button>
                                    <button
                                        onClick={resetUpload}
                                        disabled={processing}
                                        className="px-4 py-2.5 bg-sw-gray-100 hover:bg-sw-gray-200 border border-sw-gray-200 text-sw-gray-600 font-bold rounded-xl text-xs transition-colors cursor-pointer"
                                    >
                                        Reset
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Pipeline Result Panel Side */}
                    <div className="lg:col-span-5">
                        {classificationResult ? (
                            <div className="bg-gradient-to-br from-white to-sw-gray-50/55 rounded-2xl border border-sw-gray-150 p-6 shadow-sm space-y-4 animate-fade-in">
                                <div className="border-b border-sw-gray-100 pb-3 flex justify-between items-center">
                                    <span className="font-extrabold text-xs text-sw-success uppercase tracking-widest flex items-center gap-1.5">
                                        <Check className="w-4 h-4" /> Classification Success
                                    </span>
                                    <span className="bg-green-50 text-sw-success text-[10px] font-bold px-2 py-0.5 rounded border border-green-200">
                                        {classificationResult.confidence}% match
                                    </span>
                                </div>

                                <div className="space-y-3 text-left">
                                    <div>
                                        <h4 className="font-extrabold text-sw-gray-900 text-lg leading-tight">{classificationResult.common_name}</h4>
                                        <p className="italic text-xs text-sw-gray-500 mt-1">{classificationResult.scientific_name}</p>
                                    </div>

                                    <p className="text-xs text-sw-gray-600 leading-relaxed pt-1 border-t border-sw-gray-100">
                                        {classificationResult.description}
                                    </p>

                                    {/* Vocal Recording Playback */}
                                    {classificationResult.vocal_url && (
                                        <div className="pt-2">
                                            <span className="text-[10px] font-extrabold text-sw-gray-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                                                <Music className="w-3.5 h-3.5" />
                                                Vocal Playback Sound
                                            </span>
                                            <div className="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-sw-gray-150 shadow-sm mt-1">
                                                <Volume2 className="w-4 h-4 text-sw-gray-500 shrink-0" />
                                                <audio src={classificationResult.vocal_url} controls className="h-8 flex-1 text-xs" />
                                            </div>
                                        </div>
                                    )}

                                    <div className="bg-green-50 border border-green-100 text-green-800 rounded-xl p-3.5 text-[10px] leading-normal flex items-start gap-2 mt-4">
                                        <Check className="w-4 h-4 shrink-0 mt-0.5 text-sw-success" />
                                        <span>
                                            This log is **Approved** and has been added directly to the public explore feed.
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ) : processing ? (
                            <div className="bg-white rounded-2xl border border-sw-gray-150 p-8 shadow-sm flex flex-col items-center justify-center text-center space-y-4 min-h-[300px]">
                                <div className="w-10 h-10 border-4 border-sw-primary border-t-transparent rounded-full animate-spin"></div>
                                <div>
                                    <h4 className="font-bold text-sw-gray-800 text-sm">Gemini Multimodal Sighting Query</h4>
                                    <p className="text-[10px] text-sw-gray-400 mt-1 max-w-[200px] mx-auto">
                                        Extracting taxonomical features, matching against eBird and fetching audio playbacks.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-white rounded-2xl border border-sw-gray-150 p-6 shadow-sm min-h-[300px] flex flex-col justify-between">
                                {/* Regional trends grid */}
                                <div>
                                    <h3 className="font-bold text-sw-gray-900 text-xs uppercase tracking-wider mb-3 flex items-center gap-1.5">
                                        <Activity className="w-4 h-4 text-sw-primary" />
                                        Candaba Swamp Regional Trends
                                    </h3>
                                    <div className="grid grid-cols-2 gap-3">
                                        {REGIONAL_TRENDS.map((bird) => {
                                            const resolvedPic = trendImages[bird.sciName] || bird.imageUrl;
                                            return (
                                                <div 
                                                    key={bird.name} 
                                                    onClick={() => handleTrendClick({
                                                        ...bird,
                                                        imageUrl: resolvedPic
                                                    })}
                                                    className="p-3 bg-sw-gray-50/50 hover:bg-sw-gray-100 border border-sw-gray-200 rounded-xl space-y-2 cursor-pointer transition-all hover:shadow-sm"
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <BirdImageWithFallback 
                                                            src={resolvedPic} 
                                                            alt={bird.name}
                                                            className="w-10 h-10 rounded-full object-cover shrink-0 border border-sw-gray-200"
                                                            fallbackLetter={bird.name.charAt(0).toUpperCase()}
                                                        />
                                                        <div className="text-left min-w-0">
                                                            <span className="text-[11px] font-bold text-sw-gray-700 leading-tight block truncate">{bird.name}</span>
                                                            <span className="text-[9px] italic text-sw-gray-450 block truncate">{bird.sciName}</span>
                                                        </div>
                                                    </div>
                                                    <p className="text-[9px] text-sw-gray-500 leading-tight line-clamp-2 pt-1 border-t border-sw-gray-100 text-left">
                                                        {bird.desc}
                                                    </p>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                                <p className="text-[9px] text-sw-gray-400 italic leading-normal border-t border-sw-gray-100 pt-3 mt-4">
                                    Click any regional trend card above to view the species profile overlay.
                                </p>
                            </div>
                        )}
                    </div>

                </div>

                {/* C. Recent Identifications Feed (Accepted Public Listings) */}
                <div className="space-y-4">
                    <div className="border-b border-sw-gray-150 pb-3 flex items-center justify-between">
                        <h2 className="text-xl font-bold text-sw-gray-900 flex items-center gap-2">
                            <FileText className="text-sw-primary w-5.5 h-5.5 shrink-0" />
                            Public Identifications Feed
                        </h2>
                        <span className="text-xs font-semibold text-sw-gray-400">
                            Recent accepted logs verified by administrators
                        </span>
                    </div>

                    {loadingAccepted ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            <SkeletonLoader className="h-64 rounded-xl" />
                            <SkeletonLoader className="h-64 rounded-xl" />
                            <SkeletonLoader className="h-64 rounded-xl" />
                        </div>
                    ) : Array.isArray(acceptedLogs) && acceptedLogs.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {acceptedLogs.map((log) => (
                                <div 
                                    key={log.id} 
                                    onClick={() => handleFeedClick(log)}
                                    className="bg-white rounded-2xl border border-sw-gray-200 overflow-hidden shadow-sm flex flex-col justify-between h-full hover:shadow-md transition-shadow cursor-pointer group"
                                >
                                    
                                    {/* Sighting Image */}
                                    <div className="relative w-full h-44 bg-sw-gray-50 overflow-hidden flex items-center justify-center">
                                        <BirdImageWithFallback
                                            src={log.image_url}
                                            alt={log.common_name}
                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 text-3xl font-extrabold"
                                            fallbackLetter={log.common_name.charAt(0).toUpperCase()}
                                        />
                                    </div>

                                    {/* Content Block */}
                                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                                        <div className="space-y-2 text-left">
                                            <div className="flex justify-between items-start gap-2">
                                                <div>
                                                    <h3 className="font-bold text-sw-gray-900 text-sm leading-tight">{log.common_name}</h3>
                                                    <p className="italic text-[11px] text-sw-gray-500 mt-1">{log.scientific_name}</p>
                                                    <p className="text-[10px] text-sw-gray-400 mt-1">
                                                        Logged by: <span className="font-semibold text-sw-primary">{log.user_name || 'SwampWatch User'}</span>
                                                    </p>
                                                </div>
                                                <span className="bg-green-50 text-sw-success text-[9px] font-bold px-1.5 py-0.5 rounded border border-green-200 shrink-0">
                                                    {Math.round(log.confidence)}% score
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-sw-gray-600 leading-normal line-clamp-3">
                                                {log.description}
                                            </p>
                                        </div>

                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="bg-white rounded-2xl border border-sw-gray-250 p-12 text-center shadow-sm">
                            <Bird className="w-12 h-12 text-sw-gray-300 mx-auto mb-3" />
                            <h3 className="font-bold text-sw-gray-700">No Public Sightings Yet</h3>
                            <p className="text-xs text-sw-gray-400 mt-1">Upload a specimen image to submit the very first sighting log!</p>
                        </div>
                    )}
                </div>
            </div>

            {/* Reusable Bird Detail Overlay Modal */}
            <BirdDetailModal 
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                data={selectedBird}
            />

        </div>
    );
}
