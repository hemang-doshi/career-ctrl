import { createSupabaseAdminClient } from "../supabase-admin.ts";
import { enqueueBackfillForManagedTargets } from "./provisioning.ts";
import { planScheduledCrawls } from "./scheduler.ts";
import { runClaimedCrawlTasks } from "./worker.ts";

function requireAdminClient() {
  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for jobs worker runtime.");
  }
  return supabase;
}

export async function runSchedulerPass() {
  const supabase = requireAdminClient();
  return planScheduledCrawls({
    supabase,
    triggerMode: "scheduled",
    limit: Number(process.env.JOBS_SCHEDULER_LIMIT ?? 250),
  });
}

export async function runWorkerPass() {
  const supabase = requireAdminClient();
  return runClaimedCrawlTasks({
    supabase,
    limit: Number(process.env.JOBS_WORKER_CONCURRENCY ?? 5),
  });
}

export async function runWorkerLoop() {
  const pollIntervalMs = Number(process.env.JOBS_WORKER_POLL_INTERVAL_MS ?? 5_000);
  for (;;) {
    await runWorkerPass();
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }
}

export async function runBackfillPass() {
  const supabase = requireAdminClient();
  const keys = (process.env.GLOBAL_JOB_PROVISIONING_KEYS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (keys.length === 0) {
    throw new Error("GLOBAL_JOB_PROVISIONING_KEYS is required for jobs:backfill.");
  }
  return enqueueBackfillForManagedTargets(supabase, keys);
}

export async function main(argv: string[]) {
  const mode = argv[2] ?? "worker";
  if (mode === "scheduler") {
    console.log(JSON.stringify(await runSchedulerPass(), null, 2));
    return;
  }

  if (mode === "backfill") {
    console.log(JSON.stringify(await runBackfillPass(), null, 2));
    return;
  }

  if (mode === "worker-once") {
    console.log(JSON.stringify(await runWorkerPass(), null, 2));
    return;
  }

  await runWorkerLoop();
}

if (process.argv[1]?.endsWith("worker-runtime.ts")) {
  void main(process.argv).catch((error) => {
    console.error(error instanceof Error ? error.message : "Jobs worker runtime failed.");
    process.exitCode = 1;
  });
}
