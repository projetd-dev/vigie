CREATE TABLE `alert` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`offer_id` integer,
	`type` text NOT NULL,
	`price_cents` integer,
	`reason` text NOT NULL,
	`sent_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`offer_id`) REFERENCES `offer`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `offer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`merchant` text NOT NULL,
	`url` text NOT NULL,
	`method` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `offer_product_idx` ON `offer` (`product_id`);--> statement-breakpoint
CREATE TABLE `price_check` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`offer_id` integer NOT NULL,
	`price_cents` integer,
	`old_price_cents` integer,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`available` integer,
	`checked_at` integer NOT NULL,
	`status` text NOT NULL,
	`error` text,
	FOREIGN KEY (`offer_id`) REFERENCES `offer`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `price_check_offer_date_idx` ON `price_check` (`offer_id`,`checked_at`);--> statement-breakpoint
CREATE TABLE `product` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`query` text NOT NULL,
	`external_id` text,
	`target_price_cents` integer,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
