import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { currentMetrics, fallbackLandCoverClasses } from '@/lib/data/environmental';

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

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    
    if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 });
    }

    // 1. Query the profiles table to verify user's role is admin
    const { data: profile, error: profileError } = await userClient
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single() as { data: { role: string } | null, error: unknown };

    if (profileError || !profile || profile.role !== 'admin') {
        return NextResponse.json({ error: 'Forbidden: Admin role required' }, { status: 403 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        const reportName = body.reportName || 'Candaba Swamp — Environmental Analytics';

        // Use live metrics passed from the frontend (real GEE readings)
        // Fallback to static dataset values if not provided
        const live = body.liveMetrics;
        const ndwiVal   = live?.ndwi      ?? currentMetrics.ndwi.value;
        const ndviVal   = live?.ndvi      ?? currentMetrics.ndvi.value;
        const lstVal    = live?.lst       ?? currentMetrics.lst.value;
        const ndwiChg   = live?.ndwi_change ?? currentMetrics.ndwi.change;
        const ndviChg   = live?.ndvi_change ?? currentMetrics.ndvi.change;
        const lstChg    = live?.lst_change  ?? currentMetrics.lst.change;
        const imageDate = live?.image_date  ?? 'N/A';
        const cloud     = live?.cloud_cover ?? 0;

        if (!apiKey) {
            return NextResponse.json({ error: 'Gemini API Key missing on server' }, { status: 500 });
        }

        // 2. Download the master template from private storage bucket 'report-templates'
        let templatePart: { inlineData: { data: string; mimeType: string } } | null = null;
        try {
            const { data: templateBlob, error: downloadError } = await userClient
                .storage
                .from('report-templates')
                .download('environmental_analytics_master.pdf');

            if (!downloadError && templateBlob) {
                const arrayBuffer = await templateBlob.arrayBuffer();
                templatePart = {
                    inlineData: {
                        data: Buffer.from(arrayBuffer).toString('base64'),
                        mimeType: 'application/pdf'
                    }
                };
            } else {
                console.warn('Template not found in storage bucket. Proceeding with prompt-only analysis.');
            }
        } catch (downloadErr) {
            console.error('Failed to acquire master template context:', downloadErr);
        }

        // 3. Setup Gemini prompt with LIVE metrics from GEE
        const systemInstruction = `You are acting as the primary environmental data scientist agent for the SwampWatch Admin Platform. Review the attached document 'environmental_analytics_master.pdf' (if present) to master its visual layout sections, text density constraints, and authoritative reporting voice.

Using the LIVE Sentinel-2/GEE readings for Candaba Swamp as of ${imageDate}:
- NDWI (Water Index): ${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}%)
- NDVI (Vegetation Index): ${ndviVal.toFixed(3)} (${ndviChg >= 0 ? '+' : ''}${ndviChg.toFixed(1)}%)
- LST (Surface Temperature): ${lstVal.toFixed(1)}°C (${lstChg >= 0 ? '+' : ''}${lstChg.toFixed(1)}%)
- Cloud Cover: ${cloud.toFixed(0)}%
- Land Cover (approximate): ${fallbackLandCoverClasses.map(c => `${c.name}: ${c.value}%`).join(', ')}

Generate the short summary card footers, a comprehensive land cover analysis paragraph, and four professional operational recommendations for Page 3 (Water Index, Vegetation Health, Surface Temperature, and Wetland Encroachment).

Return your insights formatted exclusively inside a structured JSON payload.
Output format:
{
  "ndwiFooter": "string",
  "ndviFooter": "string",
  "lstFooter": "string",
  "landCoverAnalysis": "string",
  "recommendations": {
    "waterIndex": "string",
    "vegetationHealth": "string",
    "surfaceTemperature": "string",
    "wetlandEncroachment": "string"
  }
}`;

        const model = genAI.getGenerativeModel({
            model: 'gemini-2.5-flash',
            generationConfig: {
                responseMimeType: 'application/json'
            }
        });

        const contents: (string | { inlineData: { data: string; mimeType: string } })[] = [];
        if (templatePart) {
            contents.push(templatePart);
        }
        contents.push(systemInstruction);

        const result = await model.generateContent(contents);
        const responseText = result.response.text();
        const analysisData = JSON.parse(responseText);

        // 4. Compile PDF using jsPDF
        const { jsPDF } = await import('jspdf');
        const doc = new jsPDF({
            orientation: 'portrait',
            unit: 'mm',
            format: 'a4'
        });

        // --- Page 1: Cover and Indices ---
        // Header Banner
        doc.setFillColor(123, 0, 0); // #7B0000
        doc.rect(0, 0, 210, 35, 'F');
        
        doc.setTextColor(255, 255, 255);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(22);
        doc.text('SwampWatch', 15, 18);
        
        doc.setFontSize(10);
        doc.setFont('Helvetica', 'normal');
        doc.text('ENVIRONMENTAL ANALYTICS REPORT', 15, 26);
        
        // Location Badge
        doc.setFillColor(212, 168, 67); // #D4A843 (Accent)
        doc.rect(15, 45, 180, 10, 'F');
        doc.setTextColor(23, 23, 23);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(9);
        doc.text('LOCATION: Candaba Swamp, PH | 15°04\'26.7"N 120°52\'49.0"E', 20, 51);

        // Date Info
        doc.setTextColor(107, 114, 128); // Gray 500
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(`Generated: ${new Date().toLocaleString()}`, 15, 65);

        // Metrics Section
        doc.setTextColor(23, 23, 23);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(14);
        doc.text('1. Key Ecological Indices', 15, 80);

        const metrics = [
            { label: 'Water Index (NDWI)', value: `${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}%)`, footer: analysisData.ndwiFooter || 'Real-time water index reading from Sentinel-2/GEE.' },
            { label: 'Vegetation (NDVI)', value: `${ndviVal.toFixed(3)} (${ndviChg >= 0 ? '+' : ''}${ndviChg.toFixed(1)}%)`, footer: analysisData.ndviFooter || 'Vegetation density reading from Sentinel-2/GEE.' },
            { label: 'Surface Temp (LST)', value: `${lstVal.toFixed(1)} C (${lstChg >= 0 ? '+' : ''}${lstChg.toFixed(1)}%)`, footer: analysisData.lstFooter || 'Land surface temperature from Sentinel-2/GEE.' }
        ];

        let startY = 90;
        metrics.forEach((m) => {
            doc.setFillColor(249, 250, 251); // Gray 50
            doc.rect(15, startY, 180, 22, 'F');
            doc.rect(15, startY, 180, 22, 'S');

            doc.setTextColor(23, 23, 23);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(10);
            doc.text(m.label, 20, startY + 6);
            doc.setFontSize(12);
            doc.setTextColor(123, 0, 0);
            doc.text(m.value, 20, startY + 12);
            
            doc.setFontSize(8.5);
            doc.setFont('Helvetica', 'italic');
            doc.setTextColor(107, 114, 128);
            const wrappedFooter = doc.splitTextToSize(m.footer, 170);
            doc.text(wrappedFooter, 20, startY + 18);

            startY += 28;
        });

        // --- Page 2: Land Cover Analysis ---
        doc.addPage();
        doc.setFillColor(123, 0, 0); // Header strip
        doc.rect(0, 0, 210, 15, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('SwampWatch - Environmental Analytics Report', 15, 10);

        doc.setTextColor(23, 23, 23);
        doc.setFontSize(14);
        doc.text('2. Land Cover Analysis', 15, 30);

        // Donut Chart Equivalent representation
        doc.setFillColor(249, 250, 251);
        doc.rect(15, 38, 180, 45, 'F');
        
        doc.setFontSize(10);
        doc.text('Wetland Inundation Class Proportions:', 20, 45);
        
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(10);
        let landY = 54;
        fallbackLandCoverClasses.forEach((c: { name: string; value: number }) => {
            doc.text(`- ${c.name}: ${c.value}%`, 25, landY);
            landY += 8;
        });

        // Analysis Paragraph
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('Ecosystem Land Cover Evaluation:', 15, 100);
        
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(75, 85, 99); // Gray 600
        const wrappedAnalysis = doc.splitTextToSize(analysisData.landCoverAnalysis || 'Ecosystem analysis details loaded.', 180);
        doc.text(wrappedAnalysis, 15, 108);

        // --- Page 3: Operational Recommendations ---
        doc.addPage();
        doc.setFillColor(123, 0, 0); // Header strip
        doc.rect(0, 0, 210, 15, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('SwampWatch - Environmental Analytics Report', 15, 10);

        doc.setTextColor(23, 23, 23);
        doc.setFontSize(14);
        doc.text('3. Operational Recommendations', 15, 30);

        const recs = [
            { title: 'Water Index Management', text: analysisData.recommendations?.waterIndex || 'Develop seasonal water storage and drainage plans.' },
            { title: 'Vegetation Health Monitoring', text: analysisData.recommendations?.vegetationHealth || 'Implement agricultural conservation buffers to protect native flora.' },
            { title: 'Surface Temperature Mitigation', text: analysisData.recommendations?.surfaceTemperature || 'Promote reforestation and canopy expansion to counter rising LST.' },
            { title: 'Wetland Encroachment Controls', text: analysisData.recommendations?.wetlandEncroachment || 'Strengthen legal zoning and monitor urban sprawl along swamp borders.' }
        ];

        let recY = 40;
        recs.forEach((r) => {
            doc.setFillColor(249, 250, 251);
            doc.rect(15, recY, 180, 26, 'F');
            doc.rect(15, recY, 180, 26, 'S');

            doc.setTextColor(123, 0, 0);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(10);
            doc.text(r.title, 20, recY + 6);
            
            doc.setTextColor(75, 85, 99);
            doc.setFont('Helvetica', 'normal');
            doc.setFontSize(9);
            const wrappedRecText = doc.splitTextToSize(r.text, 170);
            doc.text(wrappedRecText, 20, recY + 12);

            recY += 32;
        });

        // Output PDF to ArrayBuffer
        const pdfArrayBuffer = doc.output('arraybuffer');

        // 5. Upload report to 'user-reports' bucket under private generated path
        const timestamp = Date.now();
        const reportPath = `generated/candaba_report_${timestamp}.pdf`;
        const { error: uploadError } = await userClient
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

        // Generate a 5-minute temporary signed URL
        const { data: signedData, error: signedError } = await userClient
            .storage
            .from('user-reports')
            .createSignedUrl(reportPath, 300);

        if (signedError || !signedData?.signedUrl) {
            console.error('Signed URL generation error:', signedError);
            return NextResponse.json({ error: `Signed URL Error: ${signedError?.message || 'Failed to create signed URL'}` }, { status: 500 });
        }

        const signedUrl = signedData.signedUrl;

        // 6. Log the action and private path in the history table
        const { error: insertError } = await userClient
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
