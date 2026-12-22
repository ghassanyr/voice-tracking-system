/**
 * Writes the duration into the header of a webm file made by MediaRecorder (server only).
 *
 * MediaRecorder writes the file while it records, so it cannot know the duration up front and
 * leaves it out. Without it, some players show no length and cannot seek. This adds the Duration
 * element to the file's Info section, or updates it if it is already there (a second pause).
 *
 * A webm file is a tree of EBML elements. Each element is: an ID, the size of its data, the data.
 * IDs and sizes are "variable length integers": the position of the first 1 bit in the first
 * byte says how many bytes the number has.
 *
 *   EBML header
 *   Segment            (size usually "unknown" while recording)
 *     Info             <- Duration goes in here
 *       TimecodeScale  (nanoseconds per tick, 1 ms by default)
 *       Duration       (8 byte float, in ticks)
 *     Tracks
 *     Cluster ...      (the audio)
 */
import { promises as fs, createReadStream, createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';

const ID_EBML = 0x1a45dfa3;
const ID_SEGMENT = 0x18538067;
const ID_INFO = 0x1549a966;
const ID_TIMECODE_SCALE = 0x2ad7b1;
const ID_DURATION = 0x4489;

/** The header elements needed here are always near the start of the file */
const HEAD_BYTES = 64 * 1024;

interface Element {
  id: number;
  /** Where the element starts (its ID) */
  start: number;
  /** Where its size number starts, and how many bytes it has */
  sizeAt: number;
  sizeLength: number;
  /** null: "unknown size", allowed for Segment and Cluster */
  size: number | null;
  /** Where its data starts */
  dataAt: number;
}

/** Length in bytes of a variable length integer, from its first byte (0 if invalid). */
function vintLength(first: number): number {
  for (let len = 1; len <= 8; len++) if (first & (0x80 >> (len - 1))) return len;
  return 0;
}

function readElement(buf: Buffer, at: number): Element {
  const idLength = vintLength(buf[at]);
  if (idLength === 0 || idLength > 4 || at + idLength >= buf.length) throw new Error('Not a valid webm header');
  let id = 0;
  for (let i = 0; i < idLength; i++) id = id * 256 + buf[at + i];

  const sizeAt = at + idLength;
  const sizeLength = vintLength(buf[sizeAt]);
  if (sizeLength === 0 || sizeAt + sizeLength > buf.length) throw new Error('Not a valid webm header');
  let size = buf[sizeAt] & (0xff >> sizeLength);
  let allOnes = size === 0xff >> sizeLength;
  for (let i = 1; i < sizeLength; i++) {
    size = size * 256 + buf[sizeAt + i];
    if (buf[sizeAt + i] !== 0xff) allOnes = false;
  }
  return { id, start: at, sizeAt, sizeLength, size: allOnes ? null : size, dataAt: sizeAt + sizeLength };
}

/** A size as a variable length integer of exactly `length` bytes. */
function encodeSize(value: number, length: number): Buffer {
  if (value >= 2 ** (7 * length) - 1) throw new Error('Size does not fit');
  const out = Buffer.alloc(length);
  let v = value;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  out[0] |= 0x80 >> (length - 1);
  return out;
}

/** Finds the direct children of an element with known size, within the bytes read. */
function children(buf: Buffer, parent: Element): Element[] {
  const end = Math.min(parent.size === null ? buf.length : parent.dataAt + parent.size, buf.length);
  const list: Element[] = [];
  let at = parent.dataAt;
  while (at < end) {
    let el: Element;
    try {
      el = readElement(buf, at);
    } catch {
      break; // an element cut off at the end of the bytes read: the ones needed come before it
    }
    list.push(el);
    if (el.size === null) break;
    at = el.dataAt + el.size;
  }
  return list;
}

interface Header {
  segment: Element;
  info: Element;
  /** Nanoseconds per tick */
  scale: number;
  duration?: Element;
}

/** Finds Segment, Info and the elements in Info that matter here. */
function parseHeader(head: Buffer): Header {
  const ebml = readElement(head, 0);
  if (ebml.id !== ID_EBML || ebml.size === null) throw new Error('Not a webm file');
  const segment = readElement(head, ebml.dataAt + ebml.size);
  if (segment.id !== ID_SEGMENT) throw new Error('No Segment in the webm file');
  const info = children(head, segment).find((el) => el.id === ID_INFO);
  if (!info || info.size === null || info.dataAt + info.size > head.length) throw new Error('No Info in the webm file');

  const inInfo = children(head, info);
  const scaleEl = inInfo.find((el) => el.id === ID_TIMECODE_SCALE);
  const scale = scaleEl?.size ? head.readUIntBE(scaleEl.dataAt, Math.min(scaleEl.size, 6)) : 1_000_000;
  return { segment, info, scale, duration: inInfo.find((el) => el.id === ID_DURATION) };
}

/** The element's size grown by `extra`, keeping its byte length if the new size still fits. */
function grownSize(head: Buffer, el: Element, extra: number): Buffer {
  if (el.size === null) return head.subarray(el.sizeAt, el.dataAt); // unknown size stays unknown
  try {
    return encodeSize(el.size + extra, el.sizeLength);
  } catch {
    return encodeSize(el.size + extra, 8);
  }
}

/**
 * The most the file can grow when the Duration element is added: the 11 byte element, plus up to
 * 7 bytes each if the size numbers of Info and Segment need more bytes.
 */
export const MAX_DURATION_GROWTH = 11 + 7 + 7;

/** Whether the header of `file` already has a Duration element. False if it cannot be read. */
export async function hasWebmDuration(file: string): Promise<boolean> {
  try {
    const handle = await fs.open(file, 'r');
    try {
      const size = (await handle.stat()).size;
      const head = Buffer.alloc(Math.min(HEAD_BYTES, size));
      await handle.read(head, 0, head.length, 0);
      return parseHeader(head).duration !== undefined;
    } finally {
      await handle.close();
    }
  } catch {
    return false;
  }
}

/**
 * Sets the duration in the header of `file`.
 * @returns The file size afterwards: adding the Duration element makes the file at least 11 bytes longer.
 */
export async function setWebmDuration(file: string, durationMs: number): Promise<number> {
  const handle = await fs.open(file, 'r+');
  let head: Buffer;
  let header: Header;
  try {
    const size = (await handle.stat()).size;
    head = Buffer.alloc(Math.min(HEAD_BYTES, size));
    await handle.read(head, 0, head.length, 0);
    header = parseHeader(head);

    // Already there (an earlier pause): overwrite the number, the file keeps its size
    const existing = header.duration;
    if (existing) {
      if (existing.size !== 4 && existing.size !== 8) throw new Error('Unexpected Duration element');
      const value = Buffer.alloc(existing.size);
      const ticks = (durationMs * 1_000_000) / header.scale;
      if (existing.size === 8) value.writeDoubleBE(ticks);
      else value.writeFloatBE(ticks);
      await handle.write(value, 0, value.length, existing.dataAt);
      return size;
    }
  } finally {
    await handle.close();
  }

  // Not there yet: insert it at the start of Info. Info gets 11 bytes longer, and so does Segment
  // if its size is known. The new header is written to a temporary file, the rest of the file is
  // copied after it, and the temporary file then replaces the original.
  const { segment, info, scale } = header;
  const duration = Buffer.alloc(11);
  duration.writeUInt16BE(ID_DURATION, 0);
  duration[2] = 0x88; // size 8, as a 1 byte variable length integer
  duration.writeDoubleBE((durationMs * 1_000_000) / scale, 3);

  const infoSize = grownSize(head, info, duration.length);
  // Segment also grows by any byte Info's size number needed in addition
  const segmentSize = grownSize(head, segment, duration.length + infoSize.length - info.sizeLength);
  const newHead = Buffer.concat([
    head.subarray(0, segment.sizeAt),
    segmentSize,
    head.subarray(segment.dataAt, info.sizeAt),
    infoSize,
    duration,
  ]);

  const tmp = `${file}.tmp`;
  try {
    const out = createWriteStream(tmp);
    out.write(newHead);
    await pipeline(createReadStream(file, { start: info.dataAt }), out);
    await fs.rename(tmp, file);
  } catch (err) {
    // The original file is untouched until the rename: only the temporary file is removed
    await fs.rm(tmp, { force: true });
    throw err;
  }
  return (await fs.stat(file)).size;
}
