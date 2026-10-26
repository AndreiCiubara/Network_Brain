CREATE TABLE `circle` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`description` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `circle_name_unique` ON `circle` (lower("name"));--> statement-breakpoint
CREATE TABLE `contact_handle` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`person_id` integer NOT NULL,
	`kind` text NOT NULL,
	`value` text NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `contact_handle_person_idx` ON `contact_handle` (`person_id`);--> statement-breakpoint
CREATE TABLE `event_invitee` (
	`event_plan_id` integer NOT NULL,
	`person_id` integer NOT NULL,
	`status` text DEFAULT 'suggested' NOT NULL,
	PRIMARY KEY(`event_plan_id`, `person_id`),
	FOREIGN KEY (`event_plan_id`) REFERENCES `event_plan`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `event_plan` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`date` text,
	`status` text DEFAULT 'idea' NOT NULL,
	`note` text
);
--> statement-breakpoint
CREATE TABLE `interaction` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`note` text,
	`location` text,
	`source` text DEFAULT 'manual' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `interaction_date_idx` ON `interaction` (`date`);--> statement-breakpoint
CREATE TABLE `interaction_participant` (
	`interaction_id` integer NOT NULL,
	`person_id` integer NOT NULL,
	PRIMARY KEY(`interaction_id`, `person_id`),
	FOREIGN KEY (`interaction_id`) REFERENCES `interaction`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `interaction_participant_person_idx` ON `interaction_participant` (`person_id`);--> statement-breakpoint
CREATE TABLE `person` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`display_name` text NOT NULL,
	`full_name` text,
	`nickname` text,
	`tier` integer,
	`gender` text,
	`birthday` text,
	`city` text,
	`how_met` text,
	`description` text,
	`interests` text DEFAULT '[]' NOT NULL,
	`is_family` integer DEFAULT false NOT NULL,
	`is_promotion_candidate` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	CONSTRAINT "person_tier_check" CHECK("person"."tier" IS NULL OR "person"."tier" BETWEEN 1 AND 4)
);
--> statement-breakpoint
CREATE TABLE `person_circle` (
	`person_id` integer NOT NULL,
	`circle_id` integer NOT NULL,
	PRIMARY KEY(`person_id`, `circle_id`),
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`circle_id`) REFERENCES `circle`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `relationship` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`person_a_id` integer NOT NULL,
	`person_b_id` integer NOT NULL,
	`kind` text DEFAULT 'friends' NOT NULL,
	`strength` integer DEFAULT 2 NOT NULL,
	`note` text,
	FOREIGN KEY (`person_a_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_b_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "relationship_strength_check" CHECK("relationship"."strength" BETWEEN 1 AND 3),
	CONSTRAINT "relationship_distinct_check" CHECK("relationship"."person_a_id" <> "relationship"."person_b_id")
);
--> statement-breakpoint
CREATE TABLE `tier_change_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`person_id` integer NOT NULL,
	`from_tier` integer,
	`to_tier` integer,
	`changed_at` text NOT NULL,
	`reason` text,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tier_change_log_person_idx` ON `tier_change_log` (`person_id`);