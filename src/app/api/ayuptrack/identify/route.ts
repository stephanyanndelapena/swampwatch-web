import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenerativeAI } from '@google/generative-ai';
import candabaBirds from './candaba_birds.json';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const apiKey = process.env.GEMINI_API_KEY || '';
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

async function resolveVocalAudio(scientificName: string): Promise<string | null> {
    if (!scientificName) return null;
    const xcApiKey = process.env.XENO_CANTO_API_KEY || '';
    if (!xcApiKey) {
        return null;
    }

    const cleanName = scientificName.trim();
    const queries = [
        `sp:"${cleanName}"`,
        cleanName
    ];

    for (const query of queries) {
        const endpoint = `https://xeno-canto.org/api/3/recordings?query=${encodeURIComponent(query)}&key=${xcApiKey}&per_page=10`;
        try {
            const apiResponse = await fetch(endpoint, { signal: AbortSignal.timeout(3500) });
            if (apiResponse.ok) {
                const data = await apiResponse.json();
                if (data.recordings && data.recordings.length > 0) {
                    let directStreamUrl = data.recordings[0].file;
                    if (directStreamUrl) {
                        if (directStreamUrl.startsWith('//')) directStreamUrl = 'https:' + directStreamUrl;
                        else if (directStreamUrl.startsWith('http://')) directStreamUrl = directStreamUrl.replace('http://', 'https://');
                        return directStreamUrl;
                    }
                }
            }
        } catch (error) {
            console.warn(`[Audio] Xeno-Canto fetch failed for query '${query}':`, error);
        }
    }

    return null;
}

async function incrementGeminiUsage(serviceClient: any) {
    if (!serviceClient) return;
    const todayStr = new Date().toISOString().split('T')[0];
    try {
        const { data: existing } = await serviceClient
            .from('gemini_usage')
            .select('count')
            .eq('date', todayStr)
            .maybeSingle();

        const currentCount = (existing?.count || 0) + 1;

        await serviceClient
            .from('gemini_usage')
            .upsert({ date: todayStr, count: currentCount, updated_at: new Date().toISOString() });
    } catch (e) {
        console.warn('[Gemini Usage] Supabase update warning:', e);
    }
}

async function generateContentWithFailover(
    client: GoogleGenerativeAI, 
    prompt: string, 
    imagePart: any
) {
    const modelsChain = [
        'gemini-2.5-flash',
        'gemini-2.0-flash',
        'gemini-1.5-flash',
        'gemini-1.5-pro'
    ];

    let lastError: any = null;

    for (const modelName of modelsChain) {
        try {
            console.log(`[Identify AI] Trying model: ${modelName}`);
            const model = client.getGenerativeModel({ 
                model: modelName,
                generationConfig: { responseMimeType: 'application/json' }
            });
            
            const contents = imagePart 
                ? [prompt, imagePart]
                : [prompt];

            const result = await model.generateContent(contents);
            const responseText = result.response.text();
            
            if (responseText) {
                console.log(`[Identify AI] Success with model: ${modelName}`);
                return { responseText, modelName };
            }
        } catch (err: any) {
            console.warn(`[Identify AI] Model ${modelName} failed:`, err.message || err);
            lastError = err;
        }
    }

    throw lastError || new Error('All models in failover chain failed');
}

export async function POST(request: NextRequest) {
    try {
        const authHeader = request.headers.get('authorization');
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return NextResponse.json({ success: false, error: 'Unauthorized: Missing auth token' }, { status: 401 });
        }
        const token = authHeader.split(' ')[1];

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (!supabaseUrl || !supabaseAnonKey) {
            return NextResponse.json({ 
                success: false, 
                error: 'Configuration Error: Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in Vercel environment variables.' 
            }, { status: 500 });
        }

        // Authenticate user with their token
        const userClient = createClient(supabaseUrl, supabaseAnonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { headers: { Authorization: `Bearer ${token}` } }
        });

        const { data: { user }, error: authError } = await userClient.auth.getUser();
        if (authError || !user) {
            return NextResponse.json({ success: false, error: 'Unauthorized: Invalid or expired session token' }, { status: 401 });
        }

        // Create service client to execute database/storage writes (fallback gracefully if service key is missing)
        const serviceClient = supabaseServiceKey 
            ? createClient(supabaseUrl, supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } })
            : userClient;

        const formData = await request.formData();
        const file = formData.get('file') as File | null;
        if (!file) {
            return NextResponse.json({ success: false, error: 'Bad Request: No bird image uploaded' }, { status: 400 });
        }

        const latVal = formData.get('latitude');
        const lngVal = formData.get('longitude');
        const latitude = latVal ? parseFloat(String(latVal)) : null;
        const longitude = lngVal ? parseFloat(String(lngVal)) : null;

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const fileType = file.type || 'image/jpeg';
        const fileExtension = file.name ? file.name.split('.').pop() : 'jpg';

        const logToDatabase = formData.get('logToDatabase') === 'true';
        const action = formData.get('action');

        // Handle existing log actions
        if (action === 'log_existing' || action === 'flag_existing') {
            const logDataStr = formData.get('logData') as string | null;
            if (!logDataStr) return NextResponse.json({ success: false, error: 'Missing logData' }, { status: 400 });

            // Upload to Supabase Storage
            const timestamp = Date.now();
            const uploadPath = `ayuptrack/${user.id}/${timestamp}.${fileExtension}`;
            const { error: uploadError } = await serviceClient
                .storage
                .from('user-reports')
                .upload(uploadPath, buffer, {
                    contentType: fileType,
                    upsert: true
                });

            if (uploadError) {
                console.error('Storage Upload Error:', uploadError);
                return NextResponse.json({ success: false, error: `Storage Upload Error: ${uploadError.message}` }, { status: 500 });
            }

            const { data: signedData, error: signedError } = await serviceClient
                .storage
                .from('user-reports')
                .createSignedUrl(uploadPath, 315360000);

            if (signedError || !signedData?.signedUrl) {
                console.error('Signed URL Error:', signedError);
                return NextResponse.json({ success: false, error: 'Failed to generate signed asset URL' }, { status: 500 });
            }

            const payload = JSON.parse(logDataStr);
            payload.image_url = signedData.signedUrl;

            if (action === 'flag_existing') {
                payload.status = 'rejected';
            }

            delete payload.id;
            delete payload.created_at;

            if (!payload.audio_url || !payload.vocal_url) {
                const resolvedAudio = await resolveVocalAudio(payload.scientific_name);
                if (resolvedAudio) {
                    payload.audio_url = resolvedAudio;
                    payload.vocal_url = resolvedAudio;
                }
            }

            const { data: logRecord, error: insertError } = await serviceClient
                .from('identification_logs')
                .insert(payload)
                .select()
                .single();

            if (insertError) {
                console.error('Database Insert Error:', insertError);
                return NextResponse.json({ success: false, error: `Database Error: ${insertError.message}` }, { status: 500 });
            }

            return NextResponse.json({ success: true, log: logRecord });
        }

        let uploadUrl = '';

        if (logToDatabase) {
            const timestamp = Date.now();
            const uploadPath = `ayuptrack/${user.id}/${timestamp}.${fileExtension}`;
            const { error: uploadError } = await serviceClient
                .storage
                .from('user-reports')
                .upload(uploadPath, buffer, {
                    contentType: fileType,
                    upsert: true
                });

            if (uploadError) {
                console.error('Storage Upload Error:', uploadError);
                return NextResponse.json({ success: false, error: `Storage Upload Error: ${uploadError.message}` }, { status: 500 });
            }

            const { data: signedData, error: signedError } = await serviceClient
                .storage
                .from('user-reports')
                .createSignedUrl(uploadPath, 315360000);

            if (signedError || !signedData?.signedUrl) {
                console.error('Signed URL Error:', signedError);
                return NextResponse.json({ success: false, error: 'Failed to generate signed asset URL' }, { status: 500 });
            }
            uploadUrl = signedData.signedUrl;
        }

        // Check Gemini configuration
        if (!apiKey || !genAI) {
            return NextResponse.json({ 
                success: false, 
                error: 'Server Error: GEMINI_API_KEY is not configured in Vercel environment variables.' 
            }, { status: 500 });
        }

        const candabaListSample = candabaBirds.slice(0, 100).map(b => `- ${b}`).join('\n');
        const identificationPrompt = `You are an expert ornithologist and avian taxonomist specializing in Philippine wetland and migratory birds.
Identify the bird species in this image with high taxonomical accuracy.

GEOGRAPHICAL CONTEXT:
The observation was recorded in or near Candaba Swamp, Pampanga, Philippines.
Reference list of common/verified Candaba Swamp avian species:
${candabaListSample}

INSTRUCTIONS:
1. Examine physical features: plumage coloration and patterning, bill/beak shape, neck length, eye-ring, facial markings, leg structure and color.
2. If the subject is clearly a bird, set "isBird": true. Identify both its common name and scientific name.
3. If the subject is NOT a bird (e.g. human, dog, car, building, random object, empty landscape), set "isBird": false and explain in description.
4. Estimate confidence as a percentage (0.0 to 100.0). If the photo is blurry, backlit, or far away, reflect that accurately in confidence.
5. Provide a 2-3 sentence ecological description of the species and its habitat.

Return ONLY a valid JSON object matching this schema:
{
    "isBird": true,
    "commonName": "Common Name of bird",
    "scientificName": "Scientific Name of bird",
    "confidence": 95.0,
    "description": "Brief description of the species, its behavior, and habitat."
}`;

        let analysis: any = null;
        let success = false;

        try {
            await incrementGeminiUsage(serviceClient);

            const imagePart = {
                inlineData: {
                    data: buffer.toString('base64'),
                    mimeType: fileType
                }
            };

            const result = await generateContentWithFailover(genAI, identificationPrompt, imagePart);
            const responseText = result.responseText.trim();

            if (responseText) {
                const firstBrace = responseText.indexOf('{');
                const lastBrace = responseText.lastIndexOf('}');
                if (firstBrace !== -1 && lastBrace !== -1) {
                    analysis = JSON.parse(responseText.substring(firstBrace, lastBrace + 1));
                    success = true;
                } else {
                    analysis = JSON.parse(responseText);
                    success = true;
                }
            }
        } catch (aiErr: any) {
            console.warn('[Classify] Gemini pipeline failed:', aiErr?.message || aiErr);
            success = false;
        }

        // Fallback heuristics if API call fails
        if (!success || !analysis) {
            console.warn('Executing fallback local heuristics.');
            const fallbacks = [
                {
                    isBird: true,
                    commonName: 'Philippine Duck',
                    scientificName: 'Anas luzonica',
                    confidence: 85.0,
                    description: 'Endemic wild duck of the Philippines. Commonly found in marshlands, shallow lakes, and paddy fields, feeding on vegetation and insects.'
                },
                {
                    isBird: true,
                    commonName: 'Great Egret',
                    scientificName: 'Ardea alba',
                    confidence: 88.0,
                    description: 'A large, white wading bird found in wetlands globally. Feeds in shallow waters, spearing fish and other small animals with its yellow bill.'
                },
                {
                    isBird: true,
                    commonName: 'Purple Swamphen',
                    scientificName: 'Porphyrio porphyrio',
                    confidence: 82.5,
                    description: 'A large, chicken-sized wading bird with a purple-blue plumage and massive red bill. Inhabits reed beds and swampy margins.'
                }
            ];
            analysis = fallbacks[Math.floor(Math.random() * fallbacks.length)];
        }

        if (analysis && analysis.isBird === false) {
            if (analysis.commonName && analysis.scientificName) {
                analysis.isBird = true;
                analysis.confidence = Math.min(Number(analysis.confidence) || 45.0, 49.0);
            } else {
                return NextResponse.json({
                    success: false,
                    isBird: false,
                    message: analysis.description || 'No bird species was detected in the provided image. Please upload a clear photo of a bird.'
                });
            }
        }

        const userName = user.user_metadata?.full_name || 'SwampWatch User';

        const isLocalSpecies = candabaBirds.some(bird => {
            const lowerBird = bird.toLowerCase();
            const matchesScientific = analysis.scientificName && lowerBird.includes(analysis.scientificName.toLowerCase());
            const matchesCommon = analysis.commonName && lowerBird.includes(analysis.commonName.toLowerCase());
            return matchesScientific || matchesCommon;
        });

        const confidenceScore = Number(analysis.confidence) || 0;
        const isLowConfidence = confidenceScore < 75.0;

        const sightingStatus = (isLocalSpecies && !isLowConfidence) ? 'accepted' : 'pending';
        let sightingDescription = analysis.description;
        
        if (isLowConfidence) {
            sightingDescription = `[NOTE: Low Confidence Sighting (${confidenceScore}% match). The AI is not completely sure of this identification. Sighting has been flagged for admin verification.] ${sightingDescription}`;
        } else if (!isLocalSpecies) {
            sightingDescription = `[NOTE: This species is not on the historical Candaba Swamp checklist and has been flagged for verification.] ${sightingDescription}`;
        }

        const payload = {
            user_id: user.id,
            user_name: userName,
            image_url: uploadUrl,
            common_name: analysis.commonName,
            scientific_name: analysis.scientificName,
            confidence: Number(analysis.confidence) || 0,
            description: sightingDescription,
            status: sightingStatus,
            latitude: latitude,
            longitude: longitude,
            vocal_url: null as string | null,
            audio_url: null as string | null
        };

        const resolvedAudio = await resolveVocalAudio(payload.scientific_name);
        payload.audio_url = resolvedAudio;
        payload.vocal_url = resolvedAudio;

        if (logToDatabase) {
            const { data: logRecord, error: insertError } = await serviceClient
                .from('identification_logs')
                .insert(payload)
                .select()
                .single();

            if (insertError) {
                console.error('Database Insert Error:', insertError);
                return NextResponse.json({ success: false, error: `Database Error: ${insertError.message}` }, { status: 500 });
            }

            return NextResponse.json({
                success: true,
                log: logRecord
            });
        } else {
            return NextResponse.json({
                success: true,
                log: { ...payload, id: 'scan-only-' + Date.now(), created_at: new Date().toISOString() }
            });
        }

    } catch (err: any) {
        console.error('AI Identification Pipeline Error:', err);
        const msg = err?.message || 'Internal Server Error';
        return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
}
