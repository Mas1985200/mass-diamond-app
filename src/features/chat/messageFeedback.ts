export type MessageFeedback = "like" | "dislike";

export function readMessageFeedback(value: unknown): MessageFeedback | null {
  return value === "like" || value === "dislike" ? value : null;
}

export type FeedbackMessage<T> = Omit<T, "feedback"> & {
  readonly feedback?: MessageFeedback;
};

export function withMessageFeedback<T extends { readonly feedback?: MessageFeedback }>(
  message: T,
  selected: MessageFeedback,
): FeedbackMessage<T> {
  if (message.feedback === selected) {
    const { feedback: _feedback, ...withoutFeedback } = message;
    return withoutFeedback;
  }

  return { ...message, feedback: selected };
}
