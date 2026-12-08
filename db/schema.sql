-- Garment supply chain database schema (PostgreSQL / Neon)
-- Safe to run more than once.
--
-- Flow: design (2972/1..n) -> cloth order (vendor -> designer) -> stitch order (tailor, sizes)
--       -> received pieces -> reserved for a customer order (dispatch pending) or free stock
--       -> dispatch (bill) -> payment.
-- An "item" is always: design variant + category + size.

CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  name           TEXT NOT NULL,
  username       TEXT NOT NULL UNIQUE,
  pass_hash      TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('admin', 'staff')),
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  failed_logins  INT NOT NULL DEFAULT 0,
  locked_until   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS customers (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  city        TEXT,
  phone       TEXT,
  gstin       TEXT,
  notes       TEXT,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS customers_name_uq ON customers (lower(name));

-- Cloth suppliers, design (job work) vendors and tailors.
CREATE TABLE IF NOT EXISTS vendors (
  id          SERIAL PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('cloth', 'design', 'tailor')),
  name        TEXT NOT NULL,
  phone       TEXT,
  address     TEXT,
  gstin       TEXT,
  notes       TEXT,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS vendors_kind_name_uq ON vendors (kind, lower(name));

CREATE TABLE IF NOT EXISTS categories (
  id      SERIAL PRIMARY KEY,
  name    TEXT NOT NULL,
  sort    INT NOT NULL DEFAULT 0,
  active  BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX IF NOT EXISTS categories_name_uq ON categories (lower(name));

CREATE TABLE IF NOT EXISTS designs (
  id           SERIAL PRIMARY KEY,
  design_no    INT NOT NULL UNIQUE CHECK (design_no > 0),
  name         TEXT,
  fabric       TEXT,
  category_id  INT REFERENCES categories(id),
  notes        TEXT,
  created_by   INT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2972/1, 2972/2 ... one row per colour.
CREATE TABLE IF NOT EXISTS design_variants (
  id          SERIAL PRIMARY KEY,
  design_id   INT NOT NULL REFERENCES designs(id) ON DELETE CASCADE,
  variant_no  INT NOT NULL CHECK (variant_no > 0),
  colour      TEXT,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (design_id, variant_no)
);

-- Selling rate per piece for a design in a category (admin only).
CREATE TABLE IF NOT EXISTS design_rates (
  design_id    INT NOT NULL REFERENCES designs(id) ON DELETE CASCADE,
  category_id  INT NOT NULL REFERENCES categories(id),
  rate         NUMERIC(12,2) NOT NULL CHECK (rate >= 0),
  PRIMARY KEY (design_id, category_id)
);

-- Cloth order to a cloth vendor; the vendor sends the cloth straight to the design vendor.
CREATE TABLE IF NOT EXISTS cloth_orders (
  id                SERIAL PRIMARY KEY,
  order_no          TEXT NOT NULL UNIQUE,
  order_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  cloth_vendor_id   INT NOT NULL REFERENCES vendors(id),
  fabric            TEXT,
  design_vendor_id  INT REFERENCES vendors(id),
  status            TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered', 'at_designer', 'received', 'cancelled')),
  job_no            TEXT,
  challan_no        TEXT,
  sent_date         DATE,
  design_days       INT,
  design_due        DATE,
  received_date     DATE,
  notes             TEXT,
  created_by        INT REFERENCES users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Metres and planned pieces per variant and category.
CREATE TABLE IF NOT EXISTS cloth_order_lines (
  id              SERIAL PRIMARY KEY,
  cloth_order_id  INT NOT NULL REFERENCES cloth_orders(id) ON DELETE CASCADE,
  variant_id      INT NOT NULL REFERENCES design_variants(id),
  category_id     INT NOT NULL REFERENCES categories(id),
  meters          NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (meters >= 0),
  pcs             INT NOT NULL DEFAULT 0 CHECK (pcs >= 0),
  UNIQUE (cloth_order_id, variant_id, category_id)
);
CREATE INDEX IF NOT EXISTS cloth_order_lines_item_idx ON cloth_order_lines (variant_id, category_id);

-- Stitch order (cutting slip) given to a tailor.
CREATE TABLE IF NOT EXISTS stitch_orders (
  id              SERIAL PRIMARY KEY,
  slip_no         TEXT NOT NULL UNIQUE,
  tailor_id       INT NOT NULL REFERENCES vendors(id),
  cloth_order_id  INT REFERENCES cloth_orders(id),
  issue_date      DATE NOT NULL DEFAULT CURRENT_DATE,
  days            INT NOT NULL DEFAULT 0 CHECK (days >= 0),
  due_date        DATE NOT NULL,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'cancelled')),
  notes           TEXT,
  created_by      INT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stitch_orders_status_idx ON stitch_orders (status, due_date);

CREATE TABLE IF NOT EXISTS stitch_lines (
  id               SERIAL PRIMARY KEY,
  stitch_order_id  INT NOT NULL REFERENCES stitch_orders(id) ON DELETE CASCADE,
  variant_id       INT NOT NULL REFERENCES design_variants(id),
  category_id      INT NOT NULL REFERENCES categories(id),
  size             INT NOT NULL CHECK (size BETWEEN 30 AND 50 AND size % 2 = 0),
  qty              INT NOT NULL CHECK (qty > 0),
  UNIQUE (stitch_order_id, variant_id, category_id, size)
);
CREATE INDEX IF NOT EXISTS stitch_lines_item_idx ON stitch_lines (variant_id, category_id, size);

CREATE TABLE IF NOT EXISTS stitch_receipts (
  id               SERIAL PRIMARY KEY,
  stitch_order_id  INT NOT NULL REFERENCES stitch_orders(id) ON DELETE CASCADE,
  received_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  notes            TEXT,
  created_by       INT REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stitch_receipt_lines (
  id           SERIAL PRIMARY KEY,
  receipt_id   INT NOT NULL REFERENCES stitch_receipts(id) ON DELETE CASCADE,
  variant_id   INT NOT NULL REFERENCES design_variants(id),
  category_id  INT NOT NULL REFERENCES categories(id),
  size         INT NOT NULL CHECK (size BETWEEN 30 AND 50 AND size % 2 = 0),
  qty          INT NOT NULL CHECK (qty > 0)
);
CREATE INDEX IF NOT EXISTS stitch_receipt_lines_item_idx ON stitch_receipt_lines (variant_id, category_id, size);

-- Opening stock and manual corrections (qty may be negative).
CREATE TABLE IF NOT EXISTS stock_moves (
  id           SERIAL PRIMARY KEY,
  variant_id   INT NOT NULL REFERENCES design_variants(id),
  category_id  INT NOT NULL REFERENCES categories(id),
  size         INT NOT NULL CHECK (size BETWEEN 30 AND 50 AND size % 2 = 0),
  qty          INT NOT NULL CHECK (qty <> 0),
  reason       TEXT NOT NULL CHECK (reason IN ('opening', 'adjust')),
  note         TEXT,
  created_by   INT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_moves_item_idx ON stock_moves (variant_id, category_id, size);

CREATE TABLE IF NOT EXISTS customer_orders (
  id           SERIAL PRIMARY KEY,
  order_no     TEXT NOT NULL UNIQUE,
  customer_id  INT NOT NULL REFERENCES customers(id),
  order_date   DATE NOT NULL DEFAULT CURRENT_DATE,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cancelled')),
  notes        TEXT,
  created_by   INT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customer_orders_customer_idx ON customer_orders (customer_id, order_date DESC);

-- allocated = pieces set aside for this line (includes pieces already dispatched).
-- ready to dispatch = allocated - dispatched; still to make = qty - allocated.
CREATE TABLE IF NOT EXISTS order_lines (
  id           SERIAL PRIMARY KEY,
  order_id     INT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
  variant_id   INT NOT NULL REFERENCES design_variants(id),
  category_id  INT NOT NULL REFERENCES categories(id),
  size         INT NOT NULL CHECK (size BETWEEN 30 AND 50 AND size % 2 = 0),
  qty          INT NOT NULL CHECK (qty > 0),
  rate         NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  allocated    INT NOT NULL DEFAULT 0 CHECK (allocated >= 0),
  CHECK (allocated <= qty),
  UNIQUE (order_id, variant_id, category_id, size)
);
CREATE INDEX IF NOT EXISTS order_lines_item_idx ON order_lines (variant_id, category_id, size);

CREATE TABLE IF NOT EXISTS dispatches (
  id             SERIAL PRIMARY KEY,
  bill_no        TEXT NOT NULL UNIQUE,
  customer_id    INT NOT NULL REFERENCES customers(id),
  dispatch_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  transport      TEXT,
  lr_no          TEXT,
  notes          TEXT,
  total          NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_by     INT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dispatches_customer_idx ON dispatches (customer_id, dispatch_date DESC);

CREATE TABLE IF NOT EXISTS dispatch_lines (
  id             SERIAL PRIMARY KEY,
  dispatch_id    INT NOT NULL REFERENCES dispatches(id) ON DELETE CASCADE,
  order_line_id  INT NOT NULL REFERENCES order_lines(id),
  qty            INT NOT NULL CHECK (qty > 0),
  rate           NUMERIC(12,2) NOT NULL DEFAULT 0,
  amount         NUMERIC(14,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS dispatch_lines_line_idx ON dispatch_lines (order_line_id);

CREATE TABLE IF NOT EXISTS payments (
  id           SERIAL PRIMARY KEY,
  customer_id  INT NOT NULL REFERENCES customers(id),
  pay_date     DATE NOT NULL DEFAULT CURRENT_DATE,
  amount       NUMERIC(14,2) NOT NULL CHECK (amount <> 0),
  mode         TEXT,
  ref          TEXT,
  note         TEXT,
  created_by   INT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_customer_idx ON payments (customer_id, pay_date);

CREATE TABLE IF NOT EXISTS audit_log (
  id          SERIAL PRIMARY KEY,
  user_id     INT REFERENCES users(id),
  action      TEXT NOT NULL,
  entity      TEXT,
  entity_id   INT,
  details     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log (created_at DESC);

-- Raises a readable error inside a transaction when a rule is broken (used as a last check).
CREATE OR REPLACE FUNCTION scm_assert(ok boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT ok THEN RAISE EXCEPTION '%', msg USING ERRCODE = 'P0001'; END IF;
END $$;

-- ---------- Views ----------

CREATE OR REPLACE VIEW variant_info AS
SELECT v.id, v.design_id, d.design_no, v.variant_no, d.design_no || '/' || v.variant_no AS code,
       v.colour, d.name AS design_name, d.fabric, d.category_id AS default_category_id, v.active
FROM design_variants v JOIN designs d ON d.id = v.design_id;

-- One row per order line with dispatched / ready / still-to-make quantities.
CREATE OR REPLACE VIEW line_status AS
SELECT ol.id, ol.order_id, ol.variant_id, ol.category_id, ol.size, ol.qty, ol.rate, ol.allocated,
       coalesce(d.q, 0)::int AS dispatched,
       (ol.allocated - coalesce(d.q, 0))::int AS ready,
       CASE WHEN o.status = 'open' THEN ol.qty - ol.allocated ELSE 0 END AS to_make,
       CASE WHEN o.status = 'open' THEN ol.qty - coalesce(d.q, 0) ELSE 0 END AS pending,
       o.customer_id, o.order_no, o.order_date, o.status AS order_status
FROM order_lines ol
JOIN customer_orders o ON o.id = ol.order_id
LEFT JOIN (SELECT order_line_id, sum(qty) AS q FROM dispatch_lines GROUP BY 1) d ON d.order_line_id = ol.id;

-- Finished pieces per item: made (received from tailors + opening/adjustments),
-- allocated to customer orders, dispatched, and free (unreserved) stock.
CREATE OR REPLACE VIEW item_stock AS
WITH made AS (
  SELECT variant_id, category_id, size, sum(qty)::int AS q FROM (
    SELECT variant_id, category_id, size, qty FROM stitch_receipt_lines
    UNION ALL
    SELECT variant_id, category_id, size, qty FROM stock_moves
  ) m GROUP BY 1, 2, 3
), alloc AS (
  SELECT variant_id, category_id, size, sum(allocated)::int AS a, sum(dispatched)::int AS d
  FROM line_status GROUP BY 1, 2, 3
)
SELECT coalesce(m.variant_id, a.variant_id) AS variant_id,
       coalesce(m.category_id, a.category_id) AS category_id,
       coalesce(m.size, a.size) AS size,
       coalesce(m.q, 0) AS made,
       coalesce(a.a, 0) AS allocated,
       coalesce(a.d, 0) AS dispatched,
       coalesce(m.q, 0) - coalesce(a.a, 0) AS free,
       coalesce(m.q, 0) - coalesce(a.d, 0) AS in_hand
FROM made m
FULL JOIN alloc a ON a.variant_id = m.variant_id AND a.category_id = m.category_id AND a.size = m.size;

-- Pieces with tailors: issued minus received, per stitch order and item.
CREATE OR REPLACE VIEW stitch_status AS
WITH iss AS (
  SELECT stitch_order_id, variant_id, category_id, size, sum(qty)::int AS q FROM stitch_lines GROUP BY 1, 2, 3, 4
), rec AS (
  SELECT r.stitch_order_id, l.variant_id, l.category_id, l.size, sum(l.qty)::int AS q
  FROM stitch_receipt_lines l JOIN stitch_receipts r ON r.id = l.receipt_id GROUP BY 1, 2, 3, 4
)
SELECT coalesce(i.stitch_order_id, r.stitch_order_id) AS stitch_order_id,
       coalesce(i.variant_id, r.variant_id) AS variant_id,
       coalesce(i.category_id, r.category_id) AS category_id,
       coalesce(i.size, r.size) AS size,
       coalesce(i.q, 0) AS issued,
       coalesce(r.q, 0) AS received,
       CASE WHEN s.status = 'open' THEN greatest(coalesce(i.q, 0) - coalesce(r.q, 0), 0) ELSE 0 END AS pending
FROM iss i
FULL JOIN rec r ON r.stitch_order_id = i.stitch_order_id AND r.variant_id = i.variant_id AND r.category_id = i.category_id AND r.size = i.size
JOIN stitch_orders s ON s.id = coalesce(i.stitch_order_id, r.stitch_order_id);

-- Cloth order lines with pieces already given to tailors.
CREATE OR REPLACE VIEW cloth_line_status AS
SELECT cl.*, co.status, co.order_no, co.cloth_vendor_id, co.design_vendor_id,
       coalesce(s.q, 0)::int AS issued,
       CASE WHEN co.status = 'cancelled' THEN 0 ELSE greatest(cl.pcs - coalesce(s.q, 0), 0) END AS to_issue
FROM cloth_order_lines cl
JOIN cloth_orders co ON co.id = cl.cloth_order_id
LEFT JOIN (
  SELECT so.cloth_order_id, sl.variant_id, sl.category_id, sum(sl.qty) AS q
  FROM stitch_lines sl JOIN stitch_orders so ON so.id = sl.stitch_order_id
  WHERE so.cloth_order_id IS NOT NULL AND so.status <> 'cancelled'
  GROUP BY 1, 2, 3
) s ON s.cloth_order_id = cl.cloth_order_id AND s.variant_id = cl.variant_id AND s.category_id = cl.category_id;

-- Demand vs supply per variant + category (cloth planning).
CREATE OR REPLACE VIEW item_plan AS
WITH demand AS (
  SELECT variant_id, category_id,
         sum(CASE WHEN order_status = 'open' THEN qty ELSE dispatched END)::int AS ordered,
         sum(pending)::int AS pending
  FROM line_status GROUP BY 1, 2
), cloth AS (
  -- Planned pieces, or more if the tailor was given more than planned.
  SELECT variant_id, category_id, sum(greatest(pcs, issued))::int AS q
  FROM cloth_line_status WHERE status <> 'cancelled' GROUP BY 1, 2
), loose AS (
  -- Stitch orders not linked to a cloth order still count as supply.
  SELECT sl.variant_id, sl.category_id, sum(sl.qty)::int AS q
  FROM stitch_lines sl JOIN stitch_orders so ON so.id = sl.stitch_order_id
  WHERE so.cloth_order_id IS NULL AND so.status <> 'cancelled' GROUP BY 1, 2
), moves AS (
  SELECT variant_id, category_id, sum(qty)::int AS q FROM stock_moves GROUP BY 1, 2
), keys AS (
  SELECT variant_id, category_id FROM demand
  UNION SELECT variant_id, category_id FROM cloth
  UNION SELECT variant_id, category_id FROM loose
  UNION SELECT variant_id, category_id FROM moves
)
SELECT k.variant_id, k.category_id,
       coalesce(d.ordered, 0) AS ordered,
       coalesce(d.pending, 0) AS pending,
       coalesce(c.q, 0) + coalesce(l.q, 0) + coalesce(m.q, 0) AS supply,
       greatest(coalesce(d.ordered, 0) - (coalesce(c.q, 0) + coalesce(l.q, 0) + coalesce(m.q, 0)), 0) AS short
FROM keys k
LEFT JOIN demand d ON d.variant_id = k.variant_id AND d.category_id = k.category_id
LEFT JOIN cloth c ON c.variant_id = k.variant_id AND c.category_id = k.category_id
LEFT JOIN loose l ON l.variant_id = k.variant_id AND l.category_id = k.category_id
LEFT JOIN moves m ON m.variant_id = k.variant_id AND m.category_id = k.category_id;

-- Starting categories (only if none yet).
INSERT INTO categories (name, sort)
SELECT * FROM (VALUES ('Kurta', 1), ('Jacket', 2), ('Jacket Kurta', 3), ('Jodhpuri', 4), ('Shirt', 5)) v(name, sort)
WHERE NOT EXISTS (SELECT 1 FROM categories);
