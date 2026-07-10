/* eslint-disable */
const { GoogleGenerativeAI } = require('@google/generative-ai');
const fs = require('fs');

const envFile = fs.readFileSync('.env.local', 'utf-8');
const env = {};
envFile.split('\n').forEach(line => {
    const parts = line.split('=');
    if (parts.length >= 2) {
        env[parts[0].trim()] = parts.slice(1).join('=').trim();
    }
});

const apiKey = env['GEMINI_API_KEY'] || '';
const genAI = new GoogleGenerativeAI(apiKey);

async function run() {
    const prompt = `You are an environmental monitoring assistant for SwampWatch, analyzing the Candaba Swamp ecosystem.
    Generate exactly 3 complete, fully-formed sentences of ecosystem health insight.`;
    
    try {
        console.log('Testing gemini-1.5-flash...');
        const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
        const result = await model.generateContent({
            contents: [{ role: 'user', parts: [{ text: prompt }] }]
        });
        const response = await result.response;
        console.log('gemini-1.5-flash response:', response.text());
    } catch (e) {
        console.error('gemini-1.5-flash failed:', e.message);
    }
}

run();
