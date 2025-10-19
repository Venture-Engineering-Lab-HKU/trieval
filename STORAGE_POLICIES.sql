-- Storage bucket and RLS policies for pitch-decks bucket
-- Run these commands in your Supabase SQL Editor

-- 1. First, create the storage bucket (if not already created via UI)
INSERT INTO storage.buckets (id, name, public)
VALUES ('pitch-decks', 'pitch-decks', true)
ON CONFLICT (id) DO NOTHING;

-- 2. Allow anyone to upload files to the pitch-decks bucket
CREATE POLICY "Anyone can upload files" ON storage.objects
FOR INSERT
WITH CHECK (bucket_id = 'pitch-decks');

-- 3. Allow anyone to view files in the pitch-decks bucket
CREATE POLICY "Anyone can view files" ON storage.objects
FOR SELECT
USING (bucket_id = 'pitch-decks');

-- 4. Allow anyone to update files in the pitch-decks bucket (optional)
CREATE POLICY "Anyone can update files" ON storage.objects
FOR UPDATE
USING (bucket_id = 'pitch-decks')
WITH CHECK (bucket_id = 'pitch-decks');

-- 5. Allow anyone to delete files in the pitch-decks bucket (optional)
CREATE POLICY "Anyone can delete files" ON storage.objects
FOR DELETE
USING (bucket_id = 'pitch-decks');

-- 6. Ensure the bucket itself is publicly accessible
CREATE POLICY "Public bucket access" ON storage.buckets
FOR SELECT
USING (id = 'pitch-decks');

-- Alternative: If you want to completely disable RLS for storage.objects table
-- (NOT recommended for production, but useful for testing)
-- ALTER TABLE storage.objects DISABLE ROW LEVEL SECURITY;

-- Alternative: If you want to completely disable RLS for storage.buckets table
-- (NOT recommended for production, but useful for testing)
-- ALTER TABLE storage.buckets DISABLE ROW LEVEL SECURITY;