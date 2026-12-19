// src/features/video/studio/deviceProfile.ts
// Browser-visible device hints for choosing a safe local render preset.
// Browsers deliberately expose only coarse memory/CPU information; this never
// reads all RAM, storage, or GPU memory and must not be presented as exact specs.

import type { StudioQuality } from "./types.ts";

export interface DeviceScope {
  readonly navigator?: {
    readonly deviceMemory?: number;
    readonly hardwareConcurrency?: number;
    readonly gpu?: unknown;
  };
}

export interface DeviceProfile {
  readonly memoryGiB: number | null;
  readonly cpuThreads: number | null;
  readonly webGpuAvailable: boolean;
  readonly recommendedQuality: StudioQuality;
}

function positiveNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

export function readDeviceProfile(scope: DeviceScope = globalThis as DeviceScope): DeviceProfile {
  const nav = scope.navigator;
  const memoryGiB = positiveNumber(nav?.deviceMemory);
  const rawThreads = positiveNumber(nav?.hardwareConcurrency);
  const cpuThreads = rawThreads === null ? null : Math.floor(rawThreads);
  const webGpuAvailable = Boolean(nav?.gpu);

  let recommendedQuality: StudioQuality = "standard";
  if ((memoryGiB !== null && memoryGiB <= 2) || (cpuThreads !== null && cpuThreads <= 4)) {
    recommendedQuality = "draft";
  } else if (
    (memoryGiB !== null && memoryGiB >= 8 && webGpuAvailable) ||
    (cpuThreads !== null && cpuThreads >= 12 && webGpuAvailable)
  ) {
    recommendedQuality = "high";
  }

  return { memoryGiB, cpuThreads, webGpuAvailable, recommendedQuality };
}

export function recommendedStudioQuality(scope?: DeviceScope): StudioQuality {
  return readDeviceProfile(scope).recommendedQuality;
}
