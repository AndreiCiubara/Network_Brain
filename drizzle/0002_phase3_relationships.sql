CREATE TABLE `intro_dismissal` (
	`person_a_id` integer NOT NULL,
	`person_b_id` integer NOT NULL,
	`dismissed_at` text NOT NULL,
	PRIMARY KEY(`person_a_id`, `person_b_id`),
	FOREIGN KEY (`person_a_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_b_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `relationship_pair_unique` ON `relationship` (`person_a_id`,`person_b_id`);--> statement-breakpoint
CREATE INDEX `relationship_person_b_idx` ON `relationship` (`person_b_id`);