DELETE FROM public.daily_performance
WHERE client_id = '5b5205c7-dfeb-4c3f-9b52-d456a25342c7'
  AND (year < 2024 OR google_spend > 100000000);