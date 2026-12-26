import { assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { canExecuteStep, transitionWorkStep, validateWorkPlan } from "./plan.ts";
import type { WorkPlan, WorkStepState } from "./types.ts";

const validPlan: WorkPlan = {
  version: 1,
  title: "Build a small website",
  goal: "Create and verify a responsive landing page.",
  steps: [
    { id: "research", title: "Research", objective: "Review requirements.", expectedOutput: "A short research brief.", role: "researcher", dependsOn: [], risk: "low", requiresApproval: false },
    { id: "build", title: "Build", objective: "Implement the page.", expectedOutput: "Working source code.", role: "developer", dependsOn: ["research"], risk: "medium", requiresApproval: false },
    { id: "deploy", title: "Deploy", objective: "Publish the page.", expectedOutput: "A live deployment URL.", role: "operator", dependsOn: ["build"], risk: "high", requiresApproval: false },
  ],
};

Deno.test("validates a DAG and forces approval for high-risk steps", () => {
  const result = validateWorkPlan(validPlan);
  assertEquals(result.ok, true);
  if (!result.ok) return;
  assertEquals(result.executionOrder, ["research", "build", "deploy"]);
  assertEquals(result.plan.steps[2].requiresApproval, true);
});

Deno.test("rejects dependency cycles", () => {
  const result = validateWorkPlan({
    ...validPlan,
    steps: [
      { ...validPlan.steps[0], dependsOn: ["build"] },
      { ...validPlan.steps[1], dependsOn: ["research"] },
    ],
  });
  assertEquals(result.ok, false);
  if (!result.ok) assertMatch(result.errors.join(" "), /cycle/i);
});

Deno.test("blocks steps until dependencies and approval are satisfied", () => {
  const step = validPlan.steps[2];
  const states: WorkStepState[] = [
    { stepId: "research", status: "completed", attempt: 1 },
    { stepId: "build", status: "completed", attempt: 1 },
    { stepId: "deploy", status: "ready", attempt: 0 },
  ];
  assertEquals(canExecuteStep(step, states).allowed, false);
  states[2] = { ...states[2], approvedAt: "2026-12-26T00:00:00.000Z" };
  assertEquals(canExecuteStep(step, states).allowed, true);
});

Deno.test("rejects illegal transitions and caps retries", () => {
  const initial: WorkStepState = { stepId: "build", status: "pending", attempt: 3 };
  assertEquals(transitionWorkStep(initial, "completed").ok, false);
  const ready: WorkStepState = { stepId: "build", status: "ready", attempt: 3 };
  assertEquals(transitionWorkStep(ready, "running").ok, false);
});
