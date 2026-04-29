import type { SupabaseClient } from "@supabase/supabase-js";
import { getConnectorAdapter } from "./registry.ts";
import type { ConnectorInstance, ConnectorType } from "./types.ts";
import { mapConnectorInstanceRow, type ConnectorInstanceRow, type CrawlTargetRow, mapCrawlTargetRow } from "./types.ts";

export type CuratedSourceDefinition = {
  key: string;
  label: string;
  connectorType: ConnectorType;
  authMode?: "public" | "api_key" | "session" | "import";
  config: Record<string, unknown>;
  enabled?: boolean;
  refreshIntervalMinutes?: number;
  metadata?: Record<string, unknown>;
};

type CrawlTargetRecord = {
  id: string;
  connectorInstanceId: string;
  ownerUserId?: string | null;
  targetType: string;
  targetKey: string;
  targetUrl?: string | null;
  enabled: boolean;
  refreshIntervalMinutes: number;
  cursor: Record<string, unknown>;
  rateLimit: Record<string, unknown>;
  lastEnqueuedAt?: string | null;
  lastSuccessAt?: string | null;
  metadata: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
};

function asObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function getProvisioningKey(metadata: Record<string, unknown>) {
  return typeof metadata.provisioningKey === "string" ? metadata.provisioningKey : null;
}

async function listConnectorInstances(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("connector_instances")
    .select("id, owner_user_id, connector_type, auth_mode, label, config_json, status, last_heartbeat_at, created_at, updated_at, metadata_json");

  if (error) {
    throw new Error(`Connector instances could not be listed: ${error.message}`);
  }

  return ((data ?? []) as Array<ConnectorInstanceRow & { metadata_json?: unknown }>).map((row) => ({
    connector: mapConnectorInstanceRow(row),
    metadata: asObject(row.metadata_json),
  }));
}

async function listCrawlTargets(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("crawl_targets")
    .select("id, connector_instance_id, owner_user_id, target_type, target_key, target_url, enabled, refresh_interval_minutes, cursor_json, rate_limit_json, last_enqueued_at, last_success_at, metadata_json, created_at, updated_at");

  if (error) {
    throw new Error(`Crawl targets could not be listed: ${error.message}`);
  }

  return ((data ?? []) as CrawlTargetRow[]).map(mapCrawlTargetRow);
}

export async function syncCuratedSources(
  supabase: SupabaseClient,
  sources: CuratedSourceDefinition[],
) {
  const existingConnectors = await listConnectorInstances(supabase);
  const existingTargets = await listCrawlTargets(supabase);
  const syncedConnectors: ConnectorInstance[] = [];
  let createdConnectors = 0;
  let updatedConnectors = 0;
  let createdTargets = 0;
  let updatedTargets = 0;

  for (const source of sources) {
    const metadata = {
      ...(source.metadata ?? {}),
      provisioningKey: source.key,
      managedBy: "global_jobs_corpus",
    };
    const existing = existingConnectors.find(({ metadata: currentMetadata }) => getProvisioningKey(currentMetadata) === source.key);

    let connectorId = existing?.connector.id;
    if (connectorId) {
      const { data, error } = await supabase
        .from("connector_instances")
        .update({
          label: source.label,
          connector_type: source.connectorType,
          auth_mode: source.authMode ?? "public",
          config_json: source.config,
          metadata_json: metadata,
          status: source.enabled === false ? "paused" : "active",
          updated_at: new Date().toISOString(),
        })
        .eq("id", connectorId)
        .select("id, owner_user_id, connector_type, auth_mode, label, config_json, status, last_heartbeat_at, created_at, updated_at")
        .single();

      if (error || !data) {
        throw new Error(`Connector instance ${source.key} could not be updated: ${error?.message ?? "missing row"}`);
      }

      syncedConnectors.push(mapConnectorInstanceRow(data as ConnectorInstanceRow));
      updatedConnectors += 1;
    } else {
      const { data, error } = await supabase
        .from("connector_instances")
        .insert({
          connector_type: source.connectorType,
          auth_mode: source.authMode ?? "public",
          label: source.label,
          config_json: source.config,
          metadata_json: metadata,
          status: source.enabled === false ? "paused" : "active",
        })
        .select("id, owner_user_id, connector_type, auth_mode, label, config_json, status, last_heartbeat_at, created_at, updated_at")
        .single();

      if (error || !data) {
        throw new Error(`Connector instance ${source.key} could not be created: ${error?.message ?? "missing row"}`);
      }

      const connector = mapConnectorInstanceRow(data as ConnectorInstanceRow);
      connectorId = connector.id;
      syncedConnectors.push(connector);
      createdConnectors += 1;
    }

    const connector = syncedConnectors[syncedConnectors.length - 1];
    const adapter = getConnectorAdapter(connector.connectorType);
    const targets = adapter.planTargets(connector);

    for (const target of targets) {
      const existingTarget = existingTargets.find(
        (item) => item.connectorInstanceId === connectorId && item.targetKey === target.targetKey,
      );
      if (existingTarget) {
        const { error } = await supabase
          .from("crawl_targets")
          .update({
            target_type: target.targetType,
            target_url: target.targetUrl ?? null,
            enabled: target.enabled,
            refresh_interval_minutes: source.refreshIntervalMinutes ?? target.refreshIntervalMinutes,
            cursor_json: target.cursor,
            rate_limit_json: target.rateLimit,
            metadata_json: {
              ...target.metadata,
              provisioningKey: source.key,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingTarget.id);

        if (error) {
          throw new Error(`Crawl target ${target.targetKey} could not be updated: ${error.message}`);
        }
        updatedTargets += 1;
      } else {
        const { error } = await supabase
          .from("crawl_targets")
          .insert({
            connector_instance_id: connectorId,
            target_type: target.targetType,
            target_key: target.targetKey,
            target_url: target.targetUrl ?? null,
            enabled: target.enabled,
            refresh_interval_minutes: source.refreshIntervalMinutes ?? target.refreshIntervalMinutes,
            cursor_json: target.cursor,
            rate_limit_json: target.rateLimit,
            metadata_json: {
              ...target.metadata,
              provisioningKey: source.key,
            },
          });

        if (error) {
          throw new Error(`Crawl target ${target.targetKey} could not be created: ${error.message}`);
        }
        createdTargets += 1;
      }
    }
  }

  return {
    createdConnectors,
    updatedConnectors,
    createdTargets,
    updatedTargets,
    connectors: syncedConnectors,
  };
}

export async function enqueueBackfillForManagedTargets(supabase: SupabaseClient, provisioningKeys: string[]) {
  const keys = new Set(provisioningKeys);
  const targets = (await listCrawlTargets(supabase)).filter((target) => {
    const provisioningKey = typeof target.metadata.provisioningKey === "string" ? target.metadata.provisioningKey : null;
    return provisioningKey ? keys.has(provisioningKey) : false;
  });

  let enqueuedRuns = 0;
  let enqueuedTasks = 0;
  for (const target of targets) {
    const { data: existingRuns, error: runError } = await supabase
      .from("crawl_runs")
      .select("id")
      .eq("crawl_target_id", target.id)
      .in("status", ["queued", "running"]);

    if (runError) {
      throw new Error(`Existing crawl runs could not be listed: ${runError.message}`);
    }

    if ((existingRuns ?? []).length > 0) {
      continue;
    }

    const { data: run, error: createRunError } = await supabase
      .from("crawl_runs")
      .insert({
        connector_instance_id: target.connectorInstanceId,
        crawl_target_id: target.id,
        trigger_mode: "backfill",
        status: "queued",
      })
      .select("id")
      .single();

    if (createRunError || !run) {
      throw new Error(`Backfill run could not be created for ${target.id}: ${createRunError?.message ?? "missing row"}`);
    }

    const { data: connectorData, error: connectorError } = await supabase
      .from("connector_instances")
      .select("id, owner_user_id, connector_type, auth_mode, label, config_json, status, last_heartbeat_at, created_at, updated_at")
      .eq("id", target.connectorInstanceId)
      .single();

    if (connectorError || !connectorData) {
      throw new Error(`Connector instance ${target.connectorInstanceId} could not be loaded: ${connectorError?.message ?? "missing row"}`);
    }

    const connector = mapConnectorInstanceRow(connectorData as ConnectorInstanceRow);
    const adapter = getConnectorAdapter(connector.connectorType);
    const { error: createTaskError } = await supabase
      .from("crawl_tasks")
      .insert({
        crawl_run_id: run.id,
        connector_instance_id: target.connectorInstanceId,
        crawl_target_id: target.id,
        task_kind: "fetch",
        status: "queued",
        priority: 100,
        input_json: adapter.buildTaskInput({
          ...target,
          connector,
        }),
      });

    if (createTaskError) {
      throw new Error(`Backfill task could not be created for ${target.id}: ${createTaskError.message}`);
    }

    enqueuedRuns += 1;
    enqueuedTasks += 1;
  }

  return {
    consideredTargets: targets.length,
    enqueuedRuns,
    enqueuedTasks,
  };
}
