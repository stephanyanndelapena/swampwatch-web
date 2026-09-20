# 📱 SwampWatch Mobile Development System Architecture & Specification

## 1. Executive Summary & Vision

**SwampWatch Mobile** is the native mobile companion app designed for field researchers, park rangers, community contributors, and administrators involved in wetland bird monitoring and environmental surveillance. 

Although **SwampWatch Web** (`swampwatch-web`) and **SwampWatch Mobile** (`swampwatch-mobile`) reside in **completely separate git repositories**, they connect to and share the **exact same Supabase backend and PostgreSQL database instance**. 

This multi-repository, single-backend architecture provides maximum team autonomy and platform-specific agility while ensuring real-time cross-platform data synchronization, unified authentication (SSO), central role-based access control (RBAC), and shared cloud storage buckets.

---

## 2. Multi-Repository Ecosystem Architecture

Below is the multi-repository ecosystem diagram showing how the two independent codebases (`swampwatch-web` and `swampwatch-mobile`) interact with the single centralized Supabase platform.

```mermaid
flowchart TB
    subgraph Repositories["Independent Repositories"]
        WebRepo["📁 Repository 1: swampwatch-web\n(Next.js 16 / React 19)"]
        MobileRepo["📁 Repository 2: swampwatch-mobile\n(React Native / NativeWind)"]
    end

    subgraph Supabase["Shared Supabase Backend (Cloud / Self-Hosted)"]
        Auth["🔑 Supabase Auth (Shared User Pool)"]
        DB[(🗄️ Shared PostgreSQL Database)]
        Storage["📁 Shared Storage Buckets"]
        Realtime["⚡ Supabase Realtime Engine"]
    end

    subgraph DB_Tables["Shared Database Schema & Tables"]
        Profiles["public.profiles (RBAC: user/admin)"]
        Logs["public.identification_logs (Bird Observations)"]
        History["public.admin_report_history (Audit Trail)"]
    end

    subgraph Storage_Buckets["Shared Buckets"]
        UserReports["bucket: user-reports"]
        Templates["bucket: report-templates"]
    end

    WebRepo -->|Direct API / SSR| Auth
    WebRepo -->|PostgreSQL Query| DB
    WebRepo -->|Upload / Download| Storage

    MobileRepo -->|Direct REST / Auth API| Auth
    MobileRepo -->|PostgreSQL Query| DB
    MobileRepo -->|Upload / Download| Storage
    MobileRepo -->|WebSocket| Realtime

    DB --- Profiles
    DB --- Logs
    DB --- History

    Storage --- UserReports
    Storage --- Templates
```

---

## 3. Technology Stack & Specifications

| Layer | Component / Tool | Version / Spec | Purpose & Notes |
| :--- | :--- | :--- | :--- |
| **Repository Setup** | **Separate Repos** | `swampwatch-mobile` repo | Decoupled codebase dedicated strictly to mobile build & release pipelines. |
| **Framework** | **React Native** (Expo SDK 51+) | `react-native 0.74+` / `expo 51+` | Native cross-platform engine targeting iOS & Android. |
| **Styling System** | **NativeWind** | `nativewind v4` | Tailwind CSS utility styling adapted for React Native components. |
| **Backend & DB** | **Supabase** | `@supabase/supabase-js v2.40+` | Shared BaaS providing DB, Auth, Storage, and Realtime across both repos. |
| **Session Storage** | **AsyncStorage** | `@react-native-async-storage/async-storage` | Secure local auth session storage for React Native environment. |
| **URL Polyfill** | **react-native-url-polyfill** | `^2.0.0` | Required URL polyfill for Supabase JS client on mobile JavaScript engine. |
| **Navigation** | **Expo Router v3** | `expo-router ~3.5.0` | File-based navigation structure matching Next.js app folder conventions. |
| **Device Capabilities** | `expo-camera`, `expo-location`, `expo-image-picker` | Expo SDK 51+ | Native camera capture, GPS geotagging, and local asset picking. |
| **State & Cache** | **Zustand** + **TanStack Query** | `zustand v5`, `@tanstack/react-query v5` | Global application state management and offline-first log queueing. |

---

## 4. Multi-Repository & Shared Database Strategy

### 4.1 Environment Configuration Alignment
Both repositories maintain their own independent `.env` / configuration files, but point to the **same Supabase URL and Anon Key**:

- **Web Repo (`swampwatch-web/.env.local`)**:
  ```env
  NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
  NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
  ```
- **Mobile Repo (`swampwatch-mobile/.env`)**:
  ```env
  EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
  EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
  ```

---

### 4.2 Database Migration Ownership & Type Synchronization

In a multi-repo strategy with a shared database, database migrations must be controlled deterministically to prevent conflicts between the web and mobile teams.

#### Migration Ownership Workflow
1. **Single Source of Truth for Migrations**: The SQL migrations (`supabase/migrations/`) are managed inside the primary backend/web repository (`swampwatch-web`) or a dedicated `swampwatch-db` repository.
2. **Database Types Generation**: Both repositories maintain strict TypeScript typing for the shared database.
3. **Automated Schema Type Syncing for Mobile**:
   Run the following command in the `swampwatch-mobile` repository whenever the backend database schema is updated:

   ```bash
   npx supabase gen types typescript --project-id <your-supabase-project-id> > src/types/database.types.ts
   ```

   *(Optional CI/CD Automation)*: Set up a GitHub Action in the web repository that dispatches a workflow to `swampwatch-mobile` to update `src/types/database.types.ts` via Pull Request automatically whenever new SQL migrations are merged!

---

### 4.3 Shared Schemas, Tables & RLS Policies

1. **`public.profiles`**: Stores user metadata and role assignment (`user` vs `admin`).
   - Trigger `public.handle_new_user()` automatically executes on `auth.users` insertion, generating a profile regardless of whether the user signs up from Web or Mobile.
2. **`public.identification_logs`**: Stores bird and wildlife observation entries submitted by mobile field users or web users.
   - Standard users can create logs where `user_id = auth.uid()`, view their own submitted logs, and view all `accepted` logs.
   - Admin users (checked via `public.is_admin()`) have full CRUD access across both platforms.
3. **`public.admin_report_history`**: Audit trail restricted exclusively to admin roles.

---

## 5. Mobile Project Directory Structure (`swampwatch-mobile`)

```text
swampwatch-mobile/
├── assets/                       # App icons, splash screen, images
│   ├── icon.png
│   ├── splash.png
│   └── adaptive-icon.png
├── app/                          # Expo Router File-Based Navigation
│   ├── _layout.tsx               # Root Provider & NativeWind Global Styles
│   ├── (auth)/                   # Authentication Routes
│   │   ├── _layout.tsx
│   │   ├── login.tsx             # Login Screen
│   │   └── register.tsx          # Sign Up Screen
│   ├── (tabs)/                   # Core Mobile Tab Bar Screens
│   │   ├── _layout.tsx           # Tab Bar Configuration
│   │   ├── index.tsx             # Home / Dashboard
│   │   ├── map.tsx               # Interactive Geolocation Sightings Map
│   │   ├── log-sightings.tsx     # Camera Capture & Observation Entry
│   │   ├── history.tsx           # My Observations & Status Tracker
│   │   └── profile.tsx           # User Account Settings & Role Badge
│   ├── (admin)/                  # Mobile Admin Screen
│   │   ├── _layout.tsx
│   │   └── review-logs.tsx       # Approve / Reject Observations
│   └── modal/
│       └── bird-detail.tsx       # Species Modal Detail Screen
├── src/
│   ├── components/               # Reusable NativeWind UI Components
│   │   ├── ui/
│   │   │   ├── Button.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Input.tsx
│   │   │   └── Badge.tsx
│   │   ├── camera/
│   │   │   └── CameraScanner.tsx
│   │   └── map/
│   │       └── SightingsMap.tsx
│   ├── context/
│   │   └── AuthContext.tsx       # Cross-platform Supabase Auth Context
│   ├── hooks/
│   │   ├── useAuth.ts
│   │   ├── useIdentificationLogs.ts
│   │   └── useLocation.ts
│   ├── lib/
│   │   ├── supabase.ts           # Supabase Client configured for React Native
│   │   └── storage.ts            # Image upload to shared Supabase buckets
│   ├── store/
│   │   └── useObservationStore.ts # Offline observation queue (Zustand)
│   └── types/
│       ├── database.types.ts     # Auto-generated Supabase Schema Types
│       └── app.ts
├── .env                          # Mobile Environment Variables
├── app.json                      # Expo Config
├── babel.config.js               # NativeWind Babel Setup
├── metro.config.js               # Metro Config for NativeWind
├── tailwind.config.js            # Tailwind Custom Palette & Design System
├── tsconfig.json
└── package.json
```

---

## 6. Code Walkthroughs for Mobile Development

### 6.1 Supabase Client for React Native (`src/lib/supabase.ts`)

```typescript
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Database } from '../types/database.types';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // Must be false in React Native environment
  },
});
```

---

### 6.2 NativeWind Styling Configuration

#### `tailwind.config.js`
```javascript
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        swamp: {
          50: '#f2f9f6',
          100: '#e1f2eb',
          500: '#10b981',
          700: '#047857',
          900: '#064e3b',
          950: '#022c22',
        },
        accent: {
          gold: '#f59e0b',
          alert: '#ef4444',
        }
      },
    },
  },
  plugins: [],
}
```

---

### 7. Cross-Platform Sighting Submission Workflow

Mobile users record sightings in the field. The observation photo uploads to the shared `user-reports` bucket and inserts a row into `identification_logs`. Administrators reviewing the submission via **SwampWatch Web** can immediately update the status (`accepted` / `rejected`), triggering instant feedback on **SwampWatch Mobile**.

```typescript
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { supabase } from '@/lib/supabase';

export async function submitBirdObservation(
  commonName: string, 
  scientificName: string, 
  confidence: number,
  description?: string
) {
  // 1. Get current GPS Coordinates
  const { status: locStatus } = await Location.requestForegroundPermissionsAsync();
  if (locStatus !== 'granted') throw new Error('Location permission required');
  const location = await Location.getCurrentPositionAsync({});

  // 2. Capture / Select Photo
  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: true,
    quality: 0.8,
  });

  if (result.canceled || !result.assets[0]) return;
  const asset = result.assets[0];

  // 3. Prepare File Stream & Name
  const response = await fetch(asset.uri);
  const blob = await response.blob();
  const fileName = `mobile_observation_${Date.now()}.jpg`;
  const filePath = `observations/${fileName}`;

  // 4. Upload to Shared Storage Bucket ('user-reports')
  const { error: uploadError } = await supabase.storage
    .from('user-reports')
    .upload(filePath, blob, { contentType: 'image/jpeg' });

  if (uploadError) throw uploadError;

  // 5. Retrieve Public URL
  const { data: urlData } = supabase.storage
    .from('user-reports')
    .getPublicUrl(filePath);

  // 6. Get Current User Session
  const { data: userData } = await supabase.auth.getUser();
  
  // 7. Insert Record into Shared PostgreSQL Database Table
  const { data, error: dbError } = await supabase
    .from('identification_logs')
    .insert({
      user_id: userData.user?.id,
      image_url: urlData.publicUrl,
      common_name: commonName,
      scientific_name: scientificName,
      confidence: confidence,
      description: description,
      status: 'pending',
    })
    .select()
    .single();

  if (dbError) throw dbError;
  return data;
}
```

---

## 8. Multi-Repo Best Practices & Checklist

- [x] **Separate Repositories**: `swampwatch-web` (Web app) and `swampwatch-mobile` (Mobile app) are maintained as independent repositories.
- [x] **Single Database Connection**: Both `.env` configurations point to identical `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
- [x] **Schema Type Syncing**: Execute `npx supabase gen types typescript` in `swampwatch-mobile` whenever schema modifications occur.
- [x] **Shared Authentication & RBAC**: Users registered on Mobile can log in on Web, and vice-versa, with roles managed in `public.profiles`.
- [x] **NativeWind Design**: Clean utility-first styling consistent with the web design aesthetic.
- [x] **EAS Deployment**: Independent CI/CD build pipeline for iOS (TestFlight) and Android (APK / Google Play).

---
*Document Created for SwampWatch Ecosystem — Multi-Repository Mobile Platform Specification.*
