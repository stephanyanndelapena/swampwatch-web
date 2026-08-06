-- Create gemini_usage table for tracking daily Gemini API quota consumption
CREATE TABLE IF NOT EXISTS public.gemini_usage (
    date DATE PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE public.gemini_usage ENABLE ROW LEVEL SECURITY;

-- Allow read access for authenticated and anonymous users
DROP POLICY IF EXISTS "Allow select for all" ON public.gemini_usage;
CREATE POLICY "Allow select for all" ON public.gemini_usage
FOR SELECT TO authenticated, anon USING (true);

-- Allow service role full access
DROP POLICY IF EXISTS "Allow service role full access" ON public.gemini_usage;
CREATE POLICY "Allow service role full access" ON public.gemini_usage
FOR ALL TO service_role USING (true) WITH CHECK (true);
