import unittest
from decimal import Decimal
from pathlib import Path

from price_monitor.models import PriceNotFound
from price_monitor.parse import extract_price, parse_css_price

SAMPLES = Path(__file__).resolve().parents[1] / "samples"


class ParseTests(unittest.TestCase):
    def test_ringgit_thousands(self):
        self.assertEqual(extract_price("RM 1,299.00"), Decimal("1299.00"))
        self.assertEqual(extract_price("MYR 49.9"), Decimal("49.90"))

    def test_lamp_selector_ignores_the_shipping_line(self):
        html = (SAMPLES / "kedai-lampu-suria.html").read_text(encoding="utf-8")
        self.assertEqual(parse_css_price(html, ".price"), Decimal("129.00"))
        self.assertEqual(parse_css_price(html, ".shipping"), Decimal("8.00"))

    def test_kettle_attribute_ignores_the_was_price(self):
        html = (SAMPLES / "pasar-mini-harmoni.html").read_text(encoding="utf-8")
        self.assertEqual(parse_css_price(html, "[data-price]", "data-price"), Decimal("49.90"))
        self.assertEqual(parse_css_price(html, ".was"), Decimal("69.00"))

    def test_missing_selector(self):
        html = (SAMPLES / "kedai-lampu-suria.html").read_text(encoding="utf-8")
        with self.assertRaises(PriceNotFound):
            parse_css_price(html, ".does-not-exist")

    def test_unknown_parser_names_the_known_ones(self):
        from price_monitor.parse import parse_price

        with self.assertRaises(PriceNotFound) as caught:
            parse_price("<p class='price'>RM 1.00</p>", ".price", None, "regex")
        self.assertIn("css", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
