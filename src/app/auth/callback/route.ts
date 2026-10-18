import { createClient } from '@/app/lib/supabase/server';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';

export async function GET(request: Request) {
    const { searchParams, origin } = new URL(request.url);
    const code = searchParams.get('code');
    const next = searchParams.get('next') ?? '/dashboard';

    if (code) {
        const supabase = await createClient();
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);

        if (!error && data?.user) {
            const cookieStore = await cookies();
            const preConsented = cookieStore.get('swampwatch_privacy_accepted')?.value === 'true';

            // 1. If user consented on the registration page prior to OAuth redirect:
            if (preConsented) {
                try {
                    await supabase.auth.updateUser({
                        data: {
                            data_privacy_accepted: true,
                            data_privacy_accepted_at: new Date().toISOString(),
                            data_privacy_consent_method: 'google_oauth_signup_flow',
                        },
                    });
                } catch (metaErr) {
                    console.error('Error recording pre-consented OAuth privacy acceptance:', metaErr);
                }

                return NextResponse.redirect(`${origin}${next}`);
            }

            // 2. If this is an existing user who already accepted the Data Privacy Act:
            if (data.user.user_metadata?.data_privacy_accepted) {
                return NextResponse.redirect(`${origin}${next}`);
            }

            // 3. New Google account without consent: redirect to the Data Privacy Consent page
            return NextResponse.redirect(`${origin}/consent?next=${encodeURIComponent(next)}`);
        }
    }

    // Return the user to login with an error if code exchange fails
    return NextResponse.redirect(`${origin}/login?error=auth`);
}
