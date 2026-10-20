# SwampWatch Mobile: AyupTrack Pipeline Synchronization Guide
> **Version:** 2.1 (October 2026 Updates)  
> **Target:** `swampwatch-mobile` (React Native / Expo)  
> **Source of Truth:** `swampwatch-web` (`/api/ayuptrack/identify`)

This document details the exact security, classification, and UI moderation rules implemented in `swampwatch-web` so you can mirror them seamlessly in `swampwatch-mobile`.

---

## 1. Summary of Updates Implemented

### A. Non-Bird Rejection ("Not a Bird" Modal)
* **Rule:** If the image is **NOT a bird** (e.g. human selfie, clothing, furniture, chair, car, carabao, dog, cat, livestock, appliance):
  * The backend returns `{ success: false, isBird: false, message: "..." }`.
  * **Database Rule:** Nothing is uploaded to Supabase Storage. Nothing is inserted into `identification_logs`. Non-birds **NEVER** enter the Flagged Reports.
  * **Mobile UI Rule:** The mobile app must trigger the **"Not a Bird" Modal** (or Alert dialog). No sighting card should be created or shown.

### B. Automated Flagging for Non-Candaba Birds (`status: 'rejected'`)
* **Rule:** If an image **IS an actual bird**, but the species does **NOT** belong to the 216 verified species in Candaba Swamp (e.g. Indian Peafowl, Peacock, Penguin, Ostrich, Cockatoo, Philippine Eagle):
  * **Classification:** Recognized accurately with full common and scientific taxonomy.
  * **Moderation Status:** Automatically assigned `status: 'rejected'` (the database status used for **Flagged Avian Reports**).
  * **Public Feed Protection:** It is **NEVER** marked `'accepted'` and will **NEVER** appear in the community public feed.
  * **Database Logging:** Automatically logged into `identification_logs` with `status: 'rejected'` so wetland administrators can review it in the Flagged Reports dashboard.
  * **Description Prefix:** The description is prefixed with:
    ```text
    [NOTE: Bird must be flagged - This species (<Common Name>) is not part of the 216 historical bird species recorded in Candaba Swamp. It has been automatically flagged and submitted to administrators for review.] <Description>
    ```

### C. Clean UI & Redundancy Removal
* When a non-Candaba bird is scanned:
  * **No duplicate caution box:** Directly under the bird's name, display **only** the clean species description.
  * **Single Bottom Banner:** Display a single, clear red/amber caution notice below the vocal audio player:
    > **⚠️ Bird must be flagged**  
    > *This species does not belong to the 216 historical bird species recorded in Candaba Swamp. It has been automatically routed to **Flagged Avian Reports** for administrator verification and cannot be added to the public explore feed.*
  * **Buttons:** The **"Log Sighting Now"** / **"Publish to Feed"** button must be **completely hidden** or disabled.
  * **Header/Badge:** Show `⚠️ Sighting Flagged for Review` and a `Non-Candaba Species` badge.

---

## 2. API Contract with `/api/ayuptrack/identify`

### Endpoint
`POST https://<your-swampwatch-web-domain>/api/ayuptrack/identify`

### Headers
```http
Authorization: Bearer <supabase_session_access_token>
```

### Ingestion Mode 1: Multipart File Upload (Recommended for Mobile Camera/Gallery)
```typescript
const formData = new FormData();
formData.append('file', {
    uri: photoUri,
    type: 'image/jpeg',
    name: 'sighting.jpg',
} as any);
formData.append('logToDatabase', 'true'); // or 'false' for scan only
formData.append('latitude', String(currentLat));
formData.append('longitude', String(currentLng));

const response = await fetch(`${API_BASE_URL}/api/ayuptrack/identify`, {
    method: 'POST',
    headers: {
        'Authorization': `Bearer ${accessToken}`,
    },
    body: formData,
});

const data = await response.json();
```

### Ingestion Mode 2: Direct JSON Sighting Payload (Pathway A)
```typescript
const response = await fetch(`${API_BASE_URL}/api/ayuptrack/identify`, {
    method: 'POST',
    headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    },
    body: JSON.stringify({
        image_url: uploadedImageUrl,
        common_name: birdCommonName,
        scientific_name: birdSciName,
        confidence: 90.0,
        description: sightingNotes,
        latitude: currentLat,
        longitude: currentLng,
    }),
});

const data = await response.json();
```

---

## 3. Handling API Responses in `swampwatch-mobile`

### Scenario A: Non-Bird Detected (`data.isBird === false`)
```typescript
if (data.isBird === false || (data.success === false && !data.log)) {
    // 1. Clear any previous result state
    setClassificationResult(null);
    
    // 2. Display the Not a Bird Modal / Dialog
    setShowNonBirdModal(true);
    // Or native Alert:
    // Alert.alert(
    //     "Not a Bird",
    //     "AyupTrack allows only bird species logs to be submitted to the public database.",
    //     [{ text: "Understood" }]
    // );
    return;
}
```

### Scenario B: Bird Sighting Returned (`data.success === true && data.log`)
```typescript
const log = data.log;

// Determine if the bird is flagged (non-Candaba species)
const isFlagged = 
    log.status === 'rejected' || 
    data.isFlagged === true || 
    (log.description && (
        log.description.toLowerCase().includes('not belong to the 216') ||
        log.description.toLowerCase().includes('bird must be flagged') ||
        log.description.toLowerCase().includes('not on the historical candaba')
    ));

// Clean up description if it contains [NOTE: ...]
let displayDescription = log.description || '';
if (displayDescription.startsWith('[NOTE:')) {
    const closeIndex = displayDescription.indexOf(']');
    if (closeIndex !== -1) {
        displayDescription = displayDescription.slice(closeIndex + 1).trim();
    }
}
```

---

## 4. Mobile Component Layout Checklist

When rendering the bird result screen in `swampwatch-mobile`:

```tsx
<View style={styles.cardContainer}>
    {/* 1. Header & Badge */}
    <View style={styles.headerRow}>
        {isFlagged ? (
            <View style={styles.flaggedHeader}>
                <Ionicons name="warning-outline" size={16} color="#DC2626" />
                <Text style={styles.flaggedHeaderText}>SIGHTING FLAGGED FOR REVIEW</Text>
            </View>
        ) : (
            <View style={styles.successHeader}>
                <Ionicons name="checkmark-circle-outline" size={16} color="#059669" />
                <Text style={styles.successHeaderText}>CLASSIFICATION SUCCESS</Text>
            </View>
        )}

        <View style={isFlagged ? styles.nonCandabaBadge : styles.matchBadge}>
            <Text style={isFlagged ? styles.nonCandabaBadgeText : styles.matchBadgeText}>
                {isFlagged ? "Non-Candaba Species" : `${log.confidence}% match`}
            </Text>
        </View>
    </View>

    {/* 2. Taxonomy Names */}
    <Text style={styles.commonName}>{log.common_name}</Text>
    <Text style={styles.scientificName}>{log.scientific_name}</Text>

    {/* 3. Clean Description (NO redundant upper caution box!) */}
    <Text style={styles.descriptionText}>{displayDescription}</Text>

    {/* 4. Vocal Audio Player */}
    {log.vocal_url && (
        <VocalAudioPlayer audioUrl={log.vocal_url} />
    )}

    {/* 5. Bottom Status Banner */}
    {isFlagged ? (
        // Red Flagged Notice Box
        <View style={styles.flaggedBanner}>
            <Ionicons name="alert-circle" size={20} color="#DC2626" />
            <View style={styles.bannerTextCol}>
                <Text style={styles.flaggedBannerTitle}>Bird must be flagged</Text>
                <Text style={styles.flaggedBannerBody}>
                    This species does not belong to the 216 historical bird species recorded in Candaba Swamp. It has been automatically routed to Flagged Avian Reports for administrator verification and cannot be added to the public explore feed.
                </Text>
            </View>
        </View>
    ) : (
        // Normal Approved / Log Options for Candaba Birds
        <TouchableOpacity 
            style={styles.publishButton}
            onPress={handlePublishSighting}
        >
            <Text style={styles.publishButtonText}>Log Sighting Now</Text>
        </TouchableOpacity>
    )}
</View>
```

---

## 5. Verification Checklist for Mobile QA

1. **Test a Human Selfie / Table / Dog:**
   - [ ] "Not a Bird" alert or modal pops up immediately.
   - [ ] No card is shown.
   - [ ] Database `identification_logs` receives 0 records.
2. **Test an Indian Peafowl (Peacock):**
   - [ ] Species is correctly identified as *Indian Peafowl* (*Pavo cristatus*).
   - [ ] Status is set to `'rejected'` (Flagged).
   - [ ] Header shows red `Sighting Flagged for Review`.
   - [ ] Redundant caution box under the bird's name is **absent**.
   - [ ] Single red caution banner appears at the bottom.
   - [ ] "Log Sighting Now" / "Publish" button is **hidden**.
3. **Test a Philippine Duck / Great Egret:**
   - [ ] Header shows green `Classification Success`.
   - [ ] Badge shows confidence `% match`.
   - [ ] Publish / Log button is available and saves to the public feed.
