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
    Identify the bird species in this context. Use your tools to search the web for recent data on 'Anas luzonica' in Candaba Swamp.`;
    
    try {
        console.log('Testing gemini-2.5-flash with googleSearch tool...');
        const model = genAI.getGenerativeModel({ 
            model: 'gemini-2.5-flash',
            tools: [{ googleSearch: {} }]
        });
        const result = await model.generateContent(prompt);
        console.log('gemini-2.5-flash response:', result.response.text().slice(0, 500) + '...');
    } catch (e) {
        console.error('gemini-2.5-flash failed:', e.message);
    }
}

run();


