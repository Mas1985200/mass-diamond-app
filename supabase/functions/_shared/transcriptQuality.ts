const PROTECTED_TOKEN_PATTERN =
  /https?:\/\/[^\s]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|[A-Za-z][A-Za-z0-9._+-]*|[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:/-][0-9\u0660-\u0669\u06F0-\u06F9]+)*/gu;

function protectedTokens(text: string): string[] {
  return text.match(PROTECTED_TOKEN_PATTERN) ?? [];
}

/**
 * A language-model correction must not silently change numbers, Latin-script
 * names, URLs, or e-mail addresses that Whisper heard. Persian spelling and
 * punctuation corrections remain allowed.
 */
export function preservesProtectedTokens(raw: string, candidate: string): boolean {
  return JSON.stringify(protectedTokens(raw)) === JSON.stringify(protectedTokens(candidate));
}
