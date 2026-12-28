import type { WorkspaceDomain } from "../features/workspace/recordSchema";

export type HomeLaunch = {
  prompt?: string;
  mode?: "video" | "voice" | "image" | "workspace";
  domain?: WorkspaceDomain;
  // When true, ChatScreen sends the prompt once on open instead of leaving it
  // waiting in the composer for an extra Send press.
  autoSend?: boolean;
};

export function homePromptLaunch(rawPrompt: string): HomeLaunch {
  const prompt = rawPrompt.trim();
  return prompt ? { prompt, autoSend: true } : {};
}

export function shouldAutoSendInitialPrompt(
  prompt: string | undefined,
  autoSend: boolean | undefined,
): boolean {
  return autoSend === true && typeof prompt === "string" && prompt.trim().length > 0;
}
