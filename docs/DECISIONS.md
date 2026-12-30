# Decisions

What Neo decided or approved, newest first. Entries come from his own words or from pull requests he merged. Dates are Port Moresby time. Coding rules are in `AGENTS.md`, not here. This repo is public, so leave out client matters, prices, contact details, other people's names and anything about security.

- **2026-12-25: Show prices in kina first, with a % switch, and show company names. The "Inspired by" line is removed.** Source: PR #13.
- **2026-12-25: The page is a price and volume viewer that uses closing prices. It replaces the candlestick chart.** Why: PNGX publishes no reliable high and low for the day. Source: PRs #7 and #12, `README.md`.
- **2026-12-21: Recover older prices from the Wayback Machine only, with no paid sources. Never guess or fill in a price, and keep the source of every record.** Why: one wrong price is worse than a gap. Source: `SPECS.md`, PR #8.
- **2026-12-20: Collect prices from PNGX's own daily files and keep them in this repo, instead of calling the NUKU API.** Why: the hosted API had stopped answering. Source: PR #4.
