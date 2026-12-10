"""Telegram alerts.

The bot token is sent to api.telegram.org and is never written to the log.
A failure message includes the HTTP status only.
"""

from decimal import Decimal

import requests

from price_monitor.models import AlertError, Product


def format_alert(
    product: Product,
    price: Decimal,
    previous: Decimal | None,
    reasons: list[str],
) -> str:
    """One message for every reason that fired on this check."""
    lines = [
        f"Price alert: {product.name}",
        f"Shop: {product.shop}",
        f"Now: {product.currency} {price}",
    ]
    if previous is not None:
        lines.append(f"Was: {product.currency} {previous}")
    lines.append(f"Threshold: {product.currency} {product.threshold}")
    lines.append("Reasons: " + ", ".join(reasons))
    lines.append(product.url)
    return "\n".join(lines)


def send_telegram(token: str, chat_id: str, text: str, post=None) -> None:
    if not token or token.startswith("replace-"):
        raise AlertError("Set TELEGRAM_BOT_TOKEN in the environment.")
    if not chat_id or str(chat_id).startswith("replace-"):
        raise AlertError("Set TELEGRAM_CHAT_ID in the environment.")

    # The token sits in the URL. Do not log this URL.
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "disable_web_page_preview": True,
    }
    sender = post or requests.post
    try:
        response = sender(url, json=payload, timeout=20)
    except requests.RequestException as exc:
        raise AlertError("Telegram request failed") from exc

    status = getattr(response, "status_code", None)
    if status is not None and status >= 400:
        raise AlertError(f"Telegram HTTP {status}")
    body = response.json() if hasattr(response, "json") else {}
    if isinstance(body, dict) and body.get("ok") is False:
        raise AlertError("Telegram returned ok=false")
