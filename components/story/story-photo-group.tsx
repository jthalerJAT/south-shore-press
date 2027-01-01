import { HeroMedia } from './hero-media';
import type { PlacedPhoto } from '@/lib/story-photos';

/**
 * One break's worth of a story's additional photos.
 *
 * A single photo runs the full article column; two share a row on wide
 * screens and stack on phones. Photos are never cropped (publisher rule
 * 2026-09-11), so images in a row align at the top and their heights
 * vary with their own proportions.
 *
 * Rendering goes through HeroMedia so an additional photo accepts the
 * same inputs the hero does — including a YouTube link, which the old
 * bottom-of-page gallery handed straight to next/image and broke. The
 * caption/credit strip matches the hero's, so a photo reads the same
 * wherever in the story it lands.
 */
export function StoryPhotoGroup({
  photos,
  headline,
  margin = 'my-8',
}: {
  photos: readonly PlacedPhoto[];
  /** Used to build alt text. */
  headline: string;
  /** Vertical spacing utility for the wrapper. */
  margin?: string;
}) {
  if (photos.length === 0) return null;
  const single = photos.length === 1;

  return (
    <div
      className={
        single ? margin : `${margin} grid grid-cols-1 sm:grid-cols-2 gap-4 items-start`
      }
    >
      {photos.map(({ url, caption, credit, position }) => (
        <figure key={`${position}-${url}`}>
          <HeroMedia
            url={url}
            alt={caption || `${headline} — additional photo ${position}`}
            variant="hero"
            sizes={
              single
                ? '(max-width: 768px) 100vw, 768px'
                : '(max-width: 640px) 100vw, 384px'
            }
          />
          {caption || credit ? (
            <figcaption className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 text-[12px] text-zinc-500">
              <span>{caption ?? ''}</span>
              {credit ? (
                <span className="italic whitespace-nowrap">Credit: {credit}</span>
              ) : null}
            </figcaption>
          ) : null}
        </figure>
      ))}
    </div>
  );
}
