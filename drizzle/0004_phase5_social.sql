CREATE TABLE `conversation_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`note` text
);
--> statement-breakpoint
CREATE INDEX `conversation_log_date_idx` ON `conversation_log` (`date`);--> statement-breakpoint
CREATE TABLE `opportunity` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'idea' NOT NULL,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reflection` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`setting` text NOT NULL,
	`rating` integer DEFAULT 2 NOT NULL,
	`note` text,
	`created_at` text NOT NULL
);
