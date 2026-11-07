/**
 * Builds a tiny test fixture from a real mp3: same text tags, same duration, no real audio.
 *
 *   npm run make-stub-mp3 -- <source.mp3> <out.mp3>
 *
 * Audio part is two MPEG-1 Layer III frames (44.1 kHz, 32 kbps, mono, 104 bytes each):
 *   1. a Xing frame whose frame count encodes the source duration, so players and Explorer show it;
 *   2. one silent frame (all-zero side info decodes to silence).
 * Kept tags: text frames, comment, TXXX. Dropped: cover art, lyrics and everything binary -
 * they are large and copyrighted, and g-tagger does not read them.
 */
import fs from 'node:fs';
import path from 'node:path';
import ID3 from 'node-id3';

const STUB_SAMPLE_RATE = 44100;
const SAMPLES_PER_FRAME = 1152; // MPEG-1 Layer III
const STUB_FRAME_SIZE = 104; // floor(144 * 32000 / 44100), no padding
// sync + MPEG-1 + Layer III + no CRC | 32 kbps, 44.1 kHz, no padding | mono
const STUB_FRAME_HEADER = [0xff, 0xfb, 0x10, 0xc0];
const XING_OFFSET = 4 + 17; // header + MPEG-1 mono side info

const [sourcePath, outPath] = process.argv.slice(2);
if (!sourcePath || !outPath) {
	console.error('Usage: npm run make-stub-mp3 -- <source.mp3> <out.mp3>');
	process.exit(1);
}

const source = fs.readFileSync(sourcePath);
const sourceTags = ID3.read(source) as Record<string, unknown>;
const durationMs = readDurationMs(source) ?? (Number(sourceTags.length) || undefined);
if (!durationMs) {
	throw new Error(`Cannot determine duration of ${sourcePath}`);
}

const frameCount = Math.round((durationMs / 1000) * (STUB_SAMPLE_RATE / SAMPLES_PER_FRAME));
const audio = Buffer.concat([makeFrame(frameCount), makeFrame()]);
const tags = { ...pickTextTags(sourceTags), length: String(durationMs) };
const stub = ID3.write(tags, audio);
if (stub instanceof Error) {
	throw stub;
}
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, stub);
console.log(
	`${outPath}: ${stub.length} bytes, ${(durationMs / 1000).toFixed(1)} s, tags: ${Object.keys(tags).join(', ')}`,
);

/** Silent frame; with xingFrameCount it also carries a Xing header (frames + bytes fields) */
function makeFrame(xingFrameCount?: number): Buffer {
	const frame = Buffer.alloc(STUB_FRAME_SIZE);
	Buffer.from(STUB_FRAME_HEADER).copy(frame, 0);
	if (xingFrameCount !== undefined) {
		frame.write('Xing', XING_OFFSET, 'latin1');
		frame.writeUInt32BE(0x3, XING_OFFSET + 4); // flags: frames, bytes
		frame.writeUInt32BE(xingFrameCount, XING_OFFSET + 8);
		frame.writeUInt32BE(STUB_FRAME_SIZE * 2, XING_OFFSET + 12);
	}
	return frame;
}

function pickTextTags(all: Record<string, unknown>): Record<string, unknown> {
	const picked: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(all)) {
		if (key === 'raw') continue;
		if (typeof value === 'string' || key === 'comment' || key === 'userDefinedText') {
			picked[key] = value;
		}
	}
	return picked;
}

/** Duration from the first MPEG frame: Xing/Info frame count if present, else CBR estimate */
function readDurationMs(buf: Buffer): number | undefined {
	let pos = 0;
	if (buf.toString('latin1', 0, 3) === 'ID3') {
		const size = ((buf[6]! & 0x7f) << 21) | ((buf[7]! & 0x7f) << 14) | ((buf[8]! & 0x7f) << 7) | (buf[9]! & 0x7f);
		const hasFooter = (buf[5]! & 0x10) !== 0;
		pos = 10 + size + (hasFooter ? 10 : 0);
	}
	while (pos + 4 <= buf.length && !(buf[pos] === 0xff && (buf[pos + 1]! & 0xe0) === 0xe0)) pos++;
	if (pos + 4 > buf.length) return undefined;

	const versionBits = (buf[pos + 1]! >> 3) & 0x3; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
	const layerBits = (buf[pos + 1]! >> 1) & 0x3; // 1 = Layer III
	if (versionBits === 1 || layerBits !== 1) return undefined;
	const isMpeg1 = versionBits === 3;
	const bitrateIndex = buf[pos + 2]! >> 4;
	const sampleRateIndex = (buf[pos + 2]! >> 2) & 0x3;
	const isMono = buf[pos + 3]! >> 6 === 3;

	const bitratesKbps = isMpeg1
		? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
		: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
	const baseRates = [44100, 48000, 32000];
	const sampleRate = baseRates[sampleRateIndex]! / (versionBits === 3 ? 1 : versionBits === 2 ? 2 : 4);
	const samplesPerFrame = isMpeg1 ? 1152 : 576;
	const bitrate = (bitratesKbps[bitrateIndex] ?? 0) * 1000;
	if (!sampleRate || !bitrate) return undefined;

	const sideInfoSize = isMpeg1 ? (isMono ? 17 : 32) : isMono ? 9 : 17;
	const xingPos = pos + 4 + sideInfoSize;
	const xingTag = buf.toString('latin1', xingPos, xingPos + 4);
	if ((xingTag === 'Xing' || xingTag === 'Info') && buf.readUInt32BE(xingPos + 4) & 0x1) {
		const frames = buf.readUInt32BE(xingPos + 8);
		return Math.round(((frames * samplesPerFrame) / sampleRate) * 1000);
	}

	const hasId3v1 = buf.length >= 128 && buf.toString('latin1', buf.length - 128, buf.length - 125) === 'TAG';
	const audioBytes = buf.length - pos - (hasId3v1 ? 128 : 0);
	return Math.round(((audioBytes * 8) / bitrate) * 1000);
}
