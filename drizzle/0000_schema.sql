CREATE TYPE "public"."product_source" AS ENUM('openfoodfacts', 'openbeautyfacts', 'openproductsfacts', 'store');--> statement-breakpoint
CREATE TYPE "public"."restock_status" AS ENUM('open', 'confirmed', 'shipped', 'received');--> statement-breakpoint
CREATE TYPE "public"."sold_by" AS ENUM('piece', 'kg');--> statement-breakpoint
CREATE TYPE "public"."stock_reason" AS ENUM('initial', 'sale', 'sale_void', 'restock', 'correction');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('shopkeeper', 'supplier');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_provider_key" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ean" text,
	"owner_store_id" uuid,
	"name" text NOT NULL,
	"brand" text,
	"size" text,
	"sold_by" "sold_by" DEFAULT 'piece' NOT NULL,
	"source" "product_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_ean_unique" UNIQUE("ean"),
	CONSTRAINT "products_ean_format" CHECK ("products"."ean" ~ '^([0-9]{8}|[0-9]{13})$'),
	CONSTRAINT "products_shared_or_owned" CHECK (("products"."ean" is null) = ("products"."owner_store_id" is not null)),
	CONSTRAINT "products_name_not_blank" CHECK (btrim("products"."name") <> '')
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limits_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "restock_items" (
	"order_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"requested" numeric(12, 3) NOT NULL,
	"confirmed" numeric(12, 3),
	"received" numeric(12, 3),
	CONSTRAINT "restock_items_order_id_product_id_pk" PRIMARY KEY("order_id","product_id"),
	CONSTRAINT "restock_items_requested" CHECK ("restock_items"."requested" > 0),
	CONSTRAINT "restock_items_confirmed" CHECK ("restock_items"."confirmed" >= 0),
	CONSTRAINT "restock_items_received" CHECK ("restock_items"."received" >= 0)
);
--> statement-breakpoint
CREATE TABLE "restock_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "restock_orders_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1001 CACHE 1),
	"store_id" uuid NOT NULL,
	"status" "restock_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"shipped_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	CONSTRAINT "restock_orders_number_unique" UNIQUE("number"),
	CONSTRAINT "restock_orders_store_key" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE TABLE "sale_items" (
	"sale_id" uuid NOT NULL,
	"line" smallint NOT NULL,
	"store_id" uuid NOT NULL,
	"product_id" uuid,
	"name" text NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"unit_price" integer NOT NULL,
	"unit_cost" integer,
	"total" integer NOT NULL,
	CONSTRAINT "sale_items_sale_id_line_pk" PRIMARY KEY("sale_id","line"),
	CONSTRAINT "sale_items_quantity" CHECK ("sale_items"."quantity" > 0),
	CONSTRAINT "sale_items_price" CHECK ("sale_items"."unit_price" > 0 and "sale_items"."total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY NOT NULL,
	"store_id" uuid NOT NULL,
	"cashier_id" uuid,
	"total" integer NOT NULL,
	"cash_received" integer,
	"sold_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	CONSTRAINT "sales_store_key" UNIQUE("store_id","id"),
	CONSTRAINT "sales_total" CHECK ("sales"."total" > 0),
	CONSTRAINT "sales_cash" CHECK ("sales"."cash_received" >= "sales"."total")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"delta" numeric(12, 3) NOT NULL,
	"reason" "stock_reason" NOT NULL,
	"sale_id" uuid,
	"restock_order_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_delta" CHECK ("stock_movements"."delta" <> 0),
	CONSTRAINT "stock_movements_sale_reason" CHECK (("stock_movements"."reason" in ('sale', 'sale_void')) = ("stock_movements"."sale_id" is not null)),
	CONSTRAINT "stock_movements_restock_reason" CHECK (("stock_movements"."reason" = 'restock') = ("stock_movements"."restock_order_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "store_members" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"store_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_products" (
	"store_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"custom_name" text,
	"price" integer NOT NULL,
	"cost" integer,
	"stock" numeric(12, 3) DEFAULT 0 NOT NULL,
	"reorder_point" numeric(12, 3),
	"reorder_quantity" numeric(12, 3),
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_products_store_id_product_id_pk" PRIMARY KEY("store_id","product_id"),
	CONSTRAINT "store_products_price" CHECK ("store_products"."price" > 0),
	CONSTRAINT "store_products_cost" CHECK ("store_products"."cost" >= 0),
	CONSTRAINT "store_products_reorder" CHECK (("store_products"."reorder_point" is null and "store_products"."reorder_quantity" is null)
        or ("store_products"."reorder_point" is not null and "store_products"."reorder_quantity" is not null
          and "store_products"."reorder_point" >= 0 and "store_products"."reorder_quantity" > 0))
);
--> statement-breakpoint
CREATE TABLE "stores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"address" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role" "user_role" DEFAULT 'shopkeeper' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_owner_store_id_stores_id_fk" FOREIGN KEY ("owner_store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restock_items" ADD CONSTRAINT "restock_items_store_id_order_id_restock_orders_store_id_id_fk" FOREIGN KEY ("store_id","order_id") REFERENCES "public"."restock_orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restock_items" ADD CONSTRAINT "restock_items_store_id_product_id_store_products_store_id_product_id_fk" FOREIGN KEY ("store_id","product_id") REFERENCES "public"."store_products"("store_id","product_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restock_orders" ADD CONSTRAINT "restock_orders_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_store_id_sale_id_sales_store_id_id_fk" FOREIGN KEY ("store_id","sale_id") REFERENCES "public"."sales"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_store_id_product_id_store_products_store_id_product_id_fk" FOREIGN KEY ("store_id","product_id") REFERENCES "public"."store_products"("store_id","product_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_cashier_id_users_id_fk" FOREIGN KEY ("cashier_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_store_id_product_id_store_products_store_id_product_id_fk" FOREIGN KEY ("store_id","product_id") REFERENCES "public"."store_products"("store_id","product_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_store_id_sale_id_sales_store_id_id_fk" FOREIGN KEY ("store_id","sale_id") REFERENCES "public"."sales"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_store_id_restock_order_id_restock_orders_store_id_id_fk" FOREIGN KEY ("store_id","restock_order_id") REFERENCES "public"."restock_orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "products_owner_idx" ON "products" USING btree ("owner_store_id");--> statement-breakpoint
CREATE INDEX "restock_items_product_idx" ON "restock_items" USING btree ("store_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "restock_orders_one_open" ON "restock_orders" USING btree ("store_id") WHERE "restock_orders"."status" = 'open';--> statement-breakpoint
CREATE INDEX "restock_orders_status_idx" ON "restock_orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "sale_items_product_idx" ON "sale_items" USING btree ("store_id","product_id");--> statement-breakpoint
CREATE INDEX "sales_store_sold_idx" ON "sales" USING btree ("store_id","sold_at");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "stock_movements_product_idx" ON "stock_movements" USING btree ("store_id","product_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_sale_key" ON "stock_movements" USING btree ("sale_id","product_id","reason") WHERE "stock_movements"."sale_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_restock_key" ON "stock_movements" USING btree ("restock_order_id","product_id") WHERE "stock_movements"."restock_order_id" is not null;--> statement-breakpoint
CREATE INDEX "store_members_store_idx" ON "store_members" USING btree ("store_id");--> statement-breakpoint
CREATE INDEX "store_products_product_idx" ON "store_products" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");