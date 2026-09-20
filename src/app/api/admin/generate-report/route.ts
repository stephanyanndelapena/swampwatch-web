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
        const interval: 'weekly' | 'monthly' | 'yearly' = ['weekly', 'monthly', 'yearly'].includes(body.interval) ? body.interval : 'monthly';
        const reportName = body.reportName || `Candaba Swamp — ${interval.charAt(0).toUpperCase() + interval.slice(1)} Environmental Report`;
        const timeseries = Array.isArray(body.timeseries) ? body.timeseries : [];
        const landCover = Array.isArray(body.landCover) && body.landCover.length > 0 ? body.landCover : fallbackLandCoverClasses;

        // Use live metrics passed from the frontend (real GEE readings)
        // Fallback to static dataset values if not provided
        const live = body.liveMetrics;
        const ndwiVal   = Number(live?.ndwi      ?? currentMetrics.ndwi.value) || 0;
        const ndviVal   = Number(live?.ndvi      ?? currentMetrics.ndvi.value) || 0;
        const lstVal    = Number(live?.lst       ?? currentMetrics.lst.value) || 0;
        const ndwiChg   = Number(live?.ndwi_change ?? currentMetrics.ndwi.change) || 0;
        const ndviChg   = Number(live?.ndvi_change ?? currentMetrics.ndvi.change) || 0;
        const lstChg    = Number(live?.lst_change  ?? currentMetrics.lst.change) || 0;
        const imageDate = live?.image_date  ?? new Date().toISOString().split('T')[0];
        const cloud     = Number(live?.cloud_cover ?? 0) || 0;

        if (!apiKey) {
            return NextResponse.json({ error: 'Gemini API Key missing on server' }, { status: 500 });
        }

        // --- Interval-Specific Metrics Computation ---
        interface TimeseriesEntry {
            month?: string;
            ndwi?: number | null;
            ndvi?: number | null;
            lstMean?: number | null;
            lst?: number | null;
            hasData?: boolean;
        }

        const validTs: TimeseriesEntry[] = timeseries.filter((m: TimeseriesEntry) => m.hasData && m.ndwi != null);
        let annualNdwiMean = ndwiVal;
        let minNdwi = ndwiVal;
        let maxNdwi = ndwiVal;
        let annualNdviMean = ndviVal;
        let minNdvi = ndviVal;
        let maxNdvi = ndviVal;
        let annualLstMean = lstVal;
        let minLst = lstVal;
        let maxLst = lstVal;
        let timeframeSpan = '12-Month Historical Archive';

        if (validTs.length >= 2) {
            const ndwiVals = validTs.map(m => Number(m.ndwi)).filter(v => !isNaN(v));
            const ndviVals = validTs.map(m => Number(m.ndvi)).filter(v => !isNaN(v));
            const lstVals = validTs.map(m => Number(m.lstMean ?? m.lst)).filter(v => !isNaN(v));

            annualNdwiMean = ndwiVals.reduce((a, b) => a + b, 0) / ndwiVals.length;
            minNdwi = Math.min(...ndwiVals);
            maxNdwi = Math.max(...ndwiVals);

            annualNdviMean = ndviVals.reduce((a, b) => a + b, 0) / ndviVals.length;
            minNdvi = Math.min(...ndviVals);
            maxNdvi = Math.max(...ndviVals);

            if (lstVals.length > 0) {
                annualLstMean = lstVals.reduce((a, b) => a + b, 0) / lstVals.length;
                minLst = Math.min(...lstVals);
                maxLst = Math.max(...lstVals);
            }
            timeframeSpan = `${validTs[0].month} – ${validTs[validTs.length - 1].month} (${validTs.length}-Month Historical Archive)`;
        } else {
            // Seasonal model baseline estimates if timeseries is not yet populated
            annualNdwiMean = Number((ndwiVal * 0.8).toFixed(3));
            minNdwi = Number((Math.min(ndwiVal, -0.48)).toFixed(3));
            maxNdwi = Number((Math.max(ndwiVal + 0.35, 0.25)).toFixed(3));
            annualNdviMean = Number(((ndviVal + 0.45) / 2).toFixed(3));
            minNdvi = Number((Math.min(ndviVal - 0.15, 0.32)).toFixed(3));
            maxNdvi = Number((Math.max(ndviVal + 0.12, 0.65)).toFixed(3));
            annualLstMean = Number(((lstVal + 26.5) / 2).toFixed(1));
            minLst = Number((Math.min(lstVal - 3.5, 18.0)).toFixed(1));
            maxLst = Number((Math.max(lstVal + 7.5, 33.5)).toFixed(1));
        }

        // Determine Section 1 data, subtitles, and sources based on interval
        let section1Title = '';
        let timeframeText = '';
        let sourceText = '';
        interface IndexDisplayItem {
            label: string;
            val: string;
            desc: string;
        }
        let indicesData: IndexDisplayItem[] = [];

        const dateObj = new Date(imageDate);
        const monthYearStr = !isNaN(dateObj.getTime())
            ? dateObj.toLocaleString('default', { month: 'short', year: 'numeric' })
            : 'Current Month';

        if (interval === 'weekly') {
            section1Title = '1. Key Ecological Indices Status (Current 7-Day Window)';
            timeframeText = `Reporting Timeframe: 7-Day Observation Window (Week ending ${imageDate})`;
            sourceText = `Satellite Source: Copernicus Sentinel-2 (Pass: ${imageDate}, Cloud Cover: ${cloud.toFixed(0)}%)`;
            indicesData = [
                {
                    label: 'Water Index (NDWI)',
                    val: `${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}% vs prev week)`,
                    desc: 'Recent 7-day surface water presence. Tracks rapid inundation shifts, active drainage, and drying of wetland pools.'
                },
                {
                    label: 'Vegetation Index (NDVI)',
                    val: `${ndviVal.toFixed(3)} (${ndviChg >= 0 ? '+' : ''}${ndviChg.toFixed(1)}% vs prev week)`,
                    desc: 'Current weekly canopy vigor. Detects immediate crop stress, rapid weed expansion, or water hyacinth blooms.'
                },
                {
                    label: 'Surface Temperature (LST)',
                    val: `${lstVal.toFixed(1)}°C (${lstChg >= 0 ? '+' : ''}${lstChg.toFixed(1)}% vs prev week)`,
                    desc: 'Weekly thermal reading proxy. Higher temperatures indicate immediate soil exposure and localized heat stress.'
                }
            ];
        } else if (interval === 'yearly') {
            section1Title = '1. Key Ecological Indices Status (12-Month Annual Overview)';
            timeframeText = `Reporting Timeframe: 12-Month Annual Assessment (${timeframeSpan})`;
            sourceText = `Satellite Source: Copernicus Sentinel-2 Multi-Temporal Annual Archive (GEE Pipeline)`;
            indicesData = [
                {
                    label: 'Water Index (NDWI)',
                    val: `Annual Mean: ${annualNdwiMean.toFixed(3)} (Range: ${minNdwi.toFixed(3)} to ${maxNdwi.toFixed(3)})`,
                    desc: '12-month hydrological cycle. Captures full monsoon inundation peak versus dry season wetland contraction.'
                },
                {
                    label: 'Vegetation Index (NDVI)',
                    val: `Annual Mean: ${annualNdviMean.toFixed(3)} (Range: ${minNdvi.toFixed(3)} to ${maxNdvi.toFixed(3)})`,
                    desc: '12-month vegetation trajectory. Evaluates full annual crop harvesting cycles and wetland vegetative resilience.'
                },
                {
                    label: 'Surface Temperature (LST)',
                    val: `Annual Mean: ${annualLstMean.toFixed(1)}°C (Seasonal Range: ${minLst.toFixed(1)}°C to ${maxLst.toFixed(1)}°C)`,
                    desc: 'Annual thermal regime. Measures long-term microclimate stability, dry-season heat exposure, and wetland cooling capacity.'
                }
            ];
        } else {
            // monthly
            section1Title = '1. Key Ecological Indices Status (30-Day Monthly Assessment)';
            timeframeText = `Reporting Timeframe: 30-Day Monthly Assessment (${monthYearStr})`;
            sourceText = `Satellite Source: Copernicus Sentinel-2 Monthly Composite (${imageDate}, Cloud Cover: ${cloud.toFixed(0)}%)`;
            indicesData = [
                {
                    label: 'Water Index (NDWI)',
                    val: `${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}% MoM)`,
                    desc: 'Monthly median surface water retention. Reflects seasonal flood/dry basin progression across the Candaba catchment.'
                },
                {
                    label: 'Vegetation Index (NDVI)',
                    val: `${ndviVal.toFixed(3)} (${ndviChg >= 0 ? '+' : ''}${ndviChg.toFixed(1)}% MoM)`,
                    desc: 'Monthly agricultural and wetland vegetation index. Monitors crop vegetative cycles and wetland flora health.'
                },
                {
                    label: 'Surface Temperature (LST)',
                    val: `${lstVal.toFixed(1)}°C (${lstChg >= 0 ? '+' : ''}${lstChg.toFixed(1)}% MoM)`,
                    desc: 'Monthly average thermal baseline. Correlates with regional ambient weather patterns and soil moisture levels.'
                }
            ];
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

        // 2. Setup Gemini prompt with interval-tailored metrics
        let intervalPromptContext = '';
        if (interval === 'weekly') {
            intervalPromptContext = `REPORTING INTERVAL: WEEKLY OPERATIONAL DIGEST (7-Day Observation Window)
Key parameters for this week:
- NDWI (Water Index): ${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}% vs prev week)
- NDVI (Vegetation Index): ${ndviVal.toFixed(3)} (${ndviChg >= 0 ? '+' : ''}${ndviChg.toFixed(1)}% vs prev week)
- LST (Surface Temp): ${lstVal.toFixed(1)}°C (${lstChg >= 0 ? '+' : ''}${lstChg.toFixed(1)}% vs prev week)
- Land Cover: ${landCover.map((c: { name: string; value: number }) => `${c.name}: ${c.value}%`).join(', ')}

WEEKLY EMPHASIS:
1. Executive health summary: Focus on immediate 7-day hydrological shifts, rapid changes in shallow pools or flooded areas, short-term weed/hyacinth spread, and weekly weather impacts.
2. 4 LGU action points: Concrete weekly operational tasks for Candaba MDRRMO (e.g. weekly patrol sweeps, shallow pool fire/drought checks, culvert inspections) and Candaba Tourism Office (e.g. weekly birdwatching trail advisories, visitor boat restrictions in drying sectors).
3. 4 operational recommendations: Weekly operational maintenance cadences for Water Index, Vegetation, Surface Temp, and Wetland Encroachment.`;
        } else if (interval === 'yearly') {
            intervalPromptContext = `REPORTING INTERVAL: 12-MONTH STRATEGIC ANNUAL AUDIT (${timeframeSpan})
Key annual parameters:
- NDWI (Water Index): Annual Mean ${annualNdwiMean.toFixed(3)} (Seasonal Range: ${minNdwi.toFixed(3)} to ${maxNdwi.toFixed(3)})
- NDVI (Vegetation Index): Annual Mean ${annualNdviMean.toFixed(3)} (Seasonal Range: ${minNdvi.toFixed(3)} to ${maxNdvi.toFixed(3)})
- LST (Surface Temp): Annual Mean ${annualLstMean.toFixed(1)}°C (Seasonal Range: ${minLst.toFixed(1)}°C to ${maxLst.toFixed(1)}°C)
- Land Cover: ${landCover.map((c: { name: string; value: number }) => `${c.name}: ${c.value}%`).join(', ')}

ANNUAL EMPHASIS:
1. Executive health summary: Focus on macro 12-month ecological stability, annual monsoon flood basin retention vs dry season shrinkage, long-term climate resilience, and year-round migratory bird habitat capacity.
2. 4 LGU action points: Strategic multi-month and annual policy actions for Candaba MDRRMO (e.g. annual Comprehensive Land Use Plan [CLUP] wetland zoning, municipal capital flood control budget, channel dredging contracts) and Candaba Tourism Office (e.g. Annual Ecotourism Master Plan, permanent bird sanctuary protection, annual wetland stewardship summits).
3. 4 operational recommendations: High-level annual policy and infrastructure programs for Water Index, Vegetation, Surface Temp, and Wetland Encroachment.`;
        } else {
            intervalPromptContext = `REPORTING INTERVAL: MONTHLY COMPREHENSIVE ASSESSMENT (30-Day Cycle: ${monthYearStr})
Key monthly parameters:
- NDWI (Water Index): ${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}% MoM)
- NDVI (Vegetation Index): ${ndviVal.toFixed(3)} (${ndviChg >= 0 ? '+' : ''}${ndviChg.toFixed(1)}% MoM)
- LST (Surface Temp): ${lstVal.toFixed(1)}°C (${lstChg >= 0 ? '+' : ''}${lstChg.toFixed(1)}% MoM)
- Land Cover: ${landCover.map((c: { name: string; value: number }) => `${c.name}: ${c.value}%`).join(', ')}

MONTHLY EMPHASIS:
1. Executive health summary: Focus on month-over-month seasonal progression (wet/dry transition, agricultural planting/harvesting cycles, migratory flock arrivals).
2. 4 LGU action points: Monthly operational milestones for Candaba MDRRMO (e.g. monthly drainage council review, sluice gate inspections, monthly dike monitoring) and Candaba Tourism Office (e.g. monthly bird census with DENR, sustainable farming seminars with local agrarian councils).
3. 4 operational recommendations: Month-by-month management routines for Water Index, Vegetation, Surface Temp, and Wetland Encroachment.`;
        }

        const systemInstruction = `You are acting as the primary environmental data scientist agent for the SwampWatch Admin Platform.

${intervalPromptContext}

Return your insights formatted exclusively inside a structured JSON payload:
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

        let analysisData: {
            healthSummary?: string;
            lguActions?: string[];
            recommendations?: {
                waterIndex?: string;
                vegetationHealth?: string;
                surfaceTemperature?: string;
                wetlandEncroachment?: string;
            };
        } | null = null;

        const candidateModels = ['gemini-2.5-flash', 'gemini-flash-latest'];
        for (const modelName of candidateModels) {
            try {
                const model = genAI.getGenerativeModel({
                    model: modelName,
                    generationConfig: {
                        responseMimeType: 'application/json'
                    }
                });
                const contents = [systemInstruction];
                const result = await model.generateContent(contents);
                const responseText = result.response.text();

                let cleanedText = responseText.trim();
                if (cleanedText.startsWith('```')) {
                    cleanedText = cleanedText.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
                }
                const parsed = JSON.parse(cleanedText);
                if (parsed && parsed.healthSummary && Array.isArray(parsed.lguActions) && parsed.recommendations) {
                    analysisData = parsed;
                    break;
                }
            } catch (geminiError: unknown) {
                console.warn(`Gemini model ${modelName} failed for PDF generation:`, geminiError instanceof Error ? geminiError.message : geminiError);
            }
        }

        // Dedicated interval-specific fallback if AI is unavailable or rate-limited
        if (!analysisData) {
            console.warn(`Using dedicated interval-specific fallback compilation for ${interval}`);
            if (interval === 'weekly') {
                const ndwiStatus = ndwiVal > 0.1 ? 'elevated weekly surface water accumulation' : 'rapid weekly drying of shallow wetland pools';
                const ndviStatus = ndviVal > 0.4 ? 'steady crop canopy vigor and active chlorophyll' : 'weekly signs of crop moisture stress';
                const lstStatus = lstVal > 30 ? 'elevated weekly heat spikes on exposed mudflats' : 'mild weekly ambient temperatures';
                analysisData = {
                    healthSummary: `Weekly satellite observations for Candaba Swamp show ${ndwiStatus} with NDWI at ${ndwiVal.toFixed(3)} (${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}% vs prev week). Vegetation displays ${ndviStatus} (NDVI: ${ndviVal.toFixed(3)}), while surface temperatures registered ${lstVal.toFixed(1)}°C, reflecting ${lstStatus}. Immediate operational attention is needed to mitigate short-term drying risks and maintain priority wildlife water pockets.`,
                    lguActions: [
                        `Candaba MDRRMO: Dispatch weekly monitoring teams to inspect drying wetland boundaries and shallow water pools for fire hazards and waterbird distress.`,
                        `Candaba Tourism Office: Issue weekly ecotourism trail advisories and regulate birdwatching boat corridors away from fragile shallow feeding mudflats.`,
                        `Candaba MDRRMO: Mobilize barangay tanods for weekly anti-encroachment sweeps along peripheral agricultural dykes and dry swamp beds.`,
                        `Candaba Tourism Office: Coordinate weekly community advisories on proper waste disposal and eco-friendly practices for visitors and local fishing groups.`
                    ],
                    recommendations: {
                        waterIndex: `Execute weekly depth gauge verifications across core wetland culverts and coordinate gate adjustments with NIA irrigation schedules.`,
                        vegetationHealth: `Deploy weekly municipal drone scouts to spot nascent water hyacinth mats and organize community clearing before waterways clog.`,
                        surfaceTemperature: `Monitor weekly surface heat spikes on exposed mudflats and advise local agricultural barangays on heat-mitigating mulching.`,
                        wetlandEncroachment: `Conduct weekly boundary verification at high-risk wetland edges to prevent unauthorized seasonal fence extensions.`
                    }
                };
            } else if (interval === 'yearly') {
                analysisData = {
                    healthSummary: `The 12-month annual environmental assessment demonstrates the macro-ecological dynamics of Candaba Swamp across complete wet and dry seasonal cycles. Annual NDWI averaged ${annualNdwiMean.toFixed(3)} (ranging from ${minNdwi.toFixed(3)} to ${maxNdwi.toFixed(3)}), highlighting strong natural flood retention during monsoon months balanced against notable dry-season shrinkage. Annual vegetation index averaged ${annualNdviMean.toFixed(3)}, reflecting consistent agricultural productivity, while surface temperatures averaged ${annualLstMean.toFixed(1)}°C across the annual cycle. Long-term LGU zoning enforcement and permanent buffer conservation remain critical for preserving biodiversity.`,
                    lguActions: [
                        `Candaba MDRRMO & Tourism Office: Integrate annual satellite hydrological trends into Candaba's Comprehensive Land Use Plan (CLUP) and 5-Year Disaster Management Roadmap.`,
                        `Candaba Tourism Office: Formulate the Annual Candaba Swamp Ecotourism & Bird Sanctuary Master Plan, establishing permanent protected wildlife zones.`,
                        `Candaba MDRRMO: Allocate municipal capital development funds for annual dredging of key arterial water channels and retention basin reinforcement.`,
                        `Candaba Tourism Office: Launch an annual municipal wetland stewardship summit with local farmers, fisherfolk, and civil society on conservation covenants.`
                    ],
                    recommendations: {
                        waterIndex: `Formulate an annual hydrological master budget ensuring minimum ecological retention volumes even during peak El Niño dry cycles.`,
                        vegetationHealth: `Establish a multi-year endemic reforestation initiative along riverbanks to maintain robust watershed canopy coverage.`,
                        surfaceTemperature: `Incorporate urban heat island and wetland cooling metrics into the municipal climate change adaptation action plan.`,
                        wetlandEncroachment: `Establish permanent, surveyed concrete boundary markers and satellite GIS monitoring for the entire Candaba protected swamp core.`
                    }
                };
            } else {
                // Monthly
                const ndwiStatus = ndwiVal > 0.1 ? 'healthy surface water accumulation' : 'declining water coverage and drier soil conditions';
                const ndviStatus = ndviVal > 0.4 ? 'healthy crop vegetation and high chlorophyll activity' : 'stressed vegetation cover and low agricultural productivity';
                const lstStatus = lstVal > 30 ? 'elevated surface temperatures indicating potential heat stress' : 'normal thermal baseline and moderate ambient conditions';
                analysisData = {
                    healthSummary: `The 30-day monthly composite for Candaba Swamp reflects characteristic mid-term seasonal ecological progression, with ${ndwiStatus} (NDWI: ${ndwiVal.toFixed(3)}, ${ndwiChg >= 0 ? '+' : ''}${ndwiChg.toFixed(1)}% MoM). Vegetation displays ${ndviStatus} (NDVI: ${ndviVal.toFixed(3)}), while thermal conditions averaged ${lstVal.toFixed(1)}°C, indicating ${lstStatus}. Inter-agency coordination between MDRRMO and Tourism is essential for seasonal irrigation balance and ecotourism regulation.`,
                    lguActions: [
                        `Candaba MDRRMO: Convene the monthly Candaba Disaster Risk Reduction & Drainage council to review water retention targets and flood basin capacities.`,
                        `Candaba Tourism Office: Update monthly migratory bird census records in partnership with DENR and publish updated visitor carrying-capacity guidelines.`,
                        `Candaba MDRRMO: Execute scheduled monthly inspections of flood control sluice gates, retaining dikes, and drainage canals feeding the swamp.`,
                        `Candaba Tourism Office: Conduct monthly sustainable wetland farming workshops with local barangay agrarian councils to curb chemical runoff.`
                    ],
                    recommendations: {
                        waterIndex: `Coordinate monthly agricultural water distribution quotas with regional irrigation authorities to maintain minimum ecological pool depths.`,
                        vegetationHealth: `Track month-over-month NDVI trends to schedule rotational invasive species clearing and expand native wetland grass replenishment.`,
                        surfaceTemperature: `Evaluate monthly thermal baseline shifts and prioritize riparian shade tree replanting along critical marsh periphery corridors.`,
                        wetlandEncroachment: `Enforce monthly zoning compliance audits within the designated 50-meter buffer zone in cooperation with municipal engineering.`
                    }
                };
            }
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
        doc.text(`Generated: ${new Date().toLocaleString()}`, 15, 74);
        doc.text(timeframeText, 15, 79);
        doc.text(sourceText, 15, 84);

        // Section 1: Ecological Indices
        doc.setTextColor(123, 0, 0); // Maroon
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(section1Title, 15, 94);

        let indexY = 101;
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
        doc.text('2. Executive Swamp Health Assessment', 15, indexY + 4);

        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(55, 65, 81); // Gray 700
        const wrappedSummary = doc.splitTextToSize(analysisData.healthSummary || 'Summary details unavailable.', 180);
        doc.text(wrappedSummary, 15, indexY + 10);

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
