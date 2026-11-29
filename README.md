# HotGiftList

A static, trend-tracked gift directory for **Kids**, **For Her** (wife/girlfriend) and **For Him** (husband/boyfriend).

## How it works
1. **Find what's hot first.** `scripts/refresh-trends.mjs` runs daily (GitHub Action) and reads public RSS feeds listed in `data/sources.json` (news gift guides, toy industry, Reddit gift communities, Google Trends). It scores every gift by recent, recency-weighted mentions and auto-adds new products that keep showing up across several sources.
2. **Work backwards to the stores.** For each item it records which retailers the articles mention it at, adds likely stores by category, and (optionally) verifies availability and price via official product APIs (`BESTBUY_API_KEY` repo secret).
3. **Link the best affiliate option.** The site picks the main "See at …" button by: stores you're approved with first, then verified/mentioned stores, then commission rate. Other stores show as "Also at …".

## Turning on money
Edit `assets/config.js`:
- `retailers.Amazon.param` → `"tag=yourtag-20"` (Amazon Associates)
- `retailers.Walmart.wrap`, `Target.wrap`, … → the deep-link template from Impact / CJ / Awin / Rakuten
- `autoAffiliateScript` → Skimlinks or Sovrn script (monetizes links to ~50k stores at once)
- `adsenseClient` + `adSlots` → Google AdSense; ad slots appear automatically

## Local
```
node scripts/build-pages.mjs      # regenerate HTML from the shared layout
node scripts/refresh-trends.mjs   # pull feeds and re-score
python3 -m http.server            # preview
```
