import { useCallback, useEffect, useRef, useState } from "react";

import { supabase } from "../lib/supabase";
import {
  ChatClientError,
  streamChatMessage,
  type ChatErrorCode,
} from "../lib/chatClient";
import type { AttachedPhoto } from "../lib/imageAttach";
import { visibleStreamText } from "../features/chat/streamText";
import { readMessageFeedback, withMessageFeedback, type MessageFeedback } from "../features/chat/messageFeedback";

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  readonly id: string;
  readonly role: ChatRole;
  readonly content: string;
  // Tiny previews of the photos the user attached to this message.
  readonly thumbs?: readonly string[];
  // Original compressed image data for the current tab only; never saved to session storage.
  readonly imageData?: readonly string[];
  // User feedback is kept with the tab-local conversation snapshot.
  readonly feedback?: MessageFeedback;
}

export interface ChatFailure {
  readonly code: ChatErrorCode;
  readonly retryable: boolean;
  // The server's own short explanation (for provider errors it is shown in
  // small print so a failure can be diagnosed without opening the logs).
  readonly detail?: string;
}

export interface ChatLocation {
  readonly lat: number;
  readonly lon: number;
}

export interface SendOptions {
  readonly location?: ChatLocation;
  readonly photos?: readonly AttachedPhoto[];
  // The chat mode of this message. Only "video" (make a video) is sent on.
  readonly mode?: "video";
  // The video model picked in the chooser; left out for "auto". Only sent on
  // together with the video mode.
  readonly videoModel?: string;
}

export interface UseChatResult {
  readonly messages: readonly ChatMessage[];
  readonly isSending: boolean;
  readonly isStreaming: boolean;
  readonly error: ChatFailure | null;
  readonly canRetry: boolean;
  readonly prepareMessage: (text: string) => void;
  readonly commitPreparedMessage: (text: string) => Promise<boolean>;
  readonly cancelPreparedMessage: () => void;
  readonly sendMessage: (
    text: string,
    options?: SendOptions,
  ) => Promise<boolean>;
  readonly retry: () => Promise<void>;
  readonly cancelCurrentResponse: () => void;
  readonly reset: () => void;
  readonly setMessageFeedback: (messageId: string, feedback: MessageFeedback) => void;
}


// Sent when the user attaches a photo without writing anything.
const DEFAULT_PHOTO_PROMPT = "این عکس را توضیح بده.";
const THUMB_PREFIX = "data:image/jpeg;base64,";
const THUMB_MAX_CHARS = 60_000;
const THUMBS_MAX = 3;

// The conversation is kept in this tab's session storage, so a page reload
// (for example the browser's pull-to-refresh) brings it back instead of
// wiping it. It is cleared on "back", on sign-out and after a while.
const SESSION_STORAGE_KEY = "md-chat-session-v1";
const SESSION_VERSION = 1;
const SESSION_MAX_AGE_MS = 43_200_000;
const SESSION_MAX_CHARS = 600_000;

interface SavedSession {
  readonly v: number;
  readonly userId: string | null;
  readonly conversationId: string | null;
  readonly messages: readonly ChatMessage[];
  readonly savedAt: number;
}

function createId(): string {
  return crypto.randomUUID();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function clearSavedSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Storage can be unavailable; the chat still works without it.
  }
}

// Only small JPEG data URLs are accepted from the saved conversation.
function parseThumbs(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(
      (item): item is string =>
        typeof item === "string" &&
        item.startsWith(THUMB_PREFIX) &&
        item.length <= THUMB_MAX_CHARS,
    )
    .slice(0, THUMBS_MAX);
}

function parseMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result: ChatMessage[] = [];

  for (const raw of value) {
    if (!isRecord(raw)) {
      continue;
    }

    const id = raw.id;
    const role = raw.role;
    const content = raw.content;

    if (
      typeof id === "string" &&
      id.length > 0 &&
      (role === "user" || role === "assistant") &&
      typeof content === "string"
    ) {
      const thumbs = parseThumbs(raw.thumbs);
      const feedback = readMessageFeedback(raw.feedback);

      result.push({
        id,
        role,
        content,
        ...(thumbs.length > 0 ? { thumbs } : {}),
        ...(feedback ? { feedback } : {}),
      });
    }
  }

  return result;
}

function loadSavedSession(): SavedSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);

    if (!raw) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);

    if (!isRecord(parsed) || parsed.v !== SESSION_VERSION) {
      return null;
    }

    const savedAt = typeof parsed.savedAt === "number" ? parsed.savedAt : 0;

    if (Date.now() - savedAt > SESSION_MAX_AGE_MS) {
      clearSavedSession();
      return null;
    }

    const messages = parseMessages(parsed.messages);

    if (messages.length === 0) {
      return null;
    }

    return {
      v: SESSION_VERSION,
      userId: typeof parsed.userId === "string" ? parsed.userId : null,
      conversationId:
        typeof parsed.conversationId === "string"
          ? parsed.conversationId
          : null,
      messages,
      savedAt,
    };
  } catch {
    return null;
  }
}

function saveSession(
  userId: string | null,
  conversationId: string | null,
  messages: readonly ChatMessage[],
): void {
  try {
    let kept = messages;

    const serialize = (list: readonly ChatMessage[]): string =>
      JSON.stringify({
        v: SESSION_VERSION,
        userId,
        conversationId,
        messages: list.map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          ...(message.thumbs ? { thumbs: message.thumbs } : {}),
          ...(message.feedback ? { feedback: message.feedback } : {}),
        })),
        savedAt: Date.now(),
      });

    let json = serialize(kept);

    // Drop the oldest messages if the conversation grew too large to store.
    while (json.length > SESSION_MAX_CHARS && kept.length > 2) {
      kept = kept.slice(1);
      json = serialize(kept);
    }

    window.sessionStorage.setItem(SESSION_STORAGE_KEY, json);
  } catch {
    // Storage can be full or unavailable; the chat still works without it.
  }
}

function toFailure(caught: unknown): ChatFailure {
  if (caught instanceof ChatClientError) {
    return {
      code: caught.code,
      retryable: caught.retryable,
      detail: caught.message,
    };
  }

  return { code: "UNKNOWN_ERROR", retryable: true };
}

function withLocationTag(text: string, location: ChatLocation | null): string {
  if (!location) {
    return text;
  }

  return `${text}\n\n:::md-loc~${location.lat.toFixed(4)}~${location.lon.toFixed(4)}:::`;
}

export function useChat(): UseChatResult {
  // Read the saved conversation once, before the first render.
  const restoredRef = useRef<SavedSession | null | undefined>(undefined);

  if (restoredRef.current === undefined) {
    restoredRef.current = loadSavedSession();
  }

  const restored: SavedSession | null = restoredRef.current ?? null;
  const lastRestored = restored
    ? restored.messages[restored.messages.length - 1]
    : undefined;
  const unanswered = lastRestored !== undefined && lastRestored.role === "user";
  // The photos themselves are never saved, so such a message cannot be resent.
  const unansweredWithPhotos =
    unanswered && (lastRestored?.thumbs?.length ?? 0) > 0;

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    restored ? [...restored.messages] : [],
  );
  const [isSending, setIsSending] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<ChatFailure | null>(() =>
    unanswered
      ? { code: "NETWORK_ERROR", retryable: !unansweredWithPhotos }
      : null,
  );

  const conversationIdRef = useRef<string | null>(
    restored?.conversationId ?? null,
  );
  const userIdRef = useRef<string | null>(restored?.userId ?? null);
  const sendingRef = useRef(false);
  const failedTextRef = useRef<string | null>(
    unanswered && !unansweredWithPhotos && lastRestored
      ? lastRestored.content
      : null,
  );
  const failedLocationRef = useRef<ChatLocation | null>(null);
  const failedPhotosRef = useRef<readonly AttachedPhoto[]>([]);
  const failedModeRef = useRef<"video" | null>(null);
  const failedVideoModelRef = useRef<string | null>(null);
  const generationRef = useRef(0);

  const abortRef = useRef<AbortController | null>(null);
  const preparedRef = useRef<{ text: string; baseConversationId: string | null; controller: AbortController; promise: Promise<{ content: string; conversationId: string } | null> } | null>(null);
  const assistantIdRef = useRef<string | null>(null);
  const targetRef = useRef("");

  const resetStreamState = useCallback((): void => {
    targetRef.current = "";
    assistantIdRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      preparedRef.current?.controller.abort();
      preparedRef.current = null;
      abortRef.current?.abort();
    };
  }, []);

  const dispatchMessage = useCallback(
    async (
      text: string,
      appendUserMessage: boolean,
      location: ChatLocation | null,
      photos: readonly AttachedPhoto[],
      shownText: string,
      mode: "video" | null,
      videoModel: string | null,
    ): Promise<boolean> => {
      if (sendingRef.current) {
        return false;
      }

      const generation = generationRef.current;
      const controller = new AbortController();

      sendingRef.current = true;
      abortRef.current = controller;
      failedTextRef.current = null;
      failedLocationRef.current = null;
      failedPhotosRef.current = [];
      failedModeRef.current = null;
      failedVideoModelRef.current = null;
      resetStreamState();
      setIsSending(true);
      setIsStreaming(false);
      setError(null);

      if (appendUserMessage) {
        setMessages((previous) => [
          ...(photos.length > 0
            ? previous.map((message) => message.imageData ? { ...message, imageData: undefined } : message)
            : previous),
          {
            id: createId(),
            role: "user",
            content: shownText,
            ...(photos.length > 0
              ? {
                  thumbs: photos.map((photo) => photo.thumb),
                  imageData: photos.map((photo) => photo.dataUrl),
                }
              : {}),
          },
        ]);
      }

      try {
        const result = await streamChatMessage({
          message: withLocationTag(text, location),
          conversationId: conversationIdRef.current,
          images: photos.map((photo) => photo.dataUrl),
          ...(mode === "video"
            ? { mode, ...(videoModel ? { videoModel } : {}) }
            : {}),
          signal: controller.signal,
          onMeta: (meta) => {
            if (generation !== generationRef.current) {
              return;
            }

            conversationIdRef.current = meta.conversationId;
          },
          onDelta: (delta) => {
            if (generation !== generationRef.current || !delta) {
              return;
            }

            targetRef.current += delta;

            const assistantId = assistantIdRef.current ?? createId();
            if (assistantIdRef.current === null) {
              assistantIdRef.current = assistantId;
              setIsStreaming(true);
              setMessages((previous) => [
                ...previous,
                { id: assistantId, role: "assistant", content: "" },
              ]);
            }

            const visible = visibleStreamText(targetRef.current);
            setMessages((previous) =>
              previous.map((message) =>
                message.id === assistantId
                  ? { ...message, content: visible }
                  : message,
              ),
            );
          },
        });

        if (generation !== generationRef.current) {
          return false;
        }

        conversationIdRef.current = result.conversationId;

        if (generation !== generationRef.current) {
          return false;
        }

        const existingId = assistantIdRef.current;
        const finalContent = result.content;

        if (existingId === null) {
          setMessages((previous) => [
            ...previous,
            { id: createId(), role: "assistant", content: finalContent },
          ]);
        } else {
          setMessages((previous) =>
            previous.map((message) =>
              message.id === existingId
                ? { ...message, content: finalContent }
                : message,
            ),
          );
        }

        return true;
      } catch (caught) {
        if (generation !== generationRef.current) {
          return false;
        }

        const partialId = assistantIdRef.current;

        if (partialId !== null) {
          setMessages((previous) =>
            previous.filter((message) => message.id !== partialId),
          );
        }

        if (caught instanceof ChatClientError) {
          if (caught.code === "CONVERSATION_NOT_FOUND") {
            conversationIdRef.current = null;
          } else if (caught.conversationId) {
            conversationIdRef.current = caught.conversationId;
          }
        }

        failedTextRef.current = text;
        failedLocationRef.current = location;
        failedPhotosRef.current = photos;
        failedModeRef.current = mode;
        failedVideoModelRef.current = videoModel;
        setError(toFailure(caught));

        return false;
      } finally {
        if (generation === generationRef.current) {
          sendingRef.current = false;
          abortRef.current = null;
          resetStreamState();
          setIsSending(false);
          setIsStreaming(false);
        }
      }
    },
    [resetStreamState],
  );

  const prepareMessage = useCallback((raw: string): void => {
    const text = raw.trim();
    if (!text || sendingRef.current) return;
    preparedRef.current?.controller.abort();
    const controller = new AbortController();
    const baseConversationId = conversationIdRef.current;
    const prepared: {
      text: string;
      baseConversationId: string | null;
      controller: AbortController;
      conversationId?: string;
      promise: Promise<{ content: string; conversationId: string } | null>;
    } = {
      text,
      baseConversationId,
      controller,
      promise: Promise.resolve(null),
    };
    prepared.promise = streamChatMessage({
      message: text,
      conversationId: baseConversationId,
      images: [],
      signal: controller.signal,
      onMeta: (meta) => { prepared.conversationId = meta.conversationId; },
      onDelta: () => undefined,
    }).then((result) => ({
      content: result.content,
      conversationId: result.conversationId,
    })).catch(() => null);
    preparedRef.current = prepared;
  }, []);

  const cancelPreparedMessage = useCallback((): void => {
    const prepared = preparedRef.current;
    preparedRef.current = null;
    prepared?.controller.abort();
  }, []);

  const sendMessage = useCallback(
    async (raw: string, options?: SendOptions): Promise<boolean> => {
      preparedRef.current?.controller.abort();
      preparedRef.current = null;
      const text = raw.trim();
      const photos = options?.photos ?? [];

      if (!text && photos.length === 0) {
        return false;
      }

      // A photo without words is sent with a default request, and the screen
      // shows only the photo.
      return dispatchMessage(
        text || DEFAULT_PHOTO_PROMPT,
        true,
        options?.location ?? null,
        photos,
        text,
        options?.mode ?? null,
        options?.videoModel ?? null,
      );
    },
    [dispatchMessage],
  );

  const setMessageFeedback = useCallback(
    (messageId: string, feedback: MessageFeedback): void => {
      setMessages((previous) =>
        previous.map((message) =>
          message.id === messageId && message.role === "assistant"
            ? withMessageFeedback(message, feedback)
            : message,
        ),
      );
    },
    [],
  );

  const commitPreparedMessage = useCallback(async (raw: string): Promise<boolean> => {
    const text = raw.trim();
    const prepared = preparedRef.current;
    if (!prepared || prepared.text !== text || prepared.baseConversationId !== conversationIdRef.current) {
      cancelPreparedMessage();
      return sendMessage(text);
    }
    preparedRef.current = null;
    if (sendingRef.current) {
      prepared.controller.abort();
      return false;
    }
    sendingRef.current = true;
    setIsSending(true);
    setIsStreaming(false);
    setError(null);
    try {
      const result = await prepared.promise;
      if (!result || prepared.controller.signal.aborted) {
        sendingRef.current = false;
        setIsSending(false);
        return sendMessage(text);
      }
      conversationIdRef.current = result.conversationId;
      setMessages((previous) => [
        ...previous,
        { id: createId(), role: "user", content: text },
        { id: createId(), role: "assistant", content: result.content },
      ]);
      return true;
    } finally {
      sendingRef.current = false;
      setIsSending(false);
      setIsStreaming(false);
    }
  }, [cancelPreparedMessage, sendMessage]);

  const retry = useCallback(async (): Promise<void> => {
    const text = failedTextRef.current;

    if (!text) {
      return;
    }

    await dispatchMessage(
      text,
      false,
      failedLocationRef.current,
      failedPhotosRef.current,
      "",
      failedModeRef.current,
      failedVideoModelRef.current,
    );
  }, [dispatchMessage]);

  const cancelCurrentResponse = useCallback((): void => {
    if (!sendingRef.current && abortRef.current === null) return;
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    const partialId = assistantIdRef.current;
    if (partialId !== null) {
      setMessages((previous) => previous.filter((message) => message.id !== partialId));
    }
    sendingRef.current = false;
    failedTextRef.current = null;
    failedLocationRef.current = null;
    failedPhotosRef.current = [];
    failedModeRef.current = null;
    failedVideoModelRef.current = null;
    resetStreamState();
    setError(null);
    setIsSending(false);
    setIsStreaming(false);
  }, [resetStreamState]);

  const reset = useCallback((): void => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    resetStreamState();
    clearSavedSession();
    conversationIdRef.current = null;
    failedTextRef.current = null;
    failedLocationRef.current = null;
    failedPhotosRef.current = [];
    failedModeRef.current = null;
    failedVideoModelRef.current = null;
    sendingRef.current = false;
    setMessages([]);
    setError(null);
    setIsSending(false);
    setIsStreaming(false);
  }, [resetStreamState]);

  // Save the conversation whenever it settles. While the server is streaming
  // response deltas, the finished reply is saved after it completes.
  useEffect(() => {
    if (isStreaming) {
      return;
    }

    if (messages.length === 0) {
      clearSavedSession();
      return;
    }

    saveSession(userIdRef.current, conversationIdRef.current, messages);
  }, [messages, isStreaming]);

  // A saved conversation belongs to the account that wrote it: it is dropped
  // on sign-out and when a different account is signed in.
  useEffect(() => {
    let cancelled = false;

    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) {
        return;
      }

      const currentUserId = data.session?.user.id ?? null;
      const savedUserId = restoredRef.current?.userId ?? null;

      if (
        savedUserId !== null &&
        currentUserId !== null &&
        savedUserId !== currentUserId
      ) {
        reset();
      }

      if (currentUserId !== null) {
        userIdRef.current = currentUserId;
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_OUT") {
          clearSavedSession();
          userIdRef.current = null;
          return;
        }

        const id = session?.user.id;

        if (id) {
          userIdRef.current = id;
        }
      },
    );

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [reset]);

  return {
    messages,
    isSending,
    isStreaming,
    error,
    canRetry: error !== null && error.retryable,
    sendMessage,
    prepareMessage,
    commitPreparedMessage,
    cancelPreparedMessage,
    retry,
    cancelCurrentResponse,
    reset,
    setMessageFeedback,
  };
}

// end of useChat.ts
