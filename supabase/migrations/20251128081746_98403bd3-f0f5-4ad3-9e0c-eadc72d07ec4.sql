-- Add api_key column to clients table for storing client-specific Google Sheets API keys
ALTER TABLE public.clients 
ADD COLUMN IF NOT EXISTS google_sheets_api_key text;