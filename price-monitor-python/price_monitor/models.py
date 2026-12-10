"""Shared types. Prices stay as Decimal so sen are not binary fractions."""

from dataclasses import dataclass
from decimal import Decimal


class MonitorError(Exception):
    """Base for errors a client can show to a seller."""


class ConfigError(MonitorError):
    """The YAML config is missing a field or has a value we cannot use."""


class PriceNotFound(MonitorError):
    """The selector matched nothing, or the text was not a price."""


class AlertError(MonitorError):
    """Telegram did not accept the message. The token is not included."""


@dataclass(frozen=True)
class Product:
    id: str
    name: str
    shop: str
    url: str
    selector: str
    threshold: Decimal
    drop_percent: Decimal
    currency: str
    attribute: str | None = None
    parser: str = "css"
    fixture: str | None = None


@dataclass(frozen=True)
class PriceCheck:
    product_id: str
    checked_at: str
    price: Decimal
    currency: str
    url: str
    alert_reasons: str
    alert_sent: bool


@dataclass(frozen=True)
class RunResult:
    product_id: str
    price: Decimal | None
    alerted: bool
    reasons: list[str]
    error: str | None = None
