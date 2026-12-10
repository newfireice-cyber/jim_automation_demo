"""Read a price out of HTML.

Each product in the config brings its own CSS selector. Register another
callable in PARSERS if a site needs something CSS cannot express. The
built-in parser is named "css".
"""

import re
from decimal import Decimal, InvalidOperation

from bs4 import BeautifulSoup

from price_monitor.models import PriceNotFound

# Group 1 is the whole number (commas allowed). Group 2 is the optional sen.
_PRICE_RE = re.compile(
    r"([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(\.[0-9]{1,2})?",
)
_MARKED_RE = re.compile(
    r"(?:RM|MYR)\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(\.[0-9]{1,2})?",
    re.IGNORECASE,
)


def extract_price(raw: str) -> Decimal:
    """Turn 'RM 1,299.00' or '49.90' into Decimal('1299.00') / Decimal('49.90')."""
    text = str(raw).replace("\xa0", " ").strip()
    # Prefer the number that follows a currency marker when the element
    # also contains another figure, such as a shipping note.
    match = _MARKED_RE.search(text) or _PRICE_RE.search(text)
    if not match:
        raise PriceNotFound(f"No price found in {text!r}")
    whole = match.group(1).replace(",", "")
    frac = match.group(2) or ".00"
    if len(frac) == 2:
        frac = frac + "0"
    try:
        return Decimal(whole + frac).quantize(Decimal("0.01"))
    except InvalidOperation as exc:
        raise PriceNotFound(f"Could not read a price from {text!r}") from exc


def parse_css_price(html: str, selector: str, attribute: str | None = None) -> Decimal:
    """Return the price from the first element matching selector.

    attribute, when set, reads that attribute instead of the visible text.
    That is how a page can show 'RM 49.90' and also expose data-price="49.90".
    """
    soup = BeautifulSoup(html, "html.parser")
    node = soup.select_one(selector)
    if node is None:
        raise PriceNotFound(f"No element matched selector {selector!r}")
    if attribute:
        raw = node.get(attribute)
        if raw is None or str(raw).strip() == "":
            raise PriceNotFound(f"Element {selector!r} has no attribute {attribute!r}")
    else:
        raw = node.get_text(" ", strip=True)
    return extract_price(str(raw))


# Add a function here and name it in the product's `parser` field.
PARSERS = {
    "css": parse_css_price,
}


def parse_price(html: str, selector: str, attribute: str | None, parser: str) -> Decimal:
    if parser not in PARSERS:
        known = ", ".join(sorted(PARSERS))
        raise PriceNotFound(f"Unknown parser {parser!r}. Known parsers: {known}")
    return PARSERS[parser](html, selector, attribute)
