<?php
// Copy this file to config.php and fill in the app's own database user.
// The setup script (deploy/setup-ubuntu.sh) writes config.php for you.
// config.php is in .gitignore so the password never goes to GitHub.
return [
    'db_host' => 'localhost',
    'db_name' => 'campus_kiosk',
    'db_user' => 'kiosk_app',     // separate app user, NOT root
    'db_pass' => 'change-me',
];
