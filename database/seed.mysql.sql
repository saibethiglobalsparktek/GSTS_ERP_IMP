USE forge_erp;

SET @org := '11111111-1111-1111-1111-111111111111';

INSERT INTO organizations (id, code, name, tax_id) VALUES
(@org, 'FORGE', 'Forge Industrial Systems', 'US-98-7654321');

INSERT INTO users (id, org_id, email, full_name, role, phone) VALUES
('22222222-2222-2222-2222-222222222201', @org, 'alex.morgan@forge.example', 'Alex Morgan', 'admin', '+1-555-0100'),
('22222222-2222-2222-2222-222222222202', @org, 'sam.rivera@forge.example', 'Sam Rivera', 'sales', '+1-555-0101'),
('22222222-2222-2222-2222-222222222203', @org, 'jordan.lee@forge.example', 'Jordan Lee', 'field_tech', '+1-555-0102'),
('22222222-2222-2222-2222-222222222204', @org, 'casey.nguyen@forge.example', 'Casey Nguyen', 'field_tech', '+1-555-0103'),
('22222222-2222-2222-2222-222222222205', @org, 'taylor.brooks@forge.example', 'Taylor Brooks', 'finance', '+1-555-0104');

INSERT INTO customers
(id, org_id, customer_no, name, type, industry, status, email, phone, city, state, account_manager_id, credit_limit, payment_terms, open_orders, lifetime_value)
VALUES
('c1', @org, 'CUS-1001', 'Northwind Manufacturing', 'business', 'Industrial Manufacturing', 'active', 'ops@northwind.example', '+1-512-555-2100', 'Austin', 'TX', '22222222-2222-2222-2222-222222222202', 250000, 'Net 30', 3, 1284500),
('c2', @org, 'CUS-1002', 'Cascade Healthcare', 'business', 'Healthcare', 'active', 'facilities@cascadehc.example', '+1-206-555-3344', 'Seattle', 'WA', '22222222-2222-2222-2222-222222222202', 175000, 'Net 45', 1, 642300),
('c3', @org, 'CUS-1003', 'Harbor Logistics Co.', 'business', 'Logistics', 'active', 'procurement@harborlog.example', '+1-415-555-7788', 'Oakland', 'CA', '22222222-2222-2222-2222-222222222201', 320000, 'Net 30', 2, 980750),
('c4', @org, 'CUS-1004', 'Summit Energy Partners', 'business', 'Energy', 'prospect', 'projects@summitenergy.example', '+1-303-555-9012', 'Denver', 'CO', '22222222-2222-2222-2222-222222222202', 100000, 'Net 30', 0, 0),
('c5', @org, 'CUS-1005', 'Lakeside Food Group', 'business', 'Food & Beverage', 'active', 'plant@lakesidefg.example', '+1-312-555-4411', 'Chicago', 'IL', '22222222-2222-2222-2222-222222222201', 150000, 'Net 15', 1, 412800);

INSERT INTO warehouses (id, org_id, code, name) VALUES
('wh1', @org, 'WH-WEST', 'West Coast DC'),
('wh2', @org, 'WH-CENTRAL', 'Central Hub');

INSERT INTO product_categories (id, org_id, name, code) VALUES
('cat1', @org, 'Controllers', 'CTRL'),
('cat2', @org, 'Sensors', 'SENS'),
('cat3', @org, 'Spare Parts', 'PART'),
('cat4', @org, 'Services', 'SVC');

INSERT INTO products
(id, org_id, sku, name, category_id, category_name, product_type, uom, unit_cost, list_price, reorder_point, qty_on_hand, qty_reserved, warehouse_code, is_serialized)
VALUES
('p1', @org, 'CTRL-X200', 'X200 PLC Controller', 'cat1', 'Controllers', 'stock', 'EA', 820, 1295, 20, 48, 12, 'WH-WEST', 1),
('p2', @org, 'SENS-T40', 'T40 Temperature Sensor', 'cat2', 'Sensors', 'stock', 'EA', 45, 89, 25, 18, 6, 'WH-WEST', 0),
('p3', @org, 'PART-VB12', 'VB12 Valve Body', 'cat3', 'Spare Parts', 'stock', 'EA', 110, 185, 10, 0, 0, 'WH-CENTRAL', 0),
('p4', @org, 'CTRL-H500', 'H500 Edge Gateway', 'cat1', 'Controllers', 'asset', 'EA', 1450, 2290, 8, 22, 4, 'WH-CENTRAL', 1),
('p5', @org, 'SENS-P90', 'P90 Pressure Transmitter', 'cat2', 'Sensors', 'stock', 'EA', 210, 365, 15, 65, 10, 'WH-WEST', 1),
('p6', @org, 'SVC-ONSITE', 'On-site Field Service (hr)', 'cat4', 'Services', 'service', 'HR', 0, 165, 0, 0, 0, NULL, 0);

INSERT INTO sales_orders
(id, org_id, order_no, customer_id, status, order_date, requested_date, warehouse_code, subtotal, tax_amount, shipping_amount, total_amount, sales_rep, line_count)
VALUES
('o1', @org, 'SO-24081', 'c1', 'confirmed', '2026-03-28', '2026-04-08', 'WH-WEST', 18450, 1476, 220, 20146, 'Sam Rivera', 4),
('o2', @org, 'SO-24082', 'c3', 'picking', '2026-03-30', '2026-04-05', 'WH-WEST', 9620, 769.60, 150, 10539.60, 'Alex Morgan', 3),
('o3', @org, 'SO-24083', 'c2', 'shipped', '2026-03-22', '2026-03-29', 'WH-CENTRAL', 6870, 549.60, 95, 7514.60, 'Sam Rivera', 2),
('o4', @org, 'SO-24084', 'c5', 'draft', '2026-04-02', '2026-04-15', 'WH-CENTRAL', 4120, 329.60, 80, 4529.60, 'Alex Morgan', 2),
('o5', @org, 'SO-24070', 'c1', 'delivered', '2026-03-05', '2026-03-12', 'WH-WEST', 22100, 1768, 260, 24128, 'Sam Rivera', 5);

INSERT INTO sales_order_lines
(id, order_id, line_no, product_id, sku, product_name, quantity, qty_shipped, unit_price, line_total)
VALUES
('ol1', 'o1', 1, 'p1', 'CTRL-X200', 'X200 PLC Controller', 8, 0, 1295, 10360),
('ol2', 'o1', 2, 'p2', 'SENS-T40', 'T40 Temperature Sensor', 20, 0, 89, 1780),
('ol3', 'o1', 3, 'p5', 'SENS-P90', 'P90 Pressure Transmitter', 10, 0, 365, 3650),
('ol4', 'o1', 4, 'p6', 'SVC-ONSITE', 'On-site Field Service (hr)', 16, 0, 165, 2640);

INSERT INTO invoices
(id, org_id, invoice_no, customer_id, order_id, order_no, status, invoice_date, due_date, subtotal, tax_amount, total_amount, amount_paid)
VALUES
('i1', @org, 'INV-3101', 'c1', 'o5', 'SO-24070', 'paid', '2026-03-12', '2026-04-11', 22100, 1768, 24128, 24128),
('i2', @org, 'INV-3102', 'c2', 'o3', 'SO-24083', 'sent', '2026-03-29', '2026-05-13', 6870, 549.60, 7514.60, 0),
('i3', @org, 'INV-3095', 'c3', NULL, NULL, 'overdue', '2026-02-15', '2026-03-17', 15400, 1232, 16632, 5000),
('i4', @org, 'INV-3103', 'c5', NULL, NULL, 'partial', '2026-03-20', '2026-04-04', 8900, 712, 9612, 4800),
('i5', @org, 'INV-3104', 'c1', NULL, NULL, 'draft', '2026-04-02', '2026-05-02', 2640, 211.20, 2851.20, 0);

INSERT INTO service_contracts
(id, org_id, contract_no, customer_id, name, contract_type, status, start_date, end_date, sla_response_hours, sla_resolve_hours, coverage, annual_value, asset_count)
VALUES
('sc1', @org, 'CNT-501', 'c1', 'Plant A Gold Maintenance', 'maintenance', 'active', '2025-07-01', '2026-06-30', 4, 24, '24x7', 48000, 12),
('sc2', @org, 'CNT-502', 'c2', 'Campus B Support SLA', 'sla', 'active', '2025-01-01', '2026-12-31', 2, 8, '24x7', 72000, 8),
('sc3', @org, 'CNT-503', 'c3', 'Dock Equipment Warranty+', 'warranty', 'active', '2025-11-02', '2026-11-01', 8, 48, '8x5', 18500, 5),
('sc4', @org, 'CNT-504', 'c5', 'Boiler Preventive Care', 'maintenance', 'active', '2025-09-01', '2026-08-31', 6, 36, '8x5', 22000, 4),
('sc5', @org, 'CNT-490', 'c3', 'Legacy Yard Support', 'support', 'expired', '2024-01-01', '2025-12-31', 12, 72, 'next_business_day', 9600, 3);

INSERT INTO assets
(id, org_id, asset_tag, serial_number, product_id, product_name, customer_id, name, status, install_date, warranty_end, location_name, health_status, contract_no)
VALUES
('a1', @org, 'AST-8801', 'X200-882910', 'p1', 'X200 PLC Controller', 'c1', 'Line 3 PLC Controller', 'installed', '2024-06-18', '2026-06-18', 'Plant A — Line 3', 'healthy', 'CNT-501'),
('a2', @org, 'AST-8802', 'H500-441102', 'p4', 'H500 Edge Gateway', 'c2', 'Edge Gateway — Cold Storage', 'in_service', '2025-01-09', '2027-01-09', 'Seattle Campus B', 'warning', 'CNT-502'),
('a3', @org, 'AST-8803', 'X200-771244', 'p1', 'X200 PLC Controller', 'c3', 'Dock Sorter Controller', 'under_repair', '2023-11-02', '2025-11-02', 'Oakland Dock 7', 'critical', 'CNT-503'),
('a4', @org, 'AST-8804', 'P90-119833', 'p5', 'P90 Pressure Transmitter', 'c5', 'Boiler Pressure Transmitter', 'installed', '2025-08-21', '2027-08-21', 'Chicago Plant — Boiler Room', 'healthy', 'CNT-504'),
('a5', @org, 'AST-8805', 'H500-552901', 'p4', 'H500 Edge Gateway', 'c1', 'Spare Edge Gateway', 'spare', '2025-12-01', '2027-12-01', 'Plant A — Stores', 'healthy', NULL);

INSERT INTO service_requests
(id, org_id, request_no, customer_id, asset_id, asset_tag, contract_id, contract_no, priority, status, request_type, subject, description, reported_at, due_at, assignee)
VALUES
('sr1', @org, 'SR-9021', 'c3', 'a3', 'AST-8803', 'sc3', 'CNT-503', 'critical', 'in_progress', 'break_fix', 'Dock sorter controller fault — line stopped', 'Intermittent fault codes on X200; sorter jammed twice today.', '2026-04-03 08:15:00', '2026-04-03 16:15:00', 'Jordan Lee'),
('sr2', @org, 'SR-9022', 'c2', 'a2', 'AST-8802', 'sc2', 'CNT-502', 'high', 'assigned', 'inspection', 'Edge gateway latency alerts', 'Monitoring shows packet loss spikes overnight.', '2026-04-02 14:40:00', '2026-04-03 14:40:00', 'Casey Nguyen'),
('sr3', @org, 'SR-9023', 'c1', 'a1', 'AST-8801', 'sc1', 'CNT-501', 'medium', 'open', 'preventive', 'Quarterly Line 3 preventive maintenance', 'Scheduled PM per Gold Maintenance contract.', '2026-04-01 09:00:00', '2026-04-10 17:00:00', NULL),
('sr4', @org, 'SR-9018', 'c5', 'a4', 'AST-8804', 'sc4', 'CNT-504', 'low', 'resolved', 'break_fix', 'Pressure transmitter calibration drift', 'Readings off by 3 PSI; recalibrated on site.', '2026-03-28 11:20:00', '2026-03-29 17:00:00', 'Jordan Lee'),
('sr5', @org, 'SR-9024', 'c1', NULL, NULL, NULL, NULL, 'medium', 'open', 'install', 'Install spare H500 at Line 2', 'Customer requesting install of spare gateway during weekend window.', '2026-04-03 10:05:00', '2026-04-06 18:00:00', NULL);

INSERT INTO field_technicians (id, user_id, employee_no, skills_json, home_region, is_available, full_name) VALUES
('t1', '22222222-2222-2222-2222-222222222203', 'EMP-301', JSON_ARRAY('PLC', 'electrical'), 'West', 1, 'Jordan Lee'),
('t2', '22222222-2222-2222-2222-222222222204', 'EMP-302', JSON_ARRAY('networking', 'IoT'), 'Northwest', 1, 'Casey Nguyen');

INSERT INTO field_service_work_orders
(id, org_id, work_order_no, service_request_id, request_no, technician_id, technician_name, customer_name, status, priority, scheduled_start, scheduled_end, site_name)
VALUES
('wo1', @org, 'WO-4410', 'sr1', 'SR-9021', 't1', 'Jordan Lee', 'Harbor Logistics Co.', 'on_site', 'critical', '2026-04-03 09:00:00', '2026-04-03 13:00:00', 'Oakland Dock 7'),
('wo2', @org, 'WO-4411', 'sr2', 'SR-9022', 't2', 'Casey Nguyen', 'Cascade Healthcare', 'en_route', 'high', '2026-04-03 11:00:00', '2026-04-03 15:00:00', 'Seattle Campus B'),
('wo3', @org, 'WO-4412', 'sr3', 'SR-9023', 't1', 'Jordan Lee', 'Northwind Manufacturing', 'scheduled', 'medium', '2026-04-08 08:00:00', '2026-04-08 16:00:00', 'Plant A — Line 3'),
('wo4', @org, 'WO-4405', 'sr4', 'SR-9018', 't1', 'Jordan Lee', 'Lakeside Food Group', 'completed', 'low', '2026-03-29 09:00:00', '2026-03-29 12:00:00', 'Chicago Plant — Boiler Room');
