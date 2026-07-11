/* eslint-disable */
/**
 * backfill_audio_v3.js
 * Run after adding XENO_CANTO_API_KEY to .env.local:
 *   node scratch/backfill_audio_v3.js
 *
 * Fetches all identification_logs rows where audio_url IS NULL,
 * resolves audio from Xeno-Canto v3, and updates Supabase.
 */

const fs = require('fs');
const path = require('path');

// Manually parse .env.local (no dotenv dependency needed)
const envPath = path.join(__dirname, '..', '.env.local');
const envLines = fs.readFileSync(envPath, 'utf8').split('\n');
for (const line of envLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[key]) process.env[key] = val;
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const XC_API_KEY = process.env.XENO_CANTO_API_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error('❌ Missing SUPABASE env vars in .env.local');
    process.exit(1);
}

if (!XC_API_KEY) {
    console.error('❌ Missing XENO_CANTO_API_KEY in .env.local');
    console.error('   Go to https://xeno-canto.org/account to get your free API key.');
    process.exit(1);
}

async function supabaseFetch(path, options = {}) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
        ...options,
        headers: {
            'apikey': SERVICE_ROLE_KEY,
            'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation',
            ...(options.headers || {})
        }
    });
    return res;
}

async function resolveAudio(scientificName) {
    // v3 requires tag-based queries. Use sp:"Genus species" for exact species match.
    const query = `sp:"${scientificName}"`;
    const url = `https://xeno-canto.org/api/3/recordings?query=${encodeURIComponent(query)}&key=${XC_API_KEY}&per_page=50`;
    const res = await fetch(url);
    if (!res.ok) {
        const txt = await res.text();
        throw new Error(`XC v3 ${res.status}: ${txt.slice(0, 100)}`);
    }
    const data = await res.json();
    if (!data.recordings || data.recordings.length === 0) return null;

    let audioUrl = data.recordings[0].file;
    // Since April 2026, XC v3 includes full https:// URLs but may still return // prefix in older records
    if (audioUrl && audioUrl.startsWith('//')) audioUrl = 'https:' + audioUrl;
    else if (audioUrl && audioUrl.startsWith('http://')) audioUrl = audioUrl.replace('http://', 'https://');
    return audioUrl || null;
}

async function main() {
    console.log('🔍 Fetching rows with NULL audio_url...');
    const res = await supabaseFetch('/identification_logs?audio_url=is.null&select=id,scientific_name');
    if (!res.ok) {
        console.error('❌ Failed to fetch rows:', await res.text());
        process.exit(1);
    }
    const rows = await res.json();
    console.log(`📋 Found ${rows.length} rows to backfill.\n`);

    let success = 0, failed = 0;

    for (const row of rows) {
        process.stdout.write(`  [${row.id.slice(0,8)}] ${row.scientific_name} → `);
        try {
            const audioUrl = await resolveAudio(row.scientific_name);
            if (!audioUrl) {
                console.log('⚠️  No recordings found');
                failed++;
                continue;
            }

            const updateRes = await supabaseFetch(`/identification_logs?id=eq.${row.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ audio_url: audioUrl, vocal_url: audioUrl })
            });

            if (!updateRes.ok) {
                console.log(`❌ Update failed: ${await updateRes.text()}`);
                failed++;
            } else {
                console.log(`✅ ${audioUrl.slice(0, 60)}...`);
                success++;
            }

            // Small delay to avoid hammering the XC API
            await new Promise(r => setTimeout(r, 300));
        } catch (err) {
            console.log(`❌ Error: ${err.message}`);
            failed++;
        }
    }

    console.log(`\n🏁 Done. ${success} updated, ${failed} failed.`);
}

main();
