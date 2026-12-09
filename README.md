# Campus Store POS Kiosk

Touchscreen self-service Point of Sale kiosk for a small campus food and merchandise outlet.
IT415 – Application Development and Emerging Technologies, Practical Examination.

**Live app:** https://campus-pos-kiosk.vercel.app/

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

- Plain HTML, CSS and JavaScript. No framework, no build step, no backend.
- **Database: IndexedDB** (built into the browser), wrapped in `js/db.js`. No server or account needed, and it works offline.

  | Object store   | Key      | Holds                                                    |
  | -------------- | -------- | -------------------------------------------------------- |
  | `products`     | `id`     | The menu. Seeded from the defaults in `js/app.js` on first run |
  | `transactions` | `number` | Every completed sale: date, method, items, total, paid, change |
  | `meta`         | `key`    | The transaction counter (`TXN-YYYY-00001`, `-00002`, …)  |

- Each completed sale is copied into its own transaction record and saved, so the receipt always shows what was actually paid and the sale stays in the history.
- Data is stored per device and per browser. Clearing the browser's site data erases it, so export the CSV regularly. If storage is blocked, the kiosk still works and keeps sales in memory for that session.
- To inspect the data: browser DevTools → Application → IndexedDB → `campus-pos-kiosk`.
- Installable Progressive Web App (`manifest.webmanifest`, `sw.js`). It opens full-screen like a kiosk and keeps working offline once loaded.

## Project structure

```
index.html            Screens (markup only)
css/style.css         Layout, touch sizing, light/dark theme
js/db.js              Kiosk database (IndexedDB): products, sales, counter
js/app.js             Products, cart, calculations, payments, receipt, sales history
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
