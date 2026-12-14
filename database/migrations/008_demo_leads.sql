INSERT INTO leads
  (id, org_id, lead_no, name, company, email, phone, source, status, follow_up_at, assigned_to, created_by)
SELECT UUID(), org.id, demo.lead_no, demo.name, demo.company, demo.email, demo.phone,
  demo.source, demo.status, DATE_ADD(NOW(3), INTERVAL demo.follow_up_days DAY), sales.id, creator.id
FROM organizations org
JOIN (
  SELECT org_id, MIN(id) AS id FROM users
  WHERE role = 'admin' AND is_active = 1 GROUP BY org_id
) creator ON creator.org_id = org.id
LEFT JOIN (
  SELECT org_id, MIN(id) AS id FROM users
  WHERE role = 'sales' AND is_active = 1 GROUP BY org_id
) sales ON sales.org_id = org.id
JOIN (
  SELECT 'DEMO-LEAD-001' AS lead_no, 'Avery Thompson' AS name, 'Meridian Industrial Group' AS company,
    'avery.thompson@meridian.example' AS email, '+1 (312) 555-0148' AS phone,
    'Website inquiry' AS source, 'new' AS status, 2 AS follow_up_days
  UNION ALL SELECT 'DEMO-LEAD-002', 'Jordan Patel', 'Northstar Medical Systems',
    'jordan.patel@northstar.example', '+1 (617) 555-0182', 'Industry event', 'contacted', 4
  UNION ALL SELECT 'DEMO-LEAD-003', 'Morgan Chen', 'BluePeak Logistics',
    'morgan.chen@bluepeak.example', '+1 (415) 555-0126', 'Partner referral', 'qualified', 1
  UNION ALL SELECT 'DEMO-LEAD-004', 'Riley Brooks', 'Evergreen Energy Solutions',
    'riley.brooks@evergreen.example', '+1 (303) 555-0174', 'LinkedIn', 'new', 5
  UNION ALL SELECT 'DEMO-LEAD-005', 'Cameron Davis', 'Pioneer Food Equipment',
    'cameron.davis@pioneer.example', '+1 (214) 555-0191', 'Inbound call', 'contacted', 3
) demo
WHERE org.code = 'FORGE'
  AND NOT EXISTS (SELECT 1 FROM leads existing WHERE existing.org_id = org.id AND existing.is_deleted = 0);

INSERT INTO lead_activities (id, org_id, lead_id, user_id, activity_type, details)
SELECT UUID(), l.org_id, l.id, l.created_by, 'created',
  CONCAT('Demo prospect added from ', l.source)
FROM leads l
WHERE l.lead_no IN ('DEMO-LEAD-001', 'DEMO-LEAD-002', 'DEMO-LEAD-003', 'DEMO-LEAD-004', 'DEMO-LEAD-005')
  AND NOT EXISTS (
    SELECT 1 FROM lead_activities activity
    WHERE activity.lead_id = l.id AND activity.activity_type = 'created'
  );
