-- FixMyDB Supabase Schema Migration
-- Run this in your Supabase SQL editor to set up tables

-- Migration tracking (must be first)
CREATE TABLE IF NOT EXISTS public._migrations (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Analysis history is no longer stored on the server: it lives in each user's
-- browser (localStorage). Older installs may still have a public.history table
-- holding schema previews. Once you no longer need it, remove it with:
--   DROP TABLE IF EXISTS public.history;

-- Analytics table (tracks schema analyses)
CREATE TABLE IF NOT EXISTS public.analyses (
  id SERIAL PRIMARY KEY,
  analyses_id TEXT NOT NULL UNIQUE,
  device_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Downloads table (tracks SQL and ER diagram downloads)
CREATE TABLE IF NOT EXISTS public.downloads (
  id SERIAL PRIMARY KEY,
  device_id TEXT,
  type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
