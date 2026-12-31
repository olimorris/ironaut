INSERT INTO users (id, username, username_key, email, role, password_hash, created_at) VALUES
	(1, 'Ann', 'ann', 'ann@example.com', 'admin', '$argon2id$v=19$m=19456,t=2,p=1$bWFkZS11cC1zYWx0$bWFkZS11cC1oYXNo', 1798675200000),
	(2, 'Zoë', 'zoë', NULL, 'member', '$argon2id$v=19$m=19456,t=2,p=1$bWFkZS11cC1zYWx0$bWFkZS11cC1oYXNo', 1798675260000);

INSERT INTO sessions (token_hash, user_id, created_at, last_used_at) VALUES
	('made-up-session-1', 1, 1798675200000, 1798761600000),
	('made-up-session-2', 2, 1798675260000, 1798675260000);

INSERT INTO known_devices (token_hash, user_id, last_sign_in_at) VALUES
	('made-up-device', 1, 1798675200000),
	('made-up-device', 2, 1798675260000);

INSERT INTO sign_in_limits ("key", wrong_guesses, last_guess_at, wait_until) VALUES
	('made-up-limit-1', 1, 1798675200000, NULL),
	('made-up-limit-2', 5, 1798675200000, 1798675230000);
