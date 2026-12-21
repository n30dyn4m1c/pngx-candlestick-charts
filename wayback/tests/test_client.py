import pytest

from wayback.client import Client, FetchError


def test_cache_hit_never_touches_network(tmp_path, monkeypatch):
    c = Client(cache_dir=tmp_path)
    calls = []
    monkeypatch.setattr(c, "_fetch", lambda url, t: calls.append(url) or (200, b"hello", {}))
    assert c.get("https://example/x") == b"hello"
    assert c.get("https://example/x") == b"hello"
    assert calls == ["https://example/x"]
    # a fresh client (a re-run) reads the same cache, offline
    assert Client(cache_dir=tmp_path, offline=True).get("https://example/x") == b"hello"


def test_permanent_error_is_cached(tmp_path, monkeypatch):
    c = Client(cache_dir=tmp_path)
    monkeypatch.setattr(c, "_fetch", lambda url, t: (404, b"", {}))
    with pytest.raises(FetchError):
        c.get("https://example/missing")
    with pytest.raises(FetchError) as e:
        Client(cache_dir=tmp_path, offline=True).get("https://example/missing")
    assert e.value.cached and e.value.status == 404


def test_offline_miss_raises(tmp_path):
    with pytest.raises(FetchError):
        Client(cache_dir=tmp_path, offline=True).get("https://example/none")
