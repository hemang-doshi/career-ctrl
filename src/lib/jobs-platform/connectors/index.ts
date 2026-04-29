import type { ConnectorInstance, ConnectorType } from "../types.ts";

export type ConnectorExecutionMode = "active" | "reserved";
export type PlannedCrawlTarget = {
  connectorInstanceId: string;
  ownerUserId?: string | null;
  targetType: string;
  targetKey: string;
  targetUrl?: string | null;
  enabled: boolean;
  refreshIntervalMinutes: number;
  cursor: Record<string, unknown>;
  rateLimit: Record<string, unknown>;
  metadata: Record<string, unknown>;
};

export type CrawlTargetSchedulerRecord = {
  id: string;
  connectorInstanceId: string;
  ownerUserId?: string | null;
  connector: ConnectorInstance;
  targetType: string;
  targetKey: string;
  targetUrl?: string | null;
  enabled: boolean;
  refreshIntervalMinutes: number;
  lastEnqueuedAt?: string | null;
  lastSuccessAt?: string | null;
  rateLimit: Record<string, unknown>;
  cursor: Record<string, unknown>;
  metadata: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
};

export type CrawlTaskInput = {
  connectorType: ConnectorType;
  targetId: string;
  targetKey: string;
  targetType: string;
  targetUrl?: string | null;
  cursor: Record<string, unknown>;
  metadata: Record<string, unknown>;
  itemPath?: string;
  sourceUrlField?: string;
  externalIdField?: string;
  provider?: string;
};

export interface JobsConnector {
  connectorType: ConnectorType;
  executionMode: ConnectorExecutionMode;
  supportsActiveExecution: boolean;
  planTargets(connector: ConnectorInstance): PlannedCrawlTarget[];
  buildTaskInput(target: CrawlTargetSchedulerRecord): CrawlTaskInput;
}

class BaseConnector implements JobsConnector {
  readonly connectorType: ConnectorType;
  readonly executionMode: ConnectorExecutionMode;
  readonly supportsActiveExecution: boolean;

  constructor(
    connectorType: ConnectorType,
    executionMode: ConnectorExecutionMode,
    supportsActiveExecution: boolean,
  ) {
    this.connectorType = connectorType;
    this.executionMode = executionMode;
    this.supportsActiveExecution = supportsActiveExecution;
  }

  planTargets(_connector: ConnectorInstance): PlannedCrawlTarget[] {
    return [];
  }

  buildTaskInput(target: CrawlTargetSchedulerRecord): CrawlTaskInput {
    const itemPath = typeof target.metadata.itemPath === "string" ? target.metadata.itemPath : null;
    const sourceUrlField = typeof target.metadata.sourceUrlField === "string" ? target.metadata.sourceUrlField : null;
    const externalIdField = typeof target.metadata.externalIdField === "string" ? target.metadata.externalIdField : null;
    const provider = typeof target.metadata.provider === "string" ? target.metadata.provider : null;
    return {
      connectorType: this.connectorType,
      targetId: target.id,
      targetKey: target.targetKey,
      targetType: target.targetType,
      targetUrl: target.targetUrl,
      cursor: target.cursor,
      metadata: target.metadata,
      ...(itemPath ? { itemPath } : {}),
      ...(sourceUrlField ? { sourceUrlField } : {}),
      ...(externalIdField ? { externalIdField } : {}),
      ...(provider ? { provider } : {}),
    };
  }
}

export class PublicFeedConnector extends BaseConnector {
  constructor() {
    super("public_feed", "active", true);
  }

  override planTargets(connector: ConnectorInstance): PlannedCrawlTarget[] {
    const feedUrl = typeof connector.config.feedUrl === "string" ? connector.config.feedUrl : "";
    if (!feedUrl) return [];
    const sourceClass =
      typeof connector.config.sourceClass === "string" && connector.config.sourceClass.trim().length > 0
        ? connector.config.sourceClass
        : "public_feed";
    const itemPath = typeof connector.config.itemPath === "string" ? connector.config.itemPath : null;
    const sourceUrlField = typeof connector.config.sourceUrlField === "string" ? connector.config.sourceUrlField : null;
    const externalIdField = typeof connector.config.externalIdField === "string" ? connector.config.externalIdField : null;
    const provider = typeof connector.config.provider === "string" ? connector.config.provider : sourceClass;

    return [
      {
        connectorInstanceId: connector.id,
        ownerUserId: connector.ownerUserId,
        targetType: sourceClass,
        targetKey: feedUrl,
        targetUrl: feedUrl,
        enabled: true,
        refreshIntervalMinutes: 60,
        cursor: {},
        rateLimit: {},
        metadata: {
          provider,
          sourceClass,
          ...(itemPath ? { itemPath } : {}),
          ...(sourceUrlField ? { sourceUrlField } : {}),
          ...(externalIdField ? { externalIdField } : {}),
        },
      },
    ];
  }
}

export class AtsCompanyConnector extends BaseConnector {
  constructor() {
    super("ats_company", "active", true);
  }

  override planTargets(connector: ConnectorInstance): PlannedCrawlTarget[] {
    const ats = typeof connector.config.ats === "string" ? connector.config.ats : "";
    if (ats === "greenhouse") {
      const boardToken = typeof connector.config.boardToken === "string" ? connector.config.boardToken : "";
      if (!boardToken) return [];
      return [
        {
          connectorInstanceId: connector.id,
          ownerUserId: connector.ownerUserId,
          targetType: "greenhouse_board",
          targetKey: `greenhouse:${boardToken}`,
          enabled: true,
          refreshIntervalMinutes: 60,
          cursor: {},
          rateLimit: {},
          metadata: {},
        },
      ];
    }

    if (ats === "lever") {
      const companySlug = typeof connector.config.companySlug === "string" ? connector.config.companySlug : "";
      if (!companySlug) return [];
      return [
        {
          connectorInstanceId: connector.id,
          ownerUserId: connector.ownerUserId,
          targetType: "lever_board",
          targetKey: `lever:${companySlug}`,
          enabled: true,
          refreshIntervalMinutes: 60,
          cursor: {},
          rateLimit: {},
          metadata: {},
        },
      ];
    }

    return [];
  }
}

export class CompanyPageConnector extends BaseConnector {
  constructor() {
    super("company_page", "reserved", false);
  }

  override planTargets(connector: ConnectorInstance): PlannedCrawlTarget[] {
    const careersUrl = typeof connector.config.careersUrl === "string" ? connector.config.careersUrl : "";
    if (!careersUrl) return [];

    return [
      {
        connectorInstanceId: connector.id,
        ownerUserId: connector.ownerUserId,
        targetType: "company_page",
        targetKey: careersUrl,
        targetUrl: careersUrl,
        enabled: true,
        refreshIntervalMinutes: 60,
        cursor: {},
        rateLimit: {},
        metadata: {},
      },
    ];
  }
}

export class SavedSearchConnector extends BaseConnector {
  constructor() {
    super("saved_search", "reserved", false);
  }

  override planTargets(connector: ConnectorInstance): PlannedCrawlTarget[] {
    const searchUrl = typeof connector.config.searchUrl === "string" ? connector.config.searchUrl : "";
    if (!searchUrl) return [];

    return [
      {
        connectorInstanceId: connector.id,
        ownerUserId: connector.ownerUserId,
        targetType: "saved_search",
        targetKey: searchUrl,
        targetUrl: searchUrl,
        enabled: true,
        refreshIntervalMinutes: 60,
        cursor: {},
        rateLimit: {},
        metadata: {},
      },
    ];
  }
}

export class ImportConnector extends BaseConnector {
  constructor() {
    super("import", "reserved", false);
  }

  override planTargets(connector: ConnectorInstance): PlannedCrawlTarget[] {
    const importKey = typeof connector.config.importKey === "string" ? connector.config.importKey : "";
    if (!importKey) return [];

    return [
      {
        connectorInstanceId: connector.id,
        ownerUserId: connector.ownerUserId,
        targetType: "import",
        targetKey: importKey,
        enabled: true,
        refreshIntervalMinutes: 60,
        cursor: {},
        rateLimit: {},
        metadata: {},
      },
    ];
  }
}

export class EmailIngestConnector extends BaseConnector {
  constructor() {
    super("email_ingest", "reserved", false);
  }

  override planTargets(connector: ConnectorInstance): PlannedCrawlTarget[] {
    const mailbox = typeof connector.config.mailbox === "string" ? connector.config.mailbox : "";
    if (!mailbox) return [];

    return [
      {
        connectorInstanceId: connector.id,
        ownerUserId: connector.ownerUserId,
        targetType: "email_ingest",
        targetKey: mailbox,
        enabled: true,
        refreshIntervalMinutes: 60,
        cursor: {},
        rateLimit: {},
        metadata: {},
      },
    ];
  }
}

export class BrowserSessionConnector extends BaseConnector {
  constructor() {
    super("browser_session", "reserved", false);
  }
}

export class AuthenticatedScrapeConnector extends BaseConnector {
  constructor() {
    super("authenticated_scrape", "reserved", false);
  }
}
