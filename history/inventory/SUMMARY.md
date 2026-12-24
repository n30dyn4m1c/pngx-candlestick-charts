# CDX inventory summary

Captures (status 200, collapsed by digest): **159247**; distinct URLs: **38226**.

| source | asset | csv | doc | feed | html | image | other | pdf | total |
|---|---|---|---|---|---|---|---|---|---|
| pngx.com.pg | 481 | 31 | 2 | 199 | 140346 | 146 | 10 | 4653 | 145868 |
| www.pngx.com.pg | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| pomsox.com.pg | 118 | 16 | 2 | 2 | 12831 | 194 | 13 | 203 | 13379 |
| www.pomsox.com.pg | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **all** | 599 | 47 | 4 | 201 | 153177 | 340 | 23 | 4856 | 159247 |

The www rows are 0 by design: the CDX API treats `www.` and the bare domain as the same URL, so the www queries return the same captures, and those are counted once, under the bare domain.
