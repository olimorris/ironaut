INSERT INTO workout_sessions (user_id, id, date, started_at, setup_day) VALUES
	(1, '00000000-0000-4000-8000-000000000001', '2026-12-31', 1798740000000, 'push'),
	(2, '00000000-0000-4000-8000-000000000001', '2027-01-01', 1798761600000, 'made-up-day');

INSERT INTO workout_sets (user_id, id, session_id, exercise, equipment, position, weight_kg, full_reps, partial_reps, rest_pause_reps, is_warmup, reached_failure, setup_revision, completed_at) VALUES
	(1, '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'bench-press', 'made-up-equipment-1', 1, 40, 10, 0, 0, 1, 0, 2, 1798740060000),
	(1, '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'bench-press', 'made-up-equipment-1', 1, 62.5, 8, 2, 3, 0, 1, 2, 1798740240000),
	(2, '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'removed-exercise', 'removed-equipment', 3, 0, 12, 0, 0, 0, 0, 1, 1798761720000);
