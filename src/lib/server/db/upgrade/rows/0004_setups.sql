INSERT INTO setup_revisions (user_id, revision, setup, created_at) VALUES
	(1, 1, '{"schema":"ironaut/1","name":"Made-up setup"}', 1798675200000),
	(1, 2, '{"schema":"ironaut/1","name":"Made-up setup, changed"}', 1798761600000),
	(2, 1, '{"schema":"ironaut/1","name":"Made-up setup"}', 1798675260000);

INSERT INTO setup_proposals (id, user_id, base_revision, setup, status, created_at, decided_at) VALUES
	(1, 1, 1, '{"schema":"ironaut/1","name":"Made-up setup, changed"}', 'approved', 1798675200000, 1798761600000),
	(2, 1, 2, '{"schema":"ironaut/1","name":"Made-up setup, again"}', 'waiting', 1798761660000, NULL),
	(3, 2, 1, '{"schema":"ironaut/1","name":"Made-up setup, rejected"}', 'rejected', 1798675260000, 1798675320000);
