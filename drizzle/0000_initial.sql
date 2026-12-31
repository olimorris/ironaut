CREATE TABLE `installation` (
	`id` integer PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "installation_has_one_row" CHECK("installation"."id" = 1)
);
