"""Command line. Cron and the systemd timer call this once and exit."""

import argparse
import os
import sys
from pathlib import Path

from price_monitor.config import load_config
from price_monitor.envfile import load_env_file
from price_monitor.models import ConfigError, MonitorError
from price_monitor.monitor import run_once
from price_monitor.store import PriceStore


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check product prices and alert on drops.")
    parser.add_argument("--config", default="config.yaml", help="Path to the YAML product list")
    parser.add_argument("--dry-run", action="store_true", help="Print alerts instead of calling Telegram")
    parser.add_argument("--history", metavar="PRODUCT_ID", help="Print recent checks and exit")
    parser.add_argument("--limit", type=int, default=20, help="Rows to show with --history")
    args = parser.parse_args(argv)

    config_path = Path(args.config)
    load_env_file(config_path.resolve().parent / ".env")
    load_env_file(Path.cwd() / ".env")

    try:
        products, database, timeout, user_agent = load_config(config_path)
    except ConfigError as exc:
        print(exc, file=sys.stderr)
        return 2

    store = PriceStore(database)
    try:
        if args.history:
            rows = store.history(args.history, args.limit)
            if not rows:
                print(f"No checks stored for {args.history}")
                return 0
            for row in rows:
                sent = "sent" if row.alert_sent else "not-sent"
                reasons = row.alert_reasons or "-"
                print(f"{row.checked_at}  {row.currency} {row.price}  {reasons}  {sent}")
            return 0

        results = run_once(
            products,
            store,
            timeout=timeout,
            user_agent=user_agent,
            token=os.environ.get("TELEGRAM_BOT_TOKEN", ""),
            chat_id=os.environ.get("TELEGRAM_CHAT_ID", ""),
            dry_run=args.dry_run,
        )
    except MonitorError as exc:
        print(exc, file=sys.stderr)
        return 1
    finally:
        store.close()

    failed = False
    for result in results:
        if result.error and result.price is None:
            failed = True
            print(f"{result.product_id}  FAILED  {result.error}", file=sys.stderr)
            continue
        if result.error:
            failed = True
            print(
                f"{result.product_id}  {result.price}  alert failed: {result.error}",
                file=sys.stderr,
            )
            continue
        if result.alerted:
            print(f"{result.product_id}  {result.price}  alert sent: {', '.join(result.reasons)}")
        elif result.reasons and args.dry_run:
            print(f"{result.product_id}  {result.price}  dry-run: {', '.join(result.reasons)}")
        else:
            print(f"{result.product_id}  {result.price}  no alert")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
