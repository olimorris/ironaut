INSERT INTO connections (id, user_id, app_id, app_name, scope, created_at, last_used_at) VALUES
	('made-up-connection-1', 1, 'https://app.example.org/details.json', 'Made-up app', 'ironaut:read', 1798675200000, 1798761600000),
	('made-up-connection-2', 2, 'https://app.example.org/details.json', 'Made-up app', 'ironaut:read ironaut:propose', 1798675260000, 1798675260000);

INSERT INTO connection_tokens (token_hash, connection_id, kind, expires_at, used_at, details) VALUES
	('made-up-code', 'made-up-connection-1', 'code', 1798675500000, 1798675210000, '{"scope":"ironaut:read"}'),
	('made-up-access-token', 'made-up-connection-1', 'access', 1798678800000, NULL, '{"scope":"ironaut:read"}'),
	('made-up-refresh-token', 'made-up-connection-2', 'refresh', 1806537600000, NULL, '{"scope":"ironaut:read ironaut:propose"}');
