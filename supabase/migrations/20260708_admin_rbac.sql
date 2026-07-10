-- 1. Drop existing public profiles table if any to clear incompatible schemas and constraints
DROP TABLE IF EXISTS public.profiles CASCADE;

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Trigger function to automatically create a profile for new auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, role)
  VALUES (new.id, COALESCE(new.raw_user_meta_data->>'role', 'user'));
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Register the trigger on auth.users insertion
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Backfill profile entries for existing users in auth.users
INSERT INTO public.profiles (id, role)
SELECT id, COALESCE(raw_user_meta_data->>'role', 'user')
FROM auth.users
ON CONFLICT (id) DO NOTHING;

-- 5. Helper function to check if the current user is an admin based on the profiles table
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 
        FROM public.profiles 
        WHERE id = auth.uid() AND role = 'admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Setup private storage buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES 
  ('report-templates', 'report-templates', false, null, null),
  ('user-reports', 'user-reports', false, null, null)
ON CONFLICT (id) DO NOTHING;

-- 7. Apply RLS policies to private buckets using the profiles checks
DROP POLICY IF EXISTS "Admin access to report-templates" ON storage.objects;
CREATE POLICY "Admin access to report-templates" ON storage.objects
FOR ALL
TO authenticated
USING (bucket_id = 'report-templates' AND public.is_admin())
WITH CHECK (bucket_id = 'report-templates' AND public.is_admin());

DROP POLICY IF EXISTS "Admin access to user-reports" ON storage.objects;
CREATE POLICY "Admin access to user-reports" ON storage.objects
FOR ALL
TO authenticated
USING (bucket_id = 'user-reports' AND public.is_admin())
WITH CHECK (bucket_id = 'user-reports' AND public.is_admin());

-- 8. Drop and Recreate History Log Table to resolve incompatible legacy schemas and caching errors
DROP TABLE IF EXISTS public.admin_report_history CASCADE;

CREATE TABLE public.admin_report_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    action VARCHAR(255) NOT NULL,
    report_name VARCHAR(255) NOT NULL,
    report_url TEXT,
    executed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS on the history table
ALTER TABLE public.admin_report_history ENABLE ROW LEVEL SECURITY;

-- Apply RLS policies restricting ALL CRUD operations entirely to admins
DROP POLICY IF EXISTS "Admin only access to history log" ON public.admin_report_history;
CREATE POLICY "Admin only access to history log" ON public.admin_report_history
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 9. Enable RLS on profiles table and apply policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow individual read" ON public.profiles;
CREATE POLICY "Allow individual read" ON public.profiles
FOR SELECT TO authenticated USING (id = auth.uid());

DROP POLICY IF EXISTS "Allow admin full access" ON public.profiles;
CREATE POLICY "Allow admin full access" ON public.profiles
FOR ALL TO authenticated 
USING (public.is_admin())
WITH CHECK (public.is_admin());
