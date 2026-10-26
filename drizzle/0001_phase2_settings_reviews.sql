CREATE TABLE `setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `weekly_review` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`completed_at` text NOT NULL,
	`week` text NOT NULL,
	`ping_ids` text DEFAULT '[]' NOT NULL,
	`one_on_one_id` integer,
	`note` text,
	FOREIGN KEY (`one_on_one_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `weekly_review_week_idx` ON `weekly_review` (`week`);