-- Link QC clients to SpendFlow (the funds tracker) by name, for clients whose
-- SpendFlow name differs from ours. client-funds sends this name to SpendFlow
-- alongside name/display_name. Deliberately NOT done by copying ad account IDs:
-- setting google_ads_customer_id / meta_ad_account_id switches a client from
-- its Google Sheet to the Ads APIs.
alter table public.clients add column if not exists spendflow_name text;

comment on column public.clients.spendflow_name is
  'Client name in SpendFlow when it differs from name/display_name; used only to look up ad funds.';

-- Pairs confirmed against SpendFlow /api/v1/clients on 2026-12-08. Only fills
-- blanks, so re-running never overwrites a value someone set in Edit Client.
update public.clients c
set spendflow_name = m.spendflow_name
from (values
  ('Akhiya Infra',         'Aikhya'),
  ('Arka',                 'ARKA BY TEAM4 LIFE SPACES (Elite) LLP'),
  ('Nifty Interiors',      'Nifty'),
  ('Om Sree - Galaxy',     'Om Sree Gallaxy'),
  ('Saket Bhusatva',       'Saketh Bhusatva'),
  ('Samkins',              'Samkin Toys'),
  ('Tatva',                'Sukhi Tatva'),
  ('Umbera',               'Umbera Infra'),
  ('Vertex',               'Vertex 33')
) as m(display_name, spendflow_name)
where c.display_name = m.display_name
  and c.spendflow_name is null;
