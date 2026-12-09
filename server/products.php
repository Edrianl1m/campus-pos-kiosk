<?php
// GET server/products.php -> the active menu from the database.
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require_login();

$rows = db()->query(
    'SELECT id, name, price, category, icon, tint, image FROM products WHERE active = 1 ORDER BY sort_order, name'
)->fetchAll();

foreach ($rows as &$r) $r['price'] = (float)$r['price'];
respond(200, ['ok' => true, 'products' => $rows]);
