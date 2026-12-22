import test from "node:test";
import assert from "node:assert/strict";
import { parseFluxTurnMessage } from "../../src/features/voice/fluxTurn.ts";

test("Flux StartOfTurn and Update events are parsed for live UI and interruption", () => {
  assert.deepEqual(
    parseFluxTurnMessage({ type: "TurnInfo", event: "StartOfTurn" }, -1),
    { kind: "start" },
  );
  assert.deepEqual(
    parseFluxTurnMessage({ type: "TurnInfo", event: "Update", transcript: " سلام " }, -1),
    { kind: "update", transcript: "سلام" },
  );
});

test("Flux speculative events are ignored until the server can safely commit prepared replies", () => {
  assert.deepEqual(
    parseFluxTurnMessage({ type: "TurnInfo", event: "EagerEndOfTurn", transcript: "سلام", turn_index: 0 }, -1),
    { kind: "ignore" },
  );
  assert.deepEqual(
    parseFluxTurnMessage({ type: "TurnInfo", event: "TurnResumed", turn_index: 0 }, -1),
    { kind: "ignore" },
  );
});

test("Flux EndOfTurn emits the final transcript once per turn", () => {
  assert.deepEqual(
    parseFluxTurnMessage({ type: "TurnInfo", event: "EndOfTurn", transcript: "سلام", turn_index: 0 }, -1),
    { kind: "end", transcript: "سلام", turnIndex: 0 },
  );
  assert.deepEqual(
    parseFluxTurnMessage({ type: "TurnInfo", event: "EndOfTurn", transcript: "سلام", turn_index: 0 }, 0),
    { kind: "ignore" },
  );
});

test("Flux errors and unrelated messages are safely classified", () => {
  assert.deepEqual(parseFluxTurnMessage({ type: "Error" }, -1), { kind: "error" });
  assert.deepEqual(parseFluxTurnMessage({ type: "Metadata" }, -1), { kind: "ignore" });
  assert.deepEqual(parseFluxTurnMessage(null, -1), { kind: "ignore" });
});
