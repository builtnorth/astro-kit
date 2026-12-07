import { describe, expect, it } from "vitest";
import { securityTxt } from "../src/security-txt/security-txt.ts";

describe("securityTxt", () => {
  // RFC 9116: Expires is required and at most a year ahead; a wrong format or a missing
  // Canonical makes reporters distrust the file.
  it("writes the contacts, a year-out Expires, the policy, the language and the canonical URL", () => {
    expect(
      securityTxt({
        origin: "https://example.com",
        contact: ["mailto:security@example.com", "https://example.com/report"],
        policy: "https://example.com/security-policy",
        language: "fr-CA",
        now: new Date("2026-12-07T06:30:15.123Z"),
      }),
    ).toBe(
      [
        "Contact: mailto:security@example.com",
        "Contact: https://example.com/report",
        "Expires: 2027-12-07T06:30:15Z",
        "Policy: https://example.com/security-policy",
        "Preferred-Languages: fr",
        "Canonical: https://example.com/.well-known/security.txt",
        "",
      ].join("\n"),
    );
  });

  it("leaves out Policy when none is given", () => {
    const txt = securityTxt({
      origin: "https://example.com",
      contact: ["mailto:a@example.com"],
      language: "en",
      now: new Date("2026-01-01T00:00:00Z"),
    });
    expect(txt).not.toContain("Policy:");
    expect(txt).toContain("\nExpires: 2027-01-01T00:00:00Z\nPreferred-Languages: en\n");
  });
});
