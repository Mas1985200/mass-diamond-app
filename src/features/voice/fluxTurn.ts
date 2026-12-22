export type FluxTurnEvent =
  | { readonly kind: "start" }
  | { readonly kind: "update"; readonly transcript: string }
  | { readonly kind: "eager"; readonly transcript: string; readonly turnIndex: number }
  | { readonly kind: "resumed" }
  | { readonly kind: "end"; readonly transcript: string; readonly turnIndex: number }
  | { readonly kind: "error" }
  | { readonly kind: "ignore" };

interface FluxMessageShape {
  readonly type?: unknown;
  readonly event?: unknown;
  readonly transcript?: unknown;
  readonly turn_index?: unknown;
}

function isRecord(value: unknown): value is FluxMessageShape {
  return typeof value === "object" && value !== null;
}

export function parseFluxTurnMessage(
  value: unknown,
  lastCompletedTurn: number,
  lastEagerTurn = -1,
): FluxTurnEvent {
  if (!isRecord(value)) return { kind: "ignore" };
  if (value.type === "Error") return { kind: "error" };
  if (value.type !== "TurnInfo") return { kind: "ignore" };

  if (value.event === "StartOfTurn") return { kind: "start" };
  if (value.event === "TurnResumed") return { kind: "resumed" };
  if (value.event === "EagerEndOfTurn") {
    const turnIndex = typeof value.turn_index === "number" ? value.turn_index : lastCompletedTurn + 1;
    if (turnIndex <= lastCompletedTurn || turnIndex === lastEagerTurn) return { kind: "ignore" };
    return { kind: "eager", transcript: typeof value.transcript === "string" ? value.transcript.trim() : "", turnIndex };
  }
  if (value.event === "Update") {
    return {
      kind: "update",
      transcript: typeof value.transcript === "string" ? value.transcript.trim() : "",
    };
  }
  if (value.event === "EndOfTurn") {
    const turnIndex = typeof value.turn_index === "number"
      ? value.turn_index
      : lastCompletedTurn + 1;
    if (turnIndex <= lastCompletedTurn) return { kind: "ignore" };
    return {
      kind: "end",
      transcript: typeof value.transcript === "string" ? value.transcript.trim() : "",
      turnIndex,
    };
  }

  return { kind: "ignore" };
}
