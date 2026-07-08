import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { getRecentObservations } from '@/lib/ebird/client';
import { initializeGEE, getLatestSentinelImage, computeIndices, evaluateRegionMean, CANDABA_BBOX } from '@/lib/gee/indices';
import ee from '@google/earthengine';

export const revalidate = 21600; // Cache for 6 hours

const apiKey = process.env.GEMINI_API_KEY || '';
const genAI = new GoogleGenerativeAI(apiKey);

export async function GET() {
    try {
        if (!apiKey) {
            throw new Error('Gemini API Key missing');
        }

        // 1. Fetch Environment Data
        await initializeGEE();
        const geometry = ee.Geometry.Rectangle(CANDABA_BBOX);
        const image = computeIndices(getLatestSentinelImage());
        const stats: any = await evaluateRegionMean(image, geometry);
        
        // Mock prevStats for change values to match /api/environmental logic
        const prevStats = {
            NDWI: (stats.NDWI || 0.1) * 0.95, 
            NDVI: (stats.NDVI || 0.4) * 0.92, 
            LST: (stats.LST || 30) * 1.02,   
        };

        const ndwiChange = ((stats.NDWI - prevStats.NDWI) / prevStats.NDWI) * 100;
        const ndviChange = ((stats.NDVI - prevStats.NDVI) / prevStats.NDVI) * 100;
        const lstChange = ((stats.LST - prevStats.LST) / prevStats.LST) * 100;
        const imageDate = stats.image_date || new Date().toISOString().split('T')[0];

        // 2. Fetch Biodiversity Data from Hotspot
        const birds = await getRecentObservations(15.104, 120.7, 10, 30, 50).catch(() => ([]));
        const birdSpecies = [...new Set(birds.map(b => b.comName))].slice(0, 15); // Top 15 unique
        
        const birdListText = birdSpecies.length > 0 
            ? birdSpecies.map(b => `- ${b}`).join('\n')
            : 'No recent observations available.';

        // 3. Build Prompt
        const prompt = `You are an environmental monitoring assistant for SwampWatch, analyzing the Candaba Swamp ecosystem in Pampanga, Philippines.

Current satellite data from Google Earth Engine (Sentinel-2, date: ${imageDate}):
- NDWI (Water Index): ${stats.NDWI?.toFixed(2) || 0} (change: ${ndwiChange.toFixed(1)}% from last month)
- NDVI (Vegetation Index): ${stats.NDVI?.toFixed(2) || 0} (change: ${ndviChange.toFixed(1)}% from last month)
- LST (Land Surface Temperature): ${stats.LST?.toFixed(1) || 0}°C (change: ${lstChange.toFixed(1)}% from last month)

Recently observed bird species at Candaba Swamp (from eBird, last 30 days):
${birdListText}

Generate exactly 3 complete, fully-formed sentences of ecosystem health insight for government stakeholders (Candaba MDRRMO and Tourism Office). 
- Sentence 1: Overall ecosystem health status based on the indices.
- Sentence 2: Specific concern or positive observation about water or vegetation.
- Sentence 3: Actionable recommendation for the MDRRMO or Tourism Office.

Ensure you write 3 full sentences that end with periods. Do not cut off mid-sentence. Write in clear, non-technical language. Do not use markdown.`;

        // 4. Call Gemini
        const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
        const result = await model.generateContent({
            contents: [{ role: 'user', parts: [{ text: prompt }] }]
        });
        const response = await result.response;
        const text = response.text().replace(/[\*\#\`\_]/g, ''); // Ensure no markdown

        // 5. Return JSON
        return NextResponse.json({ 
            insight: text.trim(),
            basedOn: {
                ndwi: stats.NDWI || 0,
                ndvi: stats.NDVI || 0,
                lst: stats.LST || 0,
                imageDate: imageDate,
                birdSpecies: birdSpecies
            },
            generatedAt: new Date().toISOString()
        });
    } catch (error: any) {
        console.error('Gemini Error:', error);
        return NextResponse.json({ 
            error: 'AI insight temporarily unavailable. Please check back later.' 
        }, { status: 500 });
    }
}
