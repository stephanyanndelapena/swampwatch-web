'use client';

import Link from 'next/link';
import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import useSWR from 'swr';
import { MapPin, Search, Maximize2, Bird, Info, Check, Share2, UploadCloud, Flag, AlertTriangle, Clock, X, Upload, Activity, Database, FileText, Volume2, Music, LogIn, UserPlus } from 'lucide-react';
import { createClient } from '@/app/lib/supabase/client';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { showToast } from '@/components/ui/Toast';
import BirdDetailModal from '@/components/ui/BirdDetailModal';
import { resolveMedia } from '@/lib/media/aggregator';

const fetcherPublic = async (url: string) => {
    const res = await fetch(url);
    return res.json();
};

const fetcherWithToken = async ([url, token]: [string, string]) => {
    const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    return res.json();
};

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

async function compressImageIfNeeded(file: File, maxDimension = 1600, quality = 0.85): Promise<File> {
    if (!file.type.startsWith('image/')) return file;
    return new Promise((resolve) => {
        const img = new Image();
        const objectUrl = URL.createObjectURL(file);
        img.onload = () => {
            URL.revokeObjectURL(objectUrl);
            let { width, height } = img;
            
            if (width <= maxDimension && height <= maxDimension && file.size < 2 * 1024 * 1024) {
                resolve(file);
                return;
            }

            if (width > maxDimension || height > maxDimension) {
                if (width > height) {
                    height = Math.round((height * maxDimension) / width);
                    width = maxDimension;
                } else {
                    width = Math.round((width * maxDimension) / height);
                    height = maxDimension;
                }
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                resolve(file);
                return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            canvas.toBlob(
                (blob) => {
                    if (!blob) {
                        resolve(file);
                        return;
                    }
                    const compressedFile = new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".jpg", {
                        type: 'image/jpeg',
                        lastModified: Date.now()
                    });
                    resolve(compressedFile);
                },
                'image/jpeg',
                quality
            );
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(file);
        };
        img.src = objectUrl;
    });
}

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
    const [isNonBirdModalOpen, setIsNonBirdModalOpen] = useState(false);
    const [nonBirdMessage, setNonBirdMessage] = useState('');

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

    // Mutually exclusive audio playbacks: prevent multiple audio clips from playing simultaneously
    useEffect(() => {
        const handlePlay = (e: Event) => {
            const audios = document.querySelectorAll('audio');
            audios.forEach((audio) => {
                if (audio !== e.target) {
                    audio.pause();
                }
            });
        };
        document.addEventListener('play', handlePlay, true);
        return () => {
            document.removeEventListener('play', handlePlay, true);
        };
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

    const [userRole, setUserRole] = useState<string | null>(null);
    const [flagConfirmationId, setFlagConfirmationId] = useState<string | null>(null);

    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const [flaggedPage, setFlaggedPage] = useState(1);
    const [pendingPage, setPendingPage] = useState(1);
    const ITEMS_PER_PAGE = 6;

    // Load auth session
    useEffect(() => {
        const supabase = createClient();
        const fetchSession = async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (session) {
                    setToken(session.access_token);

                    const { data: profile } = await supabase
                        .from('profiles')
                        .select('role')
                        .eq('id', session.user.id)
                        .single();
                    if (profile) {
                        setUserRole(profile.role);
                    }
                }
            } catch (e) {
                console.error('Error reading auth session:', e);
            }
        };
        fetchSession();

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            if (session?.access_token) {
                setToken(session.access_token);
            }
        });

        return () => {
            subscription.unsubscribe();
        };
    }, []);

    // SWR Fetching: Accepted Logs (Publicly accessible for guests & users)
    const { data: acceptedLogs, mutate: mutateAccepted, isValidating: loadingAccepted } = useSWR<IdentificationLog[]>(
        '/api/ayuptrack/logs?status=accepted',
        fetcherPublic
    );

    // SWR Fetching: Flagged Logs (Admin Only)
    const { data: flaggedLogs, mutate: mutateFlagged, isValidating: loadingFlagged } = useSWR<IdentificationLog[]>(
        (token && userRole === 'admin') ? ['/api/ayuptrack/logs?status=rejected', token] : null,
        fetcherWithToken
    );

    // SWR Fetching: Pending Logs (Admin Only)
    const { data: pendingLogs, mutate: mutatePending, isValidating: loadingPending } = useSWR<IdentificationLog[]>(
        (token && userRole === 'admin') ? ['/api/ayuptrack/logs?status=pending', token] : null,
        fetcherWithToken
    );

    // Dynamic metrics calculation
    const totalAcceptedCount = Array.isArray(acceptedLogs) ? acceptedLogs.length : 0;
    const totalPages = Math.ceil(totalAcceptedCount / ITEMS_PER_PAGE);

    const paginatedLogs = Array.isArray(acceptedLogs)
        ? acceptedLogs.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE)
        : [];

    const totalFlaggedCount = Array.isArray(flaggedLogs) ? flaggedLogs.length : 0;
    const totalFlaggedPages = Math.ceil(totalFlaggedCount / ITEMS_PER_PAGE);

    const paginatedFlaggedLogs = Array.isArray(flaggedLogs)
        ? flaggedLogs.slice((flaggedPage - 1) * ITEMS_PER_PAGE, flaggedPage * ITEMS_PER_PAGE)
        : [];

    const totalPendingCount = Array.isArray(pendingLogs) ? pendingLogs.length : 0;
    const totalPendingPages = Math.ceil(totalPendingCount / ITEMS_PER_PAGE);

    const paginatedPendingLogs = Array.isArray(pendingLogs)
        ? pendingLogs.slice((pendingPage - 1) * ITEMS_PER_PAGE, pendingPage * ITEMS_PER_PAGE)
        : [];

    const todayLogsCount = Array.isArray(acceptedLogs)
        ? acceptedLogs.filter(log => {
            const todayStr = new Date().toISOString().split('T')[0];
            return log.created_at.startsWith(todayStr);
        }).length
        : 0;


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
    const handleIdentify = async (logToDatabase: boolean) => {
        if (!selectedFile) {
            showToast('info', 'Please select or drop a bird image first.');
            return;
        }

        let activeToken = token;
        if (!activeToken) {
            try {
                const supabase = createClient();
                const { data: { session } } = await supabase.auth.getSession();
                if (session?.access_token) {
                    activeToken = session.access_token;
                    setToken(activeToken);
                }
            } catch (e) {
                console.error('Session retrieval failed:', e);
            }
        }

        if (logToDatabase && !activeToken) {
            showToast('error', 'Authentication required. Please sign in to log sightings to the database.');
            return;
        }

        setProcessing(true);
        setClassificationResult(null);

        const uploadFile = await compressImageIfNeeded(selectedFile);
        const formData = new FormData();
        formData.append('file', uploadFile);
        formData.append('logToDatabase', String(logToDatabase));
        if (latitude !== null) formData.append('latitude', String(latitude));
        if (longitude !== null) formData.append('longitude', String(longitude));

        try {
            const res = await fetch('/api/ayuptrack/identify', {
                method: 'POST',
                headers: activeToken ? { 'Authorization': `Bearer ${activeToken}` } : {},
                body: formData
            });

            let data: any = {};
            try {
                data = await res.json();
            } catch (jsonErr) {
                console.error('Failed to parse response JSON:', jsonErr);
                data = { success: false, error: `Server returned status ${res.status}. Please verify Vercel environment variables.` };
            }

            if (res.status === 200 && data.success) {
                // If it was just a scan, patch the image URL to the local preview for immediate display
                if (!logToDatabase && !data.log.image_url) {
                    data.log.image_url = previewUrl;
                }
                setClassificationResult(data.log);

                if (logToDatabase) {
                    showToast('success', 'Bird identified successfully! Sighting added to public feed.');
                    mutateAccepted(); // immediately refresh public feed
                    if (userRole === 'admin') {
                        mutateFlagged();
                        mutatePending();
                    }
                } else {
                    showToast('success', 'Bird identified successfully!');
                }
            } else if (res.status === 200 && data.isBird === false) {
                setNonBirdMessage(data.message || 'No bird species detected.');
                setIsNonBirdModalOpen(true);
                setClassificationResult(null);
            } else {
                showToast('error', data.error || `Failed to analyze the bird image (Status ${res.status}).`);
            }
        } catch (err: any) {
            console.error('Classification error:', err);
            showToast('error', err?.message || 'A network error occurred while running AI analysis.');
        } finally {
            setProcessing(false);
        }
    };

    const handleLogExisting = async () => {
        if (!selectedFile || !classificationResult) return;
        
        let activeToken = token;
        if (!activeToken) {
            try {
                const supabase = createClient();
                const { data: { session } } = await supabase.auth.getSession();
                if (session?.access_token) {
                    activeToken = session.access_token;
                    setToken(activeToken);
                }
            } catch (e) {}
        }
        if (!activeToken) {
            showToast('error', 'Authentication required.');
            return;
        }

        setProcessing(true);

        const uploadFile = await compressImageIfNeeded(selectedFile);
        const formData = new FormData();
        formData.append('file', uploadFile);
        formData.append('action', 'log_existing');
        formData.append('logData', JSON.stringify(classificationResult));

        try {
            const res = await fetch('/api/ayuptrack/identify', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${activeToken}` },
                body: formData
            });
            let data: any = {};
            try {
                data = await res.json();
            } catch (jsonErr) {
                data = { success: false, error: `Server returned status ${res.status}` };
            }
            if (res.ok && data.success) {
                setClassificationResult(data.log);
                showToast('success', 'Bird sighting successfully logged to the public feed!');
                mutateAccepted();
                if (userRole === 'admin') {
                    mutateFlagged();
                    mutatePending();
                }
            } else {
                showToast('error', data.error || 'Failed to log the existing sighting.');
            }
        } catch (err) {
            console.error('Log existing error:', err);
            showToast('error', 'A network error occurred while logging the sighting.');
        } finally {
            setProcessing(false);
        }
    };


    const handleFlagSighting = async (logId: string | undefined) => {
        if (!logId) return;

        if (logId.startsWith('scan-only-')) {
            if (!selectedFile || !classificationResult) return;
            setProcessing(true);
            const uploadFile = await compressImageIfNeeded(selectedFile);
            const formData = new FormData();
            formData.append('file', uploadFile);
            formData.append('action', 'flag_existing');
            formData.append('logData', JSON.stringify(classificationResult));

            try {
                const res = await fetch('/api/ayuptrack/identify', {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${token}` },
                    body: formData
                });
                let data: any = {};
                try {
                    data = await res.json();
                } catch (jsonErr) {
                    data = { success: false, error: `Server returned status ${res.status}` };
                }
                if (res.ok && data.success) {
                    showToast('success', 'Thank you! This incorrect scan has been flagged and submitted to admins.');
                    resetUpload();
                    if (userRole === 'admin') {
                        mutateFlagged();
                        mutatePending();
                    }
                } else {
                    showToast('error', data.error || 'Failed to submit flag.');
                }
            } catch (err) {
                console.error('Flag scan-only error:', err);
                showToast('error', 'A network error occurred while submitting flag.');
            } finally {
                setProcessing(false);
            }
            return;
        }

        if (!token) return;

        setProcessing(true);
        try {
            const res = await fetch(`/api/ayuptrack/logs/${logId}/flag`, {
                method: 'PATCH',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json();
            if (res.ok && data.success) {
                showToast('success', 'Thank you! This identification has been flagged as incorrect.');
                resetUpload();
                mutateAccepted(); // Refresh the feed
                if (userRole === 'admin') {
                    mutateFlagged();
                    mutatePending();
                }
            } else {
                showToast('error', data.error || 'Failed to flag sighting.');
            }
        } catch (err) {
            console.error('Flag error:', err);
            showToast('error', 'Network error while flagging the sighting.');
        } finally {
            setProcessing(false);
        }
    };

    const handleVerifySighting = async (logId: string, status: 'accepted' | 'rejected') => {
        if (!token) return;
        setProcessing(true);
        try {
            const res = await fetch(`/api/ayuptrack/logs/${logId}/verify`, {
                method: 'PATCH',
                headers: { 
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ status })
            });
            const data = await res.json();
            if (res.ok && data.success) {
                showToast('success', `Sighting has been successfully ${status === 'accepted' ? 'approved' : 'rejected'}.`);
                mutateAccepted();
                mutatePending();
                mutateFlagged();
            } else {
                showToast('error', data.error || 'Failed to update sighting verification.');
            }
        } catch (err) {
            console.error('Verification error:', err);
            showToast('error', 'A network error occurred while verifying the sighting.');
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
                        {!token ? (
                            <div className="bg-white dark:bg-[#1a1e26] rounded-2xl border border-sw-gray-150 dark:border-white/10 p-8 shadow-sm text-center space-y-4">
                                <div className="w-14 h-14 bg-sw-primary/10 rounded-full flex items-center justify-center text-sw-primary mx-auto">
                                    <Bird className="w-7 h-7" />
                                </div>
                                <div className="space-y-1">
                                    <h3 className="font-bold text-sw-gray-900 dark:text-white text-lg">AI Bird Species Identification</h3>
                                    <p className="text-xs text-sw-gray-500 dark:text-sw-gray-400 max-w-md mx-auto">
                                        Sign in to upload bird photos, analyze species using Gemini Multimodal Vision AI, and contribute to the Candaba Swamp observation database.
                                    </p>
                                </div>
                                <div className="flex items-center justify-center gap-3 pt-2">
                                    <Link
                                        href="/login"
                                        className="flex items-center gap-1.5 px-5 py-2.5 bg-sw-primary text-white font-bold rounded-xl text-xs hover:bg-sw-primary/90 transition-all shadow-sm"
                                    >
                                        <LogIn className="w-4 h-4" />
                                        <span>Sign In to Upload</span>
                                    </Link>
                                    <Link
                                        href="/register"
                                        className="flex items-center gap-1.5 px-5 py-2.5 bg-sw-gray-100 dark:bg-white/10 text-sw-gray-700 dark:text-sw-gray-200 font-bold rounded-xl text-xs hover:bg-sw-gray-200 dark:hover:bg-white/15 transition-colors"
                                    >
                                        <UserPlus className="w-4 h-4" />
                                        <span>Create Account</span>
                                    </Link>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-white dark:bg-[#1a1e26] rounded-2xl border border-sw-gray-150 dark:border-white/10 p-6 shadow-sm space-y-6">
                                <div className="border-b border-sw-gray-100 dark:border-white/10 pb-3">
                                    <h3 className="font-bold text-sw-gray-900 dark:text-white text-md tracking-tight flex items-center gap-2">
                                        <Upload className="w-4.5 h-4.5 text-sw-primary" />
                                        Upload Bird Photo
                                    </h3>
                                </div>

                            {/* Interactive Drag/Drop Zone */}
                            <div
                                onDragEnter={handleDrag}
                                onDragOver={handleDrag}
                                onDragLeave={handleDrag}
                                onDrop={handleDrop}
                                onClick={triggerFileInput}
                                className={`relative border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center transition-all cursor-pointer min-h-[220px] ${dragActive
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
                                            <span className="text-xs font-bold text-sw-gray-800">Drag Bird Image Here</span>
                                            <p className="text-[10px] text-sw-gray-400 mt-1">Accepts PNG, JPG, or WEBP up to 5MB</p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Active upload actions */}
                            {selectedFile && (
                                <div className="flex flex-col gap-2 pt-2">
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => handleIdentify(false)}
                                            disabled={processing}
                                            className="flex-1 bg-white border-2 border-sw-primary text-sw-primary hover:bg-sw-primary/5 font-bold py-2.5 rounded-xl shadow-sm transition-all duration-300 flex items-center justify-center gap-2 text-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                        >
                                            {processing ? (
                                                <Activity className="w-4 h-4 animate-spin" />
                                            ) : (
                                                <Bird className="w-4 h-4" />
                                            )}
                                            {processing ? 'Scanning...' : 'Scan Only'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleIdentify(true)}
                                            disabled={processing}
                                            className="flex-[1.5] bg-sw-primary hover:bg-sw-primary-dark text-white font-bold py-2.5 rounded-xl shadow-md transition-all duration-300 flex items-center justify-center gap-2 text-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                        >
                                            {processing ? (
                                                <Activity className="w-4 h-4 animate-spin" />
                                            ) : (
                                                <Database className="w-4 h-4" />
                                            )}
                                            {processing ? 'Logging...' : 'Scan & Log Sighting'}
                                        </button>
                                    </div>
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
                    )}
                </div>

                    {/* Pipeline Result Panel Side */}
                    <div className="lg:col-span-5">
                        {classificationResult ? (
                            <div className="bg-gradient-to-br from-white to-sw-gray-50/55 rounded-2xl border border-sw-gray-150 p-6 shadow-sm space-y-4 animate-fade-in">
                                <div className="border-b border-sw-gray-100 pb-3 flex justify-between items-center">
                                    <span className="font-extrabold text-xs text-sw-success uppercase tracking-widest flex items-center gap-1.5">
                                        <Check className="w-4 h-4" /> Classification Success
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <span className="bg-green-50 text-sw-success text-[10px] font-bold px-2 py-0.5 rounded border border-green-200">
                                            {classificationResult.confidence}% match
                                        </span>
                                        <button
                                            onClick={() => handleFlagSighting(classificationResult.id)}
                                            title="Flag as incorrect"
                                            className="text-sw-gray-400 hover:text-red-500 transition-colors p-1"
                                        >
                                            <Flag className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-3 text-left">
                                    <div>
                                        <h4 className="font-extrabold text-sw-gray-900 text-lg leading-tight">{classificationResult.common_name}</h4>
                                        <p className="italic text-xs text-sw-gray-500 mt-1">{classificationResult.scientific_name}</p>
                                    </div>

                                    {(() => {
                                        const { note, description } = getSightingNoteAndDescription(classificationResult.description);
                                        return (
                                            <div className="space-y-3 pt-1 border-t border-sw-gray-100">
                                                {note && (
                                                    <div className={`p-3 rounded-xl border text-[11px] leading-relaxed font-medium flex items-start gap-2 ${
                                                        note.toLowerCase().includes('low confidence') || note.toLowerCase().includes('uncertain')
                                                            ? 'bg-rose-50 border-rose-100 text-rose-800'
                                                            : 'bg-amber-50 border-amber-100 text-amber-800'
                                                    }`}>
                                                        <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${
                                                            note.toLowerCase().includes('low confidence') || note.toLowerCase().includes('uncertain')
                                                                ? 'text-rose-500'
                                                                : 'text-amber-500'
                                                        }`} />
                                                        <span>{note}</span>
                                                    </div>
                                                )}
                                                <p className="text-xs text-sw-gray-600 leading-relaxed whitespace-pre-line">
                                                    {description}
                                                </p>
                                            </div>
                                        );
                                    })()}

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

                                    {classificationResult.id?.startsWith('scan-only-') ? (
                                        <div className="bg-blue-50 border border-blue-100 text-blue-800 rounded-xl p-3.5 text-[10px] leading-normal flex flex-col gap-3 mt-4 shadow-sm">
                                            <div className="flex items-start gap-2">
                                                <Activity className="w-4 h-4 shrink-0 mt-0.5 text-blue-500" />
                                                <span>
                                                    This was a **Scan Only** request. The sighting has not been saved to the public database.
                                                </span>
                                            </div>
                                            <button
                                                onClick={handleLogExisting}
                                                disabled={processing}
                                                className="self-end bg-blue-600 hover:bg-blue-700 text-white font-bold py-1.5 px-4 rounded-lg text-xs transition-colors shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                                            >
                                                {processing ? <Activity className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
                                                {processing ? 'Logging...' : 'Log Sighting Now'}
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="bg-green-50 border border-green-100 text-green-800 rounded-xl p-3.5 text-[10px] leading-normal flex items-start gap-2 mt-4">
                                            <Check className="w-4 h-4 shrink-0 mt-0.5 text-sw-success" />
                                            <span>
                                                This log is **Approved** and has been added directly to the public explore feed.
                                            </span>
                                        </div>
                                    )}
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
                        <>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                {paginatedLogs.map((log) => (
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
                                                    <div className="flex items-center gap-1">
                                                        <span className="bg-green-50 text-sw-success text-[9px] font-bold px-1.5 py-0.5 rounded border border-green-200 shrink-0">
                                                            {Math.round(log.confidence)}% score
                                                        </span>
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); setFlagConfirmationId(log.id); }}
                                                            className="p-1 text-sw-gray-400 hover:text-red-500 rounded-full transition-colors"
                                                            title="Flag as incorrect"
                                                        >
                                                            <Flag className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                                <p className="text-[11px] text-sw-gray-600 leading-normal line-clamp-3">
                                                    {log.description}
                                                </p>
                                            </div>

                                        </div>
                                    </div>
                                ))}
                            </div>
                            {totalPages > 1 && (
                                <div className="flex justify-center items-center gap-4 mt-6">
                                    <button
                                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                        disabled={currentPage === 1}
                                        className="px-4 py-2 bg-white hover:bg-sw-gray-50 border border-sw-gray-200 rounded-lg text-xs font-bold text-sw-gray-600 disabled:opacity-50 transition-colors shadow-sm"
                                    >
                                        Previous
                                    </button>
                                    <span className="text-xs font-bold text-sw-gray-600">
                                        Page {currentPage} of {totalPages}
                                    </span>
                                    <button
                                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                        disabled={currentPage === totalPages}
                                        className="px-4 py-2 bg-white hover:bg-sw-gray-50 border border-sw-gray-200 rounded-lg text-xs font-bold text-sw-gray-600 disabled:opacity-50 transition-colors shadow-sm"
                                    >
                                        Next
                                    </button>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="bg-sw-gray-50 border border-sw-gray-200 border-dashed rounded-2xl p-8 text-center">
                            <Bird className="w-8 h-8 text-sw-gray-400 mx-auto mb-2 opacity-50" />
                            <p className="text-sw-gray-500 font-bold text-sm">No recent sightings</p>
                            <p className="text-sw-gray-400 text-[10px] mt-1">Submit the first specimen for verification.</p>
                        </div>
                    )}
                </div>

                {/* D. Admin View: Flagged Reports */}
                {userRole === 'admin' && (
                    <div className="space-y-4 mt-8 pt-8 border-t border-sw-gray-200">
                        <div className="border-b border-red-100 pb-3 flex items-center justify-between">
                            <h2 className="text-xl font-bold text-red-600 flex items-center gap-2">
                                <AlertTriangle className="w-5.5 h-5.5 shrink-0" />
                                Flagged Reports
                            </h2>
                            <span className="text-xs font-semibold text-red-400">
                                Identifications flagged by users as incorrect
                            </span>
                        </div>

                        {loadingFlagged ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                <SkeletonLoader className="h-64 rounded-xl" />
                                <SkeletonLoader className="h-64 rounded-xl" />
                            </div>
                        ) : Array.isArray(flaggedLogs) && flaggedLogs.length > 0 ? (
                            <>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {paginatedFlaggedLogs.map((log) => (
                                        <div 
                                            key={log.id} 
                                            className="bg-white rounded-2xl border border-red-200 overflow-hidden shadow-sm hover:shadow-md transition-all cursor-pointer group"
                                            onClick={() => handleFeedClick(log)}
                                        >
                                            <div className="aspect-square bg-sw-gray-100 relative overflow-hidden">
                                                <BirdImageWithFallback
                                                    src={log.image_url}
                                                    alt={log.common_name}
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                                    fallbackLetter={log.common_name.charAt(0).toUpperCase()}
                                                />
                                                <div className="absolute top-2 right-2 bg-white/90 backdrop-blur text-red-600 text-[9px] font-extrabold px-2 py-0.5 rounded shadow-sm border border-red-100 flex items-center gap-1">
                                                    <AlertTriangle className="w-3 h-3" /> Flagged
                                                </div>
                                            </div>
                                            <div className="p-4 flex flex-col justify-between h-[120px]">
                                                <div>
                                                    <h4 className="font-extrabold text-sw-gray-900 text-sm leading-tight line-clamp-1">{log.common_name}</h4>
                                                    <p className="italic text-[10px] text-sw-gray-500 mt-0.5 line-clamp-1">{log.scientific_name}</p>
                                                </div>
                                                <div className="flex items-center justify-between mt-3 pt-3 border-t border-sw-gray-100">
                                                    <div className="flex items-center gap-1.5 text-[9px] text-sw-gray-400 font-bold">
                                                        <Clock className="w-3 h-3" />
                                                        {new Date(log.created_at).toLocaleDateString()}
                                                    </div>
                                                    <span className="bg-red-50 text-red-600 text-[9px] font-extrabold px-1.5 py-0.5 rounded">
                                                        {log.confidence}%
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                {totalFlaggedPages > 1 && (
                                    <div className="flex justify-center items-center gap-4 mt-6">
                                        <button
                                            onClick={() => setFlaggedPage(p => Math.max(1, p - 1))}
                                            disabled={flaggedPage === 1}
                                            className="px-4 py-2 bg-white hover:bg-red-50 border border-red-200 rounded-lg text-xs font-bold text-red-600 disabled:opacity-50 transition-colors shadow-sm"
                                        >
                                            Previous
                                        </button>
                                        <span className="text-xs font-bold text-red-600">
                                            Page {flaggedPage} of {totalFlaggedPages}
                                        </span>
                                        <button
                                            onClick={() => setFlaggedPage(p => Math.min(totalFlaggedPages, p + 1))}
                                            disabled={flaggedPage === totalFlaggedPages}
                                            className="px-4 py-2 bg-white hover:bg-red-50 border border-red-200 rounded-lg text-xs font-bold text-red-600 disabled:opacity-50 transition-colors shadow-sm"
                                        >
                                            Next
                                        </button>
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="bg-red-50/30 border border-red-100 border-dashed rounded-2xl p-8 text-center">
                                <Check className="w-8 h-8 text-green-400 mx-auto mb-2 opacity-70" />
                                <p className="text-sw-gray-500 font-bold text-sm">No flagged reports</p>
                                <p className="text-sw-gray-400 text-[10px] mt-1">All identifications are currently looking good.</p>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Reusable Bird Detail Overlay Modal */}
            <BirdDetailModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                data={selectedBird}
                onFlag={setFlagConfirmationId}
            />

            {/* Non-Bird Alert Modal */}
            {isNonBirdModalOpen && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in p-4">
                    <div className="bg-white rounded-2xl p-6 max-w-[300px] w-full mx-auto shadow-xl relative" onClick={e => e.stopPropagation()}>
                        <button
                            onClick={() => setIsNonBirdModalOpen(false)}
                            className="absolute top-3 right-3 text-sw-gray-400 hover:text-sw-gray-700 transition-colors"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>

                        <div className="flex flex-col items-center text-center space-y-3">
                            <div className="w-12 h-12 bg-amber-50 text-amber-500 rounded-full flex items-center justify-center mb-1">
                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                </svg>
                            </div>
                            <h3 className="text-lg font-extrabold text-sw-gray-900 leading-tight">Not a Bird</h3>
                            <p className="text-sm text-sw-gray-700 font-medium pb-2">
                                AyupTrack allows only bird species logs to be submitted to the public database.
                            </p>
                            <button
                                onClick={() => setIsNonBirdModalOpen(false)}
                                className="w-full bg-sw-gray-900 hover:bg-black text-white font-bold py-2.5 rounded-xl transition-colors text-sm"
                            >
                                Understood
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Flag Confirmation Modal */}
            {flagConfirmationId && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in p-4">
                    <div className="bg-white rounded-2xl p-6 max-w-[320px] w-full mx-auto shadow-xl relative" onClick={e => e.stopPropagation()}>
                        <button
                            onClick={() => setFlagConfirmationId(null)}
                            className="absolute top-3 right-3 text-sw-gray-400 hover:text-sw-gray-700 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>

                        <div className="flex flex-col items-center text-center space-y-4 pt-2">
                            <div className="w-12 h-12 bg-red-50 text-red-500 rounded-full flex items-center justify-center mb-1">
                                <Flag className="w-6 h-6" />
                            </div>
                            <h3 className="text-lg font-extrabold text-sw-gray-900 leading-tight">Report Incorrect ID</h3>
                            <p className="text-[11px] text-sw-gray-600 font-medium pb-1 leading-relaxed">
                                Flagging this log means you believe Gemini mistakenly identified this bird species. This will remove it from the public feed.
                            </p>
                            <div className="flex w-full gap-2 pt-2">
                                <button
                                    onClick={() => setFlagConfirmationId(null)}
                                    className="flex-1 bg-sw-gray-100 hover:bg-sw-gray-200 text-sw-gray-700 font-bold py-2.5 rounded-xl transition-colors text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={() => {
                                        handleFlagSighting(flagConfirmationId);
                                        setFlagConfirmationId(null);
                                    }}
                                    className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold py-2.5 rounded-xl transition-colors text-xs shadow-sm"
                                >
                                    Flag & Report
                                </button>
                            </div>
                        </div>
                    </div>
                </div>,
                document.body
            )}

        </div>
    );
}
