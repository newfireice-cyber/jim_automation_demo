"""The only module that talks to the network for product pages."""

import requests


def fetch_html(url: str, timeout: float, user_agent: str) -> str:
    response = requests.get(
        url,
        timeout=timeout,
        headers={"User-Agent": user_agent},
    )
    response.raise_for_status()
    return response.text
