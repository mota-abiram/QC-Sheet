-- A client's public Instagram username. Posts are counted from it through Meta's Business Discovery
-- when the client hasn't shared its Instagram account with us (no instagram_account_id).
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS instagram_username text;
