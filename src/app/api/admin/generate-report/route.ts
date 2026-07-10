import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { currentMetrics, fallbackLandCoverClasses } from '@/lib/data/environmental';
import fs from 'fs';
import path from 'path';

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

    // Create a Supabase client configured with the user's JWT to respect RLS
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
        global: {
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    });

    // Create a service client using service key to bypass storage/history RLS for exports
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        }
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    
    if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 });
    }

    // Validate that the user exists and has admin privileges
    const { data: profile, error: profileError } = await userClient
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();

    if (profileError || !profile || profile.role !== 'admin') {
        return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        const reportName = body.reportName || 'Candaba Swamp — Environmental Analytics';
        const interval = body.interval || 'monthly';

        // Use live metrics passed from the frontend (real GEE readings)
        // Fallback to static dataset values if not provided
        const live = body.liveMetrics;
        const ndwiVal   = Number(live?.ndwi      ?? currentMetrics.ndwi.value) || 0;
        const ndviVal   = Number(live?.ndvi      ?? currentMetrics.ndvi.value) || 0;
        const lstVal    = Number(live?.lst       ?? currentMetrics.lst.value) || 0;
        const ndwiChg   = Number(live?.ndwi_change ?? currentMetrics.ndwi.change) || 0;
        const ndviChg   = Number(live?.ndvi_change ?? currentMetrics.ndvi.change) || 0;
        const lstChg    = Number(live?.lst_change  ?? currentMetrics.lst.change) || 0;
        const imageDate = live?.image_date  ?? 'N/A';
        const cloud     = Number(live?.cloud_cover ?? 0) || 0;

        if (!apiKey) {
            return NextResponse.json({ error: 'Gemini API Key missing on server' }, { status: 500 });
        }

        // Load header and logo assets from filesystem and convert to base64
        let headerBase64 = '';
        let logoBase64 = '';
        try {
            const headerPath = path.join(process.cwd(), 'src/assets/header.png');
            headerBase64 = fs.readFileSync(headerPath).toString('base64');
        } catch (e) {
            console.error('Failed to read header.png asset:', e);
        }

        try {
            const logoPath = path.join(process.cwd(), 'src/assets/logo.png');
            logoBase64 = fs.readFileSync(logoPath).toString('base64');
        } catch (e) {
            console.error('Failed to read logo.png asset:', e);
        }

        // 2. Setup Gemini prompt with LIVE metrics from GEE
        const systemInstruction = `You are acting as the primary environmental data scientist agent for the SwampWatch Admin Platform.

Using the LIVE Sentinel-2/GEE readings for Candaba Swamp as of ${imageDate}:
- NDWI (Water Index): ${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}%)
- NDVI (Vegetation Index): ${ndviVal.toFixed(3)} (${ndviChg >= 0 ? '+' : ''}${ndviChg.toFixed(1)}%)
- LST (Surface Temperature): ${lstVal.toFixed(1)}°C (${lstChg >= 0 ? '+' : ''}${lstChg.toFixed(1)}%)
- Cloud Cover: ${cloud.toFixed(0)}%
- Land Cover (approximate): ${fallbackLandCoverClasses.map(c => `${c.name}: ${c.value}%`).join(', ')}

Please analyze these ecological parameters and generate a report specifically tailored as a ${interval.toUpperCase()} SUMMARY REPORT.
This means:
1. An overall executive "healthSummary" paragraph summarizing the current health state of Candaba Swamp, reflecting ecological shifts or stable trends over a ${interval} timeframe.
2. Four suggested actionable "lguActions" tailored specifically for key LGU departments, explicitly detailing what the Candaba MDRRMO and the Candaba Tourism Office can do. The action points must focus on immediate, short-term, or long-term operational scopes appropriate for a ${interval} frequency.
3. Four professional operational "recommendations" addressing Water Index Management, Vegetation Health, Surface Temperature Mitigation, and Wetland Encroachment Controls, outlining actions that can be carried out on a ${interval} basis by the MDRRMO and Tourism Office.

Return your insights formatted exclusively inside a structured JSON payload.
Output format:
{
  "healthSummary": "string",
  "lguActions": [
    "string",
    "string",
    "string",
    "string"
  ],
  "recommendations": {
    "waterIndex": "string",
    "vegetationHealth": "string",
    "surfaceTemperature": "string",
    "wetlandEncroachment": "string"
  }
}`;

        const model = genAI.getGenerativeModel({
            model: 'gemini-3.5-flash',
            generationConfig: {
                responseMimeType: 'application/json'
            }
        });

        let analysisData;
        try {
            const contents = [systemInstruction];
            const result = await model.generateContent(contents);
            const responseText = result.response.text();
            
            // Clean markdown backticks if present (as a fail-safe)
            let cleanedText = responseText.trim();
            if (cleanedText.startsWith('```')) {
                cleanedText = cleanedText.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
            }
            analysisData = JSON.parse(cleanedText);
        } catch (geminiError: unknown) {
            console.warn('Gemini API call failed for PDF generation. Falling back to local data compilation:', geminiError instanceof Error ? geminiError.message : geminiError);
            
            // Compile dynamic fallback JSON structured data based on indices
            const ndwiStatus = ndwiVal > 0.1 ? 'abundant surface water accumulation' : 'critically low water levels and dried-up wetland pools';
            const ndviStatus = ndviVal > 0.4 ? 'healthy crop vegetation and high chlorophyll activity' : 'stressed vegetation cover and low agricultural productivity';
            const lstStatus = lstVal > 30 ? 'elevated surface temperatures indicating potential heat stress' : 'normal thermal baseline and moderate ambient conditions';

            analysisData = {
                healthSummary: `Based on the latest Sentinel-2 Earth Engine indices, Candaba Swamp is experiencing ${ndwiStatus} combined with ${ndviStatus}. The thermal readings show ${lstStatus}. This indicates a dynamic wetland state requiring targeted LGU management to preserve biodiversity and regulate agricultural uses.`,
                lguActions: [
                    `Strengthen monitoring of boundaries in zones showing low water levels. Candaba MDRRMO should prepare drought/flood early response protocols.`,
                    `Implement regulated ecotourism trails and birdwatching zones near core vegetation areas. Candaba Tourism Office will map active migratory spots.`,
                    `Mobilize local barangay patrols to prevent illegal encroachment or waste disposal in dry swamp beds. Coordinated by Candaba MDRRMO.`,
                    `Promote sustainable farming workshops for local farmers to reduce runoff during high-vegetation periods. Coordinated by Candaba Tourism.`
                ],
                recommendations: {
                    waterIndex: `Regularly assess NDWI variations to coordinate seasonal irrigation releases and protect resident waterbird nesting sites. Managed by Candaba MDRRMO.`,
                    vegetationHealth: `Launch native tree replanting and invasive water hyacinth removal operations to maintain high NDVI photosynthetic levels. Coordinated by Candaba Tourism.`,
                    surfaceTemperature: `Expand green canopy buffers along swamp edges to mitigate rising LST and provide cooling zones. Coordinated by Candaba MDRRMO.`,
                    wetlandEncroachment: `Enforce a strict 50-meter buffer boundary along the swamp core to prevent agricultural expansion and encroachment. Joint-monitored by Tourism and MDRRMO.`
                }
            };
        }

        // 3. Compile PDF using jsPDF
        const { jsPDF } = await import('jspdf');
        const doc = new jsPDF({
            orientation: 'portrait',
            unit: 'mm',
            format: 'a4'
        });

        // --- Page 1 ---
        // Header Banner
        if (headerBase64) {
            doc.addImage(`data:image/png;base64,${headerBase64}`, 'PNG', 0, 0, 210, 22);
        }

        // Title and Logo
        if (logoBase64) {
            doc.addImage(`data:image/png;base64,${logoBase64}`, 'PNG', 15, 27, 18, 22.5);
        }

        doc.setTextColor(123, 0, 0); // #7B0000
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(22);
        doc.text('SwampWatch', 38, 36);

        doc.setFontSize(9);
        doc.setFont('Helvetica', 'normal');
        doc.setTextColor(107, 114, 128); // Gray 500
        doc.text('ENVIRONMENTAL ANALYTICS & ECOSYSTEM HEALTH REPORT', 38, 44);

        // Separator Line
        doc.setDrawColor(123, 0, 0);
        doc.setLineWidth(0.6);
        doc.line(15, 54, 195, 54);

        // Location Badge
        doc.setFillColor(243, 244, 246); // Gray 100
        doc.rect(15, 59, 180, 9, 'F');
        doc.setTextColor(55, 65, 81); // Gray 700
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text(`LOCATION: Candaba Swamp, PH | INTERVAL: ${interval.toUpperCase()} REPORT`, 20, 65);

        // Date and Metadata Info
        doc.setTextColor(107, 114, 128); // Gray 500
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.text(`Generated: ${new Date().toLocaleString()}`, 15, 76);
        doc.text(`Satellite Source: Copernicus Sentinel-2 (Date: ${imageDate}, Cloud Cover: ${cloud.toFixed(0)}%)`, 15, 81);

        // Section 1: Ecological Indices
        doc.setTextColor(123, 0, 0); // Maroon
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('1. Key Ecological Indices Status', 15, 93);

        const indicesData = [
            { 
                label: 'Water Index (NDWI)', 
                val: `${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}%)`, 
                desc: 'Represents surface water presence. Elevated values indicate flooded conditions, while lower values signal dry soils.' 
            },
            { 
                label: 'Vegetation Index (NDVI)', 
                val: `${ndviVal.toFixed(3)} (${ndviChg >= 0 ? '+' : ''}${ndviChg.toFixed(1)}%)`, 
                desc: 'Measures vegetation density and photosynthetic vigor. Essential for tracking wetland flora and agriculture.' 
            },
            { 
                label: 'Surface Temperature (LST)', 
                val: `${lstVal.toFixed(1)}°C (${lstChg >= 0 ? '+' : ''}${lstChg.toFixed(1)}%)`, 
                desc: 'Land Surface Temperature proxy. Higher temperatures correlate with drought and dry soil exposure.' 
            }
        ];

        let indexY = 100;
        indicesData.forEach((idx) => {
            // Draw bullet point
            doc.setFillColor(123, 0, 0);
            doc.circle(18, indexY - 1.2, 0.8, 'F');

            // Index label
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9.5);
            doc.setTextColor(31, 41, 55); // Gray 800
            doc.text(idx.label + ': ', 22, indexY);
            const labelWidth = doc.getTextWidth(idx.label + ': ');

            // Index value
            doc.setTextColor(123, 0, 0);
            doc.text(idx.val, 22 + labelWidth, indexY);

            // Description below
            doc.setFont('Helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(75, 85, 99); // Gray 600
            const wrappedDesc = doc.splitTextToSize(idx.desc, 170);
            doc.text(wrappedDesc, 22, indexY + 4.5);

            // Dynamically increment indexY based on description line count
            indexY += 4.5 + (wrappedDesc.length * 4) + 5;
        });

        // Section 2: Executive Swamp Health Assessment
        doc.setTextColor(123, 0, 0);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('2. Executive Swamp Health Assessment', 15, indexY + 5);

        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(55, 65, 81); // Gray 700
        const wrappedSummary = doc.splitTextToSize(analysisData.healthSummary || 'Summary details unavailable.', 180);
        doc.text(wrappedSummary, 15, indexY + 11);

        // Page 1 Footer
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(156, 163, 175);
        doc.text('SwampWatch Environmental Analytics Platform · Page 1 of 2', 15, 287);

        // --- Page 2 ---
        doc.addPage();

        // Header Banner
        if (headerBase64) {
            doc.addImage(`data:image/png;base64,${headerBase64}`, 'PNG', 0, 0, 210, 22);
        }

        // Section 3: Suggested Actions for the LGU
        doc.setTextColor(123, 0, 0);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('3. Suggested Actions for the LGU', 15, 32);

        const lguActions = analysisData.lguActions || [
            'Strengthen zoning laws and monitor urban sprawl/encroachment along the swamp borders.',
            'Establish a seasonal water management scheme to regulate irrigation and ecological flows.',
            'Promote organic farming practices nearby to mitigate agricultural runoff into the wetland.',
            'Launch local reforestation programs around the watershed to improve natural buffers and decrease surface temp.'
        ];

        let actionY = 38;
        lguActions.forEach((act: string, idx: number) => {
            // Calculate how many lines the action text will take
            doc.setFont('Helvetica', 'normal');
            doc.setFontSize(8.5);
            const wrappedActText = doc.splitTextToSize(act, 170);
            
            const lineCount = wrappedActText.length;
            const textHeight = lineCount * 4; // 4mm per line
            const cardHeight = 6 + textHeight + 4; // top padding + text height + bottom padding

            // Background card
            doc.setFillColor(249, 250, 251); // Gray 50
            doc.rect(15, actionY, 180, cardHeight, 'F');

            // Left vertical line accent
            doc.setFillColor(212, 168, 67); // Gold accent
            doc.rect(15, actionY, 1.5, cardHeight, 'F');

            // Card title
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(123, 0, 0);
            doc.text(`Action Point ${idx + 1}`, 19, actionY + 4.5);

            // Card body text
            doc.setFont('Helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(55, 65, 81);
            doc.text(wrappedActText, 19, actionY + 9);

            // Increment actionY by cardHeight plus a spacing margin
            actionY += cardHeight + 4;
        });

        // Section 4: Operational Recommendations
        doc.setTextColor(123, 0, 0);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('4. Operational Recommendations', 15, actionY + 4);

        const recommendations = [
            { 
                title: 'Water Index Management', 
                text: analysisData.recommendations?.waterIndex || 'Develop seasonal water storage and drainage plans.' 
            },
            { 
                title: 'Vegetation Health Monitoring', 
                text: analysisData.recommendations?.vegetationHealth || 'Implement agricultural conservation buffers to protect native flora.' 
            },
            { 
                title: 'Surface Temperature Mitigation', 
                text: analysisData.recommendations?.surfaceTemperature || 'Promote reforestation and canopy expansion to counter rising LST.' 
            },
            { 
                title: 'Wetland Encroachment Controls', 
                text: analysisData.recommendations?.wetlandEncroachment || 'Strengthen legal zoning and monitor urban sprawl along swamp borders.' 
            }
        ];

        let recsY = actionY + 11;
        recommendations.forEach((r) => {
            // Recommendation Title
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9.5);
            doc.setTextColor(31, 41, 55);
            doc.text(r.title, 15, recsY);

            // Recommendation Text
            doc.setFont('Helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(75, 85, 99);
            const wrappedText = doc.splitTextToSize(r.text, 180);
            doc.text(wrappedText, 15, recsY + 4.5);

            // Dynamically increment recsY based on description line count
            recsY += 4.5 + (wrappedText.length * 4) + 4;
        });

        // Page 2 Footer
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(156, 163, 175);
        doc.text('SwampWatch Environmental Analytics Platform · Page 2 of 2', 15, 287);

        // Output PDF to ArrayBuffer
        const pdfArrayBuffer = doc.output('arraybuffer');

        // 5. Upload report to 'user-reports' bucket under private generated path
        const timestamp = Date.now();
        const reportPath = `generated/candaba_report_${timestamp}.pdf`;
        const { error: uploadError } = await serviceClient
            .storage
            .from('user-reports')
            .upload(reportPath, new Uint8Array(pdfArrayBuffer), {
                contentType: 'application/pdf',
                cacheControl: '3600',
                upsert: true
            });

        if (uploadError) {
            console.error('Report upload error:', uploadError);
            return NextResponse.json({ error: `Storage Upload Error: ${uploadError.message}` }, { status: 500 });
        }

        // Generate a 5-minute temporary signed URL with download option to trigger direct download
        const { data: signedData, error: signedError } = await serviceClient
            .storage
            .from('user-reports')
            .createSignedUrl(reportPath, 300, {
                download: `candaba_swamp_${interval}_report_${new Date().toISOString().split('T')[0]}.pdf`
            });

        if (signedError || !signedData?.signedUrl) {
            console.error('Signed URL generation error:', signedError);
            return NextResponse.json({ error: `Signed URL Error: ${signedError?.message || 'Failed to create signed URL'}` }, { status: 500 });
        }

        const signedUrl = signedData.signedUrl;

        // 6. Log the action and private path in the history table
        const { error: insertError } = await serviceClient
            .from('admin_report_history')
            .insert({
                action: 'GENERATE_REPORT',
                report_name: reportName,
                report_url: reportPath,
                executed_by: user.id
            });

        if (insertError) {
            console.error('History log insert error:', insertError);
            return NextResponse.json({ error: `Database Audit Error: ${insertError.message}` }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            message: 'Report generated and compiled successfully.',
            reportUrl: signedUrl,
            report: {
                name: reportName,
                generatedAt: new Date().toISOString(),
                status: 'COMPLETED'
            }
        });
    } catch (err: unknown) {
        console.error('PDF Generation Pipeline error:', err);
        const errorMessage = err instanceof Error ? err.message : 'Internal Server Error';
        return NextResponse.json({ error: errorMessage }, { status: 500 });
    }
}
