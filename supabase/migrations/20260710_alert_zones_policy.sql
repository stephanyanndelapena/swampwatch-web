-- Enable RLS on alert_zones table
ALTER TABLE public.alert_zones ENABLE ROW LEVEL SECURITY;

-- Allow anonymous and authenticated users to read active alert zones
DROP POLICY IF EXISTS "Allow read access for active alert zones" ON public.alert_zones;
CREATE POLICY "Allow read access for active alert zones" ON public.alert_zones
FOR SELECT TO anon, authenticated USING (is_active = true);
