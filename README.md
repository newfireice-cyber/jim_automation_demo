# Jim Weng Wah — automation demos

Public portfolio: https://github.com/newfireice-cyber/jim_automation_demo

Three portfolio projects for a Malaysia-based freelance automation engineer. Each folder is a demo a client can read, run, and talk through on Upwork or Fiverr. The shops are fictional. There are no real customer records and no secrets: every credential is a placeholder, with a `.env.example` where a live demo needs one.

## WhatsApp FAQ and order bot

[`whatsapp-n8n-bot/`](whatsapp-n8n-bot/) is a self-hosted n8n workflow for Kedai Runcit Pak Ali, a fictional grocer in Kajang. It speaks the official WhatsApp Business Cloud API: Meta posts the customer's message to a webhook, and the workflow replies through the Graph API. The bot detects English, Bahasa Malaysia or Mandarin, answers opening hours, the address and the price list, and turns a short text into a simple order. Each order is appended to Google Sheets and the owner gets a WhatsApp alert with the lines and the ringgit total. Questions outside that script can go to an LLM that is instructed to answer only from the FAQ. Sample payloads exercise the logic before a live number is connected.

## Seller profit tracker

[`seller-profit-tracker/`](seller-profit-tracker/) is version 1 of a Google Sheets template for Shopee and TikTok Shop sellers, the sort of file that can be sold for about US$19. The sample seller is Rumah Kecil Studio, a fictional home-goods shop. You paste or import an order export, and the sheet looks up your cost price by SKU. Net profit is line sales minus the seller voucher, platform commission, transaction fee, seller shipping and cost of goods. Every rate sits on a Fees tab and is marked as an example, not an official platform figure. One cell switches the dashboard labels between English and Bahasa Malaysia. An Apps Script menu imports a CSV and refreshes the summary by order, by SKU and by month.

## Price monitor

[`price-monitor-python/`](price-monitor-python/) is a Python 3 script that checks a list of product pages on a cron or systemd schedule. Each product brings its own CSS selector, so the fictional shops Kedai Lampu Suria and Pasar Mini Harmoni can be read in one run. Pages are fetched with requests, parsed with BeautifulSoup, and stored in SQLite. When a price falls through a threshold, or drops by more than a percentage you set, the script sends one Telegram alert and stays quiet while the price does not change. The bot token and chat id come from environment variables. The tests use saved HTML and do not scrape anything.

## Check everything that can run offline

```bash
./verify.sh
```

The price-monitor checks need the packages in `price-monitor-python/requirements.txt` (a virtualenv in that folder is picked up automatically). The other two checks need Node.js only.

A live walkthrough still needs accounts the repo cannot include: a Meta app for the WhatsApp Cloud API, a Telegram bot token, and a Google account for the spreadsheet and the Apps Script. Each project README says which step needs which account.
