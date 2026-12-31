CREATE TABLE `workout_set_versions` (
	`user_id` integer NOT NULL,
	`set_id` text NOT NULL,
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
	`is_removed` integer NOT NULL,
	`edited_at` integer,
	`received_at` integer,
	PRIMARY KEY(`user_id`, `set_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`set_id`) REFERENCES `workout_sets`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `workout_sets` ADD `is_removed` integer DEFAULT false NOT NULL;