/* eslint-disable */
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '..', '.env.local');
const envContent = fs.readFileSync(envPath, 'utf8');
const envVars = {};
envContent.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
        const parts = trimmed.split('=');
        if (parts.length >= 2) {
            const key = parts[0].trim();
            const val = parts.slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
            envVars[key] = val;
        }
    }
});

const supabaseUrl = envVars.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = envVars.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
    console.error("Missing supabase credentials in env");
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function run() {
    const { data: logs, error } = await supabase
        .from('identification_logs')
        .select('*')
        .order('created_at', { ascending: false });
    
    if (error) {
        console.error("Error:", error);
    } else {
        console.log("Recent logs in DB:");
        logs.forEach(l => {
            console.log(`- ID: ${l.id}, Bird: ${l.common_name}, Lat: ${l.latitude}, Lng: ${l.longitude}, Status: ${l.status}, CreatedAt: ${l.created_at}`);
        });
    }
}

run();
