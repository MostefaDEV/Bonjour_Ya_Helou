# QR table ordering platform (multi-café)

Guests scan the QR code on their table, browse the menu with photos in French, English or Arabic, order, follow their order and rate it. Each café gets its own dashboard. You, the developer, manage every café from one place.

It needs no dependencies, only Node.js 18 or newer.

## Links

| URL | Who |
|---|---|
| `/t/<code>` | Guests (the printed QR codes point here) |
| `/admin/<café-id>`, e.g. `/admin/bonjour` | Café owner and staff |
| `/admin` | Redirects to Bonjour, so old bookmarks keep working |
| `/super` | You: create and open every café |

## Environment variables (Render → Environment)

| Key | Notes |
|---|---|
| `SECRET` | Long random text. **Never change it**: the table QR codes are derived from it. |
| `PUBLIC_URL` | e.g. `https://bonjour-ya-helou-1.onrender.com` (or your own domain). This is the address printed in the QR codes. |
| `SUPER_ADMIN_PASSWORD` | Your password for `/super`. Keep it different from any café owner's password. |
| `ADMIN_PASSWORD` | Used **only once**, at the first start, as the password for the Bonjour account `owner`. After that, change passwords in Settings → Staff accounts. |
| `DATA_DIR` | Where everything is saved. On Render with a disk: `/var/data` |

## ⚠️ A persistent disk is required

Menus, photos, settings, staff accounts, orders and reviews are saved to files. On Render's **free** plan those files are **erased at every restart or deploy**, so the café would lose its menu edits.

Use the **Starter** plan and add a **Disk** (Service → Disks → mount path `/var/data`, 1 GB is enough). Then set `DATA_DIR=/var/data`. The free plan also sleeps, which makes the first scan slow.

## Features

**Guests**: photos (tap to enlarge), FR/EN/Arabic with right-to-left layout, tags and filters (vegetarian, new, best seller, nuts…), banner of the day, happy-hour prices, a "serve everything together" option, estimated waiting time, live status, call the waiter or ask for the bill, a private 1–5★ rating, and links to Google reviews and Instagram.

**Café dashboard**
- *Orders*: Floor view (everything), **Bar screen** and **Kitchen screen**. Each station marks its own part as ready, and the order is "ready to serve" when all parts are done. Includes ticket printing and optional automatic printing.
- *Tables*: a live colour map (free, order in progress, ready, late, waiter call or bill request) and printable QR codes.
- *Menu*: a full editor (categories, items, 3 languages, photos, tags, prices, order, bar or kitchen). Staff can only switch items between available and sold out.
- *Reviews*: private ratings and comments.
- *Reports*: revenue, orders, average ticket, preparation time, busiest hours, best and worst sellers, over today, 7 or 30 days.
- *Settings*: name, logo, colours, slogan, languages, tables, Instagram and Google links, banner, happy hour (days, hours, %, categories), and staff accounts (owner or waiter).
- A connection alarm: a red banner and a sound if the dashboard loses its connection.

**Super admin** (`/super`): create a café (id, name, owner password, optional sample menu), see today's activity and open any café's dashboard.

## Notes

- The browser only plays dashboard sounds after a click, so click **🔔 Activer le son** once each time the dashboard is opened.
- Automatic ticket printing: open the dashboard in Chrome started with `--kiosk-printing`, with a thermal printer set as the default. It then prints with no dialog.
- Google's rules: every guest who rates sees the Google review link, whatever their rating. Don't change that.
- The first start migrates the old single-café data into the café `bonjour` and keeps the **same QR codes**.
- QR code generation: `lib/qrcode` (Kazuhiko Arase, MIT).
