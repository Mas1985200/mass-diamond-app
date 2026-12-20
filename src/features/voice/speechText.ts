export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/:::md-[\\w~-]+[^:]*:::/g, " ")
    .replace(/\x60\x60\x60[\\s\\S]*?\x60\x60\x60/g, " ")
    .replace(/\x60[^\x60]*\x60/g, " ")
    .replace(/\\[([^\\]]+)\\]\\([^)]+\\)/g, "$1")
    .replace(/https?:\\/\\/\\S+/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_#>|~]/g, "")
    .replace(/^\\s*[-*+•]\\s+/gm, "")
    .replace(/^\\s*\\d+\\.\\s+/gm, "")
    .replace(/\\u00A0/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
}

export function splitSpeechText(rawText: string, maxChars = 220): string[] {
  const text = cleanTextForSpeech(rawText);
  if (!text) return [];

  const limit = Number.isFinite(maxChars) ? Math.max(1, Math.floor(maxChars)) : 220;
  const sentences = text.match(/[^.!?؟。！？]+[.!?؟。！？]?/gu) ?? [text];
  const chunks: string[] = [];
  let current = "";

  const pushLongSentence = (sentence: string): void => {
    const words = sentence.split(/\\s+/u);
    for (const word of words) {
      if (!current) {
        if (word.length <= limit) current = word;
        else chunks.push(word);
        continue;
      }
      const candidate = current + " " + word;
      if (candidate.length <= limit) current = candidate;
      else {
        chunks.push(current);
        current = word.length <= limit ? word : "";
        if (word.length > limit) chunks.push(word);
      }
    }
  };

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    const candidate = current ? current + " " + sentence : sentence;
    if (candidate.length <= limit) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = "";
      pushLongSentence(sentence);
    }
  }

  if (current) chunks.push(current);
  return chunks;
}
