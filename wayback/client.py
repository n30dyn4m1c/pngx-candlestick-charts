"""Polite, cached access to the Wayback Machine.

- One request at a time, at most ~1 per second (MIN_INTERVAL).
- Retries with exponential backoff on 429, 5xx and connection errors.
- Every successful response is cached on disk; a cached URL is never fetched again.
"""
from __future__ import annotations

import hashlib
import json
import os
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = Path(os.environ.get("WAYBACK_CACHE", ROOT / "history" / "cache"))
USER_AGENT = ("pngx-candlestick-charts history recovery/0.1 "
              "(archival research on PNGX prices; sequential, ~1 req/s)")
MIN_INTERVAL = 1.1
MAX_ATTEMPTS = 6


def wayback_url(timestamp: str, original: str, raw: bool = True) -> str:
    """URL of a snapshot. raw=True adds id_ so the archive returns the original bytes."""
    return f"https://web.archive.org/web/{timestamp}{'id_' if raw else ''}/{original}"


def cache_key(url: str) -> str:
    return hashlib.sha256(url.encode()).hexdigest()[:32]


class Client:
    def __init__(self, cache_dir: Path = CACHE_DIR, offline: bool = False):
        self.cache_dir = Path(cache_dir)
        self.offline = offline
        self.session = requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        self._last = 0.0
        self.network_requests = 0

    def _paths(self, url: str):
        k = cache_key(url)
        d = self.cache_dir / k[:2]
        return d / f"{k}.body", d / f"{k}.json"

    def cached(self, url: str) -> bool:
        return self._paths(url)[1].exists()

    def meta(self, url: str) -> dict | None:
        p = self._paths(url)[1]
        return json.loads(p.read_text()) if p.exists() else None

    def get(self, url: str, timeout: int = 90) -> bytes:
        """Body for url, from cache when present. Raises on a permanent failure."""
        body_p, meta_p = self._paths(url)
        if meta_p.exists():
            meta = json.loads(meta_p.read_text())
            if meta.get("error"):
                raise FetchError(url, meta["status"], cached=True)
            return body_p.read_bytes()
        if self.offline:
            raise FetchError(url, None, cached=False, msg="offline and not cached")
        status, body, headers = self._fetch(url, timeout)
        meta_p.parent.mkdir(parents=True, exist_ok=True)
        meta = {"url": url, "status": status, "fetched": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "content_type": headers.get("Content-Type"), "length": len(body or b"")}
        if status == 200:
            body_p.write_bytes(body)
        else:  # permanent 4xx: remember it so re-runs don't ask again
            meta["error"] = True
        meta_p.write_text(json.dumps(meta, indent=1))
        if status != 200:
            raise FetchError(url, status, cached=False)
        return body

    def _fetch(self, url, timeout):
        delay = 5.0
        for attempt in range(1, MAX_ATTEMPTS + 1):
            wait = self._last + MIN_INTERVAL - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            self.network_requests += 1
            try:
                r = self.session.get(url, timeout=timeout)
            except requests.RequestException as e:
                err = e
                status = None
            else:
                status = r.status_code
                if status == 200 or (400 <= status < 500 and status != 429):
                    return status, r.content, r.headers
                err = f"HTTP {status}"
                ra = r.headers.get("Retry-After")
                if ra and ra.isdigit():
                    delay = max(delay, float(ra))
            if attempt == MAX_ATTEMPTS:
                raise FetchError(url, status, cached=False, msg=str(err))
            print(f"  retry {attempt} in {delay:.0f}s: {err} ({url})", flush=True)
            time.sleep(delay)
            delay = min(delay * 2, 300)


class FetchError(Exception):
    def __init__(self, url, status, cached, msg=""):
        super().__init__(f"{url}: HTTP {status} {msg}".strip())
        self.url, self.status, self.cached = url, status, cached
