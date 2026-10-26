CREATE TABLE `calendar_candidate` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`google_event_id` text NOT NULL,
	`date` text NOT NULL,
	`title` text NOT NULL,
	`person_ids` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calendar_candidate_event_unique` ON `calendar_candidate` (`google_event_id`);--> statement-breakpoint
ALTER TABLE `person` ADD `company` text;--> statement-breakpoint
ALTER TABLE `person` ADD `position` text;