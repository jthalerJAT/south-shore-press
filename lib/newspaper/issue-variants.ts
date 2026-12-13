/**
 * Issue formats — the vocabulary shared by the Newspaper Creator board (a
 * CLIENT component), the server actions, and the press export.
 *
 * This file deliberately has NO imports. `lib/queries/newspaper.ts` pulls in
 * the server-only Supabase client, so a client component importing runtime
 * values from there fails the build ("server-only" in a client bundle). The
 * type used to be safe only because the board imported it as `import type`,
 * which is erased. Anything the board needs at runtime lives here instead and
 * is re-exported from lib/queries/newspaper.ts for server callers.
 */

/** Which of the coexisting issues a page belongs to. The board's Format picker
 *  sets the ACTIVE variant (np_settings.active_variant); every page set
 *  persists independently, so switching format never destroys the others'
 *  content. Only Reset Content / Rebuild Pages clear anything, and only for
 *  whichever format is active at the time.
 *
 *  'standard'   — the 40-page weekly book (the default)
 *  'standard32' — the 32-page weekly book (2026-12-13)
 *  'election'   — the Election Issue special (2026-10-07)
 *
 *  Stored in np_pages.variant / np_settings.value as plain text with no CHECK
 *  constraint, so adding a format needs no migration. */
export type IssueVariant = 'standard' | 'standard32' | 'election';

/** The formats the board's picker offers, in display order. `pages` is the
 *  seeded page count, shown in the Rebuild confirmation. */
export const ISSUE_VARIANTS: ReadonlyArray<{
  value: IssueVariant;
  label: string;
  pages: number;
}> = [
  { value: 'standard', label: '40-Page Paper', pages: 40 },
  { value: 'standard32', label: '32-Page Paper', pages: 32 },
  { value: 'election', label: 'Election Issue', pages: 40 },
];

/** Coerce stored text to a known variant. An unrecognised value (an older row,
 *  or a format removed later) reads as the 40-page standard book rather than
 *  stranding the page in an issue nothing displays. */
export function asVariant(value: unknown): IssueVariant {
  return value === 'election' || value === 'standard32' ? value : 'standard';
}

/** Display label for a variant, for confirmations and headings. */
export function variantLabel(variant: IssueVariant): string {
  return ISSUE_VARIANTS.find((v) => v.value === variant)?.label ?? '40-Page Paper';
}
