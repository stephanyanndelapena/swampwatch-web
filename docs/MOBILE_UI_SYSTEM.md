# 🎨 SwampWatch Mobile UI Design System & Web Synchronization Specification

## 1. Overview & Architectural Goals

The **SwampWatch Mobile UI Design System** establishes visual consistency, interactive parity, and cohesive user experience between the **SwampWatch Web** dashboard (`swampwatch-web`) and the **SwampWatch Mobile** companion application (`swampwatch-mobile`).

While **SwampWatch Web** serves desktop/tablet power-users and administrators with data-dense tables, analytical dashboards, and desktop management tools, **SwampWatch Mobile** is tailored for field researchers, park rangers, and community contributors operating on handheld touch devices (iOS & Android).

### 🎨 Key Design Objectives
1. **Visual Parity**: Maintain identical brand identity (Crimson Maroon `#7B0000`, Accent Gold `#D4A843`, and consistent neutral grays).
2. **Platform Adaptability**: Translate desktop components (tables, modals, sidebars) into mobile-first patterns (swipeable lists, bottom sheets, tab bars, touch targets ≥ 44pt).
3. **Cross-Platform Dark Mode**: Support seamless class-based dark mode on Web and native dark mode scheme on Mobile.
4. **Shared Status & Semantic Cues**: Ensure bird observation status badges (Pending, Approved, Rejected) use uniform semantic color tokens across both clients.

---

## 2. Shared Design Tokens & Palette Mapping

To keep `swampwatch-mobile` synchronized with `swampwatch-web`, both applications share identical token definitions. Below is the mapping between **Web CSS Variables** (`globals.css`) and **Mobile Tailwind/NativeWind Tokens** (`tailwind.config.js`).

### 2.1 Brand & Neutral Color Tokens

| Token Name | Web Variable (`globals.css`) | Hex Value (Light) | Hex Value (Dark) | NativeWind Class |
| :--- | :--- | :--- | :--- | :--- |
| `sw-primary` | `--sw-primary` | `#7B0000` | `#AD4C4C` | `bg-sw-primary` / `text-sw-primary` |
| `sw-primary-dark` | `--sw-primary-dark` | `#5A0000` | `#973333` | `bg-sw-primary-dark` |
| `sw-primary-light`| `--sw-primary-light` | `#A33333` | `#FCA5A5` | `bg-sw-primary-light` |
| `sw-accent` | `--sw-accent` | `#D4A843` | `#FBBF24` | `bg-sw-accent` / `text-sw-accent` |
| `sw-gray-50` | `--sw-gray-50` | `#F9FAFB` | `#1F242F` | `bg-sw-gray-50` |
| `sw-gray-100` | `--sw-gray-100` | `#F3F4F6` | `#242A35` | `bg-sw-gray-100` |
| `sw-gray-200` | `--sw-gray-200` | `#E5E7EB` | `#384051` | `bg-sw-gray-200` |
| `sw-gray-300` | `--sw-gray-300` | `#D1D5DB` | `#545E75` | `bg-sw-gray-300` |
| `sw-gray-500` | `--sw-gray-500` | `#6B7280` | `#93A1BD` | `text-sw-gray-500` |
| `sw-gray-700` | `--sw-gray-700` | `#374151` | `#CBD5E1` | `text-sw-gray-700` |
| `sw-gray-900` | `--sw-gray-900` | `#111827` | `#FFFFFF` | `text-sw-gray-900` |
| `background` | `--background` | `#FFFFFF` | `#1A1E26` | `bg-background` |
| `card / white` | `--white` | `#FFFFFF` | `#242A35` | `bg-card` |

### 2.2 Semantic & Status Tokens

| Status / Semantic | Light Hex | Dark Hex | Web Class | Mobile NativeWind Class | Usage Context |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Success / Approved** | `#16A34A` | `#4ADE80` | `bg-emerald-100 text-emerald-800` | `bg-sw-success/15 text-sw-success` | Approved sighting, synced log |
| **Warning / Pending** | `#F59E0B` | `#FBBF24` | `bg-amber-100 text-amber-800` | `bg-sw-warning/15 text-sw-warning` | Pending admin review, unsynced queue |
| **Error / Rejected** | `#DC2626` | `#F87171` | `bg-rose-100 text-rose-800` | `bg-sw-error/15 text-sw-error` | Rejected log, network error |
| **Info / Highlight** | `#2563EB` | `#60A5FA` | `bg-blue-100 text-blue-800` | `bg-sw-info/15 text-sw-info` | System notifications, camera tips |

---

## 3. Mobile Tailwind Configuration Sync (`tailwind.config.js`)

To ensure `swampwatch-mobile` supports all shared visual tokens out-of-the-box via NativeWind, update `swampwatch-mobile/tailwind.config.js` to match:

```javascript
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: 'var(--background, #ffffff)',
        card: 'var(--card, #ffffff)',
        'sw-primary': {
          DEFAULT: '#7B0000',
          dark: '#5A0000',
          light: '#A33333',
        },
        'sw-accent': '#D4A843',
        'sw-gray': {
          50: '#F9FAFB',
          100: '#F3F4F6',
          150: '#ECEEF1',
          200: '#E5E7EB',
          250: '#D1D5DB',
          300: '#D1D5DB',
          400: '#9CA3AF',
          500: '#6B7280',
          600: '#4B5563',
          700: '#374151',
          800: '#1F2937',
          900: '#111827',
        },
        'sw-success': '#16A34A',
        'sw-error': '#DC2626',
        'sw-warning': '#F59E0B',
        'sw-info': '#2563EB',
      },
      fontFamily: {
        sans: ['Inter', 'System'],
      },
      borderRadius: {
        '2xl': '16px',
        '3xl': '24px',
      }
    },
  },
  plugins: [],
};
```

---

## 4. Cross-Platform Layout & Component Translation Matrix

Mobile screens require adapted interactive models while maintaining the exact same visual branding and structural hierarchy.

```mermaid
flowchart LR
    subgraph Web["swampwatch-web (Desktop/Tablet)"]
        WNav["Top Header + Side Navigation Bar"]
        WTable["Data-Dense Paginated Tables"]
        WModal["Centred Overlay Dialog Modals"]
        WForm["Multi-column Grid Forms"]
        WUpload["Drag & Drop File Dropzone"]
    end

    subgraph Sync["Synchronized UI Tokens & Backend State"]
        Tokens["Shared Colors, Typography, Icons, Status Badges"]
        DB["Shared Supabase Database & Auth"]
      end

    subgraph Mobile["swampwatch-mobile (iOS / Android)"]
        MNav["Header Bar + Fixed Bottom Tab Bar"]
        MCard["Swipeable Card Lists & Detail Cards"]
        MSheet["Bottom Sheets / Native Fullscreen Modals"]
        MForm["Single-column Touch-optimized Form Stack"]
        MCam["Native Camera Capture & Gallery Picker"]
    end

    Web <--> Sync
    Sync <--> Mobile
```

### 4.1 Detailed Component Specifications

#### A. Navigation & Shell
- **Web**: Top Header Bar + Left Sidebar Navigation with active tab highlighted in `#7B0000` (Crimson).
- **Mobile**: Sticky Header with Brand Title + **Fixed Bottom Tab Bar** (`(tabs)/_layout.tsx`):
  - Active Tab: Crimson (`#7B0000` light / `#AD4C4C` dark) with label text.
  - Inactive Tab: Gray 400 (`#9CA3AF`).
  - Haptic feedback on tab touch.

#### B. Buttons (`src/components/ui/Button.tsx`)
- **Primary Button**: `bg-sw-primary active:bg-sw-primary-dark text-white rounded-xl py-3 px-5 shadow-sm` (Minimum height: 48dp for touch target).
- **Secondary Button**: `bg-sw-gray-100 dark:bg-sw-gray-800 text-sw-gray-900 dark:text-white rounded-xl py-3 px-5`.
- **Outline Button**: `border border-sw-gray-300 dark:border-sw-gray-700 text-sw-gray-700 dark:text-sw-gray-200 rounded-xl py-3 px-5`.
- **Accent/Gold CTA**: `bg-sw-accent text-sw-gray-900 font-semibold rounded-xl py-3 px-5`.

#### C. Cards (`src/components/ui/Card.tsx`)
- **Web Card**: White background, light gray border, subtle shadow.
- **Mobile Card**:
  - Light Mode: `bg-white border border-sw-gray-200 shadow-sm rounded-2xl p-4 mb-3`.
  - Dark Mode: `dark:bg-sw-gray-800 dark:border-sw-gray-700 rounded-2xl p-4 mb-3`.
  - Elevation/Shadow: Soft drop-shadow matching iOS/Android standard cards.

#### D. Input Controls (`src/components/ui/Input.tsx`)
- **Field Target Size**: 48dp height minimum for touch precision.
- **Resting State**: `bg-sw-gray-50 dark:bg-sw-gray-900 border border-sw-gray-300 dark:border-sw-gray-700 rounded-xl px-4 py-3 text-sw-gray-900 dark:text-white`.
- **Focus State**: `border-sw-primary dark:border-sw-primary-light ring-2 ring-sw-primary/20`.
- **Error State**: `border-sw-error text-sw-error`.

#### E. Status Badges (`src/components/ui/Badge.tsx`)
Must match web status badge color schemes exactly:
- **Pending Review**: `bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300/30`.
- **Approved / Verified**: `bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300/30`.
- **Rejected / Flagged**: `bg-rose-100 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-300/30`.
- **Admin Tag**: `bg-sw-primary/10 dark:bg-sw-primary/30 text-sw-primary dark:text-sw-primary-light border border-sw-primary/20`.

---

## 5. Dark Mode Synchronization Strategy

Both `swampwatch-web` and `swampwatch-mobile` respect system theme preferences with manual user overrides.

### 5.1 Web vs Mobile Theme Implementation

- **Web (`swampwatch-web`)**:
  - Class-based Tailwind dark mode (`.dark` on `<html>` / `<body>`).
  - CSS variables inside `.dark` block dynamically redefine `--background`, `--white`, `--sw-gray-*`, and `--sw-primary`.

- **Mobile (`swampwatch-mobile`)**:
  - Uses NativeWind dark mode system coupled with React Native `useColorScheme()`.
  - React Native components use `dark:` prefix classes in NativeWind (`dark:bg-sw-gray-900`, `dark:text-white`).

### 5.2 Theme Pairings Standard

| UI Region | Light Mode Class | Dark Mode Class |
| :--- | :--- | :--- |
| **App Root Background** | `bg-white` | `dark:bg-[#1A1E26]` |
| **Card / Surface Background** | `bg-white` | `dark:bg-[#242A35]` |
| **Header Bar** | `bg-white border-b border-sw-gray-200` | `dark:bg-[#242A35] dark:border-sw-gray-800` |
| **Primary Text** | `text-sw-gray-900` (`#111827`) | `dark:text-white` (`#FFFFFF`) |
| **Secondary / Subtitle Text**| `text-sw-gray-500` (`#6B7280`) | `dark:text-sw-gray-400` (`#9CA3AF`) |
| **Divider / Border** | `border-sw-gray-200` (`#E5E7EB`) | `dark:border-sw-gray-700` (`#384051`) |

---

## 6. Mobile UX Adaptations for Field Fieldwork

Because field users operate in outdoor environments with variable lighting and connectivity, `swampwatch-mobile` implements specific UX patterns:

### 6.1 Field Accessibility & High-Contrast Support
- **Outdoors High Contrast**: Primary Maroon (`#7B0000`) and Accent Gold (`#D4A843`) guarantee standard 4.5:1 contrast against light backgrounds.
- **Large Touch Targets**: All interactive elements (buttons, select menus, icon buttons) maintain a minimum hit area of **44x44 points**.
- **Haptic Touch Feedback**: Native vibration triggers on sighting creation, camera snapshot, and form submission.

### 6.2 Offline-First UI Indicators
When a field researcher loses network connectivity:
- A top banner indicator displays: `⚡ Offline Mode — Sightings queued locally`.
- The log list displays an **Unsynced Badge** (`bg-sw-warning/15 text-sw-warning` with a cloud-off icon).
- When connection resumes, a sync toast notifies the user: `✓ 3 offline observations synced to SwampWatch Cloud`.

---

## 7. Developer Checklist for UI Synchronization

When introducing or modifying UI components in either repository:

- [ ] **Colors**: Did you use shared color tokens (`sw-primary`, `sw-accent`, `sw-gray-*`, `sw-success`, etc.) instead of hardcoded hex values?
- [ ] **Dark Mode**: Is `dark:` styling tested and visually checked in dark theme mode?
- [ ] **Status Consistency**: Are observation status badges using identical color codes across Web and Mobile?
- [ ] **Font Size & Scale**: Does typography follow the shared scale (`xs`, `sm`, `base`, `lg`, `xl`, `2xl`)?
- [ ] **Touch Target**: Is every clickable mobile button or icon at least 44pt x 44pt?
- [ ] **Shared Asset Usage**: Are bird species icons, app logos, and status indicators aligned with web assets?

---

*This document serves as the official UI & Design System guide for `swampwatch-mobile` and `swampwatch-web`.*
