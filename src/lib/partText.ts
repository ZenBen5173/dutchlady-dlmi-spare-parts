/** Without dashes and spaces, so "oring", "o-ring" and "O ring" are the same word. */
const squash = (s: string) => s.replace(/[\s-]+/g, "");

/** The words someone typed, as the search uses them. */
export const wordsOf = (text: string) => text.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** True when every word is somewhere in the text. Dashes and spaces are ignored from three letters up. */
export function hasWords(text: string, words: string[]) {
  const t = text.toLowerCase();
  const tight = squash(t);
  return words.every((w) => t.includes(w) || (squash(w).length > 2 && tight.includes(squash(w))));
}
