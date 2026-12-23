from wayback.candidates import group_of, select


def test_group_of():
    assert group_of("http://www.pngx.com.pg/data/BSP.csv") == "data_csv"
    assert group_of("http://www.pomsox.com.pg:80/") == "home"
    assert group_of("https://www.pngx.com.pg/index.php") == "home"
    assert group_of("http://www.pomsox.com.pg/company_info.php?code=BSP") == "company_info"
    assert group_of("http://www.pomsox.com.pg/company_hist.php?code=OSH") == "company_hist"
    assert group_of("https://www.pngx.com.pg/companies/market-statistics/") == "market_statistics"
    assert group_of("http://www.pomsox.com.pg/publications/2008_pomsox_year__end_statistics.pdf") == "year_end_stats"
    assert group_of("https://www.pngx.com.pg/wp-json/oembed/1.0/embed?url=x") is None
    assert group_of("https://www.pngx.com.pg/data/BSP.csv.bak") is None
    assert group_of("http://evil.example/www.pngx.com.pg/data/BSP.csv") is None


def test_select_dedupes_and_sorts():
    rows = [dict(timestamp="2", original="http://pomsox.com.pg/shares.htm", mimetype="text/html", length="1"),
            dict(timestamp="1", original="http://pomsox.com.pg/shares.htm", mimetype="text/html", length="1"),
            dict(timestamp="1", original="http://pomsox.com.pg/shares.htm", mimetype="text/html", length="1"),
            dict(timestamp="1", original="http://pomsox.com.pg/faq.php", mimetype="text/html", length="1")]
    assert [r["timestamp"] for r in select(rows)] == ["1", "2"]
