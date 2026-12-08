# Logass Ethnic — Supply chain

Web app that follows every design from **cloth → designer → tailor → stock / customer → dispatch → payment**,
replacing the job-work slips, cutting slips and the order sheets in Google Sheets.
Screens look and work like a spreadsheet: sizes across, keyboard entry, paste from Excel, totals, and an **Excel** download on every table.

## The flow

| Step | Where | What you enter | What happens |
|------|-------|----------------|--------------|
| 1. Design | **Designs → New design** | Design no (next free number is filled in), how many colours, colour names, usual category, selling rates (admin) | Creates 2972/1, 2972/2 … |
| 2. Cloth order | **Cloth & design → New cloth order** (or *Order cloth* on a design) | Cloth vendor, fabric, design vendor it goes to, job / challan no, and per design colour: metres and **pieces planned** | Order / bill no is generated (can be changed). Status *With cloth vendor* |
| 3. At designer | Cloth order → *Cloth reached the designer?* | Design vendor, date, ready in N days | Due date worked out **without Sundays**. Status *At designer* (red when late) |
| 4. Design received | Cloth order → *Mark received* | Date | Status *Ready to stitch* — shows in "Cloth ready to stitch" |
| 5. Stitch order (cutting slip) | **Stitching → New** (or *Give for stitching* on the cloth order) | Slip no, tailor, return in N days, size-wise quantities 30 – 50 | Due date without Sundays; overdue slips turn red on the dashboard |
| 6. Receive from tailor | Slip → **Receive pieces** | Pre-filled with everything pending; change to what came | Pieces go to stock. Partial receipts are fine; the slip closes itself when complete |
| 7. Reserve or keep as stock | **Reserve for orders** (opens straight after a receipt) | Suggested oldest-order-first; change if needed | Reserved pieces = **dispatch pending** for that customer. The rest stays as **free stock** for future orders |
| 8. Customer order | **New order** | Customer (new names are added automatically), then one row per design colour with quantities under each size | Order no generated. Rates come from the design (admin can change) |
| 9. Dispatch | **Dispatches → New dispatch** | Customer, bill no, transport, LR no; quantities are pre-filled with everything reserved | Printable challan (with or without rates) |
| 10. Payment (admin) | **Payments** or customer → *Payments & statement* | Amount, mode, ref | Customer balance = billed − paid |

### Fast order entry (the grid)

* Type the design like `2972/4`; the colour and category fill themselves (category copies the row above when the design has none).
* **Tab** → next cell, **Enter** → next row (back to the column where you started), **arrows** move around, **Ctrl+D** copies the cell above.
* Copy a block of size quantities in Excel and **paste** it into the first size cell.
* **Save & next order** keeps you on the entry screen for the next party.

### Dashboard and reports

Dashboard: orders pending, dispatch pending, pieces with tailors (overdue), cloth at designer (late), cloth ready to stitch, free stock,
cloth shortage, and for admin the pending order value, this month's dispatches and outstanding money.

Reports: pending by design · pending by customer · **need to stitch** (size-wise: pending orders − free stock − already with tailors) ·
**cloth shortage** (orders more than pieces planned from cloth) · pending with tailors · at designer · dispatch pending · customer summary.

### Logins

| Role | Can |
|------|-----|
| **Admin** | Everything: rates, amounts, payments, balances, users, categories, import, activity log, cancel / delete |
| **Staff** | Enter orders, designs, cloth, stitching, receipts, reserve and dispatch; see all pending work. **Never sees rates, amounts or payments** (they are not even sent to the browser) |

First visit after deployment: open the site, it goes to `/setup` to create the admin login. Add staff in **Settings & users**.

### Bringing in the existing sheet

**Import from Excel** (admin): in Google Sheets use *File → Download → Microsoft Excel*, then upload. It understands the
JACKET KURTA layout (a size row 34 … 50, a PARTY column, a green `2972/4` heading above each block; RATE, ORDER DATE, BILL NO
columns are used when present). Rows with a bill no are skipped by default (already dispatched). Pick the category for each tab.
Missing parties, designs and colours are created.

## Tech

Next.js 15 (React, server actions) · Tailwind CSS · Neon Postgres over HTTPS (`@neondatabase/serverless`) ·
password login with bcrypt + signed cookie (`jose`) · hosted on Vercel (region `sin1`, Singapore — next to the Neon database).
All quantity rules are checked in the database inside one transaction, so two people working at once cannot over-reserve
or over-dispatch.

Database tables and views: [db/schema.sql](db/schema.sql). An *item* is always *design colour + category + size*.

## Deploy

1. Create a Neon project in region Singapore (aws-ap-southeast-1) and copy the **pooled** connection string.
2. Create the tables once: `DATABASE_URL="postgresql://…" npm run db:setup` (safe to run again after updates).
3. Import this repository in Vercel and add the environment variable `DATABASE_URL` (and optionally `SESSION_SECRET`, a long random string).
4. Open the site → create the admin login.

## Run locally

```bash
cp .env.example .env.local   # fill DATABASE_URL (Neon, or a local Postgres on localhost)
npm install
npm run db:setup
npm run dev                  # http://localhost:3000
```
