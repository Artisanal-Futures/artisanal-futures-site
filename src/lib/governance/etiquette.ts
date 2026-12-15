/**
 * Decidim's etiquette checks for proposal titles and bodies. Each failing
 * rule adds one message; an empty list means the text passes.
 */

const MAX_CAPS_RATIO = 0.25;
const MIN_LETTERS_FOR_CAPS_CHECK = 10;
const MAX_WORD_LENGTH = 35;

const URL_PATTERN = /https?:\/\/\S+/gi;

export function etiquetteErrors(value: string): string[] {
  const text = value.trim();
  if (text.length === 0) return [];

  const errors: string[] = [];
  const withoutUrls = text.replace(URL_PATTERN, " ");

  const letters = withoutUrls.match(/\p{L}/gu) ?? [];
  const capitals = withoutUrls.match(/\p{Lu}/gu) ?? [];
  if (
    letters.length >= MIN_LETTERS_FOR_CAPS_CHECK &&
    capitals.length / letters.length > MAX_CAPS_RATIO
  ) {
    errors.push("Use fewer capital letters.");
  }

  if (/[!?¡¿]{2,}/.test(withoutUrls)) {
    errors.push("Use one exclamation or question mark at a time.");
  }

  if (/^\p{Ll}/u.test(text)) {
    errors.push("Start with a capital letter.");
  }

  const longWord = new RegExp(`\\p{L}{${MAX_WORD_LENGTH},}`, "u");
  if (longWord.test(withoutUrls)) {
    errors.push(`Avoid words longer than ${MAX_WORD_LENGTH - 1} letters.`);
  }

  return errors;
}
