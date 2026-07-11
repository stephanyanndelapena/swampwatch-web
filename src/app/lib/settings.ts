import { createClient } from '@/app/lib/supabase/client';

export interface UserSettings {
  theme: 'light' | 'dark';
  preferredModel: string;
  confidenceThreshold: number;
  enableCrop: boolean;
  defaultRasterLayer: 'truecolor' | 'ndwi' | 'ndvi' | 'lst' | 'none';
  defaultLayerOpacity: number;
  showPins: boolean;
  showThreatZones: boolean;
  showBoundary: boolean;
  showHeatmap: boolean;
  defaultRadius: number;
  defaultAlertThreshold: number;
  emailAlerts: boolean;
  weeklyDigests: boolean;
  autoRefreshInterval: 'manual' | '1m' | '5m' | '10m';
}

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'light',
  preferredModel: 'gemini-2.5-flash',
  confidenceThreshold: 70,
  enableCrop: true,
  defaultRasterLayer: 'truecolor',
  defaultLayerOpacity: 0.65,
  showPins: true,
  showThreatZones: true,
  showBoundary: true,
  showHeatmap: true,
  defaultRadius: 25,
  defaultAlertThreshold: 5,
  emailAlerts: true,
  weeklyDigests: false,
  autoRefreshInterval: 'manual',
};

const LOCAL_STORAGE_KEY = 'swampwatch_settings';

/**
 * Loads user settings. Tries user session user_metadata first, then falls back to localStorage, then defaults.
 */
export async function getMergedSettings(): Promise<UserSettings> {
  let settings = { ...DEFAULT_SETTINGS };

  // Try loading from localStorage first for instant response
  if (typeof window !== 'undefined') {
    const local = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (local) {
      try {
        settings = { ...settings, ...JSON.parse(local) };
      } catch (e) {
        console.error('Error loading settings from localStorage', e);
      }
    }
  }

  // Try loading from Supabase if online/logged in
  try {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user?.user_metadata?.settings) {
      settings = { ...settings, ...session.user.user_metadata.settings };

      // Update localStorage to keep it sync'd
      if (typeof window !== 'undefined') {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(settings));
      }
    }
  } catch (e) {
    console.warn('Failed to load settings from Supabase, using local defaults', e);
  }

  return settings;
}

/**
 * Saves user settings. Updates Supabase metadata if logged in, and updates localStorage.
 */
export async function saveUserSettings(newSettings: Partial<UserSettings>): Promise<{ success: boolean; settings: UserSettings; error?: unknown }> {
  const currentSettings = await getMergedSettings();
  const updatedSettings = { ...currentSettings, ...newSettings };

  // Save to localStorage
  if (typeof window !== 'undefined') {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updatedSettings));
    window.dispatchEvent(new Event('swampwatch_settings_changed'));
  }

  // Save to Supabase
  try {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (session?.user) {
      const { error } = await supabase.auth.updateUser({
        data: { settings: updatedSettings }
      });
      if (error) {
        console.error('Error saving settings to Supabase Auth metadata', error);
        return { success: false, settings: updatedSettings, error };
      }
    }
  } catch (e) {
    console.error('Exception saving settings to Supabase', e);
    // Continue with success since it was saved to localStorage
  }

  return { success: true, settings: updatedSettings };
}
