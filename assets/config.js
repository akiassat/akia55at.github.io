// HotGiftList site configuration.
// Drop monetization IDs in here as you get approved; everything else picks them up.
window.GIFTPULSE_CONFIG = {
  siteName: "HotGiftList",
  // Visual theme: "champagne", "midnight", "sage", or "" for the neutral base. Preview any page with ?theme=name.
  theme: "champagne",

  // Retailers we can send a gift to. For each one:
  //   search:  where to land if we don't have an exact product URL ({q} = search phrase)
  //   wrap:    affiliate deep-link template once approved ({url} = encoded destination). Empty = plain link.
  //   param:   OR a query param to append (used by Amazon Associates)
  //   rate:    rough commission %, used to pick which store gets the main button
  retailers: {
    Amazon:     { search: "https://www.amazon.com/s?k={q}", param: "", rate: 3 },          // param e.g. "tag=hotgiftlist-20"
    Walmart:    { search: "https://www.walmart.com/search?q={q}", wrap: "", rate: 4 },     // Impact: "https://goto.walmart.com/c/ID/565706/9383?u={url}"
    Target:     { search: "https://www.target.com/s?searchTerm={q}", wrap: "", rate: 5 },  // Impact: "https://goto.target.com/c/ID/81938/2092?u={url}"
    "Best Buy": { search: "https://www.bestbuy.com/site/searchpage.jsp?st={q}", wrap: "", rate: 1 },
    Etsy:       { search: "https://www.etsy.com/search?q={q}", wrap: "", rate: 4 },        // Awin
    Ulta:       { search: "https://www.ulta.com/search?search={q}", wrap: "", rate: 4 },
    Sephora:    { search: "https://www.sephora.com/search?keyword={q}", wrap: "", rate: 5 },
    Nordstrom:  { search: "https://www.nordstrom.com/sr?keyword={q}", wrap: "", rate: 5 },
    "Brand site": { search: "", wrap: "", rate: 8 }
  },

  // Optional catch-all: Skimlinks or Sovrn Commerce turn ordinary links to ~50,000 stores
  // into affiliate links automatically. Paste the script URL they give you here.
  autoAffiliateScript: "",   // e.g. "https://s.skimresources.com/js/123456X789.skimlinks.js"

  // Price-drop email sign-up (Ali's pick: design B). Paste the Kit (kit.com) form URL, e.g.
  // "https://app.kit.com/forms/1234567/subscriptions". Empty = the sign-up box stays hidden (preview with ?preview=signup).
  newsletterForm: "https://app.kit.com/forms/10260108/subscriptions",

  // Google AdSense publisher ID, e.g. "ca-pub-1234567890123456". Empty = ad slots stay hidden.
  adsenseClient: "",
  adSlots: { "home-mid": "", "list-top": "", "list-inline": "" }
};
