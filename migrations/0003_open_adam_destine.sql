CREATE TABLE `collect_run` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`ran_at` integer NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`offers_kept` integer DEFAULT 0 NOT NULL,
	`trigger` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `collect_run_product_idx` ON `collect_run` (`product_id`,`ran_at`);--> statement-breakpoint
ALTER TABLE `price_check` ADD `promo` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `offer_product_merchant_uq` ON `offer` (`product_id`,`merchant`);