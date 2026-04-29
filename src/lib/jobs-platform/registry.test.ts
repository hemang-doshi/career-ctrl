import { describe, expect, it } from "vitest";
import type { ConnectorInstance } from "./types";
import { getConnectorAdapter, listConnectorAdapters } from "./registry";

const NOW = "2026-04-28T10:00:00.000Z";

function connector(overrides: Partial<ConnectorInstance> & Pick<ConnectorInstance, "id" | "connectorType">): ConnectorInstance {
  return {
    id: overrides.id,
    ownerUserId: "user-1",
    connectorType: overrides.connectorType,
    authMode: overrides.authMode ?? "public",
    label: overrides.label ?? overrides.connectorType,
    config: overrides.config ?? {},
    status: overrides.status ?? "active",
    lastHeartbeatAt: overrides.lastHeartbeatAt ?? null,
    createdAt: overrides.createdAt ?? NOW,
    updatedAt: overrides.updatedAt ?? NOW,
  };
}

describe("jobs-platform connector registry", () => {
  it("registers an adapter for every connector type in the 0009 type layer", () => {
    expect(listConnectorAdapters().map((adapter) => adapter.connectorType)).toEqual([
      "public_feed",
      "ats_company",
      "company_page",
      "saved_search",
      "import",
      "email_ingest",
      "browser_session",
      "authenticated_scrape",
    ]);
  });

  it("uses one stable adapter contract across active first-party connectors", () => {
    const publicFeed = getConnectorAdapter("public_feed");
    const ats = getConnectorAdapter("ats_company");
    const companyPage = getConnectorAdapter("company_page");
    const savedSearch = getConnectorAdapter("saved_search");
    const imported = getConnectorAdapter("import");
    const email = getConnectorAdapter("email_ingest");

    const publicTargets = publicFeed.planTargets(
      connector({
        id: "connector-feed",
        connectorType: "public_feed",
        config: { feedUrl: "https://example.com/jobs.rss" },
      }),
    );
    const greenhouseTargets = ats.planTargets(
      connector({
        id: "connector-greenhouse",
        connectorType: "ats_company",
        config: { ats: "greenhouse", boardToken: "acme", companyName: "Acme" },
      }),
    );
    const leverTargets = ats.planTargets(
      connector({
        id: "connector-lever",
        connectorType: "ats_company",
        config: { ats: "lever", companySlug: "acme", companyName: "Acme" },
      }),
    );
    const companyTargets = companyPage.planTargets(
      connector({
        id: "connector-page",
        connectorType: "company_page",
        config: { careersUrl: "https://example.com/careers" },
      }),
    );
    const searchTargets = savedSearch.planTargets(
      connector({
        id: "connector-search",
        connectorType: "saved_search",
        config: { searchUrl: "https://example.com/search?q=platform" },
      }),
    );
    const importTargets = imported.planTargets(
      connector({
        id: "connector-import",
        connectorType: "import",
        authMode: "import",
        config: { importKey: "imports/batch-1.ndjson" },
      }),
    );
    const emailTargets = email.planTargets(
      connector({
        id: "connector-email",
        connectorType: "email_ingest",
        config: { mailbox: "jobs@careerctrl.dev" },
      }),
    );

    expect(publicFeed.supportsActiveExecution).toBe(true);
    expect(ats.supportsActiveExecution).toBe(true);
    expect(companyPage.supportsActiveExecution).toBe(true);
    expect(savedSearch.supportsActiveExecution).toBe(true);
    expect(imported.supportsActiveExecution).toBe(true);
    expect(email.supportsActiveExecution).toBe(true);

    expect(publicTargets[0]).toMatchObject({
      targetType: "public_feed",
      targetKey: "https://example.com/jobs.rss",
      targetUrl: "https://example.com/jobs.rss",
    });
    expect(greenhouseTargets[0]).toMatchObject({
      targetType: "greenhouse_board",
      targetKey: "greenhouse:acme",
    });
    expect(leverTargets[0]).toMatchObject({
      targetType: "lever_board",
      targetKey: "lever:acme",
    });
    expect(companyTargets[0]).toMatchObject({
      targetType: "company_page",
      targetKey: "https://example.com/careers",
      targetUrl: "https://example.com/careers",
    });
    expect(searchTargets[0]).toMatchObject({
      targetType: "saved_search",
      targetKey: "https://example.com/search?q=platform",
    });
    expect(importTargets[0]).toMatchObject({
      targetType: "import",
      targetKey: "imports/batch-1.ndjson",
    });
    expect(emailTargets[0]).toMatchObject({
      targetType: "email_ingest",
      targetKey: "jobs@careerctrl.dev",
    });
  });

  it("keeps reserved scraping connectors as inactive execution slots", () => {
    const browser = getConnectorAdapter("browser_session");
    const authenticated = getConnectorAdapter("authenticated_scrape");

    expect(browser.supportsActiveExecution).toBe(false);
    expect(authenticated.supportsActiveExecution).toBe(false);
    expect(browser.planTargets(connector({ id: "connector-browser", connectorType: "browser_session" }))).toEqual([]);
    expect(
      authenticated.planTargets(
        connector({ id: "connector-auth", connectorType: "authenticated_scrape" }),
      ),
    ).toEqual([]);
  });
});
