const EBIRD_API_KEY = process.env.NEXT_PUBLIC_EBIRD_API_KEY || '';
const BASE_URL = 'https://api.ebird.org/v2';

export interface BirdObservation {
    speciesCode: string;
    comName: string;
    sciName: string;
    locId: string;
    locName: string;
    obsDt: string;
    howMany?: number;
    lat: number;
    lng: number;
    obsValid: boolean;
    obsReviewed: boolean;
    locationPrivate: boolean;
    subId: string;
}

export async function getRecentObservations(
    lat: number = 15.104,
    lng: number = 120.7,
    dist = 10,
    back = 30,
    maxResults = 50,
    hotspotOnly = false
): Promise<BirdObservation[]> {
    // 1. Fetch from either the Candaba Swamp Hotspot (L1121295) or the geo/recent endpoint
    const url = hotspotOnly
        ? `${BASE_URL}/data/obs/L1121295/recent?back=${back}&maxResults=${maxResults}`
        : `${BASE_URL}/data/obs/geo/recent?lat=${lat}&lng=${lng}&dist=${dist}&back=${back}&maxResults=${maxResults}`;
    
    try {
        const response = await fetch(url, {
            headers: { 'X-eBirdApiToken': EBIRD_API_KEY },
            next: { revalidate: 3600 },
        });

        if (response.ok) {
            const data = await response.json();
            if (data && data.length > 0) return data;
        }

        interface EBirdChecklist {
            subId: string;
            isoObsDate: string;
        }


        // 2. If recent is empty (e.g. no checklists in last 30 days), fetch 2026 observations
        // Since Candaba has specific known checklists in 2026 (Jan-Apr), we fetch them.
        const listsUrl = `${BASE_URL}/product/lists/L1121295?maxResults=200`;
        const listsRes = await fetch(listsUrl, {
            headers: { 'X-eBirdApiToken': EBIRD_API_KEY },
            next: { revalidate: 3600 }
        });
        
        if (listsRes.ok) {
            const checklists = (await listsRes.json()) as EBirdChecklist[];
            
            // Extract unique dates from 2026 (Format: YYYY/MM/DD)
            const dates2026 = [...new Set(
                checklists
                    .filter((c) => c.isoObsDate && c.isoObsDate.startsWith('2026'))
                    .map((c) => c.isoObsDate.split(' ')[0].replace(/-/g, '/'))
            )];

            // Fetch historic observations for each of these dates
            const historicPromises = dates2026.map(date => 
                fetch(`${BASE_URL}/data/obs/L1121295/historic/${date}`, {
                    headers: { 'X-eBirdApiToken': EBIRD_API_KEY },
                    next: { revalidate: 3600 }
                }).then(res => (res.ok ? res.json() : [])) as Promise<BirdObservation[]>
            );

            const allHistoric = await Promise.all(historicPromises);
            
            // Flatten and deduplicate by speciesCode (to avoid duplicates across days)
            const uniqueObs = new Map<string, BirdObservation>();
            allHistoric.flat().forEach((obs) => {
                if (obs && obs.speciesCode && !uniqueObs.has(obs.speciesCode)) {
                    uniqueObs.set(obs.speciesCode, obs);
                }
            });

            return Array.from(uniqueObs.values());
        }

        return [];
    } catch (e) {
        console.error('Failed to fetch from eBird hotspot:', e);
        return [];
    }
}
