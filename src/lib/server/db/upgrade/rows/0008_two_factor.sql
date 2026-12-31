INSERT INTO authenticators (user_id, "key", created_at, enabled_at, last_period) VALUES
	(1, 'MADEUPKEYMADEUPKEYMADEUPKEYMADEU', 1798675200000, 1798675260000, 59955842),
	(2, 'MADEUPKEYTWOMADEUPKEYTWOMADEUPKE', 1798675260000, NULL, NULL);

INSERT INTO recovery_codes (user_id, code_hash) VALUES
	(1, 'made-up-recovery-code-1'),
	(1, 'made-up-recovery-code-2');

INSERT INTO pending_sign_ins (token_hash, user_id, created_at) VALUES
	('made-up-pending-sign-in', 1, 1798675320000);
