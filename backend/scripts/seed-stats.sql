-- Seed script for PostgreSQL (Supabase)
-- Run in Supabase SQL Editor

-- 1000 analyses with ~100 unique users
INSERT INTO analyses (analyses_id, device_id, created_at)
SELECT 
  gen_random_uuid()::text,
  'device_' || (i % 100),
  NOW() - (floor(random() * 30))::int * interval '1 day'
FROM generate_series(1, 1000) AS i;

-- 50 desktop downloads with ~50 unique users
INSERT INTO downloads (device_id, type, created_at)
SELECT 
  'device_' || i,
  'desktop-app',
  NOW() - (floor(random() * 10))::int * interval '1 day'
FROM generate_series(1, 50) AS i;

-- Verify counts
SELECT 'analyses' as table_name, COUNT(*) as total, COUNT(DISTINCT device_id) as unique_users FROM analyses
UNION ALL
SELECT 'downloads', COUNT(*), COUNT(DISTINCT device_id) FROM downloads WHERE type = 'desktop-app';
