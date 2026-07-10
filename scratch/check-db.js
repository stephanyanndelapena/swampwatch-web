/* eslint-disable */
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

// Manually parse .env.local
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
    // 1. List auth users
    const { data: { users }, error: usersError } = await supabase.auth.admin.listUsers();
    if (usersError) {
        console.error("Error listing users:", usersError.message);
    } else {
        console.log("Users in Auth database:");
        users.forEach(u => {
            console.log(`- ID: ${u.id}, Email: ${u.email}, Metadata:`, u.user_metadata);
        });
    }

    // 2. List identification logs
    const { data: logs, error: logsError } = await supabase
        .from('identification_logs')
        .select('id, user_id, user_name, common_name, created_at');
    
    if (logsError) {
        console.error("Error listing logs:", logsError.message);
    } else {
        console.log("\nIdentification logs in database:");
        logs.forEach(l => {
            console.log(`- ID: ${l.id}, UserID: ${l.user_id}, UserName: ${l.user_name}, Bird: ${l.common_name}`);
        });
    }
}

run();
