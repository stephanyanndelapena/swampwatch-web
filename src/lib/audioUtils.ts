/**
 * Normalizes and converts audio URLs into iOS Safari compatible streaming URLs.
 * 
 * iOS WebKit requires:
 * 1. Content-Disposition: inline (Xeno-Canto sends Content-Disposition: attachment, which breaks iOS audio)
 * 2. HTTP 206 Partial Content (Byte Range requests)
 * 3. Proper HTTPS protocol without protocol-relative slashes
 */
export function getSafeAudioUrl(rawUrl: string | null | undefined): string | null {
    if (!rawUrl || typeof rawUrl !== 'string') return null;

    let trimmed = rawUrl.trim();
    if (!trimmed) return null;

    // Fix protocol-relative URLs (e.g. //xeno-canto.org/...)
    if (trimmed.startsWith('//')) {
        trimmed = 'https:' + trimmed;
    }

    // If it's already routed through the audio proxy, return directly
    if (trimmed.startsWith('/api/ayuptrack/audio-proxy')) {
        return trimmed;
    }

    // If it's another internal relative URL
    if (trimmed.startsWith('/')) {
        return trimmed;
    }

    try {
        const parsed = new URL(trimmed);
        // Any HTTP or HTTPS audio URL is routed through our range-supporting inline proxy for iOS
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return `/api/ayuptrack/audio-proxy?url=${encodeURIComponent(trimmed)}`;
        }
    } catch {
        return null;
    }

    return trimmed;
}
