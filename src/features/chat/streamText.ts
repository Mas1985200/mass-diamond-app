// src/features/chat/streamText.ts
// Keep internal card/clock markers out of view until their complete token
// arrives. All ordinary response text is rendered immediately as SSE deltas.

const INTERNAL_MARKERS = [":::md-card~", ":::md-clock~"] as const;

export function visibleStreamText(text: string): string {
  let lastStart = -1;

  for (const marker of INTERNAL_MARKERS) {
    lastStart = Math.max(lastStart, text.lastIndexOf(marker));
  }

  if (lastStart < 0) return text;
  if (text.indexOf(":::", lastStart + 3) === -1) return text.slice(0, lastStart);
  return text;
}
