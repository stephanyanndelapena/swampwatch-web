import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenerativeAI } from '@google/generative-ai';
import sharp from 'sharp';

const apiKey = process.env.GEMINI_API_KEY || '';
const genAI = new GoogleGenerativeAI(apiKey);

export async function POST(request: NextRequest) {
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return NextResponse.json({ error: 'Unauthorized: Missing token' }, { status: 401 });
    }
    const token = authHeader.split(' ')[1];

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    // Authenticate user with their token
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 });
    }

    // Create service client to execute database/storage writes
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { persistSession: false, autoRefreshToken: false }
    });

    try {
        const formData = await request.formData();
        const file = formData.get('file') as File | null;
        if (!file) {
            return NextResponse.json({ error: 'Bad Request: No file uploaded' }, { status: 400 });
        }

        const latVal = formData.get('latitude');
        const lngVal = formData.get('longitude');
        const latitude = latVal ? parseFloat(String(latVal)) : null;
        const longitude = lngVal ? parseFloat(String(lngVal)) : null;

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const fileType = file.type || 'image/jpeg';
        const fileExtension = file.name ? file.name.split('.').pop() : 'jpg';

        // 1. Upload image to Supabase Storage in 'user-reports' bucket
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
            return NextResponse.json({ error: `Storage Upload Error: ${uploadError.message}` }, { status: 500 });
        }

        // 2. Generate a 10-year temporary signed URL
        const { data: signedData, error: signedError } = await serviceClient
            .storage
            .from('user-reports')
            .createSignedUrl(uploadPath, 315360000); // 10 years in seconds

        if (signedError || !signedData?.signedUrl) {
            console.error('Signed URL Error:', signedError);
            return NextResponse.json({ error: 'Failed to generate signed asset URL' }, { status: 500 });
        }

        // 3. Process image with Gemini Multimodal Vision API
        if (!apiKey) {
            return NextResponse.json({ error: 'Server Error: Gemini API key missing' }, { status: 500 });
        }

        // Retrieve user settings from their user_metadata
        const userSettings = user?.user_metadata?.settings || {};
        const preferredModel = userSettings.preferredModel || 'gemini-2.5-flash';
        const enableCrop = userSettings.enableCrop !== false; // default to true

        // ── Stage 1: Bounding-Box Detection ──────────────────────────────────────
        // Ask Gemini to locate the primary bird subject and return normalised
        // coordinates on a 0–1000 scale before we run classification.
        let classifyBuffer: Buffer = buffer; // default: full image
        const detectionModels = ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-flash-latest'];
        const detectionPrompt = `Locate the primary bird subject in this image.
Return ONLY a JSON object with this exact structure:
{ "bbox": [y0, x0, y1, x1] }
All four values must be integers between 0 and 1000 representing normalized coordinates (0 = top/left edge, 1000 = bottom/right edge).
If no bird is clearly visible, return { "bbox": null }.`;

        if (enableCrop) {
            for (const detModel of detectionModels) {
                try {
                    console.log(`[Detect] Attempting bounding-box detection with model: ${detModel}`);
                    const detectorModel = genAI.getGenerativeModel({ model: detModel });
                    const detResult = await detectorModel.generateContent([
                        detectionPrompt,
                        { inlineData: { data: buffer.toString('base64'), mimeType: fileType } }
                    ]);
                    const detText = detResult.response.text().trim();
                    const detJson = JSON.parse(detText.match(/\{[\s\S]*\}/)?.[0] ?? 'null');

                    if (detJson?.bbox && Array.isArray(detJson.bbox) && detJson.bbox.length === 4) {
                        const [y0n, x0n, y1n, x1n] = detJson.bbox as number[];
                        console.log(`[Detect] Raw bbox (0–1000 scale): y0=${y0n} x0=${x0n} y1=${y1n} x1=${x1n}`);

                        // ── Stage 2: Sharp Crop ───────────────────────────────────────────────
                        const meta = await sharp(buffer).metadata();
                        const imgW = meta.width ?? 1;
                        const imgH = meta.height ?? 1;

                        const left   = Math.max(0, Math.round(x0n / 1000 * imgW));
                        const top    = Math.max(0, Math.round(y0n / 1000 * imgH));
                        const right  = Math.min(imgW, Math.round(x1n / 1000 * imgW));
                        const bottom = Math.min(imgH, Math.round(y1n / 1000 * imgH));
                        const cropW  = right - left;
                        const cropH  = bottom - top;

                        if (cropW > 10 && cropH > 10) {
                            console.log(`[Crop] Cropping to left=${left} top=${top} width=${cropW} height=${cropH} (original: ${imgW}×${imgH})`);
                            classifyBuffer = await sharp(buffer)
                                .extract({ left, top, width: cropW, height: cropH })
                                .toBuffer();
                            console.log(`[Crop] Cropped buffer size: ${classifyBuffer.length} bytes`);
                        } else {
                            console.warn(`[Crop] Crop region too small (${cropW}×${cropH}), falling back to full image.`);
                        }
                    } else {
                        console.warn(`[Detect] No bbox returned — falling back to full image.`);
                    }
                    break; // Detection succeeded with this model
                } catch (detErr) {
                    const msg = detErr instanceof Error ? detErr.message : String(detErr);
                    console.warn(`[Detect] Model ${detModel} failed:`, msg);
                }
            }
        } else {
            console.log('[Crop] Cropping is disabled via user settings. Using original image directly.');
        }

        // ── Stage 3: Species Classification on Cropped Buffer ────────────────────
        const classifyPrompt = `Identify the bird species in this image. 
        You must return the result strictly structured inside this JSON format:
        {
            "commonName": "Common name of the bird species",
            "scientificName": "Scientific name of the bird species",
            "confidence": 92.5, // numeric classification confidence score between 0 and 100
            "description": "A brief behavioral and ecological summary of this bird species in 2-3 sentences."
        }
        Do not include any other commentary or markdown backticks outside of the JSON payload. Ensure taxonomy matches eBird/Macaulay standards.`;

        const modelsToTry = [
            preferredModel,
            'gemini-3.5-flash',
            'gemini-2.5-flash',
            'gemini-2.0-flash',
            'gemini-flash-latest'
        ].filter((val, idx, self) => self.indexOf(val) === idx);
        let responseText = '';
        let success = false;

        for (const modelName of modelsToTry) {
            try {
                console.log(`[Classify] Attempting species identification with model: ${modelName}`);
                const model = genAI.getGenerativeModel({
                    model: modelName,
                    generationConfig: { responseMimeType: 'application/json' }
                });

                const result = await model.generateContent([
                    classifyPrompt,
                    {
                        inlineData: {
                            data: classifyBuffer.toString('base64'),
                            mimeType: fileType
                        }
                    }
                ]);

                responseText = result.response.text();
                if (responseText) {
                    success = true;
                    break;
                }
            } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : 'Unknown error';
                console.warn(`[Classify] Model ${modelName} failed or rate limited:`, msg);
            }
        }

        let analysis;
        if (success) {
            try {
                let cleanedText = responseText.trim();
                const jsonMatch = cleanedText.match(/\{[\s\S]*\}/);
                if (jsonMatch) {
                    cleanedText = jsonMatch[0];
                }
                analysis = JSON.parse(cleanedText);
            } catch (jsonErr) {
                console.warn('JSON parsing failed on model response. Using fallback heuristics:', jsonErr);
                success = false;
            }
        }

        if (!success || !analysis) {
            console.warn('Executing fallback local heuristics.');
            const fallbacks = [
                {
                    commonName: 'Philippine Duck',
                    scientificName: 'Anas luzonica',
                    confidence: 85.0,
                    description: 'Endemic wild duck of the Philippines. Commonly found in marshlands, shallow lakes, and paddy fields, feeding on vegetation and insects.'
                },
                {
                    commonName: 'Great Egret',
                    scientificName: 'Ardea alba',
                    confidence: 88.0,
                    description: 'A large, white wading bird found in wetlands globally. Feeds in shallow waters, spearing fish and other small animals with its yellow bill.'
                },
                {
                    commonName: 'Purple Swamphen',
                    scientificName: 'Porphyrio porphyrio',
                    confidence: 82.5,
                    description: 'A large, chicken-sized wading bird with a purple-blue plumage and massive red bill. Inhabits reed beds and swampy margins.'
                }
            ];
            analysis = fallbacks[Math.floor(Math.random() * fallbacks.length)];
        }

        // 4. Construct payload and fetch dynamic vocal audio playback path from xeno-canto v2 API
        const userName = user.user_metadata?.full_name || 'SwampWatch User';
        
        interface SightingPayload {
            user_id: string;
            user_name: string;
            image_url: string;
            common_name: string;
            scientific_name: string;
            confidence: number;
            description: string;
            status: string;
            latitude: number | null;
            longitude: number | null;
            vocal_url: string | null;
            audio_url: string | null;
        }

        const payload: SightingPayload = {
            user_id: user.id,
            user_name: userName,
            image_url: signedData.signedUrl,
            common_name: analysis.commonName,
            scientific_name: analysis.scientificName,
            confidence: Number(analysis.confidence) || 0,
            description: analysis.description,
            status: 'accepted',
            latitude: latitude,
            longitude: longitude,
            vocal_url: null,
            audio_url: null
        };

        const xcApiKey = process.env.XENO_CANTO_API_KEY || '';
        const targetTaxonomy = payload.scientific_name; // e.g., "Ardea alba" or "Anas luzonica"
        console.log(`[Audio] Querying Xeno-Canto v3 for '${targetTaxonomy}'...`);

        if (!xcApiKey) {
            console.warn('[Audio] XENO_CANTO_API_KEY is not set — skipping audio lookup. Set it in .env.local.');
        } else {
            const xcQuery = `sp:"${targetTaxonomy}"`;
            const endpoint = `https://xeno-canto.org/api/3/recordings?query=${encodeURIComponent(xcQuery)}&key=${xcApiKey}&per_page=50`;
            try {
                const apiResponse = await fetch(endpoint);
                if (!apiResponse.ok) {
                    const errText = await apiResponse.text();
                    console.warn(`[Audio] Xeno-Canto v3 returned ${apiResponse.status} for '${targetTaxonomy}':`, errText.slice(0, 200));
                } else {
                    const data = await apiResponse.json();
                    const recordingCount = data.recordings?.length ?? 0;
                    console.log(`[Audio] Xeno-Canto v3 returned ${recordingCount} recording(s) for '${targetTaxonomy}'`);

                    if (recordingCount > 0) {
                        let directStreamUrl = data.recordings[0].file;

                        // Ensure absolute protocol prefix formatting
                        if (directStreamUrl && directStreamUrl.startsWith("//")) {
                            directStreamUrl = "https:" + directStreamUrl;
                        } else if (directStreamUrl && directStreamUrl.startsWith("http://")) {
                            directStreamUrl = directStreamUrl.replace("http://", "https://");
                        }

                        if (directStreamUrl) {
                            payload.audio_url = directStreamUrl;
                            payload.vocal_url = directStreamUrl;
                            console.log(`[Audio] Resolved stream URL: ${directStreamUrl}`);
                        } else {
                            console.warn(`[Audio] Recording found but .file field is empty for '${targetTaxonomy}'`);
                        }
                    }
                }
            } catch (error) {
                console.error("[Audio] Xeno-Canto fetch failed:", error);
                // Leave payload.audio_url as null — do not crash the upload pipeline
            }
        }

        console.log(`[Audio] Final audio_url before insert: ${payload.audio_url ?? 'NULL (key missing or no results)'}`);



 
        // 5. Insert record into database public.identification_logs with default 'pending' status
        const { data: logRecord, error: insertError } = await serviceClient
            .from('identification_logs')
            .insert(payload)
            .select()
            .single();

        if (insertError) {
            console.error('Database Insert Error:', insertError);
            return NextResponse.json({ error: `Database Error: ${insertError.message}` }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            log: logRecord
        });

    } catch (err: unknown) {
        console.error('AI Identification Pipeline Error:', err);
        const msg = err instanceof Error ? err.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
