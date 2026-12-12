# Bonjour ya helou: QR table ordering

Guests scan the QR code on their table, order in French or English, and follow their order's status. The owner sees orders arrive live, with a sound alert, and can mark items sold out.

No dependencies: plain Node.js 18 or newer. No `npm install` needed.

## Run locally

```bash
ADMIN_PASSWORD=yourpassword SECRET=some-long-random-text node server.js
```

- Owner dashboard: http://localhost:3000/admin
- Guest page: printed QR codes open `/t/<table-code>`; get them from **Tables & QR** in the dashboard

## Pages

| URL | Who | What |
|---|---|---|
| `/t/<code>` | Guest | Menu (FR/EN), cart, note, send order, track status, call waiter, ask for the bill |
| `/admin` | Owner | Live order board (New, Preparing, Ready), waiter and bill calls, menu availability and prices, printable QR codes, today's stats |

## Environment variables

| Name | Required | Notes |
|---|---|---|
| `ADMIN_PASSWORD` | yes | Owner dashboard password |
| `SECRET` | yes | Long random text. **Table codes are derived from it. If you change it, every printed QR code stops working.** |
| `PUBLIC_URL` | recommended | e.g. `https://bonjouryahelou.onrender.com`; the URL printed into the QR codes |
| `DATA_DIR` | optional | Where menu edits, settings and orders are saved (default `./data`) |
| `PORT` | auto | Set by the host |

## Deploy on Render

1. Push this folder to a GitHub repo.
2. On Render, create a **Web Service**: Build command is empty, Start command is `node server.js`.
3. Add the environment variables above.
4. Open `/admin`, go to **Tables & QR**, set the number of tables and print.

**Use a paid instance for a real client.** The free plan sleeps after inactivity, which makes the first scan slow. Its disk is also wiped on every restart, which resets sold-out switches, price changes and order history back to `seed/`. On a paid plan, add a **Persistent Disk** mounted at `/var/data` and set `DATA_DIR=/var/data`.

## Changing the menu

Edit `seed/menu.json` (categories, then items, each with `fr` and `en` names, a price in DA and `available`). Then delete `data/menu.json`, or the disk copy, so the new seed is loaded. Day-to-day changes like sold out and prices are done from the dashboard.

## Branding

- Put the logo at `public/logo.png`. It appears on the guest page, landing page and QR cards.
- Colours are at the top of `public/style.css` (`--brand`, `--brand-dark`, `--bg`).

## Credits

QR code generation is in `lib/qrcode`, from Kazuhiko Arase's QRCode for JavaScript (MIT). See `lib/qrcode/LICENSE.txt`.
