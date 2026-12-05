// Pinterest boards on pinterest.com/hotgiftlist and which guides go on each (names must match the boards exactly).
// First match wins, so the narrow boards come first.
export const BOARD = {
  "Secret Santa Gift Ideas": /secret-santa/,
  "White Elephant Gift Ideas": /white-elephant/,
  "Stocking Stuffer Ideas": /stocking/,
  "Christmas Gifts for Women": /wife|girlfriend|sister|grandma|for-her-who-has-everything|luxury-gifts-for-her/,
  "Christmas Gifts for Men": /husband|boyfriend|brother|grandpa|for-him-who-has-everything|luxury-gifts-for-him/,
  "Gift Ideas for Her": /for-her|^beauty-|^fragrance|skincare|clean-beauty/,
  "Gift Ideas for Him": /for-him|^fitness/,
  "Gift Ideas for Kids": /kids|toddler|teens|stem-toys|interactive-toys|hottest-toys|^games-gifts/,
  "Gifts Under $50": /^gifts-under-(25|50)$|coworkers|teachers/,
  "Gifts for Mom": /mom|self-care|cozy|^home-|kitchen|sleep/,
  "Gifts for Dad": /dad|outdoor/,
  "Tech Gift Ideas": /^tech-gifts$|gamers|gifts-under-100/
};
export const boardFor = (slug) => Object.keys(BOARD).find((b) => BOARD[b].test(slug));
export const boardSlug = (b) => b.toLowerCase().replace(/\$/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
