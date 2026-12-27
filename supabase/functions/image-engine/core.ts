export const IMAGE_ASPECT_RATIOS = ["16:9", "9:16", "1:1"] as const;
export type ImageAspectRatio = (typeof IMAGE_ASPECT_RATIOS)[number];

export type ImageRequest = {
  prompt: string;
  aspectRatio: ImageAspectRatio;
  seed?: number;
};

export type ImageFailure = {
  code: "QUOTA_EXHAUSTED" | "CONTENT_REJECTED" | "RATE_LIMITED" | "PROVIDER_DENIED" | "ENGINE_BUSY" | "ENGINE_ERROR";
  retryable: boolean;
};

const MAX_PROMPT_CHARS = 1000;

const IMAGE_SIZES: Record<ImageAspectRatio, readonly [number, number]> = {
  "16:9": [1024, 576],
  "9:16": [576, 1024],
  "1:1": [768, 768],
};

export function parseImageRequest(value: unknown): ImageRequest | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.prompt !== "string") return null;

  const prompt = body.prompt.trim().slice(0, MAX_PROMPT_CHARS);
  if (!prompt) return null;

  const ratio = body.aspectRatio;
  if (typeof ratio !== "string" || !(IMAGE_ASPECT_RATIOS as readonly string[]).includes(ratio)) return null;

  let seed: number | undefined;
  if (body.seed !== undefined) {
    if (typeof body.seed !== "number" || !Number.isSafeInteger(body.seed) || body.seed < 0 || body.seed > 2_147_483_647) {
      return null;
    }
    seed = body.seed;
  }

  return { prompt, aspectRatio: ratio as ImageAspectRatio, ...(seed !== undefined ? { seed } : {}) };
}

export function buildImageBody(model: string, request: ImageRequest): Record<string, unknown> {
  const seed = request.seed;
  if (model.includes("flux-1")) {
    return { prompt: request.prompt, steps: 4, ...(seed !== undefined ? { seed } : {}) };
  }
  const [width, height] = IMAGE_SIZES[request.aspectRatio];
  return { prompt: request.prompt, width, height, num_steps: 8, ...(seed !== undefined ? { seed } : {}) };
}

export function classifyImageFailure(status: number, detail: string): ImageFailure {
  const lower = detail.toLowerCase();
  if (/daily free allocation|neurons|quota/.test(lower)) {
    return { code: "QUOTA_EXHAUSTED", retryable: false };
  }
  if (/nsfw|safety|policy|moderation|not allowed/.test(lower)) {
    return { code: "CONTENT_REJECTED", retryable: false };
  }
  if (status === 429) return { code: "RATE_LIMITED", retryable: true };
  if (status === 401 || status === 403) return { code: "PROVIDER_DENIED", retryable: false };
  if (status >= 500) return { code: "ENGINE_BUSY", retryable: true };
  return { code: "ENGINE_ERROR", retryable: false };
}
