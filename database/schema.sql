-- Campus Store POS Kiosk — MariaDB / MySQL schema
-- Run as an admin account (the setup script does this for you):
--   sudo mysql campus_kiosk < database/schema.sql

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name     VARCHAR(100) NOT NULL,
  role          ENUM('admin', 'cashier') NOT NULL DEFAULT 'cashier',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS products (
  id         VARCHAR(32)  PRIMARY KEY,
  name       VARCHAR(100) NOT NULL,
  price      DECIMAL(10,2) NOT NULL,
  category   VARCHAR(30)  NOT NULL,
  icon       VARCHAR(30)  NOT NULL,
  tint       VARCHAR(30)  NOT NULL,
  image      VARCHAR(200) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  active     TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS transactions (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  number        VARCHAR(20) UNIQUE,
  user_id       INT UNSIGNED NOT NULL,
  method        ENUM('cash', 'qr', 'card') NOT NULL,
  total         DECIMAL(10,2) NOT NULL,
  amount_paid   DECIMAL(10,2) NOT NULL,
  change_amount DECIMAL(10,2) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_created (created_at),
  CONSTRAINT fk_txn_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS transaction_items (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id INT UNSIGNED NOT NULL,
  product_id     VARCHAR(32)  NOT NULL,
  name           VARCHAR(100) NOT NULL,
  unit_price     DECIMAL(10,2) NOT NULL,
  qty            INT UNSIGNED NOT NULL,
  subtotal       DECIMAL(10,2) NOT NULL,
  CONSTRAINT fk_item_txn FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
  CONSTRAINT fk_item_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Menu (same as the defaults in js/app.js). Re-running keeps any price changes made in the database.
INSERT IGNORE INTO products (id, name, price, category, icon, tint, image, sort_order) VALUES
  ('coffee',    'Coffee',        45.00, 'Drinks', 'coffee',   'orange', 'images/products/coffee.png',    1),
  ('sandwich',  'Sandwich',      50.00, 'Food',   'sandwich', 'yellow', 'images/products/sandwich.png',  2),
  ('softdrink', 'Soft Drink',    35.00, 'Drinks', 'soda',     'red',    'images/products/soda.png',      3),
  ('cookies',   'Cookies',       25.00, 'Snacks', 'cookie',   'tan',    'images/products/cookie.png',    4),
  ('water',     'Bottled Water', 20.00, 'Drinks', 'bottle',   'blue',   'images/products/water.png',     5),
  ('chocolate', 'Chocolate',     25.00, 'Snacks', 'choco',    'brown',  'images/products/chocolate.png', 6);
