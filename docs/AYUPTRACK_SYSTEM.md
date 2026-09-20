# AyupTrack Wildlife Identification & Audio Tracking System

> **SwampWatch Core Feature Specification**  
> *Cross-Platform Specification for Mobile (`swampwatch-mobile`) & Web (`swampwatch-web`)*

---

## 1. Executive Summary

**AyupTrack** is an AI-powered species identification, observation logging, and vocal audio tracking system designed for the Candaba Wetlands and surrounding wildlife sanctuaries. It enables field researchers, park rangers, and visitors to identify bird and wildlife species using image classification and vocal audio analysis powered by Google Gemini AI, eBird Taxonomy, and the Xeno-Canto Vocalization Database.

The web platform provides full feature parity with the mobile application—including image/audio upload, species verification, vocal audio playback, geospatial mapping, and administrative vetting workflows.

---

## 2. Architecture & Ecosystem Overview

```
 ┌─────────────────────────┐        ┌─────────────────────────┐
 │   swampwatch-mobile     │        │     swampwatch-web      │
 │  (Expo / React Native)  │        │   (Next.js App Router)  │
 └────────────┬────────────┘        └────────────┬────────────┘
              │                                  │
              └────────────────┬─────────────────┘
                               │
               ┌───────────────▼───────────────┐
               │    Next.js AyupTrack APIs     │
               │   (/api/ayuptrack/identify)   │
               └───────────────┬───────────────┘
                               │
      ┌────────────────────────┼────────────────────────┐
      │                        │                        │
┌─────▼──────────────┐   ┌─────▼──────────────┐   ┌─────▼──────────────┐
│  Google Gemini AI  │   │ Xeno-Canto API v3  │   │  Supabase Database │
│ (Multimodal Vision │   │ (Species Vocal     │   │ & Storage Buckets  │
│    & Audio API)    │   │  Audio Resolution) │   │ (Logs & Media)     │
└────────────────────┘   └────────────────────┘   └────────────────────┘
```

---

## 3. Key Features & Platform Parity

| Feature | Mobile System (`swampwatch-mobile`) | Web System (`swampwatch-web`) |
| :--- | :--- | :--- |
| **Species Identification** | Real-time camera snapshot & photo library upload | Drag-and-drop file uploader & web camera input |
| **Vocal Audio Playback** | Native audio player using Expo AV | HTML5 Audio Player with custom playback controls |
| **Audio Recording & Input** | Native audio recorder (mic input) for bird call capture | Web MediaRecorder API / Audio file upload (.mp3, .wav, .m4a) |
| **Xeno-Canto Audio Sync** | Automatic vocal audio stream fetch via scientific name | Automatic vocal audio stream fetch via scientific name |
| **GPS Geolocation** | Device GPS coordinates auto-attached | Geolocation API / Map pinpicker on Geospatial Map |
| **Offline Capabilities** | Local SQLite caching & sync queue when reconnected | SWR caching & offline indicator |
| **Verification & Moderation**| View user submissions & pending status | Admin panel for verification (Accept, Reject, Flag) |
| **Taxonomy Database** | Candaba Wetlands eBird taxonomy subset | Full eBird taxonomy lookup & Candaba filter dataset |

---

## 4. Vocal Audio Integration Architecture

AyupTrack features built-in bird vocalization audio lookup and playback to assist users in confirming species identifications by sound.

### 4.1 Xeno-Canto v3 Audio Resolver (`resolveVocalAudio`)

When a species is identified via Gemini AI, the backend calls the Xeno-Canto v3 API to retrieve authentic audio recordings of the identified species' calls/songs.

- **API Endpoint:** `https://xeno-canto.org/api/3/recordings`
- **Query Strategy:**
  1. Specific search query: `sp:"Scientific Name"`
  2. Fallback search query: `Scientific Name`
- **URL Sanitation:** Ensures secure HTTPS protocol (`https://...`) for direct MP3 streaming across web browsers and mobile apps.

```typescript
// Core Audio Resolver (src/app/api/ayuptrack/identify/route.ts)
async function resolveVocalAudio(scientificName: string): Promise<string | null> {
    if (!scientificName) return null;
    const xcApiKey = process.env.XENO_CANTO_API_KEY || '';
    const cleanName = scientificName.trim();
    
    const endpoint = `https://xeno-canto.org/api/3/recordings?query=${encodeURIComponent(`sp:"${cleanName}"`)}&key=${xcApiKey}&per_page=10`;
    const res = await fetch(endpoint);
    if (res.ok) {
        const data = await res.json();
        if (data.recordings?.[0]?.file) {
            let streamUrl = data.recordings[0].file;
            if (streamUrl.startsWith('//')) streamUrl = 'https:' + streamUrl;
            return streamUrl;
        }
    }
    return null;
}
```

### 4.2 Web & Mobile Audio Playback Rules

1. **Mutually Exclusive Playback:** Playing a species' vocal audio clip automatically pauses any other active audio elements on the screen to prevent overlapping sounds.
2. **Audio Controls:**
   - Play / Pause button with loading indicator.
   - Progress bar / duration timestamp.
   - Volume control & mute toggle.
   - Native audio session management (handling background/foreground audio events on mobile).

---

## 5. AI Identification Engine & Failover Chain

AyupTrack uses Google Gemini Multimodal models for species classification, bounding-box detection, and confidence scoring.

### Failover Model Order
To ensure high availability and prevent rate-limit failures, the identification route executes a graceful failover chain:

1. `gemini-3.5-flash` *(Primary)*
2. `gemini-3.1-flash-lite`
3. `gemini-2.5-flash`
4. `gemini-2.0-flash`
5. `gemini-flash-latest` *(Fallback)*

### Multimodal Input Capabilities
- **Image Input:** JPEG, PNG, WEBP (resized and processed via Sharp).
- **Audio Input:** MP3, WAV, AAC, M4A audio clips sent as inline base64 or file parts to Gemini for vocal identification.

---

## 6. Supabase Database & Storage Schema

### 6.1 `ayuptrack_logs` Table

| Field Name | Type | Description |
| :--- | :--- | :--- |
| `id` | `uuid` | Primary key |
| `user_id` | `uuid` | Foreign key referencing `auth.users(id)` |
| `user_name` | `text` | Display name of logger |
| `common_name` | `text` | Common species name (e.g., "Philippine Duck") |
| `scientific_name` | `text` | Taxon scientific name (e.g., *Anas luzonica*) |
| `confidence` | `numeric` | AI model confidence percentage (0-100%) |
| `image_url` | `text` | URL of uploaded species photo in Supabase Storage |
| `audio_url` | `text` | URL of species vocalization audio clip |
| `latitude` | `numeric` | Latitude coordinate |
| `longitude` | `numeric` | Longitude coordinate |
| `status` | `text` | Verification status: `'pending'`, `'accepted'`, `'rejected'`, `'flagged'` |
| `vetted_by` | `uuid` | User ID of admin/moderator who verified the log |
| `created_at` | `timestamptz` | Timestamp of observation |

### 6.2 Supabase Storage Buckets
- `ayuptrack/`: Stores uploaded bird images and recorded vocalization clips (`ayuptrack/{user_id}/{timestamp}.jpg` / `.mp3`).

---

## 7. API Specifications

### `POST /api/ayuptrack/identify`
Analyzes an image or audio file, identifies the species, fetches vocalization audio, and saves the observation log.

- **Request Body (FormData):**
  - `file`: Image or Audio File
  - `latitude`: Number (optional)
  - `longitude`: Number (optional)
- **Response:**
  ```json
  {
    "success": true,
    "common_name": "Philippine Duck",
    "scientific_name": "Anas luzonica",
    "confidence": 96.4,
    "vocal_url": "https://xeno-canto.org/sounds/uploaded/...",
    "image_url": "https://...supabase.co/storage/v1/object/public/ayuptrack/...",
    "log_id": "8f3b2a1c-..."
  }
  ```

### `GET /api/ayuptrack/logs`
Fetches observation logs with optional status filtering (`accepted`, `pending`, `rejected`).

### `POST /api/ayuptrack/logs/[id]/verify`
Allows administrators/moderators to accept or reject an observation log.

---

## 8. Web Interface Implementation (`/ayuptrack/identify`)

The Web interface consists of:
1. **Interactive Identification Tab:** File uploader, live preview, instant AI classification results, confidence progress bar, and embedded audio player for vocalization verification.
2. **Species Logs Feed:** Tabbed filter (`Accepted`, `Pending`, `Flagged`), search input, and expandable log cards showing image, map location pin, audio playback, and admin actions.
3. **Geospatial Integration:** Direct link to plot sightings on the main Geospatial Map page (`/geospatial-map`).

---

## 9. Security, Quota & Performance Controls

- **Gemini Usage Tracker:** Daily request counting recorded in `gemini_usage` Supabase table to monitor free-tier usage limits.
- **Image Compression:** Automated server-side image resizing and WebP compression via `sharp` before storage upload.
- **Audio Stream Caching:** Xeno-Canto audio URLs stored in log records to eliminate repeated external API calls.
- **Row-Level Security (RLS):** Public users can submit and view accepted logs; admins have permissions to verify or reject logs.
