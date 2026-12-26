import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createInitialWorkStates, selectRunnableSteps } from "./scheduler.ts";
import type { WorkPlan, WorkStepState } from "./types.ts";

const plan: WorkPlan = {
  version: 1,
  title: "Test work queue",
  goal: "Verify bounded scheduling.",
  steps: [
    { id: "a", title: "A", objective: "Research.", expectedOutput: "Brief.", role: "researcher", dependsOn: [], risk: "low", requiresApproval: false },
    { id: "b", title: "B", objective: "Design.", expectedOutput: "Design.", role: "designer", dependsOn: [], risk: "low", requiresApproval: false },
    { id: "c", title: "C", objective: "Deploy.", expectedOutput: "Release.", role: "operator", dependsOn: ["a"], risk: "low", requiresApproval: true },
    { id: "d", title: "D", objective: "Write code.", expectedOutput: "Code.", role: "developer", dependsOn: [], risk: "medium", requiresApproval: false },
  ],
};

Deno.test("initializes dependency-free steps as ready", () => {
  const states = createInitialWorkStates(plan);
  assertEquals(states.map((state) => state.status), ["ready", "ready", "pending", "ready"]);
});

Deno.test("selects only dependency-ready and approved work within parallel limit", () => {
  const initial = createInitialWorkStates(plan);
  const first = selectRunnableSteps(plan, initial, 2);
  assertEquals(first.map((step) => step.id), ["a", "b"]);

  const afterDependencies: WorkStepState[] = [
    { stepId: "a", status: "completed", attempt: 1 },
    { stepId: "b", status: "completed", attempt: 1 },
    { stepId: "c", status: "ready", attempt: 0 },
    { stepId: "d", status: "running", attempt: 1 },
  ];
  assertEquals(selectRunnableSteps(plan, afterDependencies, 3).map((step) => step.id), []);
  afterDependencies[2] = { ...afterDependencies[2], approvedAt: "2026-12-26T00:00:00.000Z" };
  assertEquals(selectRunnableSteps(plan, afterDependencies, 3).map((step) => step.id), ["c"]);
});
