"""Unit tests of dedupe/conflict/coverage rules on hand-built records (not parser fixtures)."""
import csv
import json

from wayback import coverage
from wayback.normalize import chart_rows, dedupe, write_outputs


def rec(ts, close=None, **kw):
    base = dict(date="2010-05-03", code="bsp", short_name=None, close=close,
                source_format="test", snapshot_timestamp=ts, original_url="http://www.pomsox.com.pg/p",
                wayback_url=f"https://web.archive.org/web/{ts}/http://www.pomsox.com.pg/p")
    base.update(kw)
    return base


def test_identical_duplicates_collapse_without_conflict():
    kept, conflicts, rejected = dedupe([rec("20100504000000", 7.5), rec("20100503000000", 7.5)])
    assert len(kept) == 1 and conflicts == [] and rejected == []
    assert kept[0]["snapshot_timestamp"] == "20100503000000"  # earliest snapshot kept
    assert kept[0]["sources"] == 2 and kept[0]["conflict"] == 0
    assert kept[0]["code"] == "BSP"


def test_disagreement_is_logged_not_silently_resolved():
    kept, conflicts, _ = dedupe([rec("20100503000000", 7.5), rec("20100504000000", 7.6)])
    assert len(kept) == 1 and kept[0]["conflict"] == 1
    assert conflicts[0]["fields"] == "close"
    assert json.loads(conflicts[0]["kept"]) == {"close": 7.5}
    assert json.loads(conflicts[0]["other"]) == {"close": 7.6}


def test_more_complete_record_wins_and_missing_fields_are_not_conflicts():
    a = rec("20100503000000", 7.5)
    b = rec("20100509000000", 7.5, open=7.4, high=7.6, low=7.3)
    kept, conflicts, _ = dedupe([a, b])
    assert conflicts == [] and kept[0]["fields"] == "close|high|low|open"


def test_ticker_map_and_rejections():
    kept, _, rejected = dedupe([rec("20100503000000", 1.0, code="OSL"), rec("20100503000000", 1.0, date="03/05/2010"),
                                rec("20100503000000", 1.0, high=1.0, low=2.0)], {"OSL": "OSH"})
    assert [r["code"] for r in kept] == ["OSH"]
    assert sorted(r["reason"] for r in rejected) == ["bad date", "high < low"]


def test_chart_rows_never_invent_ohlc():
    kept, _, _ = dedupe([rec("20100503000000", 7.5, vol_today=100)])
    assert chart_rows(kept) == [["2010-05-03", None, None, None, 7.5, 100]]
    kept, _, _ = dedupe([rec("20100503000000", None, last=7.4)])
    assert chart_rows(kept) == [["2010-05-03", None, None, None, 7.4, None]]


def test_outputs_and_coverage(tmp_path):
    rs = [rec("20100503000000", 7.5), rec("20100503000000", 7.6, date="2010-06-01", open=7.5, high=7.7, low=7.4)]
    kept, c, rj = dedupe(rs)
    write_outputs(kept, c, rj, history=tmp_path / "h", chart_dir=tmp_path / "c")
    rows = list(csv.DictReader((tmp_path / "h" / "prices.csv").open()))
    assert [(r["code"], r["date"], r["open"]) for r in rows] == [("BSP", "2010-05-03", ""), ("BSP", "2010-06-01", "7.5")]
    assert json.loads((tmp_path / "c" / "BSP.json").read_text())["rows"][0] == ["2010-05-03", None, None, None, 7.5, None]
    s = coverage.summarise(rows)[0]
    assert (s["count"], s["ohlc"], s["close_only"]) == (2, 1, 1)
    assert s["gaps"][0][2] == 20  # weekdays strictly between 3 May and 1 Jun 2010
    assert "| BSP | 2010-05-03 | 2010-06-01 | 2 | 1 | 1 |" in coverage.render([s])
