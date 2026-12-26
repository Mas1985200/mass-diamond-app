# Mass Diamond Autonomous Work Engine

This folder is the provider-independent domain foundation for turning a user goal into a bounded, auditable execution plan.

## Current foundation

- Validates model-produced plans as untrusted input.
- Limits a plan to 12 steps and checks identifiers, required fields, dependency references, and cycles.
- Computes a deterministic topological execution order.
- Forces explicit user approval for every high-risk step, even if the model omits the flag.
- Defines legal step-state transitions and caps automatic retries at three attempts.
- Keeps the domain layer independent of Supabase, UI, and model-provider details.

## Safety boundary

Planning is not permission to act. A future executor must check the approval gate immediately before every side effect. High-risk steps must remain blocked until the authenticated user explicitly approves them. Deployments, purchases, external messages, destructive changes, and publication must never be inferred from a general request to do the work.

## Integration milestones

1. Persist plans, steps, approvals, and execution events per authenticated user.
2. Add a planner that returns this validated plan schema.
3. Add role-specific worker runs with bounded context and tool permissions.
4. Add a reviewer that checks outputs against acceptance criteria and retries only safe steps.
5. Surface a Work Board in the app with progress, artifacts, and approval requests.
6. Add billing only after cost attribution, quotas, and abuse controls are measurable.

No production deployment or paid provider is enabled by this foundation.
