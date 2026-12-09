#!/usr/bin/env bash
# Campus Store POS Kiosk — one-shot server setup for Ubuntu Server 22.04 / 24.04.
#
# Installs Apache (web server), MariaDB (database server) and PHP, deploys the kiosk to
# /var/www/campus-kiosk, creates the campus_kiosk database with its own app user (not root),
# creates the first staff login, and turns on the firewall (SSH + HTTP only).
#
# Usage, from inside the cloned repository on the VM:
#   sudo bash deploy/setup-ubuntu.sh <hostname>        e.g.  sudo bash deploy/setup-ubuntu.sh g3-capstone
#
# Safe to run again after a `git pull`: it re-deploys the files and keeps the database and password.
set -euo pipefail

if [[ $EUID -ne 0 ]]; then echo "Run with sudo: sudo bash deploy/setup-ubuntu.sh <hostname>"; exit 1; fi

NEW_HOSTNAME="${1:-}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_ROOT=/var/www/campus-kiosk
DB_NAME=campus_kiosk
DB_USER=kiosk_app
CONFIG="$WEB_ROOT/server/config.php"

say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
svc() { if command -v systemctl >/dev/null && [[ -d /run/systemd/system ]]; then systemctl "$1" "$2"; else service "$2" "$1"; fi; }

# ---------------------------------------------------------------- hostname
if [[ -n "$NEW_HOSTNAME" ]]; then
  say "Setting hostname to $NEW_HOSTNAME"
  hostnamectl set-hostname "$NEW_HOSTNAME" 2>/dev/null || hostname "$NEW_HOSTNAME"
  grep -q "127.0.1.1 $NEW_HOSTNAME" /etc/hosts || echo "127.0.1.1 $NEW_HOSTNAME" >> /etc/hosts
fi

# ---------------------------------------------------------------- packages
say "Installing Apache, MariaDB, PHP, SSH and the firewall"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y apache2 mariadb-server php libapache2-mod-php php-mysql openssh-server ufw rsync
svc enable apache2 || true
svc enable mariadb || true
svc start mariadb
svc start apache2

# ---------------------------------------------------------------- files
say "Deploying the kiosk to $WEB_ROOT"
mkdir -p "$WEB_ROOT"
rsync -a --delete \
  --exclude '.git' --exclude 'deploy' --exclude 'docs' --exclude 'database' \
  --exclude '.vercelignore' --exclude 'vercel.json' --exclude 'server/config.php' \
  "$REPO_DIR"/ "$WEB_ROOT"/

# ---------------------------------------------------------------- database
say "Creating database $DB_NAME and app user $DB_USER"
mysql -e "CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql "$DB_NAME" < "$REPO_DIR/database/schema.sql"

if [[ -f "$CONFIG" ]]; then
  DB_PASS="$(php -r '$c = require $argv[1]; echo $c["db_pass"];' "$CONFIG")"
  echo "Keeping the existing app database password from $CONFIG"
else
  DB_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
fi

mysql <<SQL
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$DB_PASS';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$DB_PASS';
-- Least privilege: only data access on this one database. No DROP, no GRANT, no other databases.
GRANT SELECT, INSERT, UPDATE, DELETE ON \`$DB_NAME\`.* TO '$DB_USER'@'localhost';
FLUSH PRIVILEGES;
SQL

cat > "$CONFIG" <<PHP
<?php
// Written by deploy/setup-ubuntu.sh. Not in Git.
return [
    'db_host' => 'localhost',
    'db_name' => '$DB_NAME',
    'db_user' => '$DB_USER',
    'db_pass' => '$DB_PASS',
];
PHP
chown -R root:www-data "$WEB_ROOT"
find "$WEB_ROOT" -type d -exec chmod 755 {} +
find "$WEB_ROOT" -type f -exec chmod 644 {} +
chmod 640 "$CONFIG"

# ---------------------------------------------------------------- Apache site
say "Configuring the Apache site"
SERVER_NAME="${NEW_HOSTNAME:-$(hostname)}"
cat > /etc/apache2/sites-available/campus-kiosk.conf <<APACHE
<VirtualHost *:80>
    ServerName $SERVER_NAME
    DocumentRoot $WEB_ROOT

    <Directory $WEB_ROOT>
        Options -Indexes +FollowSymLinks
        AllowOverride None
        Require all granted
    </Directory>

    # Secrets and helpers are never served.
    <FilesMatch "^(config|config\.sample|bootstrap)\.php$">
        Require all denied
    </FilesMatch>
    <FilesMatch "^\.">
        Require all denied
    </FilesMatch>

    <Files "sw.js">
        Header set Cache-Control "no-cache"
    </Files>

    ErrorLog \${APACHE_LOG_DIR}/error.log
    CustomLog \${APACHE_LOG_DIR}/access.log combined
</VirtualHost>
APACHE
a2enmod headers >/dev/null
a2dissite 000-default >/dev/null 2>&1 || true
a2ensite campus-kiosk >/dev/null
apache2ctl configtest
svc reload apache2 || svc restart apache2

# ---------------------------------------------------------------- first login
USERS="$(mysql -N -e "SELECT COUNT(*) FROM \`$DB_NAME\`.users;")"
if [[ "$USERS" == "0" ]]; then
  say "Create the first staff login"
  read -rp "Username [admin]: " ADMIN_USER; ADMIN_USER="${ADMIN_USER:-admin}"
  read -rp "Full name [Store Admin]: " ADMIN_NAME; ADMIN_NAME="${ADMIN_NAME:-Store Admin}"
  KIOSK_CONFIG="$CONFIG" php "$REPO_DIR/deploy/add-user.php" "$ADMIN_USER" "$ADMIN_NAME" admin
fi

# ---------------------------------------------------------------- firewall
if [[ "${SKIP_FIREWALL:-0}" != "1" ]]; then
  say "Turning on the firewall: allow SSH (22) and HTTP (80) only"
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow OpenSSH
  ufw allow 'Apache'
  ufw --force enable
  ufw status verbose
fi

# ---------------------------------------------------------------- summary
IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
say "Done"
echo "  Hostname:    $(hostname)"
echo "  Kiosk URL:   http://${IP:-<server-ip>}/"
echo "  Database:    $DB_NAME   (app user: $DB_USER, password in $CONFIG)"
echo "  Add staff:   sudo php deploy/add-user.php <username> \"<Full Name>\" cashier"
