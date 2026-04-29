import { describe, expect, it } from "vitest";
import {
  sanitizeOpportunityTags,
  sanitizeOpportunityText,
  scoreOpportunityCoreFields,
  shouldAttemptOpportunityRepair,
} from "./opportunity-parsing";

describe("opportunity parsing sanitizer", () => {
  it("strips HTML from provider descriptions", () => {
    const text = sanitizeOpportunityText("<p>Build <strong>React</strong> dashboards<br/>with TypeScript.</p>");
    expect(text).toBe("Build React dashboards\nwith TypeScript.");
  });

  it("strips ATS markup and script/style noise", () => {
    const text = sanitizeOpportunityText(
      "<style>.x{display:none}</style><div>Role</div><script>alert('x')</script><ul><li>Remote</li><li>India</li></ul>",
    );
    expect(text).toBe("Role\n\n- Remote\n\n- India");
    expect(text).not.toContain("alert('x')");
    expect(text).not.toContain("display:none");
  });

  it("preserves paragraphs and bullets from structured HTML", () => {
    const text = sanitizeOpportunityText(
      "<p>Build internal tools.</p><p>Responsibilities</p><ul><li>Own dashboards</li><li>Ship experiments</li></ul>",
    );

    expect(text).toBe(
      "Build internal tools.\n\nResponsibilities\n\n- Own dashboards\n\n- Ship experiments",
    );
  });

  it("decodes encoded entities", () => {
    const text = sanitizeOpportunityText("Senior&nbsp;Engineer &amp; Platform &#x2F; Web");
    expect(text).toBe("Senior Engineer & Platform / Web");
  });

  it("normalizes JSON-ish description payloads without leaking tags", () => {
    const text = sanitizeOpportunityText(
      '{"description":"<p>Own APIs &amp; integrations</p>","notes":"<b>Hybrid</b>"}',
    );
    expect(text).toContain("Own APIs & integrations");
    expect(text).toContain("Hybrid");
    expect(text).not.toContain("<p>");
  });

  it("preserves already-plain text", () => {
    const text = sanitizeOpportunityText("Backend Engineer | India Remote");
    expect(text).toBe("Backend Engineer | India Remote");
  });

  it("sanitizes and deduplicates tags", () => {
    expect(
      sanitizeOpportunityTags(["<b>React</b>", "react", "TypeScript, Next.js", "  "]),
    ).toEqual(["React", "TypeScript", "Next.js"]);
  });
});

describe("opportunity core field scoring", () => {
  it("flags weak candidates for repair", () => {
    const weak = scoreOpportunityCoreFields({
      title: "",
      company: "",
      sourceUrl: "notaurl",
      description: "tiny",
      tags: [],
    });

    expect(weak.overall).toBeLessThan(0.68);
    expect(weak.weakFields).toEqual(
      expect.arrayContaining(["title", "company", "sourceUrl", "description"]),
    );
    expect(shouldAttemptOpportunityRepair(weak)).toBe(true);
  });

  it("keeps strong candidates out of repair path", () => {
    const strong = scoreOpportunityCoreFields({
      title: "Senior Product Engineer",
      company: "CareerCtrl",
      sourceUrl: "https://example.com/jobs/123",
      description: "A".repeat(480),
      tags: ["React", "TypeScript", "Next.js"],
    });

    expect(strong.overall).toBeGreaterThan(0.8);
    expect(shouldAttemptOpportunityRepair(strong)).toBe(false);
  });
});
