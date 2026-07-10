-- Add latitude and longitude to identification_logs table
ALTER TABLE public.identification_logs 
ADD COLUMN IF NOT EXISTS latitude NUMERIC(9,6),
ADD COLUMN IF NOT EXISTS longitude NUMERIC(9,6);
