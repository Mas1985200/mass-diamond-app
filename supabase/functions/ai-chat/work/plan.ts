import type { PlanValidation, WorkAgentRole, WorkPlan, WorkRisk, WorkStep, WorkStepState, WorkStepStatus, WorkTransitionResult } from "./types.ts";

const ROLES = new Set<WorkAgentRole>(["planner", "researcher", "architect", "developer", "designer", "tester", "reviewer", "operator"]);
const RISKS = new Set<WorkRisk>(["low", "medium", "high"]);
const STATUSES = new Set<WorkStepStatus>(["pending", "ready", "running", "blocked", "completed", "failed", "cancelled"]);
const ALLOWED: Readonly<Record<WorkStepStatus, readonly WorkStepStatus[]>> = {
  pending: ["ready", "blocked", "cancelled"],
  ready: ["running", "blocked", "cancelled"],
  running: ["completed", "failed", "blocked"],
  blocked: ["ready", "cancelled"],
  completed: [],
  failed: ["ready", "cancelled"],
  cancelled: [],
};
const MAX_STEPS = 12;
const MAX_TEXT = 2000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textField(value: unknown, field: string, errors: string[]): string {
  if (typeof value !== "string" || !value.trim()) {
    errors.push(field + " must be a non-empty string.");
    return "";
  }
  const valueText = value.trim();
  if (valueText.length > MAX_TEXT) errors.push(field + " exceeds " + MAX_TEXT + " characters.");
  return valueText.slice(0, MAX_TEXT);
}

/** Validate untrusted planner output before it can enter the execution engine. */
export function validateWorkPlan(input: unknown): PlanValidation {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ["Plan must be an object."] };

  const title = textField(input.title, "title", errors);
  const goal = textField(input.goal, "goal", errors);
  if (input.version !== 1) errors.push("Unsupported plan version.");
  if (!Array.isArray(input.steps) || input.steps.length < 1 || input.steps.length > MAX_STEPS) {
    errors.push("steps must contain between 1 and " + MAX_STEPS + " items.");
    return { ok: false, errors };
  }

  const steps: WorkStep[] = [];
  const ids = new Set<string>();

  for (let index = 0; index < input.steps.length; index += 1) {
    const raw = input.steps[index];
    if (!isRecord(raw)) {
      errors.push("steps[" + index + "] must be an object.");
      continue;
    }

    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(id)) errors.push("steps[" + index + "].id is invalid.");
    if (ids.has(id)) errors.push("Duplicate step id: " + id + ".");
    ids.add(id);

    const stepTitle = textField(raw.title, "steps[" + index + "].title", errors);
    const objective = textField(raw.objective, "steps[" + index + "].objective", errors);
    const expectedOutput = textField(raw.expectedOutput, "steps[" + index + "].expectedOutput", errors);
    const role = raw.role as WorkAgentRole;
    const risk = raw.risk as WorkRisk;
    if (!ROLES.has(role)) errors.push("steps[" + index + "].role is invalid.");
    if (!RISKS.has(risk)) errors.push("steps[" + index + "].risk is invalid.");

    const rawDependencies = Array.isArray(raw.dependsOn) ? raw.dependsOn : [];
    if (!Array.isArray(raw.dependsOn)) errors.push("steps[" + index + "].dependsOn must be an array.");
    const dependsOn = rawDependencies.filter((value): value is string => typeof value === "string");
    if (dependsOn.length !== rawDependencies.length) errors.push("steps[" + index + "].dependsOn contains a non-string value.");
    if (new Set(dependsOn).size !== dependsOn.length) errors.push("steps[" + index + "].dependsOn contains duplicates.");
    if (dependsOn.includes(id)) errors.push("Step " + id + " cannot depend on itself.");

    if (typeof raw.requiresApproval !== "boolean") errors.push("steps[" + index + "].requiresApproval must be a boolean.");
    // Do not trust the model's risk label alone. Operator actions and obvious
    // external/irreversible operations always require a user approval gate.
    const approvalKeywords = /\\b(deploy|publish|delete|remove|purchase|payment|charge|send|email|merge|production|release|transfer)\\b/i;
    const needsApproval =
      risk === "high" ||
      role === "operator" ||
      approvalKeywords.test(stepTitle + " " + objective);
    const requiresApproval = raw.requiresApproval === true || needsApproval;
    steps.push({ id, title: stepTitle, objective, expectedOutput, role, risk, dependsOn, requiresApproval });
  }

  for (const step of steps) {
    for (const dependency of step.dependsOn) {
      if (!ids.has(dependency)) errors.push("Step " + step.id + " depends on unknown step " + dependency + ".");
    }
  }
  if (errors.length) return { ok: false, errors };

  const byId = new Map(steps.map((step) => [step.id, step]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const executionOrder: string[] = [];

  const visit = (id: string): void => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      errors.push("Dependency cycle detected at step " + id + ".");
      return;
    }
    visiting.add(id);
    const step = byId.get(id);
    if (step) for (const dependency of step.dependsOn) visit(dependency);
    visiting.delete(id);
    visited.add(id);
    executionOrder.push(id);
  };

  for (const step of steps) visit(step.id);
  if (errors.length) return { ok: false, errors };
  return { ok: true, plan: { version: 1, title, goal, steps }, executionOrder };
}

export function canExecuteStep(step: WorkStep, states: readonly WorkStepState[]):
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string } {
  const stateById = new Map(states.map((state) => [state.stepId, state]));
  const unfinished = step.dependsOn.filter((id) => stateById.get(id)?.status !== "completed");
  if (unfinished.length) return { allowed: false, reason: "Waiting for dependencies: " + unfinished.join(", ") + "." };
  if (step.requiresApproval && !stateById.get(step.id)?.approvedAt) {
    return { allowed: false, reason: "This step requires explicit user approval." };
  }
  return { allowed: true };
}

export function transitionWorkStep(
  current: WorkStepState,
  nextStatus: WorkStepStatus,
  patch: Partial<Pick<WorkStepState, "output" | "error" | "approvedAt" | "startedAt" | "finishedAt">> = {},
): WorkTransitionResult {
  if (!STATUSES.has(current.status) || !STATUSES.has(nextStatus)) return { ok: false, error: "Unknown work-step status." };
  if (!ALLOWED[current.status].includes(nextStatus)) {
    return { ok: false, error: "Invalid transition: " + current.status + " -> " + nextStatus + "." };
  }
  if (nextStatus === "running" && current.attempt >= 3) return { ok: false, error: "Retry limit reached for this step." };
  return {
    ok: true,
    state: {
      ...current,
      ...patch,
      status: nextStatus,
      attempt: nextStatus === "running" ? current.attempt + 1 : current.attempt,
    },
  };
}
