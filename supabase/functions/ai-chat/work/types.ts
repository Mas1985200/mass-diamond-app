// Provider- and database-independent domain types for autonomous work.
export type WorkRisk = "low" | "medium" | "high";
export type WorkAgentRole = "planner" | "researcher" | "architect" | "developer" | "designer" | "tester" | "reviewer" | "operator";
export type WorkStepStatus = "pending" | "ready" | "running" | "blocked" | "completed" | "failed" | "cancelled";

export type WorkStep = {
  readonly id: string;
  readonly title: string;
  readonly objective: string;
  readonly role: WorkAgentRole;
  readonly dependsOn: readonly string[];
  readonly risk: WorkRisk;
  readonly requiresApproval: boolean;
  readonly expectedOutput: string;
};

export type WorkPlan = {
  readonly version: 1;
  readonly title: string;
  readonly goal: string;
  readonly steps: readonly WorkStep[];
};

export type WorkStepState = {
  readonly stepId: string;
  readonly status: WorkStepStatus;
  readonly attempt: number;
  readonly output?: string;
  readonly error?: string;
  readonly approvedAt?: string;
  readonly startedAt?: string;
  readonly finishedAt?: string;
};

export type PlanValidation =
  | { readonly ok: true; readonly plan: WorkPlan; readonly executionOrder: readonly string[] }
  | { readonly ok: false; readonly errors: readonly string[] };

export type WorkTransitionResult =
  | { readonly ok: true; readonly state: WorkStepState }
  | { readonly ok: false; readonly error: string };
