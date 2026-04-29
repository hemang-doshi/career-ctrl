import type { ConnectorType } from "./types.ts";
import {
  AtsCompanyConnector,
  AuthenticatedScrapeConnector,
  BrowserSessionConnector,
  CompanyPageConnector,
  EmailIngestConnector,
  ImportConnector,
  type JobsConnector,
  PublicFeedConnector,
  SavedSearchConnector,
} from "./connectors/index.ts";

const connectorRegistry = new Map<ConnectorType, JobsConnector>([
  ["public_feed", new PublicFeedConnector()],
  ["ats_company", new AtsCompanyConnector()],
  ["company_page", new CompanyPageConnector()],
  ["saved_search", new SavedSearchConnector()],
  ["import", new ImportConnector()],
  ["email_ingest", new EmailIngestConnector()],
  ["browser_session", new BrowserSessionConnector()],
  ["authenticated_scrape", new AuthenticatedScrapeConnector()],
]);

export function getConnector(type: ConnectorType) {
  const connector = connectorRegistry.get(type);
  if (!connector) {
    throw new Error(`Unsupported connector type: ${type}`);
  }
  return connector;
}

export function listConnectorDefinitions() {
  return Array.from(connectorRegistry.values());
}

export const getConnectorAdapter = getConnector;
export const listConnectorAdapters = listConnectorDefinitions;
