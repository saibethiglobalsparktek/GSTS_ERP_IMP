INSERT INTO users (id, org_id, email, full_name, role, phone)
SELECT UUID(), org.id, demo.email, demo.full_name, 'sales', demo.phone
FROM organizations org
JOIN (
  SELECT 'priya.sharma@forge.example' AS email, 'Priya Sharma' AS full_name, '+1-555-0110' AS phone
  UNION ALL SELECT 'daniel.carter@forge.example', 'Daniel Carter', '+1-555-0111'
  UNION ALL SELECT 'sofia.bennett@forge.example', 'Sofia Bennett', '+1-555-0112'
) demo
WHERE org.code = 'FORGE'
  AND NOT EXISTS (SELECT 1 FROM users existing WHERE existing.email = demo.email);
