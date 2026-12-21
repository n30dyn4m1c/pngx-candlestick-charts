import json

from wayback.cdx import classify, parse_cdx_json
from wayback.client import wayback_url


def test_parse_cdx_json_with_resume_key():
    body = json.dumps([["timestamp", "original"], ["2010", "http://a/"], ["2011", "http://b/"], [], ["KEY"]]).encode()
    rows, key = parse_cdx_json(body)
    assert rows == [{"timestamp": "2010", "original": "http://a/"}, {"timestamp": "2011", "original": "http://b/"}]
    assert key == "KEY"


def test_parse_cdx_json_last_page():
    rows, key = parse_cdx_json(json.dumps([["timestamp"], ["2010"]]).encode())
    assert rows == [{"timestamp": "2010"}] and key is None
    assert parse_cdx_json(b"") == ([], None)


def test_classify():
    assert classify("http://www.pngx.com.pg/data/BSP.csv", "text/plain") == "csv"
    assert classify("http://www.pomsox.com.pg/reports/x.PDF", "application/pdf") == "pdf"
    assert classify("http://www.pngx.com.pg/", "text/html") == "html"
    assert classify("http://www.pngx.com.pg/logo.png", "image/png") == "image"
    assert classify("http://x/a.xls", "application/vnd.ms-excel") == "xls"


def test_wayback_url():
    assert wayback_url("20100101000000", "http://x/a") == "https://web.archive.org/web/20100101000000id_/http://x/a"
    assert wayback_url("20100101000000", "http://x/a", raw=False) == "https://web.archive.org/web/20100101000000/http://x/a"
