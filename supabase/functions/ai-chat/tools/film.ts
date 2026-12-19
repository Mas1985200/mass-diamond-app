// supabase/functions/ai-chat/tools/film.ts
// make_film tool: the person wants a film made from their own photos. The film
// is rendered locally on the person's device without cloud video-generation
// charges, so this tool starts nothing on the server. It returns a "film" card
// whose editor expands inside the existing chat. The model only tells the person
// what comes next and must not claim that a generative video has been produced.
// Pure code (no network), so it is tested directly.

import type { ToolContext, ToolDefinition, ToolOutcome } from "../types.ts";
import { resolveStyleId } from "../video/catalog/lookup.ts";

export const FILM_TITLE_MAX_CHARS = 80;
export const FILM_PHOTO_SECONDS_MIN = 1;
export const FILM_PHOTO_SECONDS_MAX = 60;
export const FILM_PHOTO_SECONDS_DEFAULT = 4;

export const MAKE_FILM_TOOL: ToolDefinition = {
  type: "function",
  function: {
    name: "make_film",
    description:
      "Builds a local photo film from the person's OWN photos, with camera movement, transitions and captions. It renders on their device without cloud video-generation charges; output quality and duration depend on device capability. Use it only for a slideshow or photo montage. Do NOT use it when they want the person or subject itself to move, a photo transformed into a new scene, anime restyling, or text-to-video; use create_video for genuine generative video when an eligible engine is available. The editor expands inline inside the current chat; write at most two short sentences after the call and never claim the film is finished.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description:
            "A short title for the film in the user's language, or leave out when there is none.",
        },
        aspect_ratio: {
          type: "string",
          enum: ["16:9", "9:16", "1:1"],
          description:
            "16:9 for normal wide video; 9:16 for Reels, TikTok, Shorts and Stories (vertical); 1:1 for square posts. Leave out for 16:9.",
        },
        photo_seconds: {
          type: "integer",
          description: `How many seconds each photo stays on the screen, ${FILM_PHOTO_SECONDS_MIN} to ${FILM_PHOTO_SECONDS_MAX}. Default ${FILM_PHOTO_SECONDS_DEFAULT}.`,
        },
        style: {
          type: "string",
          description:
            "The id of the look the person asked for from the list of looks, only when they asked for one; leave out otherwise.",
        },
      },
      required: [],
    },
  },
};

export interface FilmPlanArgs {
  readonly title: string;
  readonly aspectRatio: "16:9" | "9:16" | "1:1" | null;
  readonly photoSeconds: number;
  readonly style: string;
}

function cleanTitle(value: unknown): string {
  if (typeof value !== "string") return "";

  return Array.from(value.replace(/\s+/g, " ").trim())
    .slice(0, FILM_TITLE_MAX_CHARS)
    .join("")
    .trim();
}

function cleanAspect(value: unknown): "16:9" | "9:16" | "1:1" | null {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  const compact = raw.replace(/\s+/g, "").replace(/[/x×]/g, ":");

  if (compact === "16:9" || raw === "landscape" || raw === "horizontal" || raw === "wide") {
    return "16:9";
  }
  if (compact === "9:16" || raw === "portrait" || raw === "vertical") return "9:16";
  if (compact === "1:1" || raw === "square") return "1:1";

  return null;
}

function cleanSeconds(value: unknown): number {
  if (value === null || value === undefined || value === "") {
    return FILM_PHOTO_SECONDS_DEFAULT;
  }

  const n = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(n)) return FILM_PHOTO_SECONDS_DEFAULT;

  return Math.min(
    FILM_PHOTO_SECONDS_MAX,
    Math.max(FILM_PHOTO_SECONDS_MIN, Math.round(n)),
  );
}

// Everything is optional and sloppy values fall back to safe ones: the person
// can still choose their photos and make the film, so nothing is ever refused.
export function parseFilmArgs(args: Record<string, unknown>): FilmPlanArgs {
  const style = resolveStyleId(args.style);

  return {
    title: cleanTitle(args.title),
    aspectRatio: cleanAspect(args.aspect_ratio),
    photoSeconds: cleanSeconds(args.photo_seconds),
    style: style === "auto" ? "" : style,
  };
}

export function runMakeFilm(
  args: Record<string, unknown>,
  ctx: ToolContext,
): ToolOutcome {
  const plan = parseFilmArgs(args);
  const aspectRatio = plan.aspectRatio ?? "16:9";

  return {
    data: {
      status: "ready",
      photo_seconds: plan.photoSeconds,
      hint: "The app shows a compact card whose editor expands inside the current chat. It reuses photos attached to the latest image message; if none are attached, the person can add photos in the editor. The film is rendered locally without cloud video-generation charges, and quality depends on device capability. This is a slideshow/photo-motion editor, not generative image-to-video: it does not animate a person's body or face, redraw a photo as anime, or invent new scenes. Use create_video for genuine generative video when an eligible engine is available. Write one or two short sentences in the user's language. Never say the film is finished.",
    },
    cards: [
      {
        t: "film",
        lang: ctx.lang,
        title: plan.title,
        aspectRatio,
        photoSeconds: plan.photoSeconds,
        style: plan.style,
      },
    ],
  };
}
