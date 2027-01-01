/**
 * Placement of a story's additional photos inside the article body.
 *
 * Until 2027-01-01 every extra photo was dumped into a two-column grid
 * BELOW the body and below the article-end ad, so a four-photo story
 * read as hero, a wall of text, an ad, then a contact sheet. Photos now
 * break up the copy the way they do in print: spread through the body,
 * in the order the editor listed them.
 *
 * Pure module - no React, no data access - so the distribution can be
 * reasoned about and exercised on its own.
 */

/** Paragraph index the in-article ad is rendered after (0-based). */
export const IN_ARTICLE_AD_AFTER = 2;

/**
 * Shortest story that carries an in-article ad. Below this the ad would
 * be the last thing on the page, so it is suppressed.
 */
export const IN_ARTICLE_AD_MIN_PARAGRAPHS = 6;

/**
 * Most photos stacked at a single break. Two sit side by side at
 * article width; a third would squeeze every image in the row under
 * ~250px, so the overflow moves to the next break instead.
 */
const MAX_PER_GROUP = 2;

/** One photo, with its 1-based position in the editor's own list. */
export type PlacedPhoto = {
  url: string;
  /** Shown under the photo. Null when the editor left it blank. */
  caption: string | null;
  /** Photographer or source, shown as "Credit: …". */
  credit: string | null;
  /** Position among the additional photos, for stable alt text. */
  position: number;
};

/**
 * The three parallel columns behind a story's additional photos:
 * extra_photo_urls / extra_photo_captions / extra_photo_credits.
 * Captions and credits are allowed to be short or absent - a story saved
 * before migration 060 has neither.
 */
export type PhotoRows = {
  urls?: readonly (string | null | undefined)[] | null;
  captions?: readonly (string | null | undefined)[] | null;
  credits?: readonly (string | null | undefined)[] | null;
};

/**
 * Zip parallel photo rows and drop any row with no URL, so index i of
 * all three arrays keeps describing the same photo.
 *
 * Both write paths go through this. Filtering the arrays independently
 * is the obvious implementation and the wrong one: a reporter who
 * leaves the first row blank but captions the second would have every
 * caption slide up onto the wrong photo.
 */
export function zipPhotoRows(rows: PhotoRows): {
  urls: string[];
  captions: string[];
  credits: string[];
} {
  const urls: string[] = [];
  const captions: string[] = [];
  const credits: string[] = [];
  const src = rows.urls ?? [];
  for (let i = 0; i < src.length; i += 1) {
    const url = (src[i] ?? '').trim();
    if (!url) continue;
    urls.push(url);
    captions.push((rows.captions?.[i] ?? '').trim());
    credits.push((rows.credits?.[i] ?? '').trim());
  }
  return { urls, captions, credits };
}

/** One break in the body: the photos rendered after a given paragraph. */
export type PhotoGroup = {
  /** 0-based index of the paragraph this group follows. */
  afterParagraph: number;
  /** 1 photo runs the full column width; 2 share a row. */
  photos: PlacedPhoto[];
};

export type StoryPhotoPlan = {
  /** Groups interleaved into the body, ascending by paragraph. */
  groups: PhotoGroup[];
  /**
   * Photos with nowhere to go inline - the story has too few paragraphs
   * to hold one, or the editor supplied more than the body can absorb.
   * Rendered below the body, as they always were.
   */
  trailing: PlacedPhoto[];
};

/**
 * First paragraph a photo may follow.
 *
 * The hero sits directly above the body, so a photo after paragraph 1
 * or 2 stacks two images with a sliver of text wedged between them. On
 * a story long enough to carry the in-article ad we also start below
 * that ad, so copy always separates the two.
 */
function firstBreak(paragraphCount: number): number {
  if (paragraphCount >= IN_ARTICLE_AD_MIN_PARAGRAPHS) {
    return IN_ARTICLE_AD_AFTER + 1;
  }
  // Short story: there is no room to wait, so allow an earlier break.
  return Math.min(3, Math.max(1, Math.floor(paragraphCount / 3)));
}

/**
 * Decide where each additional photo sits.
 *
 * @param rows  The story's photo columns, in the editor's own order.
 * @param paragraphCount  Paragraphs in the rendered body.
 * @param heroUrl  The hero photo, so a repeat of it is dropped.
 */
export function planStoryPhotos(
  rows: PhotoRows | null | undefined,
  paragraphCount: number,
  heroUrl?: string | null
): StoryPhotoPlan {
  // Trim, drop blanks and repeats, and drop the hero if it was pasted
  // into the extras list too (common when a story is duplicated).
  const seen = new Set<string>();
  const hero = (heroUrl ?? '').trim();
  if (hero) seen.add(hero);

  const photos: PlacedPhoto[] = [];
  const urls = rows?.urls ?? [];
  for (let i = 0; i < urls.length; i += 1) {
    const url = (urls[i] ?? '').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    photos.push({
      url,
      caption: (rows?.captions?.[i] ?? '').trim() || null,
      credit: (rows?.credits?.[i] ?? '').trim() || null,
      position: photos.length + 1,
    });
  }
  if (photos.length === 0) return { groups: [], trailing: [] };

  // A photo needs copy above it AND below it, or it is the old
  // bottom-of-the-page dump wearing a different class name.
  const lo = firstBreak(paragraphCount);
  const hi = paragraphCount - 2;
  const slots = hi - lo + 1;
  if (slots < 1) return { groups: [], trailing: photos };

  const capacity = slots * MAX_PER_GROUP;
  const inline = photos.slice(0, capacity);
  const trailing = photos.slice(capacity);

  // Spread the photos over the slots, each landing in the middle of its
  // share of the body rather than bunched at either end.
  const byParagraph = new Map<number, PlacedPhoto[]>();
  inline.forEach((photo, k) => {
    const raw = lo + Math.floor((slots * (k + 0.5)) / inline.length);
    const at = Math.min(hi, Math.max(lo, raw));
    const group = byParagraph.get(at);
    if (group) group.push(photo);
    else byParagraph.set(at, [photo]);
  });

  const groups = [...byParagraph.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([afterParagraph, groupPhotos]) => ({ afterParagraph, photos: groupPhotos }));

  return { groups, trailing };
}
