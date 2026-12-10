"""Decide whether this check should ping Telegram.

Rules, in order:

1. The first observation is stored and never alerts. There is no "previous".
2. Alert when the new price is at or under the threshold and the previous
   price was above it. Sitting under the threshold does not alert again.
3. Alert when the drop from the previous price is at least drop_percent.
4. If an alert was decided but the send failed, the row is stored with
   alert_sent false. The next run retries while the price is unchanged.
5. A price rise does not alert.
"""

from decimal import Decimal

from price_monitor.models import PriceCheck


def decide_alert(
    previous: PriceCheck | None,
    price: Decimal,
    threshold: Decimal,
    drop_percent: Decimal,
) -> list[str]:
    if previous is None:
        return []

    if (
        previous.price == price
        and not previous.alert_sent
        and previous.alert_reasons
    ):
        return [reason for reason in previous.alert_reasons.split("|") if reason]

    reasons: list[str] = []
    if price <= threshold and previous.price > threshold:
        reasons.append("below_threshold")

    if previous.price > 0 and price < previous.price:
        drop = (previous.price - price) / previous.price * Decimal("100")
        if drop + Decimal("0.0001") >= drop_percent:
            reasons.append("drop_percent")
    return reasons


def drop_percent_between(previous: Decimal, price: Decimal) -> Decimal:
    if previous <= 0:
        return Decimal("0")
    return ((previous - price) / previous * Decimal("100")).quantize(Decimal("0.1"))
