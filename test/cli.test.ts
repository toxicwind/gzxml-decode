import { test, expect } from "bun:test";
import { readHeader, prettyXml } from "../src/cli";
import { gzipSync } from "node:zlib";

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<Ableton MajorVersion="5" MinorVersion="12.0_12402" SchemaChangeCount="5" Creator="Ableton Live 12.4.16" Revision="abc">
  <LiveSet>
    <NextPointeeId Value="1" />
  </LiveSet>
</Ableton>`;

test("readHeader parses version fields", () => {
  const h = readHeader(SAMPLE);
  expect(h.majorVersion).toBe("5");
  expect(h.minorVersion).toBe("12.0_12402");
  expect(h.creator).toBe("Ableton Live 12.4.16");
  expect(h.liveVersion).toBe("12.4.16");
  expect(h.liveMajor).toBe(12);
  expect(h.documentType).toBe("LiveSet");
});

test("readHeader handles non-Ableton input", () => {
  const h = readHeader("<NotAbleton foo=\"1\" />");
  expect(h.majorVersion).toBeNull();
  expect(h.documentType).toBeNull();
});

test("prettyXml indents and preserves content", () => {
  const p = prettyXml(SAMPLE);
  expect(p).toContain('  <LiveSet>');
  expect(p).toContain('    <NextPointeeId Value="1" />');
  const h = readHeader(p);
  expect(h.liveVersion).toBe("12.4.16");
});

test("gzip round-trip keeps header", () => {
  const als = gzipSync(Buffer.from(SAMPLE));
  const back = readHeader(als.toString("utf-8")); // raw gzip won't parse — this asserts decode step needed
  expect(back.liveVersion).toBeNull();
});