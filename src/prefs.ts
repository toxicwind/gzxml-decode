/**
 * Ableton Preferences.cfg binary decoder.
 *
 * Format (reverse-engineered from Live 12.4.16):
 *   header: ab1e5678 + 4 version bytes
 *   tree of pref objects:
 *     object name: 1-byte length + UTF-8
 *     members: key (4-byte BE len + UTF-16LE + 0000 term),
 *              type name (1-byte len + ASCII), type tag (1 byte), value
 */

import { readFileSync } from "node:fs";

const MAGIC = Buffer.from([0xab, 0x1e, 0x56, 0x78]);

export type PrefEntry = {
  key: string;
  type: string;
  tag: number;
  value: unknown;
};

export type PrefObject = {
  name: string;
  members: PrefEntry[];
};

export class PrefsDecoder {
  private d: Buffer;
  private p: number;
  public objects: PrefObject[] = [];

  constructor(buf: Buffer) {
    this.d = buf;
    this.p = 0;
  }

  private u8(): number { return this.d[this.p++]; }
  private u32be(): number {
    const v = this.d.readUInt32BE(this.p);
    this.p += 4;
    return v;
  }
  private f32le(): number {
    const v = this.d.readFloatLE(this.p);
    this.p += 4;
    return v;
  }
  private i32le(): number {
    const v = this.d.readInt32LE(this.p);
    this.p += 4;
    return v;
  }

  private ascii(n: number): string {
    const s = this.d.toString("latin1", this.p, this.p + n);
    this.p += n;
    return s;
  }

  private utf16(n: number): string {
    const s = this.d.toString("utf16le", this.p, this.p + n * 2);
    this.p += n * 2;
    return s;
  }

  /** Skip zero padding bytes before a length field. */
  private skipZeros() {
    while (this.p < this.d.length && this.d[this.p] === 0) this.p++;
  }

  decode(): PrefObject[] {
    if (!this.d.subarray(0, 4).equals(MAGIC)) throw new Error("not an Ableton Preferences.cfg (bad magic)");
    this.p = 4;
    this.p += 4; // version bytes
    while (this.p < this.d.length) {
      const obj = this.readObject();
      if (!obj) break;
      this.objects.push(obj);
    }
    return this.objects;
  }

  private readObject(): PrefObject | null {
    // object name: optional zero padding, 1-byte length, UTF-8
    this.skipZeros();
    if (this.p >= this.d.length) return null;
    const nameLen = this.u8();
    if (nameLen === 0 || nameLen > 120 || this.p + nameLen > this.d.length) return null;
    const name = this.ascii(nameLen);
    const members: PrefEntry[] = [];
    // members until next object name or EOF — heuristic: parse typed entries
    while (this.p < this.d.length) {
      const entry = this.tryReadMember();
      if (!entry) break;
      members.push(entry);
    }
    return { name, members };
  }

  private tryReadMember(): PrefEntry | null {
    const save = this.p;
    // key: 4-byte BE length + UTF-16 + 0000 terminator
    if (this.p + 4 > this.d.length) return null;
    const keyLen = this.u32be();
    if (keyLen === 0 || keyLen > 512 || this.p + keyLen * 2 + 2 > this.d.length) {
      this.p = save;
      return null;
    }
    const key = this.utf16(keyLen);
    // terminator 00 00
    if (this.d[this.p] !== 0 || this.d[this.p + 1] !== 0) { this.p = save; return null; }
    this.p += 2;
    // type name: 1-byte length + ASCII
    const typeLen = this.u8();
    if (typeLen === 0 || typeLen > 60 || this.p + typeLen + 1 > this.d.length) { this.p = save; return null; }
    const type = this.ascii(typeLen);
    const tag = this.u8();
    let value: unknown;
    switch (tag) {
      case 0x21: value = this.u8() !== 0; break; // RemoteableBool
      case 0x22: value = this.i32le(); break; // RemoteableInt
      case 0x23: value = this.f32le(); break; // UserFloat
      case 0x24: { // RemoteableString: 4-byte len + UTF-16
        const n = this.u32be();
        value = n <= 1024 ? this.utf16(n) : "<big>";
        break;
      }
      case 0x25: value = this.i32le(); break; // RemoteableEnum
      default:
        value = `<tag 0x${tag.toString(16)}: ${this.d.subarray(this.p, this.p + 8).toString("hex")}>`;
        this.p += 8;
    }
    return { key, type, tag, value };
  }
}

export function decodePrefs(path: string): PrefObject[] {
  return new PrefsDecoder(readFileSync(path)).decode();
}

/** Render as aligned text: object/member lines. */
export function renderPrefs(objects: PrefObject[]): string {
  const lines: string[] = [];
  for (const o of objects) {
    lines.push(`[${o.name}]`);
    for (const m of o.members) {
      lines.push(`  ${m.key} = ${JSON.stringify(m.value)}  (${m.type})`);
    }
  }
  return lines.join("\n");
}