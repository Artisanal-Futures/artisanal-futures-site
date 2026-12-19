const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  trade: "™",
  reg: "®",
  copy: "©",
  eacute: "é",
  egrave: "è",
  agrave: "à",
  ntilde: "ñ",
  ouml: "ö",
  uuml: "ü",
  times: "×",
};

function fromCodePoint(code: number, fallback: string): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return fallback;
  try {
    return String.fromCodePoint(code);
  } catch {
    return fallback;
  }
}

/** Decode numeric (`&#8211;`, `&#x2013;`) and common named HTML entities. */
export function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]*));/g,
    (match, dec?: string, hex?: string, name?: string) => {
      if (dec) return fromCodePoint(parseInt(dec, 10), match);
      if (hex) return fromCodePoint(parseInt(hex, 16), match);
      return (name && NAMED_ENTITIES[name]) ?? match;
    },
  );
}
