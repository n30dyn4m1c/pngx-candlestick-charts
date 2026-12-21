from wayback.client import Client, wayback_url
from wayback.fetch import run


def test_fetch_skips_cached_and_counts_failures(tmp_path, monkeypatch):
    csv_p = tmp_path / "c.csv"
    csv_p.write_text("timestamp,original\n2010,http://a/\n2011,http://b/\n2012,http://c/\n")
    c = Client(cache_dir=tmp_path / "cache")
    calls = []

    def fake(url, t):
        calls.append(url)
        return (404, b"", {}) if "http://c/" in url else (200, b"x", {})
    monkeypatch.setattr(c, "_fetch", fake)
    assert run(str(csv_p), c) == {"total": 3, "cached": 0, "downloaded": 2, "failed": 1}
    assert run(str(csv_p), c)["cached"] == 3  # re-run: nothing fetched again
    assert len(calls) == 3 and calls[0] == wayback_url("2010", "http://a/")
