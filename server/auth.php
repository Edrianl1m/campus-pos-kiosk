<?php
// Staff login / logout / who am I.
//   GET  server/auth.php                    -> { ok, user } or 401
//   POST server/auth.php {action:"login", username, password}
//   POST server/auth.php {action:"logout"}
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $user = current_user();
    if (!$user) respond(401, ['ok' => false, 'server' => true, 'error' => 'Not logged in.']);
    respond(200, ['ok' => true, 'server' => true, 'user' => $user]);
}

$in = json_input();
$action = $in['action'] ?? '';

if ($action === 'logout') {
    $_SESSION = [];
    session_destroy();
    respond(200, ['ok' => true]);
}

if ($action === 'login') {
    // Slow down password guessing: lock for 30 s after 5 failed tries in this session.
    $fails = $_SESSION['login_fails'] ?? 0;
    $lockedUntil = $_SESSION['login_locked_until'] ?? 0;
    if ($lockedUntil > time()) fail(429, 'Too many attempts. Try again in a moment.');

    $username = trim((string)($in['username'] ?? ''));
    $password = (string)($in['password'] ?? '');
    if ($username === '' || $password === '') fail(400, 'Enter your username and password.');

    $stmt = db()->prepare('SELECT id, username, password_hash, full_name, role FROM users WHERE username = ?');
    $stmt->execute([$username]);
    $row = $stmt->fetch();

    if (!$row || !password_verify($password, $row['password_hash'])) {
        $_SESSION['login_fails'] = $fails + 1;
        if ($_SESSION['login_fails'] >= 5) { $_SESSION['login_locked_until'] = time() + 30; $_SESSION['login_fails'] = 0; }
        fail(401, 'Wrong username or password.');
    }

    session_regenerate_id(true);
    unset($_SESSION['login_fails'], $_SESSION['login_locked_until']);
    $_SESSION['user'] = [
        'id'       => (int)$row['id'],
        'username' => $row['username'],
        'name'     => $row['full_name'],
        'role'     => $row['role'],
    ];
    respond(200, ['ok' => true, 'user' => $_SESSION['user']]);
}

fail(400, 'Unknown action.');
