export interface MediaResolved {
    photoUrl: string;
    vocalUrl: string;
}

/**
 * Centrally resolves a species' scientific name to dynamic audio (Xeno-Canto)
 * and photo assets (Wikipedia page images).
 */
export async function resolveMedia(scientificName: string): Promise<MediaResolved> {
    const results: MediaResolved = {
        photoUrl: '',
        vocalUrl: ''
    };

    if (!scientificName) return results;

    const scientificNameEscaped = encodeURIComponent(scientificName.trim());

    // Vocal audio is now resolved server-side via Xeno-Canto v3 and stored
    // in the Supabase `audio_url` column. No client-side fetch needed here.

    // 2. Fetch photo from Wikipedia PageImages API
    try {
        const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${scientificNameEscaped}&prop=pageimages&format=json&pithumbsize=500&origin=*`;
        const wikiRes = await fetch(wikiUrl);
        if (wikiRes.ok) {
            const wikiData = await wikiRes.json();
            const pages = wikiData.query?.pages;
            if (pages) {
                const pageId = Object.keys(pages)[0];
                if (pageId && pageId !== '-1' && pages[pageId]?.thumbnail?.source) {
                    results.photoUrl = pages[pageId].thumbnail.source;
                }
            }
        }
    } catch (e) {
        console.error(`MediaAggregator: Failed to fetch Wikipedia image for '${scientificName}':`, e);
    }

    return results;
}
