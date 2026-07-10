-- Create the identification logs table
CREATE TABLE IF NOT EXISTS public.identification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    image_url TEXT NOT NULL,
    common_name VARCHAR(255) NOT NULL,
    scientific_name VARCHAR(255) NOT NULL,
    confidence NUMERIC(5,2) NOT NULL,
    description TEXT,
    vocal_url TEXT,
    audio_url TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable Row Level Security (RLS)
ALTER TABLE public.identification_logs ENABLE ROW LEVEL SECURITY;

-- 1. Standard users can insert their own logs
DROP POLICY IF EXISTS "Allow authenticated insert" ON public.identification_logs;
CREATE POLICY "Allow authenticated insert" ON public.identification_logs
FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- 2. Standard users can read their own logs or logs that are accepted (publicly visible)
DROP POLICY IF EXISTS "Allow select for owner and accepted" ON public.identification_logs;
CREATE POLICY "Allow select for owner and accepted" ON public.identification_logs
FOR SELECT TO authenticated USING (auth.uid() = user_id OR status = 'accepted');

-- 3. Admins have full access to all logs (read, update, delete)
DROP POLICY IF EXISTS "Allow admin full access" ON public.identification_logs;
CREATE POLICY "Allow admin full access" ON public.identification_logs
FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
