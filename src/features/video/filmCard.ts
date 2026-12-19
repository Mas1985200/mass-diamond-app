// src/features/video/filmCard.ts
// The "film" card: what the chat shows when the person wants a film made from
// their own photos. The film is made on the person's own phone (the studio in
// ./studio), so this card carries no job to follow, only the plan the director
// agreed with the person: a title, the shape, how long each photo stays and,
// when they chose one, a look. Pure code (no React, no DOM, no network), so
// every rule is tested.
//
// Nothing the server sends is trusted: text is cut to a safe length, numbers
// are clamped and unknown words become safe defaults.

import { asAspectRatio, type AspectRatio, type Lang } from "./videoCard.ts";

export const FILM_CARD_LIMITS = {
  maxTitleChars: 80,
  minPhotoSeconds: 1,
  maxPhotoSeconds: 60,
  defaultPhotoSeconds: 4,
  maxStyleChars: 40,
} as const;

export interface FilmCardData {
  readonly t: "film";
  readonly lang: Lang;
  readonly title: string;
  readonly aspectRatio: AspectRatio;
  // How long each photo stays on the screen.
  readonly photoSeconds: number;
  // The id of a look of the catalog, or "" when the person did not choose one.
  readonly style: string;
}

function cleanTitle(value: unknown): string {
  if (typeof value !== "string") return "";
  return Array.from(value.replace(/\s+/g, " ").trim())
    .slice(0, FILM_CARD_LIMITS.maxTitleChars)
    .join("")
    .trim();
}

function cleanSeconds(value: unknown): number {
  const n = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(n)) return FILM_CARD_LIMITS.defaultPhotoSeconds;
  return Math.min(
    FILM_CARD_LIMITS.maxPhotoSeconds,
    Math.max(FILM_CARD_LIMITS.minPhotoSeconds, Math.round(n)),
  );
}

// A look id is a lower-case word with dashes (see the catalog); anything else
// is dropped.
function cleanStyle(value: unknown): string {
  if (typeof value !== "string") return "";
  const id = value.trim().toLowerCase();
  return id.length <= FILM_CARD_LIMITS.maxStyleChars && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)
    ? id
    : "";
}

// The card from the server (see the server's {t:"film"} card). A film card
// never fails to open: missing or odd fields become safe defaults, because the
// person can still pick their photos and make the film.
export function parseFilmCard(value: Record<string, unknown>): FilmCardData {
  return {
    t: "film",
    lang: value.lang === "en" ? "en" : "fa",
    title: cleanTitle(value.title),
    aspectRatio: asAspectRatio(value.aspectRatio),
    photoSeconds: cleanSeconds(value.photoSeconds),
    style: cleanStyle(value.style),
  };
}

export const FILM_CARD_TEXT: Readonly<
  Record<
    Lang,
    {
      readonly heading: string;
      readonly line: (title: string) => string;
      readonly open: string;
      readonly onPhone: string;
    }
  >
> = {
  fa: {
    heading: "فیلم از عکس‌های تو",
    line: (title) =>
      title
        ? `«${title}» روی دستگاه خودت ساخته می‌شود؛ بدون هزینه‌ی پردازش ابری. کیفیت به توان دستگاه بستگی دارد.`
        : "فیلم روی دستگاه خودت ساخته می‌شود؛ بدون هزینه‌ی پردازش ابری. کیفیت به توان دستگاه بستگی دارد.",
    open: "عکس‌ها را انتخاب کن و بساز",
    onPhone: "روی دستگاه تو",
  },
  en: {
    heading: "A film from your photos",
    line: (title) =>
      title
        ? `"${title}" is rendered on your device without cloud-generation charges. Quality depends on your hardware.`
        : "The film is rendered on your device without cloud-generation charges. Quality depends on your hardware.",
    open: "Choose photos and make it",
    onPhone: "On your device",
  },
};
