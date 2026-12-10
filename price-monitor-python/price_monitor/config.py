"""Load the product list.

Paths inside the file are relative to the config file, not the shell's
current directory. Cron can start in / and the database still lands next
to the config.
"""

from decimal import Decimal, InvalidOperation
from pathlib import Path

import yaml

from price_monitor.models import ConfigError, Product
from price_monitor.parse import PARSERS


def load_config(path: Path) -> tuple[list[Product], Path, float, str]:
    path = path.resolve()
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise ConfigError(f"Could not read {path}") from exc
    except yaml.YAMLError as exc:
        raise ConfigError(f"Invalid YAML in {path}: {exc}") from exc

    if not isinstance(raw, dict):
        raise ConfigError("Config must be a mapping")

    currency = str(raw.get("currency") or "MYR")
    timeout = float(raw.get("timeout_seconds") or 20)
    user_agent = str(raw.get("user_agent") or "PriceMonitorDemo/1.0")
    database = Path(str(raw.get("database") or "data/prices.sqlite"))
    if not database.is_absolute():
        database = path.parent / database

    products_raw = raw.get("products")
    if not isinstance(products_raw, list) or not products_raw:
        raise ConfigError("Config needs a non-empty products list")

    products: list[Product] = []
    seen: set[str] = set()
    for index, item in enumerate(products_raw, start=1):
        products.append(_product(item, index, currency, path.parent))
        if products[-1].id in seen:
            raise ConfigError(f"Duplicate product id {products[-1].id!r}")
        seen.add(products[-1].id)

    return products, database, timeout, user_agent


def _product(item: object, index: int, currency: str, config_dir: Path) -> Product:
    if not isinstance(item, dict):
        raise ConfigError(f"Product {index} must be a mapping")
    for key in ("id", "name", "url", "selector", "threshold_price", "drop_percent"):
        if key not in item or str(item[key]).strip() == "":
            raise ConfigError(f"Product {index} is missing {key}")

    parser = str(item.get("parser") or "css")
    if parser not in PARSERS:
        known = ", ".join(sorted(PARSERS))
        raise ConfigError(f"Product {item['id']!r} uses unknown parser {parser!r}. Known: {known}")

    fixture = item.get("fixture")
    fixture_path = None
    if fixture:
        fixture_path = str(Path(str(fixture)) if Path(str(fixture)).is_absolute() else config_dir / str(fixture))

    return Product(
        id=str(item["id"]).strip(),
        name=str(item["name"]).strip(),
        shop=str(item.get("shop") or "").strip(),
        url=str(item["url"]).strip(),
        selector=str(item["selector"]).strip(),
        threshold=_decimal(item["threshold_price"], f"{item['id']} threshold_price"),
        drop_percent=_decimal(item["drop_percent"], f"{item['id']} drop_percent"),
        currency=str(item.get("currency") or currency),
        attribute=(str(item["attribute"]).strip() if item.get("attribute") else None),
        parser=parser,
        fixture=fixture_path,
    )


def _decimal(value: object, label: str) -> Decimal:
    try:
        number = Decimal(str(value))
    except InvalidOperation as exc:
        raise ConfigError(f"{label} is not a number: {value!r}") from exc
    if number < 0:
        raise ConfigError(f"{label} cannot be negative")
    return number
