ALTER TABLE `setup_proposals` ADD `request_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `setup_proposals_user_request` ON `setup_proposals` (`user_id`,`request_id`);