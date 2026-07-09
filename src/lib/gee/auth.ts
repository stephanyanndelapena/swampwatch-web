import { JWT } from 'google-auth-library';

let geeClient: JWT | null = null;

export async function getGeeAuthToken(): Promise<string> {
    if (!geeClient) {
        const clientEmail = process.env.GEE_SERVICE_ACCOUNT_EMAIL;
        const privateKey = process.env.GEE_PRIVATE_KEY?.replace(/\\n/g, '\n');

        if (!clientEmail || !privateKey) {
            throw new Error('Google Earth Engine credentials are not configured in environment variables.');
        }

        geeClient = new JWT({
            email: clientEmail,
            key: privateKey,
            scopes: [
                'https://www.googleapis.com/auth/earthengine',
                'https://www.googleapis.com/auth/cloud-platform',
            ],
        });
    }

    const tokenResponse = await geeClient.getAccessToken();
    if (!tokenResponse.token) {
        throw new Error('Failed to retrieve Earth Engine access token.');
    }

    return tokenResponse.token;
}
