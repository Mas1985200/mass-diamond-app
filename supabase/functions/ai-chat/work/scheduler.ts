import type { WorkPlan, WorkStep, WorkStepState } from "./types.ts";
import { canExecuteStep } from "./plan.ts";

export const MAX_PARALLEL_WORKERS = 3;

export function createInitialWorkStates(plan: WorkPlan): readonly WorkStepState[] {
  return plan.steps.map((step) => ({
    stepId: step.id,
    status: step.dependsOn.length === 0 ? "ready" : "pending",
    attempt: 0,
  }));
}

/**
 * Selects only dependency-complete, approved steps.
 * The caller must re-check authorization immediately before any side effect.
 */
export function selectRunnableSteps(
  plan: WorkPlan,
  states: readonly WorkStepState[],
  maxParallel = MAX_PARALLEL_WORKERS,
): readonly WorkStep[] {
  const safeLimit = Number.isInteger(maxParallel)
    ? Math.max(1, Math.min(MAX_PARALLEL_WORKERS, maxParallel))
    : 1;
  const stateById = new Map(states.map((state) => [state.stepId, state]));
  const alreadyRunning = states.filter((state) => state.status === "running").length;
  const availableSlots = Math.max(0, safeLimit - alreadyRunning);
  if (availableSlots === 0) return [];

  return plan.steps
    .filter((step) => {
      const state = stateById.get(step.id);
      if (!state || (state.status !== "ready" && state.status !== "pending")) return false;
      return canExecuteStep(step, states).allowed;
    })
    .slice(0, availableSlots);
}
