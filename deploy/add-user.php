<?php
// Create or reset a staff login (run on the server, not through the browser):
//   sudo php deploy/add-user.php <username> "<Full Name>" [admin|cashier]
// You are asked for the password, so it never appears in your shell history.
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

[$script, $username, $fullName, $role] = array_pad($argv, 4, null);
$role = $role ?: 'cashier';
if (!$username || !$fullName || !in_array($role, ['admin', 'cashier'], true)) {
    fwrite(STDERR, "Usage: sudo php deploy/add-user.php <username> \"<Full Name>\" [admin|cashier]\n");
    exit(1);
}

$configFile = getenv('KIOSK_CONFIG') ?: '/var/www/campus-kiosk/server/config.php';
$c = require $configFile;

fwrite(STDOUT, "Password for $username: ");
system('stty -echo 2>/dev/null');
$password = trim((string)fgets(STDIN));
system('stty echo 2>/dev/null');
fwrite(STDOUT, "\n");
if (strlen($password) < 8) { fwrite(STDERR, "Use at least 8 characters.\n"); exit(1); }

$pdo = new PDO('mysql:host=' . $c['db_host'] . ';dbname=' . $c['db_name'] . ';charset=utf8mb4', $c['db_user'], $c['db_pass'],
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$pdo->prepare('INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), full_name = VALUES(full_name), role = VALUES(role)')
    ->execute([$username, password_hash($password, PASSWORD_DEFAULT), $fullName, $role]);
echo "Saved login for $username ($role).\n";
