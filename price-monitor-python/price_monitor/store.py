"""SQLite history. Prices are stored as text so Decimal round-trips exactly."""

import sqlite3
from decimal import Decimal
from pathlib import Path

from price_monitor.models import PriceCheck


SCHEMA = """
CREATE TABLE IF NOT EXISTS price_checks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    checked_at TEXT NOT NULL,
    price TEXT NOT NULL,
    currency TEXT NOT NULL,
    url TEXT NOT NULL,
    alert_reasons TEXT NOT NULL DEFAULT '',
    alert_sent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_price_checks_product ON price_checks (product_id, id);
"""


class PriceStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(path)
        self._conn.row_factory = sqlite3.Row
        self._conn.executescript(SCHEMA)

    def close(self) -> None:
        self._conn.close()

    def latest(self, product_id: str) -> PriceCheck | None:
        row = self._conn.execute(
            """
            SELECT product_id, checked_at, price, currency, url, alert_reasons, alert_sent
            FROM price_checks
            WHERE product_id = ?
            ORDER BY id DESC
            LIMIT 1
            """,
            (product_id,),
        ).fetchone()
        if row is None:
            return None
        return self._to_check(row)

    def insert(self, check: PriceCheck) -> None:
        self._conn.execute(
            """
            INSERT INTO price_checks
                (product_id, checked_at, price, currency, url, alert_reasons, alert_sent)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                check.product_id,
                check.checked_at,
                format(check.price, "f"),
                check.currency,
                check.url,
                check.alert_reasons,
                1 if check.alert_sent else 0,
            ),
        )
        self._conn.commit()

    def history(self, product_id: str, limit: int = 20) -> list[PriceCheck]:
        rows = self._conn.execute(
            """
            SELECT product_id, checked_at, price, currency, url, alert_reasons, alert_sent
            FROM price_checks
            WHERE product_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (product_id, limit),
        ).fetchall()
        return [self._to_check(row) for row in rows]

    @staticmethod
    def _to_check(row: sqlite3.Row) -> PriceCheck:
        return PriceCheck(
            product_id=row["product_id"],
            checked_at=row["checked_at"],
            price=Decimal(row["price"]),
            currency=row["currency"],
            url=row["url"],
            alert_reasons=row["alert_reasons"],
            alert_sent=bool(row["alert_sent"]),
        )
