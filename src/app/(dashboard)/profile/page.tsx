'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/app/lib/supabase/client';
import { Edit, Mail, History, Camera, Bird, Shield } from 'lucide-react';
import Link from 'next/link';

export default function ProfilePage() {
    const [userName, setUserName] = useState<string>('Loading...');
    const [userEmail, setUserEmail] = useState<string>('');
    const [userRole, setUserRole] = useState<string | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editName, setEditName] = useState('');
    const [editPassword, setEditPassword] = useState('');

    useEffect(() => {
        const fetchUser = async () => {
            const supabase = createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const name = user.user_metadata?.full_name || 'SwampWatch User';
                setUserName(name);
                setEditName(name);
                setUserEmail(user.email || '');

                // Fetch role from profiles table
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('role')
                    .eq('id', user.id)
                    .single();
                if (profile) {
                    setUserRole(profile.role);
                }
            }
        };
        fetchUser();
    }, []);

    const handleSaveProfile = async () => {
        const supabase = createClient();
        const updates: { data: { full_name: string }; password?: string } = { data: { full_name: editName } };
        
        if (editPassword) {
            updates.password = editPassword;
        }

        const { error } = await supabase.auth.updateUser(updates);
        if (!error) {
            setUserName(editName);
            setIsEditing(false);
            setEditPassword('');
        } else {
            alert(error.message);
        }
    };

    return (
        <div className="min-h-screen bg-sw-gray-50 pb-12 animate-fade-in-up">
            {/* Header Banner - Solid Color */}
            <div className="h-32 bg-[#7B2424] w-full relative">
                <h1 className="absolute top-6 left-8 text-3xl font-bold text-white tracking-tight">Profile</h1>
            </div>

            {/* Profile Avatar & Name */}
            <div className="relative flex flex-col items-center -mt-16 mb-12 z-10">
                <div className="w-36 h-36 rounded-full overflow-hidden border-[6px] border-sw-gray-50 bg-white shadow-md relative">
                    <div className="w-full h-full bg-sw-gray-100 flex items-center justify-center text-[#7B2424] text-5xl font-extrabold">
                        {userName !== 'Loading...' && userName !== 'Guest' ? userName.charAt(0).toUpperCase() : ''}
                    </div>
                </div>
                
                <div className="flex flex-col items-center mt-5">
                    <h2 className="text-3xl font-bold text-sw-gray-900 tracking-tight">{userName}</h2>
                    {userRole === 'admin' ? (
                        <span className="mt-2 bg-[#7B2424]/10 text-[#7B2424] border border-[#7B2424]/20 text-xs font-bold px-3.5 py-1 rounded-full uppercase tracking-wider">
                            Administrator
                        </span>
                    ) : userRole === 'user' ? (
                        <span className="mt-2 bg-sw-gray-100 text-sw-gray-600 border border-sw-gray-200 text-xs font-bold px-3.5 py-1 rounded-full uppercase tracking-wider">
                            Standard User
                        </span>
                    ) : null}
                </div>
            </div>

            <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-3 gap-10">
                {/* Left Column */}
                <div className="lg:col-span-2 space-y-10">
                    {/* Actions & Info Card */}
                    <div className="bg-white rounded-2xl p-6 shadow-sm border border-sw-gray-100 flex items-center justify-between">
                        <div className="flex gap-6 text-sm">
                            <div className="flex flex-col gap-1">
                                <span className="text-sw-gray-400 font-semibold text-xs uppercase tracking-wider">Email Address</span>
                                <span className="text-sw-gray-800 font-medium flex items-center gap-2"><Mail className="w-4 h-4 text-[#7B2424]" /> {userEmail}</span>
                            </div>
                        </div>
                        {!isEditing && (
                            <button 
                                onClick={() => setIsEditing(true)}
                                className="flex items-center gap-2 bg-[#7B2424]/10 text-[#7B2424] hover:bg-[#7B2424] hover:text-white px-5 py-2.5 rounded-xl transition-all duration-300 font-semibold text-sm shadow-sm"
                            >
                                <Edit className="w-4 h-4" />
                                Edit Profile
                            </button>
                        )}
                    </div>

                    {/* Inline Edit Form */}
                    {isEditing && (
                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-sw-gray-100 mb-8">
                            <div className="flex items-center gap-2 mb-4 text-[#7B2424] font-bold">
                                <Shield className="w-5 h-5" />
                                <h3>Account Security Settings</h3>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-4">
                                <div>
                                    <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider mb-2">
                                        Full Name
                                    </label>
                                    <input 
                                        type="text" 
                                        value={editName}
                                        onChange={(e) => setEditName(e.target.value)}
                                        className="w-full bg-sw-gray-50 border border-sw-gray-200 rounded-xl outline-none text-sw-gray-900 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B2424]/30 focus:border-[#7B2424] transition-all shadow-inner"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider mb-2">
                                        New Password
                                    </label>
                                    <input 
                                        type="password" 
                                        value={editPassword}
                                        onChange={(e) => setEditPassword(e.target.value)}
                                        placeholder="Leave blank to keep current"
                                        className="w-full bg-sw-gray-50 border border-sw-gray-200 rounded-xl outline-none text-sw-gray-900 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B2424]/30 focus:border-[#7B2424] transition-all placeholder:text-sw-gray-400 shadow-inner"
                                    />
                                </div>
                            </div>
                            <div className="flex gap-3 justify-end pt-2 border-t border-sw-gray-50">
                                <button onClick={() => { setIsEditing(false); setEditPassword(''); }} className="px-5 py-2.5 text-sm font-semibold text-sw-gray-600 hover:bg-sw-gray-100 rounded-xl transition-all duration-200">Cancel</button>
                                <button onClick={handleSaveProfile} className="px-5 py-2.5 text-sm font-bold text-white bg-[#7B2424] hover:bg-[#5A0000] rounded-xl transition-all duration-300 shadow-md">Save Changes</button>
                            </div>
                        </div>
                    )}

                    {/* Stats Boxes */}
                    <div className="grid grid-cols-2 gap-6">
                        <div className="bg-[#D48B25] text-white rounded-2xl p-8 flex flex-col items-center justify-center shadow-sm">
                            <span className="text-5xl font-black mb-2">0</span>
                            <span className="text-xs font-bold uppercase tracking-widest text-white/90">Species Observed</span>
                        </div>
                        <div className="bg-[#D48B25] text-white rounded-2xl p-8 flex flex-col items-center justify-center shadow-sm">
                            <div className="flex items-center gap-3 mb-2">
                                <Camera className="w-7 h-7 opacity-80" />
                                <span className="text-5xl font-black">0</span>
                            </div>
                            <span className="text-xs font-bold uppercase tracking-widest text-white/90">Species w/ Photos</span>
                        </div>
                    </div>

                    {/* Species Observed Empty State */}
                    <div>
                        <h3 className="text-2xl font-bold text-sw-gray-900 mb-6">Species Observed</h3>
                        <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 rounded-lg bg-[#7B2424]/10 flex items-center justify-center text-[#7B2424]">
                                <Camera className="w-5 h-5" />
                            </div>
                            <div>
                                <h4 className="text-xl font-bold text-sw-gray-900">Species with Images</h4>
                                <p className="text-sm text-sw-gray-500">Your documented bird sightings</p>
                            </div>
                        </div>
                        
                        <div className="bg-white border-2 border-sw-gray-100 border-dashed rounded-2xl p-12 flex flex-col items-center justify-center text-center">
                            <div className="w-20 h-20 bg-sw-gray-50 rounded-full flex items-center justify-center text-sw-gray-300 mb-5 shadow-inner">
                                <Bird className="w-10 h-10" />
                            </div>
                            <h5 className="text-lg font-bold text-sw-gray-900">No Species Recorded Yet</h5>
                            <p className="text-sm text-sw-gray-500 mt-2 max-w-sm leading-relaxed">
                                You haven&apos;t submitted any bird observations or photos yet. Head to AyupTrack to start logging the magnificent species you find!
                            </p>
                            <Link href="/ayuptrack/identify" className="mt-6 px-6 py-2.5 bg-sw-gray-900 text-white font-semibold rounded-xl text-sm hover:bg-sw-gray-800 transition-colors duration-300 shadow-md inline-block">
                                Explore AyupTrack
                            </Link>
                        </div>
                    </div>
                </div>

                {/* Right Column: Activity History */}
                <div className="bg-[#7B2424] rounded-3xl lg:min-h-[700px] p-8 text-white shadow-md">
                    <div className="flex items-center gap-4 mb-10">
                        <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
                            <History className="w-6 h-6 text-white" />
                        </div>
                        <h3 className="text-xl font-bold leading-tight tracking-tight">Recent Activity<br/><span className="text-white/70 font-medium text-sm">& Sighting History</span></h3>
                    </div>

                    <div className="flex flex-col items-center justify-center h-80 text-center">
                        <div className="w-24 h-24 rounded-full border border-white/10 flex items-center justify-center mb-6 bg-white/5">
                            <History className="w-10 h-10 text-white/30" />
                        </div>
                        <p className="text-lg font-semibold text-white/90">No recent activity.</p>
                        <p className="text-sm mt-3 max-w-[220px] text-white/50 leading-relaxed">Your sighting logs, badges, and app activity will appear here.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}
