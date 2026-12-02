// Brand lists for the beauty niche on the Women page (Ali, 2026-11-30 and 2026-12-01).
// A gift counts as K-beauty or clean beauty only when its brand is on these lists. Search queries like
// "korean skincare gift set" also return US brands (The Ordinary, Bubble...), so query tags alone are not trusted.
// "Clean" is each brand's own positioning; the site never claims a formula is safe or non-toxic.
export const KBEAUTY = /laneige|cosrx|biodance|bio[- ]?collagen real deep|innisfree|sulwhasoo|beauty of joseon|\banua\b|round ?lab|torriden|skin1004|medicube|missha|etude|klairs|dr\.? ?jart|peripera|rom&nd|romand|tirtir|mediheal|numbuzin|isntree|banila|some ?by ?mi|neogen|purito|axis-?y|haruharu|mixsoon|aestura|illiyoon|\babib\b|ma:?nyo|goodal|hera\b|belif|tonymoly|holika|k-?beauty|korean (skin|beauty)/i;
export const CLEAN = /summer fridays|tatcha|drunk elephant|\bilia\b|kosas|tower ?28|\bsaie\b|rms beauty|herbivore|youth to the people|glow recipe|\bosea\b|true botanicals|biossance|kopari|n[ée]cessaire|westman atelier|\bmerit\b|kjaer weis|indie lee|ere perez|\bversed\b|clean beauty/i;
export const beautyTags = (text) => [...(KBEAUTY.test(text) ? ["kbeauty"] : []), ...(CLEAN.test(text) ? ["clean-beauty"] : [])];
