"""One pass over the product list.

A fixture path on a product reads that HTML file and does not call the
network. That is how the demo and the tests run offline. A real config
leaves fixture unset and the fetcher downloads the URL.
"""

from datetime import datetime, timezone
from pathlib import Path

from price_monitor.decide import decide_alert
from price_monitor.http import fetch_html
from price_monitor.models import PriceCheck, Product, RunResult
from price_monitor.notify import format_alert, send_telegram
from price_monitor.parse import parse_price
from price_monitor.store import PriceStore


def run_once(
    products: list[Product],
    store: PriceStore,
    *,
    timeout: float,
    user_agent: str,
    token: str,
    chat_id: str,
    dry_run: bool = False,
    now: datetime | None = None,
    fetcher=None,
    sender=None,
) -> list[RunResult]:
    moment = now or datetime.now(timezone.utc)
    checked_at = moment.strftime("%Y-%m-%dT%H:%M:%SZ")
    fetch = fetcher or fetch_html
    results: list[RunResult] = []

    for product in products:
        try:
            html = _load_html(product, fetch, timeout, user_agent)
            price = parse_price(html, product.selector, product.attribute, product.parser)
        except Exception as exc:  # one bad page should not drop the rest
            results.append(RunResult(product.id, None, False, [], str(exc)))
            continue

        previous = store.latest(product.id)
        reasons = decide_alert(previous, price, product.threshold, product.drop_percent)
        alert_sent = False
        if reasons:
            text = format_alert(
                product,
                price,
                previous.price if previous else None,
                reasons,
            )
            if dry_run:
                print(text)
                # Leave alert_sent false so a later real run still sends.
                alert_sent = False
            else:
                try:
                    send_telegram(token, chat_id, text, post=sender)
                    alert_sent = True
                except Exception as exc:
                    results.append(
                        _saved(
                            store,
                            product,
                            checked_at,
                            price,
                            reasons,
                            False,
                            error=str(exc),
                        )
                    )
                    continue

        results.append(_saved(store, product, checked_at, price, reasons, alert_sent))

    return results


def _load_html(product: Product, fetch, timeout: float, user_agent: str) -> str:
    if product.fixture:
        return Path(product.fixture).read_text(encoding="utf-8")
    return fetch(product.url, timeout, user_agent)


def _saved(
    store: PriceStore,
    product: Product,
    checked_at: str,
    price,
    reasons: list[str],
    alert_sent: bool,
    error: str | None = None,
) -> RunResult:
    store.insert(
        PriceCheck(
            product_id=product.id,
            checked_at=checked_at,
            price=price,
            currency=product.currency,
            url=product.url,
            alert_reasons="|".join(reasons),
            alert_sent=alert_sent,
        )
    )
    return RunResult(product.id, price, alert_sent, reasons, error)
