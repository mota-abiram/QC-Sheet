-- Add sheet column mappings to clients table
ALTER TABLE public.clients 
ADD COLUMN IF NOT EXISTS sheet_column_mappings jsonb DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.clients.sheet_column_mappings IS 'Stores column letter mappings for Google Sheets sync: dateColumn, googleSpendColumn, googleLeadsColumn, metaSpendColumn, metaLeadsColumn';