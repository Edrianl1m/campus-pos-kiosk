<?php
// Sales.
//   GET  server/sales.php  -> recent sales (newest first) with their items
//   POST server/sales.php {method, amountPaid, items:[{id, qty}]} -> saves one sale
// Prices and totals are recomputed here from the products table, so the browser
// cannot change what a sale is worth.
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
$user = require_login();

const MAX_QTY = 20;
const METHODS = ['cash', 'qr', 'card'];

function sale_payload(PDO $pdo, array $txnRows): array {
    if (!$txnRows) return [];
    $ids = array_column($txnRows, 'id');
    $in = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("SELECT transaction_id, product_id, name, unit_price, qty FROM transaction_items WHERE transaction_id IN ($in) ORDER BY id");
    $stmt->execute($ids);
    $items = [];
    foreach ($stmt->fetchAll() as $it) {
        $items[$it['transaction_id']][] = [
            'id' => $it['product_id'], 'name' => $it['name'],
            'price' => (float)$it['unit_price'], 'qty' => (int)$it['qty'],
        ];
    }
    return array_map(fn($t) => [
        'number'     => $t['number'],
        'date'       => date(DATE_ATOM, strtotime($t['created_at'])),
        'method'     => $t['method'],
        'total'      => (float)$t['total'],
        'amountPaid' => (float)$t['amount_paid'],
        'change'     => (float)$t['change_amount'],
        'cashier'    => $t['full_name'],
        'items'      => $items[$t['id']] ?? [],
    ], $txnRows);
}

$pdo = db();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $rows = $pdo->query(
        'SELECT t.*, u.full_name FROM transactions t JOIN users u ON u.id = t.user_id ORDER BY t.id DESC LIMIT 500'
    )->fetchAll();
    respond(200, ['ok' => true, 'sales' => sale_payload($pdo, $rows)]);
}

$in = json_input();
$method = $in['method'] ?? '';
if (!in_array($method, METHODS, true)) fail(400, 'Unknown payment method.');

// Merge and validate the cart lines.
$qtyById = [];
foreach (($in['items'] ?? []) as $line) {
    $id = (string)($line['id'] ?? '');
    $qty = filter_var($line['qty'] ?? null, FILTER_VALIDATE_INT);
    if ($id === '' || $qty === false || $qty < 1) fail(400, 'Invalid item in the order.');
    $qtyById[$id] = ($qtyById[$id] ?? 0) + $qty;
    if ($qtyById[$id] > MAX_QTY) fail(400, 'Invalid quantity. Maximum is ' . MAX_QTY . ' per item.');
}
if (!$qtyById) fail(400, 'The order is empty.');

$in_ = implode(',', array_fill(0, count($qtyById), '?'));
$stmt = $pdo->prepare("SELECT id, name, price FROM products WHERE active = 1 AND id IN ($in_)");
$stmt->execute(array_keys($qtyById));
$products = [];
foreach ($stmt->fetchAll() as $p) $products[$p['id']] = $p;
if (count($products) !== count($qtyById)) fail(400, 'An item in the order is no longer sold.');

// Work in centavos to avoid rounding errors.
$totalC = 0;
foreach ($qtyById as $id => $qty) $totalC += (int)round($products[$id]['price'] * 100) * $qty;

if ($method === 'cash') {
    $paid = filter_var($in['amountPaid'] ?? null, FILTER_VALIDATE_FLOAT);
    if ($paid === false || $paid < 0 || $paid > 999999) fail(400, 'Invalid amount.');
    $paidC = (int)round($paid * 100);
    if ($paidC < $totalC) fail(400, 'Insufficient payment.');
} else {
    $paidC = $totalC;   // QR and card: amount paid = total, change = 0
}

$pdo->beginTransaction();
try {
    $pdo->prepare('INSERT INTO transactions (user_id, method, total, amount_paid, change_amount, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$user['id'], $method, $totalC / 100, $paidC / 100, ($paidC - $totalC) / 100, date('Y-m-d H:i:s')]);
    $txnId = (int)$pdo->lastInsertId();
    $number = 'TXN-' . date('Y') . '-' . str_pad((string)$txnId, 5, '0', STR_PAD_LEFT);
    $pdo->prepare('UPDATE transactions SET number = ? WHERE id = ?')->execute([$number, $txnId]);

    $ins = $pdo->prepare('INSERT INTO transaction_items (transaction_id, product_id, name, unit_price, qty, subtotal) VALUES (?, ?, ?, ?, ?, ?)');
    foreach ($qtyById as $id => $qty) {
        $priceC = (int)round($products[$id]['price'] * 100);
        $ins->execute([$txnId, $id, $products[$id]['name'], $priceC / 100, $qty, $priceC * $qty / 100]);
    }
    $pdo->commit();
} catch (Throwable $e) {
    $pdo->rollBack();
    error_log('Kiosk sale failed: ' . $e->getMessage());
    fail(500, 'The sale could not be saved.');
}

$row = $pdo->prepare('SELECT t.*, u.full_name FROM transactions t JOIN users u ON u.id = t.user_id WHERE t.id = ?');
$row->execute([$txnId]);
respond(201, ['ok' => true, 'sale' => sale_payload($pdo, [$row->fetch()])[0]]);
