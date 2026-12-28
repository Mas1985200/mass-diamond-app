// supabase/functions/ai-chat/tools/places-name.ts
// Tells whether the name of the object found on the map is a different name
// from the one the user asked for. Names are compared only when both are
// written in the same script (Arabic/Persian or Latin); names in different
// scripts cannot be compared and are never treated as different.

const ARABIC_SCRIPT = /[\u0600-\u06FF]/;
const LATIN_SCRIPT = /[A-Za-z]/;

function sameScript(a: string, b: string): boolean {
  return (
    (ARABIC_SCRIPT.test(a) && ARABIC_SCRIPT.test(b)) ||
    (LATIN_SCRIPT.test(a) && LATIN_SCRIPT.test(b))
  );
}

// Lower case, one spelling of the letters Persian and Arabic write
// differently, no accents; half-spaces and punctuation separate words.
function nameTokens(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/\u0629/g, "\u0647")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 2);
}

function covers(
  wanted: readonly string[],
  available: readonly string[],
): boolean {
  return wanted.every((word) =>
    available.some(
      (candidate) =>
        candidate === word ||
        (word.length >= 3 &&
          candidate.length >= 3 &&
          (candidate.includes(word) || word.includes(candidate))),
    ),
  );
}

// True when both names are in the same script and neither name's words are
// all found in the other name. "Eiffel Tower" and "Eiffel Tower, Paris" agree;
// "Mohammadiyeh Town" and "Mohammadiyeh Square Metro Station" disagree.
export function namesDisagree(asked: string, found: string): boolean {
  if (!asked.trim() || !found.trim() || !sameScript(asked, found)) {
    return false;
  }

  const wanted = nameTokens(asked);
  const available = nameTokens(found);

  if (wanted.length === 0 || available.length === 0) {
    return false;
  }

  return !(covers(wanted, available) || covers(available, wanted));
}


// Matches a Wikipedia title to the meaningful part of a place query. Generic
// descriptors such as "شهرک" or "town" describe the kind of place, not its
// proper name, so they must not prevent a match like "شهرک محمدیه" ->
// "محمدیه (قزوین)". Every remaining name token must still be present.
const GENERIC_PLACE_WORDS = new Set([
  "شهرک", "شهر", "روستا", "دهستان", "محله", "منطقه", "بخش", "شهرستان", "استان",
  "town", "city", "village", "neighborhood", "neighbourhood", "district",
  "residential", "settlement", "municipality", "province", "county",
  "حي", "مدينة", "قرية", "منطقة",
]);

export function placeTitleMatchesQuery(title: string, query: string): boolean {
  const wanted = nameTokens(query).filter((token) => !GENERIC_PLACE_WORDS.has(token));
  if (wanted.length === 0) return false;

  const available = nameTokens(title);
  return wanted.every((word) =>
    available.some((candidate) =>
      candidate === word ||
      (word.length >= 3 && candidate.length >= 3 && candidate.includes(word)),
    ),
  );
}
