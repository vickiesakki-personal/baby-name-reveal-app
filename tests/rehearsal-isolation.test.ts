import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

// Rehearsal isolation can't be fully integration-tested without a live
// Supabase instance, but every rehearsal route is architecturally
// guaranteed to touch only REHEARSAL_EVENT_ID (never the live
// NEXT_PUBLIC_EVENT_ID) because that's the only id constant those
// files import and use. This test statically guards against a
// copy-paste regression that could accidentally wire a rehearsal
// route to the live event id.
const REHEARSAL_ROUTES = [
  "app/api/organizer/rehearsal/state/route.ts",
  "app/api/organizer/rehearsal/generate-samples/route.ts",
  "app/api/organizer/rehearsal/lock/route.ts",
  "app/api/organizer/rehearsal/unlock/route.ts",
  "app/api/organizer/rehearsal/reveal/start/route.ts",
  "app/api/organizer/rehearsal/reveal/complete/route.ts",
  "app/api/organizer/rehearsal/winner/calculate/route.ts",
  "app/api/organizer/rehearsal/winner/announce/route.ts",
  "app/api/organizer/rehearsal/reset/route.ts",
];

describe("rehearsal routes stay wired to the isolated rehearsal event id", () => {
  for (const relPath of REHEARSAL_ROUTES) {
    it(`${relPath} imports REHEARSAL_EVENT_ID and never reads NEXT_PUBLIC_EVENT_ID`, () => {
      const source = fs.readFileSync(path.resolve(__dirname, "..", relPath), "utf8");
      expect(source).toContain("REHEARSAL_EVENT_ID");
      expect(source).not.toContain("NEXT_PUBLIC_EVENT_ID");
    });
  }
});

describe("live routes stay wired to the live event id", () => {
  const LIVE_ROUTES = [
    "app/api/predictions/route.ts",
    "app/api/reveal-name/route.ts",
    "app/api/organizer/lock/route.ts",
    "app/api/organizer/unlock/route.ts",
    "app/api/organizer/reveal/start/route.ts",
    "app/api/organizer/reveal/complete/route.ts",
    "app/api/organizer/winner/calculate/route.ts",
    "app/api/organizer/winner/announce/route.ts",
    "app/api/organizer/reset/route.ts",
  ];
  for (const relPath of LIVE_ROUTES) {
    it(`${relPath} never imports the rehearsal event id`, () => {
      const source = fs.readFileSync(path.resolve(__dirname, "..", relPath), "utf8");
      expect(source).not.toContain("REHEARSAL_EVENT_ID");
    });
  }

  it("live RESET requires the stronger typed phrase", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "..", "app/api/organizer/reset/route.ts"), "utf8");
    expect(source).toContain("RESET LIVE EVENT");
  });
});
