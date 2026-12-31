CREATE TABLE `custom_exercises` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`equipment` text NOT NULL,
	`main_muscles` text NOT NULL,
	`secondary_muscles` text NOT NULL,
	`is_hidden` integer DEFAULT false NOT NULL,
	`request_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `custom_exercises_user_request` ON `custom_exercises` (`user_id`,`request_id`);