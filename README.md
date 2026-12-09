# Campus Store POS Kiosk

Touchscreen self-service Point of Sale kiosk for a small campus food and merchandise outlet.
IT415 – Application Development and Emerging Technologies, Practical Examination.

**Live app (preview, no server):** https://campus-pos-kiosk.vercel.app/

**IT414 server deployment (Ubuntu + Apache + MariaDB + PHP):** see [docs/DEMO-GUIDE.md](docs/DEMO-GUIDE.md).

## Transaction flow

1. **Item Selection**: tap product cards, adjust quantities with − / +, remove items
2. **Order Summary**: review items, quantities, unit prices, subtotals and total
3. **Payment Method**: Cash, QR Payment, or Credit/Debit Card
4. **Payment Processing**
   - Cash: on-screen number pad and quick amounts; rejects blank or insufficient amounts; computes change
   - QR: demo QR placeholder with a reference number and Confirm Payment (simulated)
   - Card: tap/insert/swipe instruction with a processing state (simulated)
5. **Payment Successful**: transaction number, method, amount, amount paid, change
6. **Receipt**: digital receipt with reference, date, items, totals and payment details
7. **New Transaction**: clears the order and payment and returns to Item Selection
8. **Sales History** (top-right **Sales** button): totals for today and all time, a list of every saved sale, and **Export CSV**

## Computation rules

| Value         | Formula                             |
| ------------- | ----------------------------------- |
| Subtotal      | Unit price × Quantity               |
| Total         | Sum of all subtotals                |
| Change (cash) | Amount paid − Total                 |
| QR / Card     | Amount paid = Total, change = ₱0.00 |

## Products

| Product       | Price  |
| ------------- | ------ |
| Coffee        | ₱45.00 |
| Sandwich      | ₱50.00 |
| Soft Drink    | ₱35.00 |
| Cookies       | ₱25.00 |
| Bottled Water | ₱20.00 |
| Chocolate     | ₱25.00 |

## Technology and data storage

- Frontend: plain HTML, CSS and JavaScript. No framework, no build step.
- `js/db.js` picks where data is kept:
  - **Server mode** (on the Ubuntu server): staff log in, and every sale is saved in **MariaDB** through the PHP API in `server/`. The server recomputes prices and totals from the `products` table, so the browser can't change what a sale is worth.
  - **Local mode** (no server, e.g. the Vercel preview): no login; data is kept in the browser's **IndexedDB**.

### MariaDB tables (`database/schema.sql`)

| Table               | Holds                                                         |
| ------------------- | ------------------------------------------------------------- |
| `users`             | Staff logins (bcrypt password hashes), name, role             |
| `products`          | The menu and prices                                           |
| `transactions`      | Each sale: number, cashier, method, total, amount paid, change, time |
| `transaction_items` | The items in each sale, with the price at the time of sale    |

The app connects as its own user `kiosk_app`, which can only read and write data in `campus_kiosk` (no root, no DROP).

### Server API (`server/`)

| Endpoint        | Method | Does                                       |
| --------------- | ------ | ------------------------------------------ |
| `auth.php`      | GET    | Who is logged in (401 if nobody)           |
| `auth.php`      | POST   | `{action: "login" \| "logout", ...}`       |
| `products.php`  | GET    | Active menu                                |
| `sales.php`     | GET    | Recent sales with items                    |
| `sales.php`     | POST   | Save a sale `{method, amountPaid, items:[{id, qty}]}` |
- Installable Progressive Web App (`manifest.webmanifest`, `sw.js`). It opens full-screen like a kiosk and keeps working offline once loaded.

## Project structure

```
index.html            Screens (markup only)
css/style.css         Layout, touch sizing, light/dark theme
js/db.js              Data layer: server (MariaDB) or local (IndexedDB)
js/app.js             Products, cart, calculations, payments, receipt, login, sales history
server/               PHP API (login, products, sales); config.php is created on the server
database/schema.sql   MariaDB tables and menu
deploy/               Ubuntu setup script and staff-login tool
docs/DEMO-GUIDE.md    VM setup, 5-proof demo script, PDF checklist
manifest.webmanifest  PWA settings (full-screen kiosk)
sw.js                 Offline cache
vercel.json           Vercel hosting settings
icons/                App icons
```

## Run locally

Open `index.html` in a browser, or serve the folder:

```bash
npx serve .
# or
python -m http.server 8000
```

## Deployment

Hosted on [Vercel](https://vercel.com) as a static site, connected to this GitHub repository.

- Framework preset: **Other** (no build step)
- Build command: none
- Output directory: `.` (repository root)
- `vercel.json` stops browsers caching the service worker, so kiosks pick up new versions.

Every push or merge into `main` deploys to production automatically. Every pull request gets its own preview URL so changes can be tested before merging.
