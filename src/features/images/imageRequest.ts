export type ImageAspectRatio = "1:1" | "16:9" | "9:16";

export function normalizeImagePrompt(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, 1000);
}
