// Brand lists for the beauty niche on the Women page (the owner, 2026-11-30 and 2026-12-01).
// A gift counts as K-beauty or clean beauty only when its brand is on these lists. Search queries like
// "korean skincare gift set" also return US brands (The Ordinary, Bubble...), so query tags alone are not trusted.
// "Clean" is each brand's own positioning; the site never claims a formula is safe or non-toxic.
export const KBEAUTY = /laneige|cosrx|biodance|bio[- ]?collagen real deep|innisfree|sulwhasoo|beauty of joseon|\banua\b|round ?lab|torriden|skin1004|medicube|missha|etude house|klairs|dr\.? ?jart|peripera|rom&nd|romand|tirtir|mediheal|numbuzin|isntree|banila|some ?by ?mi|neogen|purito|axis-?y|haruharu|mixsoon|aestura|illiyoon|\babib\b|ma:?nyo|goodal|belif|tonymoly|holika|k-?beauty|korean (skin|beauty)/i;
export const CLEAN = /summer fridays|tatcha|drunk elephant|\bilia\b|kosas|tower ?28|\bsaie\b|rms beauty|herbivore|youth to the people|glow recipe|\bosea\b|true botanicals|biossance|kopari|n[ée]cessaire|westman atelier|merit beauty|kjaer weis|indie lee|ere perez|clean beauty/i;
export const beautyTags = (text) => [...(KBEAUTY.test(text) ? ["kbeauty"] : []), ...(CLEAN.test(text) ? ["clean-beauty"] : [])];
// Display names for multi-word beauty brands, so "Beauty of Joseon" isn't shortened to "Beauty" (or "Tower 28" to "Tower").
const NAMES = [[/beauty of joseon/i, "Beauty of Joseon"], [/tower ?28/i, "Tower 28"], [/summer fridays/i, "Summer Fridays"], [/drunk elephant/i, "Drunk Elephant"],
  [/glow recipe/i, "Glow Recipe"], [/youth to the people/i, "Youth To The People"], [/round ?lab/i, "Round Lab"], [/dr\.? ?jart/i, "Dr. Jart+"],
  [/true botanicals/i, "True Botanicals"], [/rms beauty/i, "RMS Beauty"], [/some ?by ?mi/i, "Some By Mi"], [/westman atelier/i, "Westman Atelier"],
  [/merit beauty/i, "Merit"], [/etude house/i, "Etude House"], [/indie lee/i, "Indie Lee"], [/kjaer weis/i, "Kjaer Weis"], [/ere perez/i, "Ere Perez"], [/banila/i, "Banila Co"]];
export const beautyBrand = (text) => { for (const [re, n] of NAMES) if (re.test(text)) return n; return ""; };
