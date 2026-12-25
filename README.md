# Baqalti · بقالتي

Turns a phone into the till of a small grocery shop in Egypt. The shopkeeper
scans products with the camera, the app adds up the total and keeps count of the
stock. No computer, no laser scanner.

![Baqalati](https://github.com/yassingamalz/Baqalati/assets/67608782/609d936b-e5c0-4878-88d1-08298b2ddc07)

## What it does

- **Till**: camera scanning, products sold by weight, free amounts, change. It
  keeps selling without a connection and sends the sales later.
- **Shared catalog**: about 6,700 barcodes of products sold in Egypt, so a shop
  only enters its own price and quantity. A new barcode is added once for all.
- **Stock**: every shop has its own prices, costs and counts.
- **Automatic restocking**: when a product reaches its minimum, a request goes to
  the supplier, who confirms and ships it. On arrival the stock is updated.
- **Sales**: takings and estimated margin per day; a wrong sale can be cancelled.

The interface is in Arabic (default) and Italian.

## Run it

You need Node.js 22.12 or later and Docker, or your own PostgreSQL 16.

```bash
npm install
cp .env.example .env     # then set BETTER_AUTH_SECRET
docker compose up -d
npm run db:migrate
npm run db:catalog       # loads the barcodes
npm run dev
```

Open http://localhost:3000 and create an account. To see every shop's restock
requests, make your account a supplier: `npm run supplier:grant -- 01012345678`.

Browsers allow the camera only on `localhost` or over HTTPS. The offline mode is
best tried with `npm run build && npm start`.

Tests use a second database, and erase it each time:

```bash
docker compose exec db createdb -U baqalati baqalati_test
npm test
```

## How the data is organised

| Tables | Purpose |
| --- | --- |
| `users`, `sessions`, `accounts`, `verifications`, `rate_limits` | Sign-in (Better Auth) |
| `stores`, `store_members` | Shops and who works in them |
| `products` | What a product is: barcode, name, size. Shared by all shops |
| `store_products` | A shop's price, cost, stock and reorder point |
| `sales`, `sale_items` | Receipts, with the name and price of that moment |
| `restock_orders`, `restock_items` | Requested, confirmed and received quantities |
| `stock_movements` | The reason for every stock change, append-only |

Rules worth knowing before changing something:

- Stock changes only by adding a row to `stock_movements`. A trigger updates the
  count and the database refuses any other way.
- The phone creates a sale's id, so sending the same sale twice counts once.
- Stock can go below zero: an offline sale has already happened.
- Money is a whole number of piastres (1 EGP = 100).
- Foreign keys include the shop, so data of two shops cannot be mixed.

## License

The code is under the [MIT license](LICENSE). The product catalog has its own
license: see [data/README.md](data/README.md).
