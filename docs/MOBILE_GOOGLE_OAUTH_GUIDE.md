# 🔐 SwampWatch Mobile: Google OAuth & Manual Auth Guide (Shared Supabase Database)

This document provides a comprehensive, end-to-end guide for implementing **both Email/Password Manual Login** and **Google OAuth** in the **SwampWatch Mobile** application (`swampwatch-mobile`). 

It ensures:
1. **Zero Web Redirection**: Tapping **"Sign in with Google"** on mobile will **NEVER** redirect to or leave the user stranded on the web version (`swampwatch-web`). The authentication flow finishes entirely within the mobile app.
2. **Shared Database & Unified User Pool**: Both manual email/password accounts and Google OAuth accounts share the **exact same Supabase PostgreSQL database**, `public.profiles`, and RLS policies used by the web platform.
3. **Identical State Experience**: Regardless of whether a user logs in with email/password or Google, the mobile app stores the session securely in `AsyncStorage`, updates the shared `AuthContext`, and navigates directly into the mobile home/dashboard (`(tabs)`).

---

## 📑 Table of Contents
1. [Why Google OAuth Redirects to the Web App (And How We Fix It)](#1-why-google-oauth-redirects-to-the-web-app-and-how-we-fix-it)
2. [Google Cloud Console Setup](#2-google-cloud-console-setup)
3. [Supabase Dashboard Configuration](#3-supabase-dashboard-configuration)
4. [Mobile App Configuration (`app.json`)](#4-mobile-app-configuration-appjson)
5. [Complete Mobile Code Implementation](#5-complete-mobile-code-implementation)
   - [5.1 Supabase Client (`src/lib/supabase.ts`)](#51-supabase-client-srclibsupabasets)
   - [5.2 Auth Context & State Manager (`src/context/AuthContext.tsx`)](#52-auth-context--state-manager-srccontextauthcontexttsx)
   - [5.3 Unified Login Screen (`app/(auth)/login.tsx`)](#53-unified-login-screen-appauthlogintsx)
6. [Alternative: 100% Native Google Sign-In (Zero Browser Prompt)](#6-alternative-100-native-google-sign-in-zero-browser-prompt)
7. [Database Parity & RLS Verification](#7-database-parity--rls-verification)
8. [Troubleshooting & Verification Checklist](#8-troubleshooting--verification-checklist)

---

## 1. Why Google OAuth Redirects to the Web App (And How We Fix It)

### The Root Cause
In standard Supabase setups, the **Site URL** in the Supabase Dashboard points to the web app (e.g. `https://swampwatch.vercel.app` or `http://localhost:3000`). 

When an OAuth flow is triggered without a mobile deep link or with incorrect redirect settings:
1. Supabase hands off to Google.
2. Google authenticates the user and returns to Supabase.
3. Supabase looks for where to send the user next. If no valid mobile redirect URL is specified or allowed, it falls back to the **Site URL** (the website!).
4. The mobile browser sheet opens the website instead of routing back into your Expo app.

```mermaid
sequenceDiagram
    autonumber
    actor User as Mobile User
    participant App as Mobile App (Expo)
    participant Browser as WebBrowser (In-App)
    participant Supa as Shared Supabase Auth
    participant Google as Google OAuth Server
    participant DB as Shared PostgreSQL (profiles)

    User->>App: Tap "Sign in with Google"
    App->>Supa: signInWithOAuth({ provider: 'google', redirectTo: 'swampwatch://auth/callback' })
    Supa-->>App: Return OAuth URL
    App->>Browser: WebBrowser.openAuthSessionAsync(url, 'swampwatch://...')
    Browser->>Google: Complete Google Login Consent
    Google-->>Supa: Authenticate & Return Tokens
    Note over Supa,DB: Trigger handle_new_user()<br/>Creates/Updates public.profiles
    Supa-->>Browser: Redirect to 'swampwatch://auth/callback#access_token=...&refresh_token=...'
    Browser-->>App: Deep link intercepted! In-app browser dismisses
    App->>Supa: supabase.auth.setSession({ access_token, refresh_token })
    App->>App: Save session to AsyncStorage & Route to (tabs)
```

---

## 2. Google Cloud Console Setup

1. Go to the [Google Cloud Console Credentials Page](https://console.cloud.google.com/apis/credentials).
2. Select or create your SwampWatch project.
3. Configure the **OAuth Consent Screen**:
   - User Type: **External**
   - App name: **SwampWatch**
   - User support email: Select your email.
   - Scopes: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`.
4. Create **OAuth 2.0 Client IDs**:
   - Click **Create Credentials** -> **OAuth Client ID**.
   - Application Type: **Web Application** (Supabase communicates as a Web Client).
   - Name: `SwampWatch Supabase Auth`.
   - **Authorized redirect URIs**:
     ```text
     https://<YOUR-SUPABASE-PROJECT-REF>.supabase.co/auth/v1/callback
     ```
   - Click **Create**. Copy the **Client ID** and **Client Secret**.

---

## 3. Supabase Dashboard Configuration

Ensure the Supabase project is the **exact same one** used by `swampwatch-web`.

1. Open your [Supabase Dashboard](https://supabase.com/dashboard) -> Select your SwampWatch project.
2. Navigate to **Authentication** -> **Providers** -> **Google**:
   - Enable **Google**.
   - Paste the **Client ID** and **Client Secret** obtained from Google Cloud.
   - Toggle **Skip nonce checks** if using standard web browser OAuth.
   - Click **Save**.
3. Navigate to **Authentication** -> **URL Configuration**:
   - **Site URL**: Keep your web URL (e.g. `https://swampwatch.vercel.app` or `http://localhost:3000`). *Do not change this, as the web app relies on it!*
   - **Redirect URLs** (Add both development and production mobile schemes):
     ```text
     swampwatch://*
     swampwatch://auth/callback
     exp://*
     ```
     *(Note: `exp://*` allows testing inside the Expo Go app during local development).*

---

## 4. Mobile App Configuration (`app.json`)

In your `swampwatch-mobile/app.json`, register the custom URI scheme `swampwatch`:

```json
{
  "expo": {
    "name": "SwampWatch",
    "slug": "swampwatch-mobile",
    "scheme": "swampwatch",
    "version": "1.0.0",
    "orientation": "portrait",
    "icon": "./assets/icon.png",
    "userInterfaceStyle": "automatic",
    "splash": {
      "image": "./assets/splash.png",
      "resizeMode": "contain",
      "backgroundColor": "#064e3b"
    },
    "ios": {
      "supportsTablet": true,
      "bundleIdentifier": "com.swampwatch.mobile"
    },
    "android": {
      "adaptiveIcon": {
        "foregroundImage": "./assets/adaptive-icon.png",
        "backgroundColor": "#064e3b"
      },
      "package": "com.swampwatch.mobile"
    },
    "plugins": [
      "expo-router"
    ]
  }
}
```

### Install Required Mobile Packages
Run inside `swampwatch-mobile`:
```bash
npx expo install expo-web-browser expo-linking @react-native-async-storage/async-storage react-native-url-polyfill
```

---

## 5. Complete Mobile Code Implementation

### 5.1 Supabase Client (`src/lib/supabase.ts`)
Must have `detectSessionInUrl: false` so that the JavaScript client doesn't conflict with mobile native navigation.

```typescript
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // Critical for React Native
  },
});
```

---

### 5.2 Auth Context & State Manager (`src/context/AuthContext.tsx`)

This context handles:
1. **Manual Email & Password Login** (`signInWithEmail`)
2. **Google OAuth Login via In-App Browser** (`signInWithGoogle`)
3. **Registration & Signout**
4. Syncing the user's role from `public.profiles`

```tsx
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '../lib/supabase';

// Complete auth session when returning to the app
WebBrowser.maybeCompleteAuthSession();

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: { role: 'user' | 'admin' } | null;
  loading: boolean;
  signInWithEmail: (email: string, pass: string) => Promise<{ error: Error | null }>;
  signUpWithEmail: (email: string, pass: string) => Promise<{ error: Error | null }>;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<{ role: 'user' | 'admin' } | null>(null);
  const [loading, setLoading] = useState(true);

  // Fetch role from public.profiles in the shared database
  const fetchProfile = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .single();

      if (!error && data) {
        setProfile(data as { role: 'user' | 'admin' });
      }
    } catch (err) {
      console.warn('Error fetching profile:', err);
    }
  };

  useEffect(() => {
    // 1. Check current active session on mount
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id);
      }
      setLoading(false);
    });

    // 2. Listen to auth state changes (shared by both Manual and Google OAuth)
    const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);
      if (newSession?.user) {
        await fetchProfile(newSession.user.id);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // --- MANUAL LOGIN (Email & Password) ---
  const signInWithEmail = async (email: string, pass: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: pass,
      });
      return { error };
    } catch (err: any) {
      return { error: err };
    }
  };

  // --- MANUAL SIGN UP ---
  const signUpWithEmail = async (email: string, pass: string) => {
    try {
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password: pass,
      });
      return { error };
    } catch (err: any) {
      return { error: err };
    }
  };

  // --- GOOGLE OAUTH LOGIN (NO WEB REDIRECT) ---
  const signInWithGoogle = async () => {
    try {
      // 1. Generate deep link redirect URI (e.g. swampwatch://auth/callback)
      const redirectUrl = Linking.createURL('auth/callback');

      // 2. Request Google OAuth authorization URL from Supabase
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true,
        },
      });

      if (error) throw error;
      if (!data?.url) throw new Error('No authorization URL returned from Supabase');

      // 3. Open in-app browser sheet. The browser automatically closes upon redirectUrl match!
      const authResult = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);

      if (authResult.type === 'success' && authResult.url) {
        // 4. Parse access_token and refresh_token from the URL fragment
        const urlParams = parseUrlParams(authResult.url);
        
        if (urlParams.access_token && urlParams.refresh_token) {
          // 5. Establish session in Supabase client
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: urlParams.access_token,
            refresh_token: urlParams.refresh_token,
          });

          if (sessionError) throw sessionError;
          return { error: null };
        }
      }

      return { error: null }; // User closed browser or cancelled
    } catch (err: any) {
      return { error: err };
    }
  };

  // --- SIGN OUT ---
  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

// Utility function to extract tokens from the redirect hash
function parseUrlParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');

  const queryString = hashIndex !== -1 
    ? url.substring(hashIndex + 1) 
    : queryIndex !== -1 
    ? url.substring(queryIndex + 1) 
    : '';

  if (!queryString) return params;

  queryString.split('&').forEach((item) => {
    const [key, value] = item.split('=');
    if (key && value) {
      params[decodeURIComponent(key)] = decodeURIComponent(value);
    }
  });

  return params;
}
```

---

### 5.3 Unified Login Screen (`app/(auth)/login.tsx`)

This screen presents both options seamlessly. When either email/password or Google OAuth succeeds, the user is navigated into `/(tabs)`:

```tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';

export default function LoginScreen() {
  const router = useRouter();
  const { signInWithEmail, signInWithGoogle } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  // Manual Email/Password Handler
  const handleEmailLogin = async () => {
    if (!email || !password) {
      Alert.alert('Required Fields', 'Please enter your email and password.');
      return;
    }

    setIsEmailLoading(true);
    const { error } = await signInWithEmail(email, password);
    setIsEmailLoading(false);

    if (error) {
      Alert.alert('Login Failed', error.message);
    } else {
      router.replace('/(tabs)');
    }
  };

  // Google OAuth Handler (Stays within mobile app)
  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true);
    const { error } = await signInWithGoogle();
    setIsGoogleLoading(false);

    if (error) {
      Alert.alert('Google Sign-In Error', error.message);
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-swamp-950"
    >
      <ScrollView contentContainerClassName="flex-grow justify-center px-6 py-12">
        {/* Header Branding */}
        <View className="items-center mb-8">
          <View className="w-16 h-16 bg-swamp-700/40 rounded-2xl items-center justify-center border border-swamp-500/30 mb-3">
            <Text className="text-3xl">🦅</Text>
          </View>
          <Text className="text-3xl font-bold text-white tracking-wider">SwampWatch</Text>
          <Text className="text-sm text-emerald-400/80 mt-1">
            Mobile Field Surveillance & Research
          </Text>
        </View>

        {/* Auth Card */}
        <View className="bg-swamp-900/60 border border-swamp-700/50 rounded-2xl p-6 shadow-xl backdrop-blur-md">
          <Text className="text-xl font-semibold text-white mb-6">Welcome Back</Text>

          {/* Email Input */}
          <View className="mb-4">
            <Text className="text-xs font-medium text-gray-300 uppercase tracking-wider mb-2">
              Email Address
            </Text>
            <TextInput
              className="bg-black/30 border border-swamp-700/60 rounded-xl px-4 py-3.5 text-white placeholder-gray-500"
              placeholder="ranger@swampwatch.org"
              placeholderTextColor="#6b7280"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />
          </View>

          {/* Password Input */}
          <View className="mb-6">
            <Text className="text-xs font-medium text-gray-300 uppercase tracking-wider mb-2">
              Password
            </Text>
            <TextInput
              className="bg-black/30 border border-swamp-700/60 rounded-xl px-4 py-3.5 text-white placeholder-gray-500"
              placeholder="••••••••"
              placeholderTextColor="#6b7280"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
          </View>

          {/* Manual Sign In Button */}
          <TouchableOpacity
            onPress={handleEmailLogin}
            disabled={isEmailLoading || isGoogleLoading}
            className="bg-emerald-600 active:bg-emerald-500 py-3.5 rounded-xl items-center justify-center shadow-lg mb-4"
          >
            {isEmailLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text className="text-white font-semibold text-base">Sign In</Text>
            )}
          </TouchableOpacity>

          {/* Divider */}
          <View className="flex-row items-center my-4">
            <View className="flex-1 h-[1px] bg-swamp-700/60" />
            <Text className="text-xs text-gray-400 px-3 uppercase">Or continue with</Text>
            <View className="flex-1 h-[1px] bg-swamp-700/60" />
          </View>

          {/* Google Sign-In Button */}
          <TouchableOpacity
            onPress={handleGoogleLogin}
            disabled={isEmailLoading || isGoogleLoading}
            className="bg-white/10 border border-white/20 active:bg-white/20 py-3.5 rounded-xl flex-row items-center justify-center shadow-md"
          >
            {isGoogleLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                {/* Google Icon Text Representation */}
                <Text className="font-bold text-lg mr-3 text-red-400">G</Text>
                <Text className="text-white font-medium text-base">Sign in with Google</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Footer Link to Register */}
        <View className="flex-row justify-center mt-6">
          <Text className="text-gray-400 text-sm">Don't have an account? </Text>
          <TouchableOpacity onPress={() => router.push('/(auth)/register')}>
            <Text className="text-emerald-400 font-semibold text-sm">Register</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
```

---

## 6. Alternative: 100% Native Google Sign-In (Zero Browser Prompt)

If you are using **Expo Development Builds (EAS Build / prebuild)** instead of standard Expo Go, you can use `@react-native-google-signin/google-signin` with Supabase's `signInWithIdToken`. 

This is the ultimate mobile experience:
- **No browser pop-up at all** (uses Google Play Services on Android and Google SDK on iOS).
- **Zero chance of web redirection** because there is no redirect URL or browser window.
- Authenticates directly against the same Supabase `auth.users` pool.

### Steps:
1. Install plugin:
   ```bash
   npx expo install @react-native-google-signin/google-signin
   ```
2. Configure in code:
   ```typescript
   import { GoogleSignin } from '@react-native-google-signin/google-signin';
   import { supabase } from '@/lib/supabase';

   GoogleSignin.configure({
     scopes: ['https://www.googleapis.com/auth/userinfo.profile'],
     webClientId: '<YOUR-GOOGLE-WEB-CLIENT-ID>', // From Google Cloud Console
   });

   export async function nativeGoogleLogin() {
     await GoogleSignin.hasPlayServices();
     const userInfo = await GoogleSignin.signIn();

     if (userInfo.data?.idToken) {
       const { data, error } = await supabase.auth.signInWithIdToken({
         provider: 'google',
         token: userInfo.data.idToken,
       });
       if (error) throw error;
       return data;
     } else {
       throw new Error('No ID token present!');
     }
   }
   ```

---

## 7. Database Parity & RLS Verification

Both manual login and Google OAuth map to the exact same shared PostgreSQL database:

### How the User Profile is Created
Whenever a user logs in (either via manual sign-up or Google OAuth for the first time), the PostgreSQL trigger `public.handle_new_user()` in `swampwatch-web/supabase/migrations/20260708_admin_rbac.sql` automatically runs:

```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, role)
  VALUES (new.id, COALESCE(new.raw_user_meta_data->>'role', 'user'))
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

### Shared Tables & Permissions
| Resource | Email/Password | Google OAuth | Web vs Mobile Access |
| :--- | :--- | :--- | :--- |
| `auth.users` | Inserted / Authenticated | Inserted / Authenticated | Exact same pool |
| `public.profiles` | Automatically synced (`role: 'user'` or `'admin'`) | Automatically synced (`role: 'user'`) | Identical |
| `identification_logs` | Can submit & view own observations | Can submit & view own observations | Shared Realtime across both apps |
| Storage `user-reports` | Can upload wildlife photos | Can upload wildlife photos | Shared bucket |

---

## 8. Troubleshooting & Verification Checklist

- [ ] **Web Redirect Still Happening?**
  - Verify that `options: { redirectTo: Linking.createURL('auth/callback'), skipBrowserRedirect: true }` is passed to `supabase.auth.signInWithOAuth`.
  - Verify that `swampwatch://*` and `swampwatch://auth/callback` are added to **Supabase Dashboard -> Authentication -> URL Configuration -> Redirect URLs**.
- [ ] **In-App Browser Not Dismissing After Login?**
  - Ensure `WebBrowser.maybeCompleteAuthSession()` is executed at the top level of your app or auth context.
  - Verify `app.json` has `"scheme": "swampwatch"`.
- [ ] **Tokens Not Persisting?**
  - Check `detectSessionInUrl: false` in `src/lib/supabase.ts`.
  - Confirm `@react-native-async-storage/async-storage` is passed to the Supabase client `storage` option.
- [ ] **Same Database Confirmation**:
  - Log in via Google on mobile. Go to the Supabase Dashboard -> **Authentication** -> **Users**. You will see the Google user with provider `google`.
  - Query `SELECT * FROM public.profiles;` — you will see their corresponding profile UUID matching `auth.users.id`.
