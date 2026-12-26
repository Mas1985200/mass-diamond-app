// supabase/functions/ai-chat/types.ts
// Shared types used across the ai-chat function.

import type { VideoPort } from "./video/port.ts";

export type Lang = "fa" | "en";

export type GeoPoint = {
  readonly lat: number;
  readonly lon: number;
};

export type ChatRequestBody = {
  readonly conversationId?: string;
  readonly message?: string;
  readonly stream: boolean;
  readonly timeZone?: string;
  readonly location: GeoPoint | null;
  // Photos the user attached to this message, as validated data URLs.
  readonly images: readonly string[];
  // The chat mode the app is in. Only "video" (make a video) is sent today;
  // every other mode is just a hint in the app and stays undefined here.
  readonly mode?: "video" | "voice";
  // The video model the person picked in the video model chooser. Absent for
  // "auto" and outside the video mode; the chat then lets the engine choose.
  readonly videoModel?: string;
};

export type ChatMessageRow = {
  readonly id: string;
  readonly conversation_id: string;
  readonly role: "user" | "assistant" | "system";
  readonly content: string;
  readonly created_at: string;
};

export type AIMessage = {
  readonly role: "user" | "assistant" | "system";
  readonly content: string;
  // Only the newest user message can carry photos (data URLs). They are sent
  // to the model once and never stored.
  readonly images?: readonly string[];
};

export type RememberResult =
  | "saved"
  | "duplicate"
  | "full"
  | "invalid"
  | "error";

// Lets a tool save one long-term fact about the current user without
// knowing anything about the database.
export type MemoryPort = {
  readonly remember: (text: string) => Promise<RememberResult>;
};

export type ToolContext = {
  readonly now: Date;
  readonly timeZone: string | null;
  readonly location: GeoPoint | null;
  readonly lang: Lang;
  readonly tavilyKey: string | undefined;
  readonly memory?: MemoryPort | null;
  // Starts a video in the video function. Present only while the chat is in
  // video mode.
  readonly video?: VideoPort | null;
};

export type PlaceItem = {
  readonly name: string;
  readonly address: string;
  readonly lat: number;
  readonly lon: number;
  readonly km?: number;
  readonly zoom?: number;
};

export type PlaceCandidate = {
  readonly item: PlaceItem;
  readonly category: string;
  readonly facts: Readonly<Record<string, string>>;
  readonly wikipedia: string;
  readonly importance: number;
};

export type PhotoItem = {
  readonly src: string;
  readonly title: string;
  // Credit shown under the picture (Wikimedia Commons metadata).
  readonly author?: string;
  readonly license?: string;
  readonly licenseUrl?: string;
  readonly page?: string;
};

export type WebResult = {
  readonly title: string;
  readonly source: string;
  readonly url: string;
  readonly published: string;
  readonly snippet: string;
  // How well the search service itself judged this page to answer the query
  // (0 to 1), when it says. See retrieval/evidence.ts.
  readonly score?: number;
};

// A real address the app shows to the user as the source of an answer.
export type SourceItem = {
  readonly url: string;
  readonly host: string;
  readonly title?: string;
};

export type CardPayload =
  | {
      readonly t: "clock";
      readonly iso: string;
      readonly zone: string;
      readonly ref: string;
      readonly label?: string;
      readonly lang: Lang;
    }
  | {
      readonly t: "places";
      readonly lang: Lang;
      readonly items: readonly PlaceItem[];
    }
  | {
      readonly t: "photos";
      readonly lang: Lang;
      readonly items: readonly PhotoItem[];
    }
  | {
      readonly t: "sources";
      readonly lang: Lang;
      readonly items: readonly SourceItem[];
    }
  | {
      // A video being made: the app follows the job by its id and shows
      // progress, then the video (see the video function).
      readonly t: "video";
      readonly lang: Lang;
      readonly jobId: string;
      readonly aspectRatio: "16:9" | "9:16" | "1:1";
      readonly durationSeconds: number;
      readonly quality: "draft" | "standard" | "high";
    }
  | {
      // A film made on the person's own phone from their own photos: the app
      // shows a button that opens the on-device studio with this plan.
      readonly t: "film";
      readonly lang: Lang;
      readonly title: string;
      readonly aspectRatio: "16:9" | "9:16" | "1:1";
      readonly photoSeconds: number;
      // The id of a look of the catalog, or "" when none was chosen.
      readonly style: string;
    };

export type ToolOutcome = {
  readonly data: unknown;
  readonly cards?: readonly CardPayload[];
  readonly cardFirst?: boolean;
  readonly finalText?: string;
  readonly sources?: readonly SourceItem[];
};

export type ToolDefinition = {
  readonly type: "function";
  readonly function: {
    readonly name: string;
    readonly description: string;
    readonly parameters: Record<string, unknown>;
  };
};

export type OAIToolCall = {
  readonly id: string;
  readonly type: "function";
  readonly function: {
    readonly name: string;
    readonly arguments: string;
  };
};

export type OAIContentPart =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "image_url"; readonly image_url: { readonly url: string } };

export type OAIMessage =
  | { readonly role: "system"; readonly content: string }
  | {
      readonly role: "user";
      readonly content: string | readonly OAIContentPart[];
    }
  | {
      readonly role: "assistant";
      readonly content: string | null;
      readonly tool_calls?: readonly OAIToolCall[];
    }
  | {
      readonly role: "tool";
      readonly tool_call_id: string;
      readonly content: string;
    };

// end of types.ts
