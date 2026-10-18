import { createClient } from '@/app/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
    const { searchParams, origin } = new URL(request.url);
    const code = searchParams.get('code');
    const next = searchParams.get('next') ?? '/dashboard';

    if (code) {
        const supabase = await createClient();
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);

        if (!error) {
            try {
                if (data?.user && !data.user.user_metadata?.data_privacy_accepted) {
                    await supabase.auth.updateUser({
                        data: {
                            data_privacy_accepted: true,
                            data_privacy_accepted_at: new Date().toISOString(),
                            data_privacy_consent_method: 'google_oauth',
                        },
                    });
                }
            } catch (metaErr) {
                console.error('Error recording OAuth data privacy acceptance:', metaErr);
            }

            return NextResponse.redirect(`${origin}${next}`);
        }
    }

    // Return the user to login with an error if code exchange fails
    return NextResponse.redirect(`${origin}/login?error=auth`);
}
