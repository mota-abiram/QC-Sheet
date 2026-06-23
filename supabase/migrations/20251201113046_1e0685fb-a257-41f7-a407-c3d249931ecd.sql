-- Clean up duplicate assignments for the same role per client
-- Keep only the most recent assignment for each client-role combination

WITH ranked_assignments AS (
  SELECT 
    ca.id,
    ca.client_id,
    ca.user_id,
    ur.role,
    ca.assigned_at,
    ROW_NUMBER() OVER (PARTITION BY ca.client_id, ur.role ORDER BY ca.assigned_at DESC) as rn
  FROM client_assignments ca
  INNER JOIN user_roles ur ON ca.user_id = ur.user_id
)
DELETE FROM client_assignments
WHERE id IN (
  SELECT id FROM ranked_assignments WHERE rn > 1
);