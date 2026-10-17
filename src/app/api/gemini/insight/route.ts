import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { getRecentObservations } from '@/lib/ebird/client';
import { initializeGEE, getLiveEnvironmentalData } from '@/lib/gee/indices';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

const apiKey = process.env.GEMINI_API_KEY || '';
const genAI = new GoogleGenerativeAI(apiKey);

let inMemoryInsight: { insight: string; basedOn: unknown; lastCacheTime: number } | null = null;
const CACHE_FILE = path.join(process.cwd(), '.gemini_insight_cache.json');
const CACHE_DURATION = 15 * 60 * 1000; // 15 minutes cache

function getCache() {
    const now = Date.now();
    if (inMemoryInsight && (now - inMemoryInsight.lastCacheTime < CACHE_DURATION)) {
        return inMemoryInsight;
    }
    try {
        if (fs.existsSync(CACHE_FILE)) {
            const data = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
            if (data.insight && (now - data.lastCacheTime < CACHE_DURATION)) {
                inMemoryInsight = data;
                return data;
            }
        }
    } catch (e) {
        // file system might be read-only in some environments
    }
    return null;
}

function setCache(insight: string, basedOn: unknown) {
    const data = {
        insight,
        basedOn,
        lastCacheTime: Date.now()
    };
    inMemoryInsight = data;
    try {
        fs.writeFileSync(CACHE_FILE, JSON.stringify(data), 'utf8');
    } catch (e) {
        // silent fallback if read-only
    }
}

interface GEEStats {
    NDWI: number;
    NDVI: number;
    LST: number;
    image_date?: string;
    cloud_cover?: number;
}

export async function GET() {
    try {
        if (!apiKey) {
            throw new Error('Gemini API Key missing');
        }

        const cached = getCache();
        if (cached) {
            console.log('Returning cached Gemini Ecosystem Health Insight');
            return NextResponse.json({
                insight: cached.insight,
                basedOn: cached.basedOn,
                generatedAt: new Date(cached.lastCacheTime).toISOString(),
                cached: true
            }, {
                headers: {
                    'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600',
                }
            });
        }

        // 1. Fetch Environment Data
        await initializeGEE();
        const envData = await getLiveEnvironmentalData();
        const imageDate = envData.image_date;
        const ndwiChange = envData.ndwi_change;
        const ndviChange = envData.ndvi_change;
        const lstChange = envData.lst_change;

        // 2. Fetch Biodiversity Data from Hotspot
        const birds = await getRecentObservations(15.104, 120.7, 10, 30, 50).catch(() => ([]));
        const birdSpecies = [...new Set(birds.map(b => b.comName))].slice(0, 15); // Top 15 unique
        
        const birdListText = birdSpecies.length > 0 
            ? birdSpecies.map(b => `- ${b}`).join('\n')
            : 'No recent observations available.';

        // 3. Build Prompt
        const prompt = `You are an environmental monitoring assistant for SwampWatch, analyzing the Candaba Swamp ecosystem in Pampanga, Philippines.

Current satellite data from Google Earth Engine (Sentinel-2, date: ${imageDate}):
- NDWI (Water Index): ${envData.ndwi.toFixed(2)} (change: ${ndwiChange >= 0 ? '+' : ''}${ndwiChange.toFixed(1)}% from last month)
- NDVI (Vegetation Index): ${envData.ndvi.toFixed(2)} (change: ${ndviChange >= 0 ? '+' : ''}${ndviChange.toFixed(1)}% from last month)
- LST (Land Surface Temperature): ${envData.lst.toFixed(1)}°C (change: ${lstChange >= 0 ? '+' : ''}${lstChange.toFixed(1)}% from last month)

Recently observed bird species at Candaba Swamp (from eBird, last 30 days):
${birdListText}

Generate exactly 3 complete, fully-formed sentences of ecosystem health insight for government stakeholders (Candaba MDRRMO and Tourism Office). 
- Sentence 1: Overall ecosystem health status based on the indices.
- Sentence 2: Specific concern or positive observation about water or vegetation.
- Sentence 3: Actionable recommendation for the MDRRMO or Tourism Office.

Ensure you write 3 full sentences that end with periods. Do not cut off mid-sentence. Write in clear, non-technical language. Do not use markdown.`;

        // 4. Call Gemini
        let text = '';
        try {
            let model;
            try {
                model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
            } catch {
                model = genAI.getGenerativeModel({ model: 'gemini-flash-latest' });
            }
            const result = await model.generateContent({
                contents: [{ role: 'user', parts: [{ text: prompt }] }]
            });
            const response = await result.response;
            text = response.text().replace(/[\*\#\`\_]/g, '').trim();
        } catch (geminiError: unknown) {
            const geminiErrorMsg = geminiError instanceof Error ? geminiError.message : String(geminiError);
            console.warn('Gemini API call failed or rate limited. Falling back to local index analytics:', geminiErrorMsg);
            // Compile dynamic local analysis based on GEE indices
            const ndwiStatus = (envData.ndwi || 0) > 0.1 ? 'healthy surface water levels' : 'declining water coverage and drier soil conditions';
            const ndviStatus = (envData.ndvi || 0) > 0.4 ? 'vigorous vegetation health and robust canopy density' : 'reduced photosynthetic activity and crop stress';
            const lstStatus = (envData.lst || 0) > 30 ? 'elevated land surface temperatures' : 'moderate thermal conditions';
            
            text = `The Candaba Swamp currently displays ${ndwiStatus}, accompanied by ${ndviStatus}. Additionally, satellite monitoring shows ${lstStatus} across the core wetland zone. We recommend the Candaba MDRRMO and Tourism Office coordinate to monitor these indices and promote sustainable ecological protection policies.`;
        }

        // 5. Return JSON
        const insightText = text;
        const basedOnData = {
            ndwi: envData.ndwi || 0,
            ndvi: envData.ndvi || 0,
            lst: envData.lst || 0,
            imageDate: imageDate,
            birdSpecies: birdSpecies
        };
        setCache(insightText, basedOnData);

        return NextResponse.json({ 
            insight: insightText,
            basedOn: basedOnData,
            generatedAt: new Date().toISOString()
        }, {
            headers: {
                'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600',
            }
        });
    } catch (error: unknown) {
        console.error('Gemini Error:', error);
        return NextResponse.json({ 
            error: 'AI insight temporarily unavailable. Please check back later.' 
        }, { status: 500 });
    }
}
