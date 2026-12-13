import type { IssueVariant } from '@/lib/newspaper/issue-variants';

/**
 * Newspaper page templates — the tile structure for each kind of page, plus
 * the default set of pages seeded for the single current working issue.
 * Pure constants — safe to import from both server actions and client
 * components.
 *
 * Each kind has a `mode`:
 *   - 'flow'     — laid out freehand with the Phase 2A column-flow engine
 *                  (np_items + the layout editor). Interior story pages.
 *   - 'template' — a bespoke field form + to-scale wireframe renderer; data
 *                  lives in np_pages.template_data. Repeating "master" pages
 *                  like the Front Page + section covers.
 * and a `master` flag — master pages can't be deleted from an issue (the
 * Delete button is greyed). Generally only newly-added `generic` pages are
 * deletable.
 */

export type NpKind =
  | 'front'
  | 'sports_cover'
  | 'page2'
  | 'oped_page'
  | 'full_page_ad'
  | 'generic'
  | 'legals'
  | 'classifieds'
  | 'fun_times'
  | 'fun_box_office'
  | 'fun_puzzles'
  | 'fun_comics'
  | 'fun_history'
  | 'fantasy_baseball'
  | 'betting_barton'
  | 'sports'
  | 'toms_picks'
  | 'election'
  | 'back';

export type SlotDef = { key: string; label: string };

/** Configuration for a "section cover" template page (Front Page, Sports
 *  cover, …): a hero photo + up to three bottom tiles + a masthead. */
export type CoverConfig = {
  variant: 'news' | 'sports';
  /** News front shows the "42ND YEAR • ISSUE 24" line; section covers don't. */
  showYearIssue: boolean;
  /** Masthead word appended to the logo for section covers (e.g. "Sports"). */
  mastheadWord?: string;
  defaultTagline: string;
  /** Section tab label seeded on tiles ("LOCAL" / "SPORTS"). */
  defaultTabLabel: string;
  defaultBanner: string;
};

/** Which bespoke template editor/renderer a template-mode page uses. */
export type TemplateId =
  | 'section_cover'
  | 'oped'
  | 'page_four'
  | 'full_ad'
  | 'classified'
  | 'fun'
  | 'legal'
  | 'toms_picks'
  | 'election';

export type NpTemplate = {
  label: string;
  /** Named tiles a story drops into in order, or 'open' for an unbounded
   *  list of individual stories (Sports, generic pages, etc.). */
  slots: SlotDef[] | 'open';
  mode: 'flow' | 'template';
  master: boolean;
  /** Bespoke template kind (template-mode pages only). */
  template?: TemplateId;
  /** Present only for section-cover template pages. */
  cover?: CoverConfig;
};

const FRONT_BANNER = 'WELCOME TO THE SOUTH SHORE PRESS! COVERING ALL OF SUFFOLK COUNTY';
const FRONT_TAGLINE = "The People's Newspaper - Covering All of Suffolk County";

export const NEWSPAPER_TEMPLATES: Record<NpKind, NpTemplate> = {
  front: {
    label: 'Front Page',
    slots: 'open',
    mode: 'template',
    master: true,
    template: 'section_cover',
    cover: {
      variant: 'news',
      showYearIssue: true,
      defaultTagline: FRONT_TAGLINE,
      defaultTabLabel: 'LOCAL',
      defaultBanner: FRONT_BANNER,
    },
  },
  sports_cover: {
    label: 'Sports Cover',
    slots: 'open',
    mode: 'template',
    master: true,
    template: 'section_cover',
    cover: {
      variant: 'sports',
      showYearIssue: false,
      mastheadWord: 'Sports',
      defaultTagline: 'SUFFOLK SPORTS Teams, Scores, Photos, News, Columns and More',
      defaultTabLabel: 'SPORTS',
      defaultBanner: '',
    },
  },
  page2: {
    label: 'Page 2',
    slots: [
      { key: 'main_oped', label: 'Main OpEd' },
      { key: 'second_story', label: '2nd Story' },
      { key: 'bottom_ad', label: 'Bottom Ad' },
    ],
    mode: 'template',
    master: true,
    template: 'oped',
  },
  oped_page: {
    label: 'Op-Ed Page',
    slots: 'open',
    mode: 'template',
    master: true,
    template: 'page_four',
  },
  // Deletable (master: false) — ad pages are the issue's give: when an extra
  // legals page pushes the count to 41, deleting an ad page is how the paper
  // returns to 40. (They were master until 2026-07-19, which forced admins
  // through the convert-to-blank loophole and cost us the Back Page.)
  full_page_ad: {
    label: 'Full Page Ad',
    slots: 'open',
    mode: 'template',
    master: false,
    template: 'full_ad',
  },
  generic: { label: 'Page', slots: 'open', mode: 'flow', master: false },
  // Printed legals layout (p18 of the 2026-06-17 issue): LEGAL NOTICES banner,
  // dense multi-column typed notice copy, EMAIL LEGAL NOTICES footer.
  legals: { label: 'Legal Notices', slots: 'open', mode: 'template', master: true, template: 'legal' },
  classifieds: { label: 'Classifieds', slots: 'open', mode: 'template', master: true, template: 'classified' },
  fun_times: {
    label: 'Fun Times',
    slots: [
      { key: 'movies', label: 'Movies' },
      { key: 'comics', label: 'Comics' },
      { key: 'history', label: 'History' },
      { key: 'puzzles', label: 'Puzzles' },
    ],
    mode: 'flow',
    master: true,
  },
  // "Fun Stuff" — four dedicated full-page sections, each pulled from its own
  // standalone app (ssp-box-office / ssp-puzzles / ssp-funny-pages / ssp-history)
  // via the per-page "Pull from app" button in FunEditor. Template-mode: the
  // pulled page HTML/CSS lives in np_pages.template_data (see lib/newspaper/fun-page).
  fun_box_office: { label: 'Box Office', slots: 'open', mode: 'template', master: true, template: 'fun' },
  fun_puzzles: { label: 'Puzzles', slots: 'open', mode: 'template', master: true, template: 'fun' },
  fun_comics: { label: 'Funny Pages', slots: 'open', mode: 'template', master: true, template: 'fun' },
  fun_history: { label: 'This Week in History', slots: 'open', mode: 'template', master: true, template: 'fun' },
  fantasy_baseball: { label: 'Fantasy Baseball', slots: 'open', mode: 'flow', master: true },
  betting_barton: { label: 'Betting With Barton', slots: 'open', mode: 'flow', master: true },
  sports: { label: 'Sports', slots: 'open', mode: 'flow', master: true },
  // "Tom's Picks" (publisher direction 2026-11-15): Tom Barton's weekend
  // handicapping page - circular headshot + standing bio over two columns of
  // three picks (college / pro), with the gambling disclaimer along the
  // bottom. Deletable: it runs the weeks Tom files, not every week.
  toms_picks: {
    label: "Tom's Picks",
    slots: 'open',
    mode: 'template',
    master: false,
    template: 'toms_picks',
  },
  // Election Issue voter-guide page (2026-10-07): race tiles with the SSP
  // verdict + two candidates. The SECTION's content (intro + tiles) is edited
  // once and lives on the FIRST election page; the rest render their slice of
  // the tile list (whole tiles only — see components/newspaper/election-page).
  // Deletable so the budgeted 6 pages can shrink on a light ballot.
  election: { label: 'Election Page', slots: 'open', mode: 'template', master: false, template: 'election' },
  // The printed back page is the Sports back cover (p32 of the 2026-06-17
  // issue): sports masthead header, hero photo + stacked headline, 0–3 teaser
  // tiles with "Story on pg. X" refs, no bottom banner.
  back: {
    label: 'Back Page',
    slots: 'open',
    mode: 'template',
    master: true,
    template: 'section_cover',
    cover: {
      variant: 'sports',
      showYearIssue: false,
      mastheadWord: 'Sports',
      defaultTagline: 'SUFFOLK SPORTS Teams, Scores, Photos, News, Columns and More',
      defaultTabLabel: 'SPORTS',
      defaultBanner: '',
    },
  },
};

/** The pages seeded for a fresh issue, in order — the standard 40-page South
 *  Shore Press flow. Rewritten 2026-11-15 from a page-by-page audit of the ten
 *  most recent issues (Sept 2 – Nov 11 2026, the Oct 13 election issue
 *  excluded), so "Rebuild Pages" lays down the book the paper actually prints
 *  instead of a content block followed by a wall of ads.
 *
 *    1        Front Page
 *    2        Newsroom / Op-Ed (Page 2)
 *    3        Local News
 *    4        Ad
 *    5–7      Local News (3)
 *    8–10     Ads (3)
 *    11–12    Local News (2)
 *    13–14    Nation & World News (2)
 *    15–16    Business (2)
 *    17       Ad — the divider that keeps Business and Opinion isolated
 *    18–21    Opinion (4)
 *    22–23    Legal Notices (2)
 *    24–25    Classifieds (2)
 *    26–29    Fun Stuff — Box Office / Puzzles / Funny Pages / History (4)
 *    30–32    Ads (3)
 *    33–34    Professional Sports (2)
 *    35–39    Local Sports (5)
 *    40       Back Page (Sports back cover)
 *
 *  Page budget matches the median of those ten issues: 6 Local News, 4 Opinion,
 *  2 Nation & World, 2 Business, 8 ad pages, 2 Pro Sports, 5 Local Sports. Ads
 *  are DISTRIBUTED the way they run in print — a single on page 4, a three-page
 *  cluster at 8–10, the Business/Opinion divider at 17, and the fixed block at
 *  30–32 — never banked at the back, where pages 33–39 are always sports.
 *
 *  Interior news/opinion/sports pages are flow pages; `section` seeds the
 *  section-flag header. Editors can rename headers, insert, reorder, convert,
 *  and delete pages from here — every seeded header is a starting point, not a
 *  constraint. STATE NEWS also runs some weeks; convert a Local News page's
 *  header when it does. */
export const DEFAULT_PAGES: ReadonlyArray<{
  kind: NpKind;
  title: string;
  section?: string;
  /** Seed the publication-info colophon rail on this page (page 5). */
  colophon?: boolean;
}> = [
  { kind: 'front', title: 'Front Page' },
  { kind: 'page2', title: 'Newsroom / Op-Ed' },
  // Local News opens page 3 in every issue audited
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS', colophon: true },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  // The three-page ad cluster that runs mid-local in every issue
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  // Nation & World (2)
  { kind: 'generic', title: 'Nation & World News', section: 'NATION & WORLD NEWS' },
  { kind: 'generic', title: 'Nation & World News', section: 'NATION & WORLD NEWS' },
  // Business (2)
  { kind: 'generic', title: 'Business', section: 'BUSINESS' },
  { kind: 'generic', title: 'Business', section: 'BUSINESS' },
  // Divider ad - keeps the Business and Opinion segments isolated
  { kind: 'full_page_ad', title: 'Ad' },
  // Opinion (4)
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  // Legals & Classifieds (2 + 2) - legals expand some weeks; add pages here
  { kind: 'legals', title: 'Legal Notices' },
  { kind: 'legals', title: 'Legal Notices' },
  { kind: 'classifieds', title: 'Classifieds' },
  { kind: 'classifieds', title: 'Classifieds' },
  // Fun Stuff (4) - always this order in print
  { kind: 'fun_box_office', title: 'Box Office', section: 'BOX OFFICE' },
  { kind: 'fun_puzzles', title: 'Puzzles', section: 'PUZZLES' },
  { kind: 'fun_comics', title: 'Funny Pages', section: 'FUNNY PAGES' },
  { kind: 'fun_history', title: 'This Week in History', section: 'THIS WEEK IN HISTORY' },
  // The fixed three-page ad block before sports
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  // Professional Sports (2)
  { kind: 'sports', title: 'Professional Sports', section: 'PROFESSIONAL SPORTS' },
  { kind: 'sports', title: 'Professional Sports', section: 'PROFESSIONAL SPORTS' },
  // Local Sports (5) - runs to the back cover
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  // Page 40 - the Sports back cover
  { kind: 'back', title: 'Back Page' },
];

/** The 32-PAGE lineup (publisher direction 2026-12-13).
 *
 *  Differences from the 40-page DEFAULT_PAGES book, all publisher-directed:
 *   - Ads cut to FIVE pages, three of them the consecutive LIBRARY block that
 *     runs immediately before the Legal Notices. The other two hold the
 *     40-page book's two structural ad positions: the early page-4 ad, and
 *     the divider between Business and Opinion.
 *   - Fun Stuff cut from four pages to two: Box Office and the Funny Pages.
 *     Puzzles and This Week in History do not run in the 32-page book (their
 *     pull apps still feed the 40-page book).
 *   - A Community Calendar page follows Fun Stuff.
 *   - Business and Nation & World keep two pages each.
 *
 *  That leaves four Local News pages. Legals (2), Classifieds (2),
 *  Professional Sports (2) and Local Sports (4) are unchanged — fixed
 *  commitments that don't scale with the book.
 *
 *  Section headers are starting points, as in the 40-page book: editors can
 *  rename, insert, reorder, convert and delete from the board. */
export const STANDARD32_DEFAULT_PAGES: ReadonlyArray<{
  kind: NpKind;
  title: string;
  section?: string;
  colophon?: boolean;
}> = [
  { kind: 'front', title: 'Front Page' },
  { kind: 'page2', title: 'Newsroom / Op-Ed' },
  // Local News (4) — opens page 3, as in every issue audited
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS', colophon: true },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  // Nation & World (2)
  { kind: 'generic', title: 'Nation & World News', section: 'NATION & WORLD NEWS' },
  { kind: 'generic', title: 'Nation & World News', section: 'NATION & WORLD NEWS' },
  // Business (2)
  { kind: 'generic', title: 'Business', section: 'BUSINESS' },
  { kind: 'generic', title: 'Business', section: 'BUSINESS' },
  // Ad divider between Business and Opinion, as in the 40-page book
  { kind: 'full_page_ad', title: 'Ad' },
  // Opinion (3)
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  // LIBRARY AD BLOCK (3 consecutive) — runs straight into the Legal Notices
  { kind: 'full_page_ad', title: 'Library Ad' },
  { kind: 'full_page_ad', title: 'Library Ad' },
  { kind: 'full_page_ad', title: 'Library Ad' },
  // Legals & Classifieds (4)
  { kind: 'legals', title: 'Legal Notices' },
  { kind: 'legals', title: 'Legal Notices' },
  { kind: 'classifieds', title: 'Classifieds' },
  { kind: 'classifieds', title: 'Classifieds' },
  // Fun Stuff (2 — no Puzzles or This Week in History in this book)
  { kind: 'fun_box_office', title: 'Box Office', section: 'BOX OFFICE' },
  { kind: 'fun_comics', title: 'Funny Pages', section: 'FUNNY PAGES' },
  // Community Calendar — a flow page; see the note in the 32-page section of
  // the board docs if it starts arriving as supplied full-page artwork.
  { kind: 'generic', title: 'Community Calendar', section: 'COMMUNITY CALENDAR' },
  // Professional Sports (2)
  { kind: 'sports', title: 'Professional Sports', section: 'PROFESSIONAL SPORTS' },
  { kind: 'sports', title: 'Professional Sports', section: 'PROFESSIONAL SPORTS' },
  // Local Sports (4)
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  // Page 32 — the Sports back cover
  { kind: 'back', title: 'Back Page' },
];

/** The ELECTION ISSUE lineup (publisher direction 2026-10-07): the voter-guide
 *  section runs 6 election pages starting on page 3, right after the main
 *  editorial. To keep the 40-page book, the standard lineup gives up 2 Local
 *  News, 1 Nation & World, 2 Opinion, and 1 Professional Sports page. The
 *  board's "Election Issue" toggle rebuilds the issue from this list. */
export const ELECTION_DEFAULT_PAGES: ReadonlyArray<{
  kind: NpKind;
  title: string;
  section?: string;
  colophon?: boolean;
}> = [
  { kind: 'front', title: 'Front Page' },
  { kind: 'page2', title: 'Newsroom / Op-Ed' },
  // Election coverage (6) — pages 3–8
  { kind: 'election', title: 'Election Coverage', section: 'ELECTION 2026' },
  { kind: 'election', title: 'Election Coverage', section: 'ELECTION 2026' },
  { kind: 'election', title: 'Election Coverage', section: 'ELECTION 2026' },
  { kind: 'election', title: 'Election Coverage', section: 'ELECTION 2026' },
  { kind: 'election', title: 'Election Coverage', section: 'ELECTION 2026' },
  { kind: 'election', title: 'Election Coverage', section: 'ELECTION 2026' },
  // Local News (2 — standard issue has 4)
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS', colophon: true },
  { kind: 'generic', title: 'Local News', section: 'LOCAL NEWS' },
  // Nation & World News (1 — standard issue has 2)
  { kind: 'generic', title: 'Nation & World News', section: 'NATION & WORLD NEWS' },
  // Business (2)
  { kind: 'generic', title: 'Business', section: 'BUSINESS' },
  { kind: 'generic', title: 'Business', section: 'BUSINESS' },
  // Opinion (2 — standard issue has 4)
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  { kind: 'generic', title: 'Opinion', section: 'OPINION' },
  // Legals & Classifieds (4)
  { kind: 'legals', title: 'Legal Notices' },
  { kind: 'legals', title: 'Legal Notices' },
  { kind: 'classifieds', title: 'Classifieds' },
  { kind: 'classifieds', title: 'Classifieds' },
  // Fun Stuff (4)
  { kind: 'fun_box_office', title: 'Box Office', section: 'BOX OFFICE' },
  { kind: 'fun_puzzles', title: 'Puzzles', section: 'PUZZLES' },
  { kind: 'fun_comics', title: 'Funny Pages', section: 'FUNNY PAGES' },
  { kind: 'fun_history', title: 'This Week in History', section: 'THIS WEEK IN HISTORY' },
  // Professional Sports (1 — standard issue has 2)
  { kind: 'sports', title: 'Professional Sports', section: 'PROFESSIONAL SPORTS' },
  // Local Sports (4)
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  { kind: 'sports', title: 'Local Sports', section: 'LOCAL SPORTS' },
  // Ads — fill the remainder (11)
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  { kind: 'full_page_ad', title: 'Ad' },
  // Page 40 — the Sports back cover
  { kind: 'back', title: 'Back Page' },
];

export function templateFor(kind: string): NpTemplate {
  return NEWSPAPER_TEMPLATES[kind as NpKind] ?? NEWSPAPER_TEMPLATES.generic;
}

/** Board / editor heading for a page: its descriptive title, falling back to
 *  "Page N" only for a blank/just-added generic page (title 'Page' or empty). */
export function pageHeading(title: string | null | undefined, ordinal: number): string {
  const t = (title ?? '').trim();
  return !t || t === 'Page' ? `Page ${ordinal}` : t;
}

/** True if the page uses an unbounded open list of stories rather than fixed
 *  named tiles. */
export function isOpenKind(kind: string): boolean {
  return templateFor(kind).slots === 'open';
}

/** 'flow' (freehand column layout) vs 'template' (bespoke field form). */
export function pageMode(kind: string): 'flow' | 'template' {
  return templateFor(kind).mode;
}

/** Master pages can't be deleted from an issue. */
export function isMaster(kind: string): boolean {
  return templateFor(kind).master;
}

/** Section-cover config for a template page, or null for flow pages. */
export function coverConfig(kind: string): CoverConfig | null {
  return templateFor(kind).cover ?? null;
}

/** Which bespoke template a template-mode page uses (or null for flow). */
export function templateId(kind: string): TemplateId | null {
  return templateFor(kind).template ?? null;
}

/** Template-mode kinds the "+ Add Page" menu offers (besides a blank page). */
export const ADDABLE_TEMPLATE_KINDS: ReadonlyArray<{ kind: NpKind; label: string }> = [
  { kind: 'oped_page', label: 'Op-Ed Page' },
  { kind: 'sports_cover', label: 'Sports Cover' },
  { kind: 'full_page_ad', label: 'Full Page Ad' },
  { kind: 'toms_picks', label: "Tom's Picks" },
  { kind: 'election', label: 'Election Page' },
];

/** Kinds an editor can convert an existing page to (the per-row "Page type"
 *  selector on the board). Excludes the one-off covers (front/sports_cover)
 *  which are seeded, not assigned. */
export const ASSIGNABLE_KINDS: ReadonlyArray<{ kind: NpKind; label: string }> = [
  { kind: 'generic', label: 'Blank (free layout)' },
  { kind: 'oped_page', label: 'Op-Ed Page' },
  { kind: 'page2', label: 'Op-Ed (Page 2 style)' },
  { kind: 'full_page_ad', label: 'Full Page Ad' },
  { kind: 'legals', label: 'Legals' },
  { kind: 'classifieds', label: 'Classifieds' },
  { kind: 'sports', label: 'Sports' },
  { kind: 'toms_picks', label: "Tom's Picks" },
  { kind: 'election', label: 'Election Page' },
  { kind: 'back', label: 'Back Page (Sports cover)' },
];

export const AD_SIZES = [
  { value: 'full', label: 'Full Page' },
  { value: 'half', label: 'Half Page' },
  { value: 'third', label: 'One-Third Page' },
  { value: 'quarter', label: 'Quarter Page' },
] as const;

export type AdSize = (typeof AD_SIZES)[number]['value'];

/** Human label for an ad size value ("full" → "Full Page"). */
export function adSizeLabel(value?: string | null): string {
  return AD_SIZES.find((s) => s.value === value)?.label ?? 'Quarter Page';
}

/** The page lineup a given issue format seeds from. One place, so the board's
 *  first-visit seed, the Format picker's first activation, and Rebuild Pages
 *  all produce the same skeleton — including section headers and the
 *  colophon, which an earlier inline copy of this mapping left off. */
export function lineupFor(variant: IssueVariant) {
  return variant === 'election'
    ? ELECTION_DEFAULT_PAGES
    : variant === 'standard32'
    ? STANDARD32_DEFAULT_PAGES
    : DEFAULT_PAGES;
}

/** Skeleton np_pages rows for a fresh issue of the given format. */
export function lineupRowsFor(variant: IssueVariant) {
  return lineupFor(variant).map((p, i) => ({
    page_order: i + 1,
    kind: p.kind,
    title: p.title,
    section_name: p.section ?? null,
    template_data: p.colophon ? { show_colophon: true } : {},
    status: 'tbd',
    variant,
  }));
}
