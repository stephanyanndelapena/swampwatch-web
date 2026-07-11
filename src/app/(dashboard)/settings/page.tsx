'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/app/lib/supabase/client';
import {
    User, Cpu, Map as MapIcon, Bell, Sliders,
    Check, AlertTriangle, Info, Save, RotateCcw, Lock
} from 'lucide-react';
import { showToast } from '@/components/ui/Toast';
import {
    getMergedSettings,
    saveUserSettings,
    DEFAULT_SETTINGS,
    UserSettings
} from '@/app/lib/settings';

type ActiveTab = 'profile' | 'ai' | 'map' | 'notifications' | 'system';

export default function SettingsPage() {
    const [activeTab, setActiveTab] = useState<ActiveTab>('profile');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // Profile States
    const [userName, setUserName] = useState<string>('');
    const [userEmail, setUserEmail] = useState<string>('');
    const [userRole, setUserRole] = useState<string | null>(null);
    const [editName, setEditName] = useState('');
    const [editPassword, setEditPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [savingProfile, setSavingProfile] = useState(false);

    // Settings States
    const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);

    // Load initial data
    useEffect(() => {
        const fetchInitialData = async () => {
            setLoading(true);
            const supabase = createClient();

            try {
                // Fetch auth user details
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

                // Load custom user settings
                const loadedSettings = await getMergedSettings();
                setSettings(loadedSettings);
            } catch (err) {
                console.error('Failed to load initial settings data', err);
                showToast('error', 'Failed to retrieve your configuration. Using defaults.');
            } finally {
                setLoading(false);
            }
        };

        fetchInitialData();
    }, []);

    useEffect(() => {
        const handleSettingsChanged = async () => {
            const current = await getMergedSettings();
            setSettings(current);
        };
        
        if (typeof window !== 'undefined') {
            window.addEventListener('swampwatch_settings_changed', handleSettingsChanged);
        }
        
        return () => {
            if (typeof window !== 'undefined') {
                window.removeEventListener('swampwatch_settings_changed', handleSettingsChanged);
            }
        };
    }, []);

    // Save profile settings (auth updates)
    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editName.trim()) {
            showToast('error', 'Name cannot be empty.');
            return;
        }

        if (editPassword && editPassword !== confirmPassword) {
            showToast('error', 'Passwords do not match.');
            return;
        }

        setSavingProfile(true);
        const supabase = createClient();
        const updates: { data: { full_name: string }; password?: string } = {
            data: { full_name: editName }
        };

        if (editPassword) {
            updates.password = editPassword;
        }

        try {
            const { error } = await supabase.auth.updateUser(updates);
            if (error) {
                showToast('error', error.message);
            } else {
                setUserName(editName);
                setEditPassword('');
                setConfirmPassword('');
                showToast('success', 'Profile security details updated.');

                // Trigger sidebar/header layout name updates by refreshing window if needed, or simply updating current UI state
                if (typeof window !== 'undefined') {
                    // Update header if applicable or cache locally
                    window.dispatchEvent(new Event('storage'));
                }
            }
        } catch (err) {
            console.error('Profile update error:', err);
            showToast('error', 'Failed to update profile details.');
        } finally {
            setSavingProfile(false);
        }
    };

    // Save UI/System configuration settings
    const handleSaveSettings = async (updates: Partial<UserSettings>, sectionName: string) => {
        setSaving(true);
        try {
            const result = await saveUserSettings(updates);
            if (result.success) {
                setSettings(result.settings);
                showToast('success', `${sectionName} preferences saved.`);
            } else {
                showToast('error', `Failed to save ${sectionName} preferences.`);
            }
        } catch (err) {
            console.error('Failed to save settings:', err);
            showToast('error', 'An error occurred while saving.');
        } finally {
            setSaving(false);
        }
    };

    // Reset settings to factory defaults
    const handleResetDefaults = async () => {
        if (confirm('Are you sure you want to restore all settings to defaults?')) {
            setSaving(true);
            try {
                const result = await saveUserSettings(DEFAULT_SETTINGS);
                if (result.success) {
                    setSettings(result.settings);
                    showToast('success', 'Restored settings to factory defaults.');
                }
            } catch (err) {
                console.error(err);
                showToast('error', 'Failed to restore default configurations.');
            } finally {
                setSaving(false);
            }
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-sw-gray-50 flex flex-col items-center justify-center space-y-4">
                <div className="w-10 h-10 border-4 border-sw-primary border-t-transparent rounded-full animate-spin"></div>
                <span className="text-sm font-semibold text-sw-gray-500">Loading Configuration Panel...</span>
            </div>
        );
    }

    return (
        <div className="space-y-8 pb-16 animate-fade-in-up">
            {/* Header section */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sw-gray-150 pb-5">
                <div>
                    <h1 className="text-3xl font-extrabold text-sw-gray-900 tracking-tight flex items-center gap-2">
                        <Sliders className="text-sw-primary w-8 h-8 shrink-0" />
                        System & Account Settings
                    </h1>
                    <p className="text-sm text-sw-gray-500 mt-2">
                        Configure authentication parameters, custom AI classification pipelines, and default map render metrics.
                    </p>
                </div>
            </div>

            {/* Dashboard Container */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

                {/* 1. Navigation Sidebar */}
                <div className="lg:col-span-4 bg-white rounded-2xl border border-sw-gray-150 p-5 shadow-sm space-y-2">
                    <div className="px-3 pb-3 border-b border-sw-gray-100 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-sw-primary/10 flex items-center justify-center font-bold text-sw-primary">
                            {userName.charAt(0).toUpperCase()}
                        </div>
                        <div className="text-left min-w-0">
                            <span className="text-sm font-bold text-sw-gray-800 block truncate">{userName}</span>
                            <span className="text-[10px] text-sw-gray-400 block truncate">{userEmail}</span>
                        </div>
                    </div>

                    <nav className="space-y-1.5 pt-3">
                        {[
                            { id: 'profile', name: 'Profile & Security', icon: User, desc: 'Manage your name and password' },
                            { id: 'ai', name: 'AyupTrack AI Settings', icon: Cpu, desc: 'Gemini model and cropping criteria' },
                            { id: 'map', name: 'Interactive Map Defaults', icon: MapIcon, desc: 'Geospatial styles and telemetry limits' },
                            { id: 'notifications', name: 'Notifications & Alerts', icon: Bell, desc: 'Ecosystem emails and alerts' },
                            { id: 'system', name: 'System Options', icon: RotateCcw, desc: 'Auto-refresh and factory reset' }
                        ].map((tab) => {
                            const Icon = tab.icon;
                            const isActive = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id as ActiveTab)}
                                    className={`w-full flex items-start gap-3.5 px-4 py-3 rounded-xl transition-all duration-200 text-left ${isActive
                                            ? 'bg-sw-primary/10 border-l-4 border-sw-primary text-sw-primary font-bold shadow-sm'
                                            : 'text-sw-gray-600 hover:bg-sw-gray-50/70 hover:text-sw-gray-900'
                                        }`}
                                >
                                    <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${isActive ? 'text-sw-primary' : 'text-sw-gray-450'}`} />
                                    <div className="min-w-0">
                                        <span className="text-xs font-bold block">{tab.name}</span>
                                        <span className="text-[10px] text-sw-gray-400 font-medium block truncate mt-0.5">{tab.desc}</span>
                                    </div>
                                </button>
                            );
                        })}
                    </nav>
                </div>

                {/* 2. Main Content View Area */}
                <div className="lg:col-span-8 bg-white rounded-2xl border border-sw-gray-150 p-8 shadow-sm min-h-[460px] flex flex-col justify-between">

                    {/* Tab Panels */}
                    <div>
                        {/* A. Profile & Security Tab */}
                        {activeTab === 'profile' && (
                            <form onSubmit={handleSaveProfile} className="space-y-6 animate-fade-in text-left">
                                <div className="border-b border-sw-gray-100 pb-3 flex justify-between items-center">
                                    <h3 className="font-bold text-sw-gray-900 text-md tracking-tight flex items-center gap-2">
                                        <User className="w-5 h-5 text-sw-primary" />
                                        Profile & Security Details
                                    </h3>
                                    {userRole && (
                                        <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider ${userRole === 'admin'
                                                ? 'bg-[#7B0000]/10 text-[#7B0000] border border-[#7B0000]/20'
                                                : 'bg-sw-gray-100 text-sw-gray-600 border border-sw-gray-200'
                                            }`}>
                                            {userRole} account
                                        </span>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider mb-2">
                                            Registered Email
                                        </label>
                                        <div className="w-full bg-sw-gray-50 border border-sw-gray-250 text-sw-gray-500 rounded-xl px-4 py-3 text-sm select-none">
                                            {userEmail}
                                        </div>
                                        <p className="text-[10px] text-sw-gray-400 mt-1">To change email, contact a system administrator.</p>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider mb-2">
                                            Full Name
                                        </label>
                                        <input
                                            type="text"
                                            value={editName}
                                            onChange={(e) => setEditName(e.target.value)}
                                            className="w-full bg-sw-gray-50 border border-sw-gray-250 rounded-xl outline-none text-sw-gray-800 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B0000]/30 focus:border-[#7B0000] transition-all"
                                            placeholder="Your Full Name"
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="border-t border-sw-gray-100 pt-6 mt-6 space-y-4">
                                    <div className="flex items-center gap-2 text-sw-gray-700 font-bold text-sm">
                                        <Lock className="w-4.5 h-4.5 text-sw-primary" />
                                        <h4>Reset User Password</h4>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div>
                                            <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider mb-2">
                                                New Password
                                            </label>
                                            <input
                                                type="password"
                                                value={editPassword}
                                                onChange={(e) => setEditPassword(e.target.value)}
                                                className="w-full bg-sw-gray-50 border border-sw-gray-250 rounded-xl outline-none text-sw-gray-850 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B0000]/30 focus:border-[#7B0000] transition-all placeholder:text-sw-gray-400"
                                                placeholder="Leave blank to keep current"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider mb-2">
                                                Confirm New Password
                                            </label>
                                            <input
                                                type="password"
                                                value={confirmPassword}
                                                onChange={(e) => setConfirmPassword(e.target.value)}
                                                className="w-full bg-sw-gray-50 border border-sw-gray-250 rounded-xl outline-none text-sw-gray-850 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B0000]/30 focus:border-[#7B0000] transition-all placeholder:text-sw-gray-400"
                                                placeholder="Confirm new password"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="pt-4 flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={savingProfile}
                                        className="bg-sw-primary hover:bg-sw-primary-dark text-white font-bold px-6 py-2.5 rounded-xl shadow-md transition-all duration-300 flex items-center gap-2 text-xs disabled:opacity-50 cursor-pointer"
                                    >
                                        <Save className="w-4 h-4" />
                                        {savingProfile ? 'Saving profile...' : 'Save Profile Details'}
                                    </button>
                                </div>
                            </form>
                        )}

                        {/* B. AI & AyupTrack Settings Tab */}
                        {activeTab === 'ai' && (
                            <div className="space-y-6 animate-fade-in text-left">
                                <div className="border-b border-sw-gray-100 pb-3">
                                    <h3 className="font-bold text-sw-gray-900 text-md tracking-tight flex items-center gap-2">
                                        <Cpu className="w-5 h-5 text-sw-primary" />
                                        AyupTrack AI Classification Settings
                                    </h3>
                                </div>

                                <div className="space-y-6">
                                    {/* Crop Switch */}
                                    <div className="flex items-start justify-between p-4 rounded-xl border border-sw-gray-150 bg-sw-gray-50/50">
                                        <div className="space-y-1 max-w-[80%]">
                                            <span className="text-xs font-bold text-sw-gray-700 block">Stage 2 Bounding-Box Cropping</span>
                                            <p className="text-[10px] text-sw-gray-450 leading-relaxed">
                                                Enable to automatically scan the uploaded specimen photo using Gemini to detect the primary bird subject, and crop it to enhance taxonomical identification accuracy. Bypassing this uses the raw full image.
                                            </p>
                                        </div>
                                        <label className="relative inline-flex items-center cursor-pointer mt-1 select-none">
                                            <input
                                                type="checkbox"
                                                checked={settings.enableCrop}
                                                onChange={(e) => handleSaveSettings({ enableCrop: e.target.checked }, 'AI Crop')}
                                                className="sr-only peer"
                                            />
                                            <div className="w-9 h-5 bg-sw-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-sw-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sw-primary"></div>
                                        </label>
                                    </div>

                                    {/* Preferred Model */}
                                    <div className="space-y-2">
                                        <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider">
                                            Preferred AI Classification Model
                                        </label>
                                        <div className="relative">
                                            <select
                                                value={settings.preferredModel}
                                                onChange={(e) => handleSaveSettings({ preferredModel: e.target.value }, 'Preferred Model')}
                                                className="w-full bg-sw-gray-50 border border-sw-gray-250 rounded-xl outline-none text-sw-gray-800 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B0000]/30 focus:border-[#7B0000] transition-all appearance-none cursor-pointer"
                                            >
                                                <option value="gemini-3.5-flash">Gemini 3.5 Flash (Medium)</option>
                                                <option value="gemini-2.5-flash">Gemini 2.5 Flash (Default)</option>
                                                <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
                                                <option value="gemini-flash-latest">Gemini Flash Latest</option>
                                            </select>
                                            <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-sw-gray-500">
                                                ▼
                                            </div>
                                        </div>
                                        <p className="text-[10px] text-sw-gray-400">
                                            First fallback selection triggered in backend pipeline during verification checks.
                                        </p>
                                    </div>

                                    {/* Confidence Threshold */}
                                    <div className="space-y-2 pt-2">
                                        <div className="flex justify-between items-center">
                                            <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider">
                                                Confidence Approval Threshold
                                            </label>
                                            <span className="bg-sw-primary/10 text-sw-primary text-xs font-bold px-2 py-0.5 rounded border border-sw-primary/10">
                                                {settings.confidenceThreshold}%
                                            </span>
                                        </div>
                                        <input
                                            type="range"
                                            min="30"
                                            max="95"
                                            step="5"
                                            value={settings.confidenceThreshold}
                                            onChange={(e) => setSettings(prev => ({ ...prev, confidenceThreshold: parseInt(e.target.value) }))}
                                            onMouseUp={() => handleSaveSettings({ confidenceThreshold: settings.confidenceThreshold }, 'Confidence Threshold')}
                                            onTouchEnd={() => handleSaveSettings({ confidenceThreshold: settings.confidenceThreshold }, 'Confidence Threshold')}
                                            className="w-full h-1.5 bg-sw-gray-150 rounded-lg appearance-none cursor-pointer accent-sw-primary"
                                        />
                                        <div className="flex justify-between text-[9px] font-semibold text-sw-gray-400">
                                            <span>30% (Low)</span>
                                            <span>95% (Strict)</span>
                                        </div>
                                        <p className="text-[10px] text-sw-gray-400">
                                            Filters lower accuracy classifications from local displays or flags them.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* C. Interactive Map Defaults Tab */}
                        {activeTab === 'map' && (
                            <div className="space-y-6 animate-fade-in text-left">
                                <div className="border-b border-sw-gray-100 pb-3">
                                    <h3 className="font-bold text-sw-gray-900 text-md tracking-tight flex items-center gap-2">
                                        <MapIcon className="w-5 h-5 text-sw-primary" />
                                        Interactive Geospatial Map Defaults
                                    </h3>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {/* Default Raster Layer */}
                                    <div className="space-y-2">
                                        <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider">
                                            Default Satellite Raster Layer
                                        </label>
                                        <div className="relative">
                                            <select
                                                value={settings.defaultRasterLayer}
                                                onChange={(e) => handleSaveSettings({ defaultRasterLayer: e.target.value as UserSettings['defaultRasterLayer'] }, 'Default Map Layer')}
                                                className="w-full bg-sw-gray-50 border border-sw-gray-250 rounded-xl outline-none text-sw-gray-800 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B0000]/30 focus:border-[#7B0000] transition-all appearance-none cursor-pointer"
                                            >
                                                <option value="truecolor">True Color SR</option>
                                                <option value="ndwi">Water Index (NDWI)</option>
                                                <option value="ndvi">Vegetation Index (NDVI)</option>
                                                <option value="lst">Surface Temp (LST)</option>
                                                <option value="none">No Overlay (Basemap Only)</option>
                                            </select>
                                            <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-sw-gray-500">
                                                ▼
                                            </div>
                                        </div>
                                    </div>

                                    {/* Default Layer Opacity */}
                                    <div className="space-y-2">
                                        <div className="flex justify-between items-center">
                                            <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider">
                                                Default Overlay Opacity
                                            </label>
                                            <span className="bg-sw-gray-100 text-sw-gray-700 text-[11px] font-bold px-2 py-0.5 rounded">
                                                {Math.round(settings.defaultLayerOpacity * 100)}%
                                            </span>
                                        </div>
                                        <input
                                            type="range"
                                            min="0.1"
                                            max="1"
                                            step="0.05"
                                            value={settings.defaultLayerOpacity}
                                            onChange={(e) => setSettings(prev => ({ ...prev, defaultLayerOpacity: parseFloat(e.target.value) }))}
                                            onMouseUp={() => handleSaveSettings({ defaultLayerOpacity: settings.defaultLayerOpacity }, 'Map Opacity')}
                                            onTouchEnd={() => handleSaveSettings({ defaultLayerOpacity: settings.defaultLayerOpacity }, 'Map Opacity')}
                                            className="w-full h-1.5 bg-sw-gray-150 rounded-lg appearance-none cursor-pointer accent-sw-primary"
                                        />
                                        <div className="flex justify-between text-[9px] font-semibold text-sw-gray-400">
                                            <span>10%</span>
                                            <span>100%</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="border-t border-sw-gray-100 pt-6 mt-6 space-y-4">
                                    <h4 className="text-xs font-extrabold text-sw-gray-400 uppercase tracking-wider">Default Telemetry Layer Visibilities</h4>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {[
                                            { key: 'showPins', label: 'Sighting Pins', desc: 'Validated bird positions' },
                                            { key: 'showThreatZones', label: 'Threat Alert Zones', desc: 'Density threshold boundaries' },
                                            { key: 'showBoundary', label: 'Wetland Limits Boundaries', desc: 'Candaba Swamp borders' },
                                            { key: 'showHeatmap', label: 'Hotspot Heatmap', desc: 'Species density indicator' }
                                        ].map((item) => (
                                            <label
                                                key={item.key}
                                                className="flex items-center justify-between p-3.5 rounded-xl border border-sw-gray-150 bg-sw-gray-50/30 hover:bg-sw-gray-50 transition-colors cursor-pointer select-none"
                                            >
                                                <div className="text-left">
                                                    <div className="text-xs font-bold text-sw-gray-700">{item.label}</div>
                                                    <div className="text-[10px] text-sw-gray-400 leading-normal">{item.desc}</div>
                                                </div>
                                                <input
                                                    type="checkbox"
                                                    checked={settings[item.key as keyof UserSettings] as boolean}
                                                    onChange={(e) => handleSaveSettings({ [item.key]: e.target.checked } as Partial<UserSettings>, item.label)}
                                                    className="w-4.5 h-4.5 text-sw-primary border-sw-gray-300 rounded focus:ring-sw-primary/20 accent-sw-primary cursor-pointer shrink-0 ml-3"
                                                />
                                            </label>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-sw-gray-100">
                                    {/* Default Radius */}
                                    <div className="space-y-2">
                                        <div className="flex justify-between items-center">
                                            <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider">
                                                Default Query Search Radius
                                            </label>
                                            <span className="bg-sw-primary/10 text-sw-primary text-xs font-bold px-2 py-0.5 rounded">
                                                {settings.defaultRadius} km
                                            </span>
                                        </div>
                                        <input
                                            type="range"
                                            min="5"
                                            max="50"
                                            step="5"
                                            value={settings.defaultRadius}
                                            onChange={(e) => setSettings(prev => ({ ...prev, defaultRadius: parseInt(e.target.value) }))}
                                            onMouseUp={() => handleSaveSettings({ defaultRadius: settings.defaultRadius }, 'Search Radius')}
                                            onTouchEnd={() => handleSaveSettings({ defaultRadius: settings.defaultRadius }, 'Search Radius')}
                                            className="w-full h-1.5 bg-sw-gray-150 rounded-lg appearance-none cursor-pointer accent-sw-primary"
                                        />
                                        <div className="flex justify-between text-[9px] font-semibold text-sw-gray-400">
                                            <span>5 km</span>
                                            <span>50 km</span>
                                        </div>
                                    </div>

                                    {/* Default Alert Threshold */}
                                    <div className="space-y-2">
                                        <div className="flex justify-between items-center">
                                            <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider">
                                                Default Sighting Alert Threshold
                                            </label>
                                            <span className="bg-sw-error/10 text-sw-error text-xs font-bold px-2 py-0.5 rounded">
                                                {settings.defaultAlertThreshold} birds
                                            </span>
                                        </div>
                                        <input
                                            type="range"
                                            min="1"
                                            max="50"
                                            step="1"
                                            value={settings.defaultAlertThreshold}
                                            onChange={(e) => setSettings(prev => ({ ...prev, defaultAlertThreshold: parseInt(e.target.value) }))}
                                            onMouseUp={() => handleSaveSettings({ defaultAlertThreshold: settings.defaultAlertThreshold }, 'Alert Threshold')}
                                            onTouchEnd={() => handleSaveSettings({ defaultAlertThreshold: settings.defaultAlertThreshold }, 'Alert Threshold')}
                                            className="w-full h-1.5 bg-sw-gray-150 rounded-lg appearance-none cursor-pointer accent-sw-primary"
                                        />
                                        <div className="flex justify-between text-[9px] font-semibold text-sw-gray-400">
                                            <span>1 bird</span>
                                            <span>50 birds</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* D. Notifications & Alerts Tab */}
                        {activeTab === 'notifications' && (
                            <div className="space-y-6 animate-fade-in text-left">
                                <div className="border-b border-sw-gray-100 pb-3">
                                    <h3 className="font-bold text-sw-gray-900 text-md tracking-tight flex items-center gap-2">
                                        <Bell className="w-5 h-5 text-sw-primary" />
                                        Notifications & Alert Subscriptions
                                    </h3>
                                </div>

                                <div className="space-y-4">
                                    {/* Email Alerts Toggle */}
                                    <label className="flex items-start justify-between p-4 rounded-xl border border-sw-gray-150 bg-sw-gray-50/50 cursor-pointer select-none">
                                        <div className="space-y-1 max-w-[80%]">
                                            <span className="text-xs font-bold text-sw-gray-700 block">Critical Threat Zone Alerts</span>
                                            <p className="text-[10px] text-sw-gray-450 leading-relaxed">
                                                Send immediate email alerts when telemetry readings indicate bird counts exceeding sighting alert limits within designated threat buffer zones in Candaba Swamp.
                                            </p>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={settings.emailAlerts}
                                            onChange={(e) => handleSaveSettings({ emailAlerts: e.target.checked }, 'Critical Alerts')}
                                            className="w-4.5 h-4.5 text-sw-primary border-sw-gray-300 rounded focus:ring-sw-primary/20 accent-sw-primary cursor-pointer mt-1"
                                        />
                                    </label>

                                    {/* Weekly Digest Toggle */}
                                    <label className="flex items-start justify-between p-4 rounded-xl border border-sw-gray-150 bg-sw-gray-50/50 cursor-pointer select-none">
                                        <div className="space-y-1 max-w-[80%]">
                                            <span className="text-xs font-bold text-sw-gray-700 block">Weekly Ecosystem Digest</span>
                                            <p className="text-[10px] text-sw-gray-450 leading-relaxed">
                                                Subscribe to a weekly summary report detailing avian count trajectories, key NDVI/NDWI satellite index shifts, and administrative activity logs.
                                            </p>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={settings.weeklyDigests}
                                            onChange={(e) => handleSaveSettings({ weeklyDigests: e.target.checked }, 'Weekly Digest')}
                                            className="w-4.5 h-4.5 text-sw-primary border-sw-gray-300 rounded focus:ring-sw-primary/20 accent-sw-primary cursor-pointer mt-1"
                                        />
                                    </label>
                                </div>
                            </div>
                        )}

                        {/* E. System & Reset Options Tab */}
                        {activeTab === 'system' && (
                            <div className="space-y-6 animate-fade-in text-left">
                                <div className="border-b border-sw-gray-100 pb-3">
                                    <h3 className="font-bold text-sw-gray-900 text-md tracking-tight flex items-center gap-2">
                                        <RotateCcw className="w-5 h-5 text-sw-primary" />
                                        System Options & Preferences
                                    </h3>
                                </div>

                                <div className="space-y-6">
                                    {/* Application Theme */}
                                    <div className="space-y-2">
                                        <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider">
                                            Application Theme Mode
                                        </label>
                                        <div className="relative">
                                            <select
                                                value={settings.theme}
                                                onChange={(e) => {
                                                    const val = e.target.value as 'light' | 'dark';
                                                    handleSaveSettings({ theme: val }, 'App Theme');
                                                    if (typeof window !== 'undefined') {
                                                        if (val === 'dark') {
                                                            document.documentElement.classList.add('dark');
                                                        } else {
                                                            document.documentElement.classList.remove('dark');
                                                        }
                                                    }
                                                }}
                                                className="w-full bg-sw-gray-50 border border-sw-gray-250 rounded-xl outline-none text-sw-gray-800 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B0000]/30 focus:border-[#7B0000] transition-all appearance-none cursor-pointer"
                                            >
                                                <option value="light">Light Mode</option>
                                                <option value="dark">Dark Mode</option>
                                            </select>
                                            <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-sw-gray-500">
                                                ▼
                                            </div>
                                        </div>
                                        <p className="text-[10px] text-sw-gray-400">
                                            Select your visual layout preference for maps, telemetry grids, and analytics dashboards.
                                        </p>
                                    </div>

                                    {/* Auto Refresh */}
                                    <div className="space-y-2">
                                        <label className="block text-xs font-bold text-sw-gray-600 uppercase tracking-wider">
                                            Telemetry Auto-Refresh Interval
                                        </label>
                                        <div className="relative">
                                            <select
                                                value={settings.autoRefreshInterval}
                                                onChange={(e) => handleSaveSettings({ autoRefreshInterval: e.target.value as UserSettings['autoRefreshInterval'] }, 'Auto-Refresh Interval')}
                                                className="w-full bg-sw-gray-50 border border-sw-gray-250 rounded-xl outline-none text-sw-gray-800 px-4 py-3 text-sm focus:ring-2 focus:ring-[#7B0000]/30 focus:border-[#7B0000] transition-all appearance-none cursor-pointer"
                                            >
                                                <option value="manual">Manual Refresh Only</option>
                                                <option value="1m">Every 1 Minute</option>
                                                <option value="5m">Every 5 Minutes</option>
                                                <option value="10m">Every 10 Minutes</option>
                                            </select>
                                            <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-sw-gray-500">
                                                ▼
                                            </div>
                                        </div>
                                        <p className="text-[10px] text-sw-gray-400">
                                            Determines how frequently the interactive map queries Supabase and eBird API servers.
                                        </p>
                                    </div>

                                    {/* Factory Reset */}
                                    <div className="p-5 rounded-xl border-2 border-dashed border-red-200 bg-red-50/20 space-y-4">
                                        <div className="flex items-start gap-3 text-left">
                                            <AlertTriangle className="w-5 h-5 text-sw-error shrink-0 mt-0.5" />
                                            <div>
                                                <span className="text-xs font-bold text-sw-gray-800 block">Restore Settings Defaults</span>
                                                <p className="text-[10px] text-sw-gray-450 leading-relaxed mt-1">
                                                    Resetting will wipe all map layer defaults, preferred AI classification parameters, and notification alerts preferences, reverting them back to standard app credentials. Password and Profile Name will not be impacted.
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex justify-end">
                                            <button
                                                onClick={handleResetDefaults}
                                                type="button"
                                                className="bg-sw-error hover:bg-red-700 text-white font-bold px-4 py-2 rounded-xl text-xs shadow-md transition-colors cursor-pointer"
                                            >
                                                Reset to Factory Defaults
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Bottom Status Panel */}
                    <div className="mt-8 pt-4 border-t border-sw-gray-100 flex justify-between items-center text-[10px] text-sw-gray-450 select-none">
                        <span className="flex items-center gap-1">
                            <Info className="w-3.5 h-3.5 text-sw-primary" />
                            Session active. Preferences auto-saved to cloud user profile.
                        </span>
                        {saving && (
                            <span className="text-sw-primary font-bold animate-pulse flex items-center gap-1.5">
                                <Check className="w-3.5 h-3.5" /> Synchronizing...
                            </span>
                        )}
                    </div>

                </div>
            </div>
        </div>
    );
}
