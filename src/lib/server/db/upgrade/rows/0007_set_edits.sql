-- Person 1 corrected one set and removed another. Person 2 has never edited one.
INSERT INTO workout_set_versions (user_id, set_id, id, session_id, exercise, equipment, position, weight_kg, full_reps, partial_reps, rest_pause_reps, is_warmup, reached_failure, setup_revision, completed_at, is_removed, edited_at, received_at) VALUES
	(1, '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'bench-press', 'made-up-equipment-1', 1, 40, 10, 0, 0, 1, 0, 2, 1798740060000, 0, NULL, NULL),
	(1, '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000001', 'bench-press', 'made-up-equipment-1', 1, 42.5, 9, 0, 0, 1, 0, 2, 1798740060000, 0, 1798740300000, 1798740301000),
	(1, '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'bench-press', 'made-up-equipment-1', 1, 62.5, 8, 2, 3, 0, 1, 2, 1798740240000, 0, NULL, NULL),
	(1, '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000001', 'bench-press', 'made-up-equipment-1', 1, 62.5, 8, 2, 3, 0, 1, 2, 1798740240000, 1, 1798740360000, 1798740361000);

UPDATE workout_sets SET weight_kg = 42.5, full_reps = 9 WHERE user_id = 1 AND id = '00000000-0000-4000-8000-000000000011';
UPDATE workout_sets SET is_removed = 1 WHERE user_id = 1 AND id = '00000000-0000-4000-8000-000000000012';
