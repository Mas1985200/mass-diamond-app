export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/:::md-[\w~-]+[^:]*:::/g, " ")
    .replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g, " ")
    .replace(/\x60[^\x60]*\x60/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_#>|~]/g, "")
    .replace(/^\s*[-*+•]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ReadySpeechChunks {
  readonly chunks: string[];
  readonly remainder: string;
}

/**
 * Pulls complete, speakable pieces out of a growing assistant response.
 * Sentence boundaries are preferred; long unpunctuated replies are cut at a
 * nearby word boundary so voice playback can begin before the full answer ends.
 */
export function takeReadySpeechChunks(
  rawBuffer: string,
  final = false,
  maxChars = 120,
): ReadySpeechChunks {
  const limit = Number.isFinite(maxChars) ? Math.max(40, Math.floor(maxChars)) : 120;
  let buffer = cleanTextForSpeech(rawBuffer);
  const chunks: string[] = [];

  while (buffer) {
    const sentenceEnd = /[.!?؟。！？](?:\s+|$)/u.exec(buffer);
    const sentenceLength =
      sentenceEnd && sentenceEnd.index !== undefined
        ? sentenceEnd.index + sentenceEnd[0].length
        : null;

    if (sentenceLength !== null && sentenceLength <= limit) {
      const chunk = buffer.slice(0, sentenceLength).trim();
      if (chunk) chunks.push(chunk);
      buffer = buffer.slice(sentenceLength).trimStart();
      continue;
    }

    if (buffer.length > limit) {
      const boundary = buffer.lastIndexOf(" ", limit);
      if (boundary >= Math.floor(limit * 0.55)) {
        const chunk = buffer.slice(0, boundary).trim();
        if (chunk) chunks.push(chunk);
        buffer = buffer.slice(boundary + 1).trimStart();
        continue;
      }
    }

    if (sentenceLength !== null) {
      const chunk = buffer.slice(0, sentenceLength).trim();
      if (chunk) chunks.push(chunk);
      buffer = buffer.slice(sentenceLength).trimStart();
      continue;
    }

    break;
  }

  if (final && buffer.trim()) {
    chunks.push(buffer.trim());
    buffer = "";
  }

  return { chunks, remainder: buffer };
}

export function splitSpeechText(rawText: string, maxChars = 220): string[] {
  const text = cleanTextForSpeech(rawText);
  if (!text) return [];

  const limit = Number.isFinite(maxChars) ? Math.max(1, Math.floor(maxChars)) : 220;
  const sentences = text.split(/(?<=[.!?؟。！？])\s+/u);
  const chunks: string[] = [];
  let current = "";

  const pushLongSentence = (sentence: string): void => {
    const words = sentence.split(/\s+/u);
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
