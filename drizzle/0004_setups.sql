CREATE TABLE `setup_proposals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`base_revision` integer NOT NULL,
	`setup` text NOT NULL,
	`status` text DEFAULT 'waiting' NOT NULL,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "setup_proposals_status" CHECK("setup_proposals"."status" in ('waiting', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE INDEX `setup_proposals_user` ON `setup_proposals` (`user_id`);--> statement-breakpoint
CREATE TABLE `setup_revisions` (
	`user_id` integer NOT NULL,
	`revision` integer NOT NULL,
	`setup` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `revision`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
