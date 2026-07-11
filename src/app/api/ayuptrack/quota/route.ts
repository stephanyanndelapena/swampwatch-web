import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET(request: NextRequest) {
    const usageFilePath = path.join(process.cwd(), 'scratch', 'gemini_usage.json');
    let used = 0;
    const limit = 1500;
    const todayStr = new Date().toISOString().split('T')[0];

    try {
        if (fs.existsSync(usageFilePath)) {
            const data = JSON.parse(fs.readFileSync(usageFilePath, 'utf8'));
            if (data.date === todayStr) {
                used = data.count || 0;
            }
        }
    } catch (e) {
        console.error('Error reading usage log:', e);
    }

    return NextResponse.json({
        success: true,
        used,
        limit,
        remaining: Math.max(0, limit - used)
    });
}
