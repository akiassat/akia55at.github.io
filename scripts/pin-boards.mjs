// Pinterest boards on pinterest.com/hotgiftlist and which guides go on each (names must match the boards exactly).
// First match wins, so the narrow boards come first.
export const BOARD = {
  "Stocking Stuffer Ideas": /stocking/,
  "Gift Ideas for Her": /for-her|^beauty-|^fragrance/,
  "Gift Ideas for Him": /for-him|^fitness/,
  "Gift Ideas for Kids": /kids|toddler|stem-toys|interactive-toys|^games-gifts/,
  "Gifts Under $50": /^gifts-under-(25|50)$|white-elephant|secret-santa|coworkers/,
  "Gifts for Mom": /mom|self-care|cozy|^home-|kitchen|sleep/,
  "Gifts for Dad": /dad|outdoor/,
  "Tech Gift Ideas": /^tech-gifts$|gamers|gifts-under-100/
};
export const boardFor = (slug) => Object.keys(BOARD).find((b) => BOARD[b].test(slug));
export const boardSlug = (b) => b.toLowerCase().replace(/\$/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
