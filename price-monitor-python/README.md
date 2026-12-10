# Price monitor — Kedai Lampu Suria and Pasar Mini Harmoni

A Python 3 script that checks a list of product pages, keeps a price history in SQLite, and sends a Telegram message when a price crosses under a threshold or drops by more than a percentage you set. Each product has its own CSS selector, so two shops do not need two scrapers.

The shops in the sample pages are fictional. The tests never fetch a live site.

![Schedule, script, SQLite and Telegram](docs/flow.svg)

## Problem

A seller wants a note when a supplier or a competitor changes a price, without opening the page every hour. The check has to survive a different HTML layout on each site, and it should not send the same alert every hour while the price sits still.

## How it works

1. `config.yaml` lists products. Paths in that file are relative to the file itself, so cron can start in any directory.
2. Each product has a CSS `selector`. Set `attribute` when the price lives in an attribute such as `data-price` instead of the visible text. Set `parser: css` (the default) or register another function in `price_monitor/parse.py` under `PARSERS`.
3. The script stores every successful check in SQLite. The first observation never alerts, because there is no earlier price to compare.
4. Later checks alert when either of these is true:
   - the new price is at or under `threshold_price` and the previous price was above it
   - the drop from the previous price is at least `drop_percent`
5. One Telegram message lists every reason that fired. If the price then stays put, the script stays quiet. If Telegram rejects the message, the row is stored with the alert unsent and the next run tries again.
6. A price rise does not alert.

`fixture` on a product reads a local HTML file instead of the URL. `config.demo.yaml` uses that so you can try the pipeline with no network. Remove `fixture` when `url` points at a real page.

## Setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
cp config.example.yaml config.yaml
```

Put the bot token and chat id in `.env`. The script refuses to send while those values still start with `replace-`. It does not print the token if Telegram returns an error.

## Offline demo

```bash
python -m price_monitor --config config.demo.yaml --dry-run
python -m price_monitor --config config.demo.yaml --history suria-desk-lamp
```

The sample lamp is RM 129.00 and the threshold is RM 99.00, so the first two runs store the price and do not alert. Edit `samples/kedai-lampu-suria.html`, change `RM 129.00` to `RM 89.00`, and run the dry-run again. The script prints a below-threshold alert. `--dry-run` does not call Telegram, and it leaves the alert unsent so a later real run can still deliver it.

## Tests

```bash
python -m unittest discover -s tests -v
```

The tests parse `samples/kedai-lampu-suria.html` and `samples/pasar-mini-harmoni.html`. The lamp page has a shipping line at RM 8.00 so a selector of `.shipping` would be the wrong price. The kettle page has a crossed-out RM 69.00 and the real price in `data-price`. No test opens a socket.

## Schedule

`deploy/price-monitor.cron` is an hourly crontab line. `deploy/price-monitor.service` and `deploy/price-monitor.timer` are the systemd pair: a oneshot service and an hourly timer. Both assume the project lives in `/opt/price-monitor-python`. Change that path, then:

```bash
sudo cp deploy/price-monitor.service deploy/price-monitor.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now price-monitor.timer
```

The service reads `/opt/price-monitor-python/.env`. The script also loads a `.env` next to the config file, and a variable already set in the environment wins.

## Project layout

| Path | Role |
| --- | --- |
| `price_monitor/` | Config, fetch, parse, SQLite, Telegram, CLI |
| `config.example.yaml` | Product list with `example.invalid` URLs |
| `config.demo.yaml` | Same products, reading the sample HTML |
| `samples/` | Saved product pages |
| `deploy/` | Cron line and systemd timer |
| `.env.example` | `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` |

## Portfolio write-up

This Python monitor checks a list of product pages on a schedule you set with cron or a systemd timer. Each product brings its own CSS selector, so Kedai Lampu Suria and Pasar Mini Harmoni can be read in one run without a new scraper per site. The script fetches the page, reads the price with BeautifulSoup, and stores every check in SQLite. When the price crosses below a threshold, or drops by more than a percentage you set, it sends one Telegram alert and stays quiet while the price does not change. The bot token and chat id are environment variables. Tests use saved HTML, so the suite never hits a live website.

## Limits

- One element per product. A page that only paints the price in JavaScript after load will not show it to `requests`. Use a selector that exists in the HTML response, or replace the fetcher.
- The alert compares with the previous stored price, not with the lowest price ever seen.
- Politeness is your job on a real site: the example runs hourly and sends a plain user agent. Do not point it at a site that forbids automated reads.
