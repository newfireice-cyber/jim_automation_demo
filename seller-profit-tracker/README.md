# Seller profit tracker — Rumah Kecil Studio

Version 1 of a Google Sheets template for Shopee and TikTok Shop sellers in Malaysia. It is the kind of file a freelancer can polish and sell for about US$19. The sample seller, Rumah Kecil Studio, is fictional, and so are the orders.

![Orders, product costs and example fee rates feed the dashboard](docs/flow.svg)

## Problem

A seller pastes an order export and still cannot see profit. Platform commission, the payment fee, shipping they paid, vouchers they funded, and the cost of the goods are in different places. This workbook puts them on one row, then rolls the rows up by SKU and by month.

## How it works

Six tabs:

| Tab | What you do |
| --- | --- |
| Settings | Shop name, EN/BM labels, low-margin warning, monthly platform filter |
| Products | One cost price per SKU. Yellow cells are yours to edit |
| Orders | Paste or import columns A–J. Columns K–R calculate |
| Fees | Example commission, transaction fee and default shipping. Yellow, and labelled as examples |
| Dashboard | Profit by platform and by SKU. Labels follow the language cell |
| Monthly summary | One row per month. The filter on Settings limits it to one platform or both |

For a row that counts:

- Commission = line sales × that platform's commission percent
- Transaction fee = (line sales − seller voucher) × that platform's transaction percent
- Shipping = the shipping cell, or the default on Fees when the cell is blank
- Cost of goods = quantity × the cost price. A SKU that is not on Products counts as zero, which overstates profit, and the row is highlighted
- Net profit = line sales − seller voucher − commission − transaction fee − shipping − cost of goods

Each of those money steps is rounded to the sen. Cancelled, refunded and unpaid rows are left blank and stay out of the totals. A blank status still counts.

The rates written into Fees are **example defaults**: Shopee 8.5% and 2.5%, TikTok Shop 7% and 2%, default shipping RM 4.90. They are not official Shopee or TikTok Shop rates. The Fees tab says that in the sheet. Replace them before you use the numbers for a real shop.

`Deal Price` and `SKU Subtotal After Discount` are read as the **line sales amount**, not a unit price. If your export stores a unit price, change `HEADER_ALIASES` in `src/Profit.gs` or you will understate sales.

Settings cell B2 is `EN` or `BM`. Dashboard and monthly headers look that word up, so the toggle does not need a script. The menu item **Refresh dashboard** recalculates and stamps the time under the title.

## Build the sheet

You need a Google account. The script only asks for access to the spreadsheet it is bound to, plus permission to show the dialog.

### From the Apps Script editor

1. Create a blank Google Sheet.
2. Extensions → Apps Script.
3. Delete the default `Code.gs`. Add each file from `src/` with the same name (`Profit.gs`, `Build.gs`, `Import.gs`, `Menu.gs`, `Refresh.gs`, `SampleData.gs`, `ImportDialog.html`, `appsscript.json`).
4. Save, reload the spreadsheet, and allow the permissions prompt.
5. **Profit Tracker → Build workbook.** Confirm the dialog. It writes all six tabs and the example rates.
6. **Profit Tracker → Load sample orders** to fill the fictional Rumah Kecil Studio orders, or **Import order CSV…** and choose a file.

Add your own products on the next empty Products row. Do not insert a row above row 2. The dashboard reads those rows in order.

### With clasp

```bash
npm install -g @google/clasp
clasp login
cp .clasp.json.example .clasp.json
```

Create a sheet, open Extensions → Apps Script → Project settings, and paste the script id into `.clasp.json`. Then:

```bash
clasp push
```

Reload the sheet so the menu appears, then run **Build workbook**. `.clasp.json` is gitignored so a personal script id is not committed. The example file contains `PASTE_YOUR_SCRIPT_ID` and nothing else.

## Import a CSV

The dialog reads the file in the browser and sends the text to the script. Three samples are included:

| File | Shape |
| --- | --- |
| `sample-data/orders-sample.csv` | Normalised columns, both platforms, Nov–Dec 2026 |
| `sample-data/shopee-style-export.csv` | `Order ID`, `Deal Price`, `SKU Reference No.`, and the other headers the mapper knows |
| `sample-data/tiktok-style-export.csv` | `Seller SKU`, `SKU Subtotal After Discount`, `Created Time` |

Choose **Shopee** or **TikTok Shop** in the dialog when the file has no platform column. Slash dates are read as day/month/year. Import replaces columns A–J and keeps the formulas.

If a header is not recognised, the error names the headers it saw. Add a synonym to `HEADER_ALIASES` in `src/Profit.gs`.

## Check the logic locally

No Google account is required for this. From this folder:

```bash
node --test
```

That parses every `.gs` file and runs the profit and CSV checks in Node. `computeLineProfit` is the same arithmetic the sheet formulas implement. One locked example: Shopee, line sales RM 58.00, no voucher, shipping RM 5.20, quantity 2, cost RM 9.50, example rates → commission RM 4.93, transaction fee RM 1.45, cost of goods RM 19.00, net RM 27.42.

## Portfolio write-up

This is version 1 of a seller spreadsheet for Shopee and TikTok Shop, a template a freelancer can sell for about US$19. The sample seller is Rumah Kecil Studio, a fictional home-goods shop. Paste or import an order export and the sheet looks up your cost price by SKU. Net profit is line sales minus the seller voucher, platform commission, transaction fee, seller shipping and cost of goods. Every rate sits on a Fees tab and is marked as an example, not an official Shopee or TikTok figure. One cell switches the dashboard labels between English and Bahasa Malaysia. The menu imports a CSV and refreshes the summary, with profit per order, per SKU and per month.

## Limits

- One line per row. A Shopee export that stacks several SKUs in one order needs to be one row per SKU before import, which is how these samples are shaped.
- The template does not call Shopee or TikTok. You bring the CSV.
- Category-specific fees, campaign vouchers split between you and the platform, and ads are not separate lines. Put the rate you actually pay into Fees, or extend the formula.
