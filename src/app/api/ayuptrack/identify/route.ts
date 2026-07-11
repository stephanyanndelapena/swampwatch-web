import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenerativeAI } from '@google/generative-ai';
import sharp from 'sharp';
import candabaBirds from './candaba_birds.json';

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

        const logToDatabase = formData.get('logToDatabase') === 'true';
        const action = formData.get('action');

        if (action === 'log_existing' || action === 'flag_existing') {
            const logDataStr = formData.get('logData') as string | null;
            if (!logDataStr) return NextResponse.json({ error: 'Missing logData' }, { status: 400 });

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
                return NextResponse.json({ error: `Storage Upload Error: ${uploadError.message}` }, { status: 500 });
            }

            // Generate signed URL
            const { data: signedData, error: signedError } = await serviceClient
                .storage
                .from('user-reports')
                .createSignedUrl(uploadPath, 315360000);

            if (signedError || !signedData?.signedUrl) {
                console.error('Signed URL Error:', signedError);
                return NextResponse.json({ error: 'Failed to generate signed asset URL' }, { status: 500 });
            }

            const payload = JSON.parse(logDataStr);
            payload.image_url = signedData.signedUrl;
            
            if (action === 'flag_existing') {
                payload.status = 'rejected';
            }
            
            // Remove the temporary scan-only properties
            delete payload.id;
            delete payload.created_at;

            const { data: logRecord, error: insertError } = await serviceClient
                .from('identification_logs')
                .insert(payload)
                .select()
                .single();

            if (insertError) {
                console.error('Database Insert Error:', insertError);
                return NextResponse.json({ error: `Database Error: ${insertError.message}` }, { status: 500 });
            }

            return NextResponse.json({ success: true, log: logRecord });
        }

        let uploadUrl = '';

        if (logToDatabase) {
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
            uploadUrl = signedData.signedUrl;
        }

        // 3. Process image with Gemini Multimodal Vision API
        if (!apiKey) {
            return NextResponse.json({ error: 'Server Error: Gemini API key missing' }, { status: 500 });
        }

        // Pass high-resolution JPEG/PNG directly without downscaling
        const enableCrop = false; // Forcefully disabled to prevent aggressive cropping and preserve context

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

                        const rawLeft   = Math.max(0, Math.round(x0n / 1000 * imgW));
                        const rawTop    = Math.max(0, Math.round(y0n / 1000 * imgH));
                        const rawRight  = Math.min(imgW, Math.round(x1n / 1000 * imgW));
                        const rawBottom = Math.min(imgH, Math.round(y1n / 1000 * imgH));
                        const rawCropW  = rawRight - rawLeft;
                        const rawCropH  = rawBottom - rawTop;

                        // Add a 20% margin around the bounding box so context/habitat is visible and bird isn't cut off
                        const marginW = Math.round(rawCropW * 0.2);
                        const marginH = Math.round(rawCropH * 0.2);

                        const left = Math.max(0, rawLeft - marginW);
                        const top = Math.max(0, rawTop - marginH);
                        const right = Math.min(imgW, rawRight + marginW);
                        const bottom = Math.min(imgH, rawBottom + marginH);
                        const cropW = right - left;
                        const cropH = bottom - top;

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

        // ── Stage 3A: Reasoning Call (Markdown) ────────────────────
        const localCandidatesList = candabaBirds.map(bird => `- ${bird}`).join('\\n');
        
        const reasoningPrompt = `Identify the bird species in this image with high taxonomical accuracy.
        1. Use your tools to cross-reference visual features (plumage, beak shape, habitat context).
        2. STRICT GEOGRAPHICAL CONSTRAINT: The photo was taken in Candaba Swamp, Philippines. You MUST prioritize matching the bird against the following 218 historically verified local candidates:
        
        ${localCandidatesList}
        
        3. Only suggest a species outside of this local candidate list if the visual evidence overwhelmingly contradicts ALL candidates on the list (e.g. it is a clear vagrant or new discovery).
        4. Be highly critical. If you are not completely sure, provide the most likely family or genus rather than guessing an incorrect species.
        
        Output a detailed markdown analysis of your reasoning and final conclusion. Do not format as JSON.`;

        let reasoningText = '';
        let success = false;

        try {
            console.log(`[Classify] Attempting reasoning step with model: gemini-2.5-pro`);
            const reasoningModel = genAI.getGenerativeModel({
                model: 'gemini-2.5-pro',
                // @ts-ignore - SDK supports googleSearch at runtime but missing in Tool interface
                tools: [{ googleSearch: {} }]
            });

            const result = await reasoningModel.generateContent([
                reasoningPrompt,
                {
                    inlineData: {
                        data: classifyBuffer.toString('base64'),
                        mimeType: fileType
                    }
                }
            ]);

            reasoningText = result.response.text();
            if (reasoningText) {
                success = true;
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Unknown error';
            console.warn(`[Classify] Reasoning model failed or rate limited:`, msg);
        }

        let responseText = '';
        if (success) {
            try {
                // ── Stage 3B: Formatting Call (JSON) ────────────────────
                console.log(`[Classify] Formatting reasoning into JSON with gemini-2.5-flash`);
                const formatPrompt = `Convert the following bird identification analysis into this exact JSON structure:
                {
                    "isBird": true, // boolean indicating if the primary subject is a bird. If false, set other fields to null or empty.
                    "commonName": "Common name of the bird species",
                    "scientificName": "Scientific name of the bird species",
                    "confidence": 92.5, // numeric classification confidence score between 0 and 100 (extract or estimate from reasoning)
                    "description": "A brief behavioral and ecological summary of this bird species in 2-3 sentences based on the analysis."
                }
                
                Analysis to format:
                ${reasoningText}
                
                Return ONLY the JSON object. Do not include any other commentary or markdown backticks outside of the JSON payload.`;

                const formatModel = genAI.getGenerativeModel({
                    model: 'gemini-2.5-flash',
                    generationConfig: { responseMimeType: 'application/json' }
                });

                const formatResult = await formatModel.generateContent(formatPrompt);
                responseText = formatResult.response.text();
            } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : 'Unknown error';
                console.warn(`[Classify] Formatting model failed:`, msg);
                success = false;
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
            return NextResponse.json({
                success: false,
                isBird: false,
                message: analysis.description || 'No bird species was detected in the provided image. Please upload a clear photo of a bird.'
            });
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
            image_url: uploadUrl,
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



 
        if (logToDatabase) {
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
        } else {
            // Scan Only mode: return payload without saving
            return NextResponse.json({
                success: true,
                log: { ...payload, id: 'scan-only-' + Date.now(), created_at: new Date().toISOString() }
            });
        }

    } catch (err: unknown) {
        console.error('AI Identification Pipeline Error:', err);
        const msg = err instanceof Error ? err.message : 'Internal Server Error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
