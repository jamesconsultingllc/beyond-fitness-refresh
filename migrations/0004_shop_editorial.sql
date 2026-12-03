-- Register Shop once. Never overwrite an existing owner's page or version.
INSERT OR IGNORE INTO pages (id, title, slug, existing, draft_json, draft_revision, live_version, navigation, created_at, updated_at)
VALUES ('shop', 'Shop', '/shop', 1, NULL, 0, 1, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT OR IGNORE INTO page_versions (page_id, version, content_json, published_at, published_by)
VALUES ('shop', 1, '{"title":"Shop","slug":"/shop","description":"Shop Beyond Physical Fitness gear and nutrition products.","navigation":false,"sections":[{"id":"shop-header","type":"header","eyebrow":"Shop","title":"The BPF store","intro":"Gear and essentials to fuel your training."},{"id":"shop-products","type":"commerce"}]}', CURRENT_TIMESTAMP, 'migration');