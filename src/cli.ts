/**
 * gzip+XML document decoder — proprietary gzip-compressed XML document.
 *
 * Commands:
 *   gzxml header <file>             print the root element header (JSON)
 *   gzxml decode <file> [out.xml]  gunzip + pretty-print XML (stdout if no out)
 *   gzxml encode <in.xml> <out>     gzip an XML file back into document form
 *
 * Unix-pipe friendly: decode writes raw pretty XML to stdout by default;
 * metadata (header) is a separate explicit command.
 */

import { gunzipSync, gzipSync } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const USAGE = `gzxml — gzip+XML document decoder
  gzxml header <file>             print version header as JSON
  gzxml decode <file> [out.xml]   gunzip + pretty XML (stdout if no out)
  gzxml encode <in.xml> <out>     gzip XML back into document form`;

type Header = {
  majorVersion: string | null;
  minorVersion: string | null;
  schemaChangeCount: string | null;
  creator: string | null;
  liveVersion: string | null;
  liveMajor: number | null;
  documentType: string | null;
};

/** Read the root <Ableton ...> element attributes without decoding the whole file. */
export function readHeader(xml: string): Header {
  const m = xml.match(/<Ableton\b([^>]*)\/?>/);
  if (!m) return { majorVersion: null, minorVersion: null, schemaChangeCount: null, creator: null, liveVersion: null, liveMajor: null, documentType: null };
  const attrs: Record<string, string> = {};
  for (const a of m[1].matchAll(/([A-Za-z]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
  const creator = attrs.Creator ?? null;
  const liveVersion = creator?.match(/(\d+(?:\.\d+)+[A-Za-z0-9.]*)\s*$/)?.[1] ?? null;
  const liveMajor = liveVersion ? parseInt(liveVersion, 10) : attrs.MinorVersion ? parseInt(attrs.MinorVersion, 10) : NaN;
  const doc = xml.match(/<Ableton\b[^>]*>\s*<([A-Za-z]+)/)?.[1] ?? null;
  return {
    majorVersion: attrs.MajorVersion ?? null,
    minorVersion: attrs.MinorVersion ?? null,
    schemaChangeCount: attrs.SchemaChangeCount ?? null,
    creator,
    liveVersion,
    liveMajor: Number.isFinite(liveMajor) ? liveMajor : null,
    documentType: doc,
  };
}

/** Pretty-print XML with 1-tab indent, no blank lines between elements. */
export function prettyXml(xml: string): string {
  const out: string[] = [];
  let depth = 0;
  const re = /<[^>]+>/g;
  let last = 0;
  for (const m of xml.matchAll(re)) {
    const tag = m[0];
    const text = xml.slice(last, m.index);
    if (text.trim()) out.push("  ".repeat(depth) + text.trim());
    last = m.index! + tag.length;
    if (/^<\?/.test(tag) || /^<!/.test(tag)) {
      out.push(tag);
      continue;
    }
    const selfClose = /\/>$/.test(tag);
    const close = /^<\//.test(tag);
    if (close) depth = Math.max(0, depth - 1);
    out.push("  ".repeat(depth) + tag);
    if (!close && !selfClose) depth++;
  }
  return out.join("\n") + "\n";
}

function decodeAls(path: string): string {
  return gunzipSync(readFileSync(path)).toString("utf-8");
}

function main(argv: string[]) {
  const [cmd, ...args] = argv;
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(USAGE);
    process.exit(cmd ? 0 : 1);
  }
  if (cmd === "header") {
    const file = args[0];
    if (!file) { console.error("usage: gzxml header <file>"); process.exit(1); }
    const xml = decodeAls(file);
    console.log(JSON.stringify(readHeader(xml), null, 2));
    return;
  }
  if (cmd === "decode") {
    const [file, out] = args;
    if (!file) { console.error("usage: gzxml decode <file> [out.xml]"); process.exit(1); }
    const xml = prettyXml(decodeAls(file));
    if (out) writeFileSync(out, xml);
    else process.stdout.write(xml);
    return;
  }
  if (cmd === "encode") {
    const [inXml, outAls] = args;
    if (!inXml || !outAls) { console.error("usage: gzxml encode <in.xml> <out>"); process.exit(1); }
    writeFileSync(outAls, gzipSync(readFileSync(inXml)));
    console.error(`wrote ${basename(outAls)}`);
    return;
  }
  console.error(`unknown command: ${cmd}\n${USAGE}`);
  process.exit(1);
}

if (import.meta.main) main(process.argv.slice(2));