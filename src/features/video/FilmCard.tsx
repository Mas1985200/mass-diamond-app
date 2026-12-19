// src/features/video/FilmCard.tsx
// The card under an answer when the person wants a film made from their own
// photos: one short line and one button. The button opens the on-device film
// studio with the plan the director agreed (title, shape, time of each photo).
// The studio is loaded only when the button is pressed, and drawn on the page
// itself so the glass of the chat cannot shrink it. All rules live in
// filmCard.ts and the studio files; this file only draws them.

import { lazy, Suspense, useState } from "react";

import { FILM_CARD_TEXT, type FilmCardData } from "./filmCard.ts";

const FilmMakerPanel = lazy(() => import("./studio/FilmMakerPanel.tsx"));

export default function FilmCard({
  card,
  initialImages = [],
}: {
  readonly card: FilmCardData;
  readonly initialImages?: readonly string[];
}) {
  const [open, setOpen] = useState(false);
  const text = FILM_CARD_TEXT[card.lang];

  return (
    <div
      dir={card.lang === "fa" ? "rtl" : "ltr"}
      className="my-2 flex max-w-sm flex-col gap-2 rounded-2xl border border-[rgba(57,255,136,0.3)] bg-[rgba(57,255,136,0.06)] px-4 py-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-primary">{text.heading}</span>
        <span className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] text-text-subtle">
          {text.onPhone}
        </span>
      </div>
      <p className="text-xs leading-5 text-text-subtle">{text.line(card.title)}</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-black transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-primary/50"
      >
        {text.open}
      </button>

      {open && (
        <Suspense fallback={<p className="text-xs text-text-subtle">در حال آماده‌سازی ویرایشگر…</p>}>
          <FilmMakerPanel
            lang={card.lang}
            initialImages={initialImages}
            plan={{
              title: card.title,
              aspectRatio: card.aspectRatio,
              photoSeconds: card.photoSeconds,
            }}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
