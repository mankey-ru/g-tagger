import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import ID3 from 'node-id3';
import { processAudioFile, readGtaggerMarker, type ProcessAudioFileDeps } from '../src/process-audio-file.js';
import { createReplayClient, loadFixture, repoRoot } from './helpers/discogs-fixtures.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'g-tagger-test-'));
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

/** Works on a copy: processAudioFile writes tags in place */
function copyStub(relativePath: string): string {
	const target = path.join(tmpDir, `${fs.readdirSync(tmpDir).length}-${path.basename(relativePath)}`);
	fs.copyFileSync(path.join(repoRoot, relativePath), target);
	return target;
}

function makeDeps(caseName: string, overrides: Partial<ProcessAudioFileDeps> = {}) {
	const { client, unrecorded } = createReplayClient(loadFixture(caseName));
	const logs: string[] = [];
	const deps: ProcessAudioFileDeps = {
		client,
		log: (...args) => logs.push(args.join(' ')),
		requestDelayMs: 0,
		afterSearchDelayMs: 0,
		genreDelimiter: '➤',
		appVersion: '9.9.9',
		forceWriteTags: false,
		now: () => new Date('2026-11-05T12:00:00.000Z'),
		...overrides,
	};
	return { deps, unrecorded, logs };
}

describe('processAudioFile writes tags', () => {
	const stub = 'test/fixtures/mp3/ТРИЖДЫ ТРИ - АЙ-АЙ-АЙ (1979).mp3';

	test('extension-in-title: repairs the title and writes Discogs data', async () => {
		const filePath = copyStub(stub);
		const { deps, unrecorded, logs } = makeDeps('extension-in-title');

		const result = await processAudioFile(deps, filePath);

		assert.deepEqual(unrecorded, []);
		assert.equal(result.isWroteTags, true, `Log:\n${logs.join('\n')}`);
		const tags = ID3.read(filePath);
		assert.equal(tags.title, 'АЙ-АЙ-АЙ (1979)');
		assert.equal(tags.artist, 'ТРИЖДЫ ТРИ');
		assert.equal(tags.album, 'Трижды Три');
		assert.equal(tags.year, '1979');
		assert.equal(tags.genre, 'Funk / Soul, Pop ➤ Disco');
		assert.equal(tags.copyright, 'g-tagger v9.9.9');
		assert.equal(tags.conductor, 'USSR');
		assert.deepEqual(readGtaggerMarker(tags), { version: '9.9.9', stage: '1.0', date: '2026-11-05T12:00:00.000Z' });
		const country = (tags.userDefinedText ?? []).find((frame) => frame.description === 'COUNTRY');
		assert.equal(country?.value, 'USSR');
		// TEMPORARY cleanup: the stub has "gtagger_v1.6.0" in COMM and TRSN, as old releases wrote it
		assert.equal(tags.comment, undefined);
		assert.equal(tags.internetRadioName, undefined);
	});

	test('skips a file already processed by the same version, without requests', async () => {
		const filePath = copyStub(stub);
		await processAudioFile(makeDeps('extension-in-title').deps, filePath);
		const before = fs.readFileSync(filePath);

		const { deps, unrecorded } = makeDeps('extension-in-title');
		const requests: string[] = [];
		const countingClient: ProcessAudioFileDeps['client'] = {
			get(url, config) {
				requests.push(url);
				return deps.client.get(url, config);
			},
		};
		const result = await processAudioFile({ ...deps, client: countingClient }, filePath);

		assert.equal(result.skippedItem?.skippedReason, 'ALREADY_PROCESSED');
		assert.deepEqual(requests, []);
		assert.deepEqual(unrecorded, []);
		assert.ok(fs.readFileSync(filePath).equals(before), 'file must not be rewritten');
	});

	test('does not rewrite the file when the tags are already the same', async () => {
		const filePath = copyStub(stub);
		await processAudioFile(makeDeps('extension-in-title').deps, filePath);
		// a marker without version (as if written by hand) is not ALREADY_PROCESSED, so the run
		// reaches the tag comparison; ID3.update replaces TXXX frames by description
		ID3.update({ userDefinedText: [{ description: 'GTAGGER', value: '{}' }] }, filePath);
		const before = fs.readFileSync(filePath);

		const result = await processAudioFile(makeDeps('extension-in-title').deps, filePath);

		assert.equal(result.isTagsUnchanged, true);
		assert.equal(result.isWroteTags, false);
		assert.ok(fs.readFileSync(filePath).equals(before), 'file must not be rewritten');
	});

	test('rewrites the file for a new app version', async () => {
		const filePath = copyStub(stub);
		await processAudioFile(makeDeps('extension-in-title').deps, filePath);

		const result = await processAudioFile(makeDeps('extension-in-title', { appVersion: '10.0.0' }).deps, filePath);

		assert.equal(result.isWroteTags, true);
		const tags = ID3.read(filePath);
		assert.equal(tags.copyright, 'g-tagger v10.0.0');
		assert.equal(readGtaggerMarker(tags)?.version, '10.0.0');
	});
});
