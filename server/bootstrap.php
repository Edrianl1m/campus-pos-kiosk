<?php
// Shared setup for every API endpoint: JSON responses, session, database connection.
declare(strict_types=1);

date_default_timezone_set('Asia/Manila');   // sale times are stored and shown in PH time

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'httponly' => true,
    'samesite' => 'Strict',
    'secure'   => !empty($_SERVER['HTTPS']),
]);
session_name('KIOSKSESSID');
session_start();

function respond(int $status, array $body): void {
    http_response_code($status);
    echo json_encode($body);
    exit;
}

function fail(int $status, string $message): void {
    respond($status, ['ok' => false, 'error' => $message]);
}

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $configFile = __DIR__ . '/config.php';
    if (!is_file($configFile)) fail(500, 'Server is not configured: server/config.php is missing.');
    $c = require $configFile;
    try {
        $pdo = new PDO(
            'mysql:host=' . $c['db_host'] . ';dbname=' . $c['db_name'] . ';charset=utf8mb4',
            $c['db_user'],
            $c['db_pass'],
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
        );
    } catch (PDOException $e) {
        error_log('Kiosk DB connection failed: ' . $e->getMessage());
        fail(503, 'Database is unavailable.');
    }
    return $pdo;
}

// Only accept JSON for writes. Combined with the SameSite cookie this blocks cross-site form posts.
function json_input(): array {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'Use POST.');
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) fail(415, 'Send JSON.');
    $data = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($data)) fail(400, 'Invalid JSON.');
    return $data;
}

function current_user(): ?array {
    return $_SESSION['user'] ?? null;
}

function require_login(): array {
    $user = current_user();
    if (!$user) fail(401, 'Please log in.');
    return $user;
}
