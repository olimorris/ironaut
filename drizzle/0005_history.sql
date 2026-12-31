CREATE TABLE `workout_sessions` (
	`user_id` integer NOT NULL,
	`id` text NOT NULL,
	`date` text NOT NULL,
	`started_at` integer NOT NULL,
	`setup_day` text NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `workout_sessions_user_date` ON `workout_sessions` (`user_id`,`date`);--> statement-breakpoint
CREATE TABLE `workout_sets` (
	`user_id` integer NOT NULL,
	`id` text NOT NULL,
	`session_id` text NOT NULL,
	`exercise` text NOT NULL,
	`equipment` text NOT NULL,
	`position` integer NOT NULL,
	`weight_kg` real NOT NULL,
	`full_reps` integer NOT NULL,
	`partial_reps` integer NOT NULL,
	`rest_pause_reps` integer NOT NULL,
	`is_warmup` integer NOT NULL,
	`reached_failure` integer NOT NULL,
	`setup_revision` integer NOT NULL,
	`completed_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`session_id`) REFERENCES `workout_sessions`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `workout_sets_user_session` ON `workout_sets` (`user_id`,`session_id`);--> statement-breakpoint
CREATE INDEX `workout_sets_user_exercise` ON `workout_sets` (`user_id`,`exercise`);