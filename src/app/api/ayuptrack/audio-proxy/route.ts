import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface CachedAudio {
    buffer: Uint8Array;
    contentType: string;
    timestamp: number;
}

// In-memory cache for fast range-request serving on iOS Safari (which sends multiple probe/slice requests)
const audioCache = new Map<string, CachedAudio>();
const MAX_CACHE_ENTRIES = 40;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB max size

function cleanCache() {
    if (audioCache.size > MAX_CACHE_ENTRIES) {
        const now = Date.now();
        for (const [key, item] of audioCache.entries()) {
            if (now - item.timestamp > CACHE_TTL_MS) {
                audioCache.delete(key);
            }
        }
        // If still over limit, evict oldest
        if (audioCache.size > MAX_CACHE_ENTRIES) {
            const firstKey = audioCache.keys().next().value;
            if (firstKey) audioCache.delete(firstKey);
        }
    }
}

function isPrivateIp(hostname: string): boolean {
    const lower = hostname.toLowerCase();
    if (
        lower === 'localhost' ||
        lower === '127.0.0.1' ||
        lower === '0.0.0.0' ||
        lower === '::1' ||
        lower.endsWith('.local') ||
        lower.endsWith('.internal')
    ) {
        return true;
    }
    // Check 10.x.x.x, 192.168.x.x, 172.16-31.x.x
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
    return false;
}

function detectContentType(buffer: Uint8Array, url: string, upstreamHeader: string | null): string {
    if (buffer.length >= 12) {
        // WAV: RIFF....WAVE
        if (
            buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
            buffer[8] === 0x57 && buffer[9] === 0x41 && buffer[10] === 0x56 && buffer[11] === 0x45
        ) {
            return 'audio/wav';
        }
        // MP3: ID3 or sync frame (0xFF followed by 0xE0 mask)
        if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
            return 'audio/mpeg';
        }
        if (buffer[0] === 0xFF && (buffer[1] & 0xE0) === 0xE0) {
            return 'audio/mpeg';
        }
        // OGG
        if (buffer[0] === 0x4F && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53) {
            return 'audio/ogg';
        }
        // MP4 / AAC
        if (buffer[4] === 0x66 && buffer[5] === 0x74 && buffer[6] === 0x79 && buffer[7] === 0x70) {
            return 'audio/mp4';
        }
    }

    if (upstreamHeader && upstreamHeader.startsWith('audio/')) {
        return upstreamHeader.split(';')[0].trim();
    }
    const cleanUrl = url.toLowerCase().split('?')[0];
    if (cleanUrl.endsWith('.wav')) return 'audio/wav';
    if (cleanUrl.endsWith('.mp3')) return 'audio/mpeg';
    if (cleanUrl.endsWith('.ogg') || cleanUrl.endsWith('.oga')) return 'audio/ogg';
    if (cleanUrl.endsWith('.m4a') || cleanUrl.endsWith('.aac')) return 'audio/mp4';
    return 'audio/mpeg';
}

export async function OPTIONS() {
    return new NextResponse(null, {
        status: 204,
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': 'Range, Content-Type, Accept',
            'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, Content-Type',
            'Access-Control-Max-Age': '86400'
        }
    });
}

export async function GET(request: NextRequest) {
    return handleAudioRequest(request, false);
}

export async function HEAD(request: NextRequest) {
    return handleAudioRequest(request, true);
}

async function handleAudioRequest(request: NextRequest, isHead: boolean) {
    const { searchParams } = new URL(request.url);
    const rawTargetUrl = searchParams.get('url');

    if (!rawTargetUrl) {
        return NextResponse.json({ error: 'Missing "url" query parameter' }, { status: 400 });
    }

    let targetUrl = rawTargetUrl.trim();
    if (targetUrl.startsWith('//')) {
        targetUrl = 'https:' + targetUrl;
    }

    let parsed: URL;
    try {
        parsed = new URL(targetUrl);
    } catch {
        return NextResponse.json({ error: 'Invalid URL provided' }, { status: 400 });
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return NextResponse.json({ error: 'Only HTTP and HTTPS protocols are supported' }, { status: 400 });
    }

    if (isPrivateIp(parsed.hostname)) {
        return NextResponse.json({ error: 'Access to local or private networks is restricted' }, { status: 403 });
    }

    try {
        let cached = audioCache.get(targetUrl);

        if (!cached || Date.now() - cached.timestamp > CACHE_TTL_MS) {
            // Fetch upstream audio with modern browser User-Agent
            const upstreamRes = await fetch(targetUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 SwampWatch/1.0',
                    'Accept': '*/*'
                },
                redirect: 'follow',
                signal: AbortSignal.timeout(25000)
            });

            if (!upstreamRes.ok) {
                return NextResponse.json(
                    { error: `Upstream audio server returned status ${upstreamRes.status}` },
                    { status: upstreamRes.status }
                );
            }

            const rawContentType = upstreamRes.headers.get('content-type');
            const arrayBuf = await upstreamRes.arrayBuffer();

            if (arrayBuf.byteLength > MAX_AUDIO_BYTES) {
                return NextResponse.json({ error: 'Audio file exceeds 25MB limit' }, { status: 413 });
            }

            const uint8Buffer = new Uint8Array(arrayBuf);
            const resolvedType = detectContentType(uint8Buffer, targetUrl, rawContentType);

            cached = {
                buffer: uint8Buffer,
                contentType: resolvedType,
                timestamp: Date.now()
            };

            cleanCache();
            audioCache.set(targetUrl, cached);
        }

        const totalLength = cached.buffer.length;
        const rangeHeader = request.headers.get('range');

        const baseHeaders: Record<string, string> = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, Content-Type',
            'Accept-Ranges': 'bytes',
            'Content-Type': cached.contentType,
            // CRITICAL FOR IOS: Content-Disposition MUST be inline, never attachment!
            'Content-Disposition': 'inline',
            'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800'
        };

        // If client requested a byte range (iOS Safari always probes Range: bytes=0-1 first)
        if (rangeHeader && rangeHeader.startsWith('bytes=')) {
            const rangeSpec = rangeHeader.replace('bytes=', '').trim();
            const [startStr, endStr] = rangeSpec.split('-');

            let start = 0;
            let end = totalLength - 1;

            if (startStr === '' && endStr !== '') {
                // Suffix byte range: bytes=-500 (last 500 bytes)
                const suffix = parseInt(endStr, 10);
                if (!isNaN(suffix)) {
                    start = Math.max(0, totalLength - suffix);
                    end = totalLength - 1;
                }
            } else {
                if (startStr) {
                    const parsedStart = parseInt(startStr, 10);
                    if (!isNaN(parsedStart)) start = Math.max(0, parsedStart);
                }
                if (endStr) {
                    const parsedEnd = parseInt(endStr, 10);
                    if (!isNaN(parsedEnd)) end = Math.min(totalLength - 1, parsedEnd);
                }
            }

            if (start > end || start >= totalLength) {
                return new NextResponse(null, {
                    status: 416,
                    headers: {
                        ...baseHeaders,
                        'Content-Range': `bytes */${totalLength}`
                    }
                });
            }

            const chunkBuffer = Buffer.from(cached.buffer.buffer, cached.buffer.byteOffset + start, end - start + 1);
            const partialHeaders = {
                ...baseHeaders,
                'Content-Range': `bytes ${start}-${end}/${totalLength}`,
                'Content-Length': chunkBuffer.length.toString()
            };

            return new NextResponse(isHead ? null : (chunkBuffer as unknown as BodyInit), {
                status: 206,
                headers: partialHeaders
            });
        }

        // Full content response (200 OK)
        const fullBuffer = Buffer.from(cached.buffer.buffer, cached.buffer.byteOffset, cached.buffer.byteLength);
        return new NextResponse(isHead ? null : (fullBuffer as unknown as BodyInit), {
            status: 200,
            headers: {
                ...baseHeaders,
                'Content-Length': totalLength.toString()
            }
        });

    } catch (err: unknown) {
        console.error('[AudioProxy] Error streaming audio:', err);
        const message = err instanceof Error ? err.message : 'Audio proxy stream error';
        return NextResponse.json({ error: message }, { status: 502 });
    }
}
