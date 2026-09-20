'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/app/lib/supabase/client';
import { Edit, Mail, History, Camera, Bird, Shield, User, Phone, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';

interface SightingLog {
    id: string;
    user_id: string;
    image_url: string;
    common_name: string;
    scientific_name: string;
    confidence: number;
    description: string;
    vocal_url?: string | null;
    audio_url?: string | null;
    status: 'pending' | 'accepted' | 'rejected';
    created_at: string;
    latitude?: number | null;
    longitude?: number | null;
}

export default function ProfilePage() {
    const [userName, setUserName] = useState<string>('Loading...');
    const [userEmail, setUserEmail] = useState<string>('');
    const [userRole, setUserRole] = useState<string | null>(null);
    const [isEditing, setIsEditing] = useState(false);

    // Profile metadata fields
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [contactNumber, setContactNumber] = useState('');
    const [usernameVal, setUsernameVal] = useState('');

    // Input fields for edit form
    const [editFirstName, setEditFirstName] = useState('');
    const [editLastName, setEditLastName] = useState('');
    const [editContactNumber, setEditContactNumber] = useState('');
    const [editUsername, setEditUsername] = useState('');

    const [sightings, setSightings] = useState<SightingLog[]>([]);
    const [loading, setLoading] = useState(true);

    // Pagination states
    const [speciesPage, setSpeciesPage] = useState(1);
    const speciesPerPage = 4;

    useEffect(() => {
        const fetchUser = async () => {
            const supabase = createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const name = user.user_metadata?.full_name || 'SwampWatch User';
                setUserName(name);
                setUserEmail(user.email || '');

                let fName = user.user_metadata?.first_name || '';
                let lName = user.user_metadata?.last_name || '';
                if (!fName && !lName && name) {
                    const parts = name.split(' ');
                    fName = parts[0] || '';
                    lName = parts.slice(1).join(' ') || '';
                }

                const uName = user.user_metadata?.username || '';
                const contact = user.user_metadata?.contact_number || '';

                setFirstName(fName);
                setLastName(lName);
                setUsernameVal(uName);
                setContactNumber(contact);

                setEditFirstName(fName);
                setEditLastName(lName);
                setEditUsername(uName);
                setEditContactNumber(contact);

                // Fetch role from profiles table
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('role')
                    .eq('id', user.id)
                    .single();
                if (profile) {
                    setUserRole(profile.role);
                }

                // Fetch user's identification logs
                const { data: logs, error: logsError } = await supabase
                    .from('identification_logs')
                    .select('*')
                    .eq('user_id', user.id)
                    .order('created_at', { ascending: false });

                if (!logsError && logs) {
                    setSightings(logs);
                }
            }
            setLoading(false);
        };
        fetchUser();
    }, []);

    const handleSaveProfile = async () => {
        const supabase = createClient();
        
        if (!editFirstName.trim()) {
            alert('First Name is required');
            return;
        }

        const updates = {
            data: {
                first_name: editFirstName,
                last_name: editLastName,
                username: editUsername,
                contact_number: editContactNumber,
                full_name: `${editFirstName} ${editLastName}`.trim()
            }
        };

        const { error } = await supabase.auth.updateUser(updates);
        if (!error) {
            setFirstName(editFirstName);
            setLastName(editLastName);
            setUsernameVal(editUsername);
            setContactNumber(editContactNumber);
            setUserName(`${editFirstName} ${editLastName}`.trim());
            setIsEditing(false);
        } else {
            alert(error.message);
        }
    };

    // Calculate stats
    const uniqueSpecies = Array.from(new Set(sightings.map(s => s.scientific_name.toLowerCase())));
    const speciesObservedCount = uniqueSpecies.length;

    const uniqueSpeciesWithPhotos = Array.from(new Set(
        sightings
            .filter(s => s.image_url && s.image_url.trim() !== '')
            .map(s => s.scientific_name.toLowerCase())
    ));
    const speciesWithPhotosCount = uniqueSpeciesWithPhotos.length;

    // Group sightings by species for display
    interface GroupedSighting {
        common_name: string;
        scientific_name: string;
        image_url: string;
        count: number;
        highestConfidence: number;
        lastObserved: string;
    }

    const groupedSightings: GroupedSighting[] = [];
    const speciesMap = new Map<string, GroupedSighting>();

    sightings.forEach(s => {
        const key = s.scientific_name.toLowerCase();
        if (!speciesMap.has(key)) {
            const item: GroupedSighting = {
                common_name: s.common_name,
                scientific_name: s.scientific_name,
                image_url: s.image_url,
                count: 1,
                highestConfidence: s.confidence,
                lastObserved: s.created_at
            };
            speciesMap.set(key, item);
            groupedSightings.push(item);
        } else {
            const existing = speciesMap.get(key)!;
            existing.count += 1;
            if (s.confidence > existing.highestConfidence) {
                existing.highestConfidence = s.confidence;
            }
        }
    });

    // Pagination calculations for species
    const totalSpeciesPages = Math.ceil(groupedSightings.length / speciesPerPage) || 1;
    const currentSpecies = groupedSightings.slice((speciesPage - 1) * speciesPerPage, speciesPage * speciesPerPage);

    return (
        <div className="min-h-screen bg-sw-gray-50 dark:bg-sw-gray-950 pb-12 animate-fade-in-up transition-colors duration-300">
            {/* Header Banner - Solid Color */}
            <div className="h-32 bg-[#7B2424] w-full relative">
                <h1 className="absolute top-6 left-8 text-3xl font-bold text-white tracking-tight">Profile</h1>
            </div>

            {/* Profile Avatar & Name */}
            <div className="relative flex flex-col items-center -mt-16 mb-12 z-10">
                <div className="w-36 h-36 rounded-full overflow-hidden border-[6px] border-sw-gray-50 dark:border-sw-gray-950 bg-white dark:bg-[#1a1e26] shadow-md relative">
                    <div className="w-full h-full bg-sw-gray-100 dark:bg-white/10 flex items-center justify-center text-[#7B2424] dark:text-red-300 text-5xl font-extrabold">
                        {userName !== 'Loading...' && userName !== 'Guest' ? userName.charAt(0).toUpperCase() : ''}
                    </div>
                </div>
                
                <div className="flex flex-col items-center mt-5">
                    <h2 className="text-3xl font-bold text-sw-gray-900 dark:text-white tracking-tight">{userName}</h2>
                    {userRole === 'admin' ? (
                        <span className="mt-2 bg-[#7B2424]/10 dark:bg-[#7B2424]/20 text-[#7B2424] dark:text-red-300 border border-[#7B2424]/20 text-xs font-bold px-3.5 py-1 rounded-full uppercase tracking-wider">
                            Administrator
                        </span>
                    ) : userRole === 'user' ? (
                        <span className="mt-2 bg-sw-gray-100 dark:bg-white/10 text-sw-gray-600 dark:text-sw-gray-300 border border-sw-gray-200 dark:border-white/10 text-xs font-bold px-3.5 py-1 rounded-full uppercase tracking-wider">
                            Standard User
                        </span>
                    ) : null}
                </div>
            </div>

            <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-10 items-start">
                {/* Left Column */}
                <div className="lg:col-span-2 space-y-8 lg:space-y-10">
                    {/* Personal Details Information Card */}
                    <div className="bg-white dark:bg-[#1a1e26] rounded-2xl p-6 shadow-sm border border-sw-gray-100 dark:border-white/10 space-y-6">
                        <div className="flex justify-between items-center border-b border-sw-gray-50 dark:border-white/10 pb-4">
                            <h3 className="font-bold text-sw-gray-900 dark:text-white text-md tracking-tight flex items-center gap-2">
                                <User className="w-5 h-5 text-[#7B2424] dark:text-red-400" />
                                Personal Details
                            </h3>
                            {!isEditing && (
                                <button 
                                    onClick={() => {
                                        setEditFirstName(firstName);
                                        setEditLastName(lastName);
                                        setEditUsername(usernameVal);
                                        setEditContactNumber(contactNumber);
                                        setIsEditing(true);
                                    }}
                                    className="flex items-center gap-2 bg-[#7B2424]/10 dark:bg-red-500/15 text-[#7B2424] dark:text-red-300 hover:bg-[#7B2424] hover:text-white dark:hover:bg-red-600 dark:hover:text-white px-5 py-2.5 rounded-xl transition-all duration-300 font-semibold text-sm shadow-sm cursor-pointer"
                                >
                                    <Edit className="w-4 h-4" />
                                    Edit Profile
                                </button>
                            )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                            <div className="flex flex-col gap-1.5">
                                <span className="text-sw-gray-400 font-semibold text-xs uppercase tracking-wider">Username</span>
                                <span className="text-sw-gray-800 dark:text-white font-semibold">
                                    {usernameVal 
                                        ? (usernameVal.startsWith('@') ? usernameVal : `@${usernameVal}`) 
                                        : <em className="text-sw-gray-400 font-normal">Not configured</em>
                                    }
                                </span>
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <span className="text-sw-gray-400 font-semibold text-xs uppercase tracking-wider">Email Address</span>
                                <span className="text-sw-gray-800 dark:text-white font-semibold flex items-center gap-2">
                                    <Mail className="w-4 h-4 text-[#7B2424] dark:text-red-400 shrink-0" /> {userEmail}
                                </span>
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <span className="text-sw-gray-400 font-semibold text-xs uppercase tracking-wider">First Name</span>
                                <span className="text-sw-gray-800 dark:text-white font-semibold">{firstName || <em className="text-sw-gray-400 font-normal">Not configured</em>}</span>
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <span className="text-sw-gray-400 font-semibold text-xs uppercase tracking-wider">Last Name</span>
                                <span className="text-sw-gray-800 dark:text-white font-semibold">{lastName || <em className="text-sw-gray-400 font-normal">Not configured</em>}</span>
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <span className="text-sw-gray-400 font-semibold text-xs uppercase tracking-wider">Contact Number</span>
                                <span className="text-sw-gray-800 dark:text-white font-semibold flex items-center gap-2">
                                    <Phone className="w-4 h-4 text-[#7B2424] dark:text-red-400 shrink-0" /> {contactNumber || <em className="text-sw-gray-400 font-normal">Not configured</em>}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Inline Edit Form */}
                    {isEditing && (
                        <div className="bg-white dark:bg-[#1a1e26] rounded-2xl p-6 shadow-sm border border-sw-gray-100 dark:border-white/10 mb-8 space-y-6">
                            <div className="flex items-center gap-2 border-b border-sw-gray-50 dark:border-white/10 pb-3 text-[#7B2424] dark:text-red-400 font-bold">
                                <Shield className="w-5 h-5" />
                                <h3>Edit Profile Information</h3>
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-xs font-bold text-sw-gray-600 dark:text-sw-gray-300 uppercase tracking-wider mb-2">
                                        Username
                                    </label>
                                    <input 
                                        type="text" 
                                        value={editUsername}
                                        onChange={(e) => setEditUsername(e.target.value)}
                                        className="w-full bg-sw-gray-50 dark:bg-white/5 border border-sw-gray-250 dark:border-white/15 rounded-xl outline-none text-sw-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B2424]/30 focus:border-[#7B2424] transition-all"
                                        placeholder="e.g. jdoe123"
                                    />
                                </div>
                                
                                <div>
                                    <label className="block text-xs font-bold text-sw-gray-600 dark:text-sw-gray-300 uppercase tracking-wider mb-2">
                                        Contact Number
                                    </label>
                                    <input 
                                        type="text" 
                                        value={editContactNumber}
                                        onChange={(e) => setEditContactNumber(e.target.value)}
                                        className="w-full bg-sw-gray-50 dark:bg-white/5 border border-sw-gray-250 dark:border-white/15 rounded-xl outline-none text-sw-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B2424]/30 focus:border-[#7B2424] transition-all"
                                        placeholder="e.g. +639171234567"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-sw-gray-600 dark:text-sw-gray-300 uppercase tracking-wider mb-2">
                                        First Name
                                    </label>
                                    <input 
                                        type="text" 
                                        value={editFirstName}
                                        onChange={(e) => setEditFirstName(e.target.value)}
                                        className="w-full bg-sw-gray-50 dark:bg-white/5 border border-sw-gray-250 dark:border-white/15 rounded-xl outline-none text-sw-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B2424]/30 focus:border-[#7B2424] transition-all"
                                        placeholder="First Name"
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-sw-gray-600 dark:text-sw-gray-300 uppercase tracking-wider mb-2">
                                        Last Name
                                    </label>
                                    <input 
                                        type="text" 
                                        value={editLastName}
                                        onChange={(e) => setEditLastName(e.target.value)}
                                        className="w-full bg-sw-gray-50 dark:bg-white/5 border border-sw-gray-250 dark:border-white/15 rounded-xl outline-none text-sw-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B2424]/30 focus:border-[#7B2424] transition-all"
                                        placeholder="Last Name"
                                    />
                                </div>
                            </div>

                            <div className="flex gap-3 justify-end pt-4 border-t border-sw-gray-50 dark:border-white/10">
                                <button 
                                    type="button"
                                    onClick={() => setIsEditing(false)} 
                                    className="px-5 py-2.5 text-sm font-semibold text-sw-gray-600 dark:text-sw-gray-300 hover:bg-sw-gray-100 dark:hover:bg-white/10 rounded-xl transition-all duration-200 cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button 
                                    type="button"
                                    onClick={handleSaveProfile} 
                                    className="px-5 py-2.5 text-sm font-bold text-white bg-[#7B2424] hover:bg-[#5A0000] rounded-xl transition-all duration-300 shadow-md cursor-pointer"
                                >
                                    Save Changes
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Stats Boxes */}
                    <div className="grid grid-cols-2 gap-4 sm:gap-6">
                        <div className="bg-[#D48B25] text-white rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center shadow-sm">
                            {loading ? (
                                <div className="h-10 w-12 bg-white/20 animate-pulse rounded mb-2"></div>
                            ) : (
                                <span className="text-4xl sm:text-5xl font-black mb-2">{speciesObservedCount}</span>
                            )}
                            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-white/90 text-center">Species Observed</span>
                        </div>
                        <div className="bg-[#D48B25] text-white rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center shadow-sm">
                            <div className="flex items-center gap-2 sm:gap-3 mb-2">
                                <Camera className="w-6 h-6 sm:w-7 sm:h-7 opacity-80" />
                                {loading ? (
                                    <div className="h-10 w-12 bg-white/20 animate-pulse rounded"></div>
                                ) : (
                                    <span className="text-4xl sm:text-5xl font-black">{speciesWithPhotosCount}</span>
                                )}
                            </div>
                            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-white/90 text-center">Species w/ Photos</span>
                        </div>
                    </div>

                    {/* Species Observed List */}
                    <div>
                        <h3 className="text-2xl font-bold text-sw-gray-900 dark:text-white mb-6">Species Observed</h3>
                        <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 rounded-lg bg-[#7B2424]/10 dark:bg-[#7B2424]/20 flex items-center justify-center text-[#7B2424] dark:text-red-400">
                                <Camera className="w-5 h-5" />
                            </div>
                            <div>
                                <h4 className="text-xl font-bold text-sw-gray-900 dark:text-white">Species with Images</h4>
                                <p className="text-sm text-sw-gray-500 dark:text-sw-gray-400">Your documented bird sightings</p>
                            </div>
                        </div>
                        
                        {loading ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {[...Array(2)].map((_, i) => (
                                    <div key={i} className="bg-white dark:bg-[#1a1e26] rounded-2xl overflow-hidden shadow-sm border border-sw-gray-100 dark:border-white/10 h-64 flex flex-col p-5 space-y-4">
                                        <div className="w-full h-32 bg-sw-gray-100 dark:bg-white/10 animate-pulse rounded-xl"></div>
                                        <div className="h-6 w-3/4 bg-sw-gray-100 dark:bg-white/10 animate-pulse rounded"></div>
                                        <div className="h-4 w-1/2 bg-sw-gray-100 dark:bg-white/10 animate-pulse rounded"></div>
                                    </div>
                                ))}
                            </div>
                        ) : sightings.length === 0 ? (
                            <div className="bg-white dark:bg-[#1a1e26] border-2 border-sw-gray-100 dark:border-white/10 border-dashed rounded-2xl p-12 flex flex-col items-center justify-center text-center">
                                <div className="w-20 h-20 bg-sw-gray-50 dark:bg-white/5 rounded-full flex items-center justify-center text-sw-gray-300 dark:text-sw-gray-600 mb-5 shadow-inner">
                                    <Bird className="w-10 h-10" />
                                </div>
                                <h5 className="text-lg font-bold text-sw-gray-900 dark:text-white">No Species Recorded Yet</h5>
                                <p className="text-sm text-sw-gray-500 dark:text-sw-gray-400 mt-2 max-w-sm leading-relaxed">
                                    You haven&apos;t submitted any bird observations or photos yet. Head to AyupTrack to start logging the magnificent species you find!
                                </p>
                                <Link href="/ayuptrack/identify" className="mt-6 px-6 py-2.5 bg-sw-gray-900 dark:bg-white dark:text-sw-gray-900 text-white font-semibold rounded-xl text-sm hover:bg-sw-gray-800 dark:hover:bg-sw-gray-100 transition-colors duration-300 shadow-md inline-block">
                                    Explore AyupTrack
                                </Link>
                            </div>
                        ) : (
                            <div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {currentSpecies.map((species, index) => (
                                        <div key={index} className="bg-white dark:bg-[#1a1e26] rounded-2xl overflow-hidden shadow-sm border border-sw-gray-100 dark:border-white/10 flex flex-col group hover:shadow-md transition-all duration-300">
                                            {/* Sighting Image */}
                                            <div className="h-44 w-full bg-sw-gray-100 dark:bg-white/5 relative overflow-hidden">
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img 
                                                    src={species.image_url} 
                                                    alt={species.common_name} 
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                                />
                                                <div className="absolute top-3 right-3 bg-black/60 backdrop-blur-sm text-white text-[10px] font-bold px-2.5 py-1 rounded-full">
                                                    {species.count} {species.count === 1 ? 'Observation' : 'Observations'}
                                                </div>
                                            </div>
                                            {/* Card Info */}
                                            <div className="p-5 flex-1 flex flex-col justify-between">
                                                <div>
                                                    <h4 className="text-lg font-bold text-sw-gray-900 dark:text-white leading-tight">{species.common_name}</h4>
                                                    <p className="text-xs text-sw-gray-400 italic mt-0.5">{species.scientific_name}</p>
                                                </div>
                                                <div className="flex items-center justify-between mt-5 pt-3 border-t border-sw-gray-50 dark:border-white/10 text-[11px]">
                                                    <span className="text-sw-gray-500 dark:text-sw-gray-400">
                                                        Max Confidence: <strong className="text-sw-gray-800 dark:text-white">{species.highestConfidence}%</strong>
                                                    </span>
                                                    <span className="text-sw-gray-400">
                                                        {new Date(species.lastObserved).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Species Pagination Controls */}
                                {totalSpeciesPages > 1 && (
                                    <div className="flex items-center justify-between pt-4 mt-6 border-t border-sw-gray-200 dark:border-white/10">
                                        <button
                                            onClick={() => setSpeciesPage(prev => Math.max(prev - 1, 1))}
                                            disabled={speciesPage <= 1}
                                            className="px-3.5 py-1.5 rounded-xl border border-sw-gray-250 dark:border-white/20 bg-white dark:bg-white/5 hover:bg-sw-gray-50 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-all text-xs font-semibold text-sw-gray-700 dark:text-white cursor-pointer flex items-center gap-1 shadow-xs"
                                        >
                                            <ChevronLeft className="w-3.5 h-3.5" />
                                            Previous
                                        </button>

                                        <span className="text-xs font-bold text-sw-gray-600 dark:text-white/80">
                                            Page {speciesPage} of {totalSpeciesPages}
                                        </span>

                                        <button
                                            onClick={() => setSpeciesPage(prev => Math.min(prev + 1, totalSpeciesPages))}
                                            disabled={speciesPage >= totalSpeciesPages}
                                            className="px-3.5 py-1.5 rounded-xl border border-sw-gray-250 dark:border-white/20 bg-white dark:bg-white/5 hover:bg-sw-gray-50 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-all text-xs font-semibold text-sw-gray-700 dark:text-white cursor-pointer flex items-center gap-1 shadow-xs"
                                        >
                                            Next
                                            <ChevronRight className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right Column: Activity History */}
                <div className="bg-[#7B2424] dark:bg-[#5A1A1A] rounded-3xl p-6 sm:p-7 text-white shadow-md self-start h-fit flex flex-col justify-between">
                    <div>
                        <div className="flex items-center gap-4 mb-5 sm:mb-6">
                            <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center border border-white/20 shrink-0">
                                <History className="w-6 h-6 text-white" />
                            </div>
                            <h3 className="text-xl font-bold leading-tight tracking-tight">
                                Recent Activity<br/>
                                <span className="text-white/70 font-medium text-sm">& Sighting History</span>
                            </h3>
                        </div>

                        {loading ? (
                            <div className="space-y-3">
                                {[...Array(3)].map((_, i) => (
                                    <div key={i} className="flex gap-4 items-start p-4 bg-white/5 border border-white/10 rounded-2xl">
                                        <div className="w-10 h-10 rounded-xl bg-white/10 animate-pulse flex-shrink-0"></div>
                                        <div className="space-y-2 flex-1">
                                            <div className="h-4 bg-white/10 animate-pulse rounded w-3/4"></div>
                                            <div className="h-3 bg-white/10 animate-pulse rounded w-1/2"></div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : sightings.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-72 text-center">
                                <div className="w-20 h-20 rounded-full border border-white/10 flex items-center justify-center mb-5 bg-white/5">
                                    <History className="w-9 h-9 text-white/30" />
                                </div>
                                <p className="text-base font-semibold text-white/90">No recent activity.</p>
                                <p className="text-xs mt-2 max-w-[200px] text-white/50 leading-relaxed">Your sighting logs, badges, and app activity will appear here.</p>
                            </div>
                        ) : (
                            <div className="space-y-3 max-h-[390px] overflow-y-auto pr-1.5 custom-scrollbar">
                                {sightings.map((sighting) => (
                                    <div key={sighting.id} className="flex gap-3.5 items-start p-3.5 bg-white/5 border border-white/10 rounded-2xl hover:bg-white/10 transition-colors duration-200">
                                        <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/10 flex-shrink-0">
                                            <Bird className="w-5 h-5 text-white" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-semibold text-white truncate">
                                                Logged a {sighting.common_name}
                                            </p>
                                            <p className="text-xs text-white/60 italic mt-0.5 truncate">
                                                {sighting.scientific_name}
                                            </p>
                                            <div className="flex items-center gap-3 mt-1.5 text-[10px] text-white/50">
                                                <span>Conf: {Math.round(sighting.confidence)}%</span>
                                                <span>•</span>
                                                <span>{new Date(sighting.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
