-- Every stock change is a row in stock_movements; this keeps the count in step.
CREATE FUNCTION apply_stock_movement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE store_products
  SET stock = stock + NEW.delta, updated_at = now()
  WHERE store_id = NEW.store_id AND product_id = NEW.product_id;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER stock_movements_apply AFTER INSERT ON stock_movements
FOR EACH ROW EXECUTE FUNCTION apply_stock_movement();
--> statement-breakpoint
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
--> statement-breakpoint
CREATE TRIGGER stock_movements_append_only BEFORE UPDATE OR DELETE ON stock_movements
FOR EACH ROW EXECUTE FUNCTION forbid_change();
--> statement-breakpoint
-- The count can only change from inside the trigger above.
CREATE FUNCTION protect_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.stock <> 0
    OR TG_OP = 'UPDATE' AND NEW.stock <> OLD.stock AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'stock changes only through stock_movements';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER store_products_protect_stock BEFORE INSERT OR UPDATE ON store_products
FOR EACH ROW EXECUTE FUNCTION protect_stock();
