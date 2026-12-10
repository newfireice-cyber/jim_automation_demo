import tempfile
import unittest
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

from price_monitor.config import load_config
from price_monitor.decide import decide_alert
from price_monitor.models import AlertError, PriceCheck, Product
from price_monitor.monitor import run_once
from price_monitor.notify import format_alert, send_telegram
from price_monitor.store import PriceStore

ROOT = Path(__file__).resolve().parents[1]
WHEN = datetime(2026, 12, 10, 3, 0, tzinfo=timezone.utc)


def product(**overrides) -> Product:
    base = dict(
        id="lamp",
        name="Suria Desk Lamp",
        shop="Kedai Lampu Suria",
        url="https://example.invalid/lamp",
        selector=".price",
        threshold=Decimal("80.00"),
        drop_percent=Decimal("10"),
        currency="MYR",
    )
    base.update(overrides)
    return Product(**base)


def previous(price, reasons="", sent=True) -> PriceCheck:
    return PriceCheck("lamp", "2026-12-09T03:00:00Z", Decimal(price), "MYR", "https://example.invalid/lamp", reasons, sent)


class DecideTests(unittest.TestCase):
    def test_first_observation_is_silent(self):
        self.assertEqual(decide_alert(None, Decimal("70"), Decimal("80"), Decimal("10")), [])

    def test_crossing_under_the_threshold(self):
        reasons = decide_alert(previous("100"), Decimal("79"), Decimal("80"), Decimal("25"))
        self.assertEqual(reasons, ["below_threshold"])

    def test_percent_drop(self):
        reasons = decide_alert(previous("100"), Decimal("85"), Decimal("50"), Decimal("10"))
        self.assertEqual(reasons, ["drop_percent"])

    def test_both_reasons_in_one_check(self):
        reasons = decide_alert(previous("100"), Decimal("70"), Decimal("80"), Decimal("10"))
        self.assertEqual(reasons, ["below_threshold", "drop_percent"])

    def test_staying_under_the_threshold_does_not_repeat(self):
        prior = previous("79", "below_threshold", sent=True)
        self.assertEqual(decide_alert(prior, Decimal("79"), Decimal("80"), Decimal("10")), [])

    def test_failed_send_is_retried_at_the_same_price(self):
        prior = previous("79", "below_threshold", sent=False)
        self.assertEqual(decide_alert(prior, Decimal("79"), Decimal("80"), Decimal("10")), ["below_threshold"])

    def test_a_rise_is_not_an_alert(self):
        self.assertEqual(decide_alert(previous("79"), Decimal("90"), Decimal("80"), Decimal("10")), [])


class StoreTests(unittest.TestCase):
    def test_round_trip(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = PriceStore(Path(tmp) / "prices.sqlite")
            store.insert(previous("129.00"))
            latest = store.latest("lamp")
            store.close()
        self.assertEqual(latest.price, Decimal("129.00"))
        self.assertTrue(latest.alert_sent)


class TelegramTests(unittest.TestCase):
    def test_payload_and_errors_do_not_echo_the_token(self):
        seen = {}

        class Response:
            status_code = 200

            def json(self):
                return {"ok": True}

        def post(url, json, timeout):
            seen["url"] = url
            seen["json"] = json
            seen["timeout"] = timeout
            return Response()

        send_telegram("12345:secret", "99", "hello", post=post)
        self.assertIn("12345:secret", seen["url"])
        self.assertEqual(seen["json"]["chat_id"], "99")
        self.assertEqual(seen["json"]["text"], "hello")
        self.assertNotIn("secret", seen["json"]["text"])

        class Bad:
            status_code = 401

            def json(self):
                return {"ok": False}

        with self.assertRaises(AlertError) as caught:
            send_telegram("12345:secret", "99", "hello", post=lambda *a, **k: Bad())
        self.assertNotIn("secret", str(caught.exception))

    def test_placeholder_token_is_refused(self):
        with self.assertRaises(AlertError):
            send_telegram("replace-with-bot-token", "1", "hi")


class MonitorTests(unittest.TestCase):
    def test_fixture_run_does_not_fetch(self):
        products, database, timeout, user_agent = load_config(ROOT / "config.demo.yaml")
        self.assertTrue(all(product.fixture for product in products))

        def explode(*args, **kwargs):
            raise AssertionError("network fetch")

        with tempfile.TemporaryDirectory() as tmp:
            store = PriceStore(Path(tmp) / "prices.sqlite")
            results = run_once(
                products,
                store,
                timeout=timeout,
                user_agent=user_agent,
                token="",
                chat_id="",
                dry_run=True,
                now=WHEN,
                fetcher=explode,
            )
            self.assertEqual([result.price for result in results], [Decimal("129.00"), Decimal("49.90")])
            self.assertTrue(all(result.reasons == [] for result in results))
            again = run_once(
                products,
                store,
                timeout=timeout,
                user_agent=user_agent,
                token="",
                chat_id="",
                dry_run=True,
                now=WHEN,
                fetcher=explode,
            )
            store.close()
        self.assertTrue(all(result.reasons == [] for result in again))

    def test_drop_sends_once_and_does_not_repeat(self):
        item = product(threshold=Decimal("99"), drop_percent=Decimal("10"))
        pages = iter(["<p class='price'>RM 120.00</p>", "<p class='price'>RM 90.00</p>"])

        def fetch(url, timeout, user_agent):
            return next(pages)

        sent = []

        def post(url, json, timeout):
            sent.append(json["text"])

            class Response:
                status_code = 200

                def json(self):
                    return {"ok": True}

            return Response()

        with tempfile.TemporaryDirectory() as tmp:
            store = PriceStore(Path(tmp) / "prices.sqlite")
            first = run_once([item], store, timeout=5, user_agent="test", token="123:abc", chat_id="7", now=WHEN, fetcher=fetch, sender=post)
            second = run_once([item], store, timeout=5, user_agent="test", token="123:abc", chat_id="7", now=WHEN, fetcher=fetch, sender=post)
            third = run_once(
                [item],
                store,
                timeout=5,
                user_agent="test",
                token="123:abc",
                chat_id="7",
                now=WHEN,
                fetcher=lambda *a, **k: "<p class='price'>RM 90.00</p>",
                sender=post,
            )
            store.close()

        self.assertEqual(first[0].reasons, [])
        self.assertEqual(second[0].reasons, ["below_threshold", "drop_percent"])
        self.assertTrue(second[0].alerted)
        self.assertEqual(len(sent), 1)
        self.assertIn("Kedai Lampu Suria", sent[0])
        self.assertIn("MYR 90.00", sent[0])
        self.assertEqual(third[0].reasons, [])

        text = format_alert(item, Decimal("90.00"), Decimal("120.00"), ["below_threshold"])
        self.assertIn("Suria Desk Lamp", text)


class ReadmeTests(unittest.TestCase):
    def test_portfolio_write_up_length(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        start = readme.split("## Portfolio write-up", 1)[1]
        body = start.split("\n## ", 1)[0].strip()
        words = body.split()
        self.assertGreaterEqual(len(words), 80, len(words))
        self.assertLessEqual(len(words), 120, len(words))


if __name__ == "__main__":
    unittest.main()
