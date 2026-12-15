import { REFERENCE_ORG_PREFIX } from "./constants";

const MAX_PREFIX_LENGTH = 16;

/** Turn a process slug into a reference prefix: "budget-2026" -> "BUDGET2026". */
export function normalizePrefix(slug: string): string {
  const cleaned = slug
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, MAX_PREFIX_LENGTH);
  return cleaned.length > 0 ? cleaned : "P";
}

/** Public proposal reference, e.g. "AF-BUDGET26-12". */
export function formatReference(prefix: string, number: number): string {
  return `${REFERENCE_ORG_PREFIX}-${normalizePrefix(prefix)}-${number}`;
}
