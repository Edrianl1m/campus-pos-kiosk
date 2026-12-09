# IT414 Final — Hosting the Campus Store POS Kiosk on Ubuntu

Platform: **Ubuntu Server 24.04 LTS** in VirtualBox, with **Apache** (web server), **MariaDB** (database server) and **PHP**.

Replace these placeholders everywhere below:

| Placeholder    | Example          |
| -------------- | ---------------- |
| `<hostname>`   | `g3-capstone`    |
| `<server-ip>`  | `192.168.56.10`  |
| `<GroupName>`  | `G3`             |

---

## Part 1: Build the server (Section 3 of the instructions)

Take a screenshot at every step marked 📸. You need these for the PDF, with the hostname and IP visible.

### Step 1: Install Ubuntu in a VirtualBox VM

1. Download the **Ubuntu Server 24.04 LTS** ISO from ubuntu.com.
2. In VirtualBox, click **New**. Use 2 GB RAM, 2 CPUs and a 20 GB disk, and attach the ISO.
3. During the install:
   - Set **Your server's name** to `<hostname>`.
   - Tick **Install OpenSSH server**.
   - Skip the extra snaps.
4. Reboot, log in, and run `hostnamectl`. 📸

### Step 2: Network adapter (Host-only recommended)

Campus Wi-Fi often blocks Bridged mode, so use **Host-only**. It always works between your laptop and the VM.

Power off the VM, then open **Settings → Network**:

- **Adapter 1:** NAT. This gives the VM internet for installing packages.
- **Adapter 2:** Host-only Adapter (`VirtualBox Host-Only Ethernet Adapter`). Your laptop reaches the VM through this one.

📸 Take a screenshot of the Network settings.

> To use Bridged instead (for example on home Wi-Fi), set Adapter 1 to **Bridged Adapter** with no Adapter 2, and pick a free IP on your home network in Step 3.

### Step 3: Static IP and hostname

Boot the VM and run `ip a`. The Host-only adapter is usually `enp0s8`.

Edit the network config:

```bash
sudo nano /etc/netplan/50-cloud-init.yaml
```

Replace its contents with the following. Indentation must be spaces, not tabs.

```yaml
network:
  version: 2
  ethernets:
    enp0s3:            # Adapter 1: NAT, internet
      dhcp4: true
    enp0s8:            # Adapter 2: Host-only, static
      dhcp4: false
      addresses: [192.168.56.10/24]
```

Apply it:

```bash
sudo chmod 600 /etc/netplan/50-cloud-init.yaml
sudo netplan apply
ip a                                   # enp0s8 now shows 192.168.56.10  📸
```

If your Host-only network uses a different range, check **File → Tools → Network Manager** in VirtualBox and use an address in that range.

For Bridged, use your router's range instead. Add `routes: [{to: default, via: <router-ip>}]` and `nameservers: {addresses: [8.8.8.8]}`.

The setup script in Step 4 sets the hostname for you. You can also set it now with `sudo hostnamectl set-hostname <hostname>`.

### Steps 4–6: Web server, database, deploy and firewall (one script)

```bash
git clone https://github.com/Edrianl1m/campus-pos-kiosk.git
cd campus-pos-kiosk
sudo bash deploy/setup-ubuntu.sh <hostname>
```

The script asks for the first staff login (username, full name and password). It then:

- Installs **Apache, MariaDB, PHP**, SSH and the firewall (Step 4).
- Deploys the kiosk to `/var/www/campus-kiosk` and creates the **`campus_kiosk` database**.
- Creates a **separate app user `kiosk_app`**, not root. It can only read and write data in `campus_kiosk` (Step 5).
- Turns on **UFW** and allows only **SSH (22)** and **HTTP (80)** (Step 6).

📸 Screenshot the end of the script output.

📸 Screenshot the firewall rules:

```bash
sudo ufw status verbose
```

📸 Screenshot the app's database user and its limited rights:

```bash
sudo mysql -e "SELECT user, host FROM mysql.user;"
sudo mysql -e "SHOW GRANTS FOR 'kiosk_app'@'localhost';"
```

Check it works: on your laptop, open `http://<server-ip>/`. You should see **Staff login**. 📸

To add more staff (for example one login per group member):

```bash
sudo php deploy/add-user.php juan "Juan Dela Cruz" cashier
```

To update after a new commit:

```bash
cd ~/campus-pos-kiosk && git pull && sudo bash deploy/setup-ubuntu.sh
```

---

## Part 2: Live demo, the 5 proofs (about 10 minutes)

Before the demo:

- Start the VM and log in on its console.
- On your laptop, open a **fresh browser window** (incognito is fine) so nothing old is cached.

| # | What to show | Do this |
|---|---|---|
| 1 | Server is running, and which OS | Show the VirtualBox window, then run `hostnamectl`. Point at `Static hostname: <hostname>` and `Operating System: Ubuntu 24.04`. |
| 2 | Server's IP | `ip a`, then point at `192.168.56.10` on `enp0s8`. |
| 3 | Web server is running | `systemctl status apache2`, then point at **active (running)**. Press `q` to exit. |
| 4 | Kiosk opens in a browser, log in, save one record | On your laptop, go to `http://<server-ip>/`. **Log in**, add 2 items, Proceed, Continue, choose **Cash**, tap ₱200, then **Pay Now**. A transaction number appears and the sale is saved. Tap **Sales** (top right) to show it in the history. |
| 5 | The request really hit your server | On the VM run `sudo tail -f /var/log/apache2/access.log`. Click anything in the kiosk (for example **Sales**): new lines appear with **your laptop's IP** (e.g. `192.168.56.1`) and `GET /server/sales.php`. Press `Ctrl+C` to stop. |

Optional extra proof that the record is in MariaDB:

```bash
sudo mysql campus_kiosk -e "SELECT number, method, total, created_at FROM transactions ORDER BY id DESC LIMIT 5;"
```

### Final check: stop and start the web service

```bash
sudo systemctl stop apache2     # refresh the browser: "This site can't be reached"
sudo systemctl start apache2    # refresh again: the kiosk is back
```

When the kiosk runs on the server it does not use its offline cache, so the site really goes down.

---

## Part 3: What to submit

Submit one PDF named **`IT414_Final_<GroupName>.pdf`** on the DNSC LMS **before** the demo. It must include:

1. Group members and the platform: Ubuntu Server 24.04 LTS, Apache 2, MariaDB, PHP.
2. The 📸 screenshots from Part 1, with the hostname and IP visible in each.
3. The firewall rules (`ufw status verbose`).
4. The app's database user (`mysql.user` and `SHOW GRANTS` for `kiosk_app`).

---

## If something goes wrong

| Problem | Fix |
|---|---|
| Browser can't reach `http://<server-ip>/` | Check that `ip a` shows the static IP and that `sudo ufw status` allows Apache. Make sure the VM's adapter is Host-only or Bridged, and try `ping <server-ip>` from your laptop. |
| "Database is unavailable" | Run `sudo systemctl status mariadb`, then `sudo systemctl start mariadb`. |
| Forgot the staff password | `sudo php deploy/add-user.php admin "Store Admin" admin` resets it. |
| `netplan apply` error | It's almost always an indentation problem. Use 2 spaces per level and no tabs. |
| Kiosk shows an old version | Re-run the setup script after `git pull`, then open a fresh incognito window. |
