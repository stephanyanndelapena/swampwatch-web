import { redirect } from 'next/navigation';

export default async function Home(props: { searchParams: Promise<{ code?: string; next?: string }> }) {
    const searchParams = await props.searchParams;
    if (searchParams?.code) {
        redirect(`/auth/callback?code=${searchParams.code}&next=${searchParams.next ?? '/dashboard'}`);
    }
    redirect('/dashboard');
}
