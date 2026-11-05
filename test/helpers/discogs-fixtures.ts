import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ID3 from 'node-id3';
import { getDataFromDiscogs, type DiscogsClient, type DiscogsSearchDeps } from '../../src/discogs-search.js';
import { getAllKindsOfNames } from '../../src/string-utils.js';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const discogsFixturesDir = path.join(repoRoot, 'test', 'fixtures', 'discogs');

/** One end-to-end search scenario: stub mp3 in, expected Discogs release out */
export type DiscogsSearchCase = {
	/** fixture file name in test/fixtures/discogs, without .json */
	name: string;
	/** stub mp3 made by scripts/make-stub-mp3.ts, relative to repo root */
	mp3: string;
	expectedReleaseId: number;
	/** search stage that must find it, e.g. "1.0"; checks that earlier stages do not fail for a wrong reason */
	expectedStage?: string;
	/** known bug reference: the test runs but its failure does not fail the suite */
	todo?: string;
};

export const discogsSearchCases: DiscogsSearchCase[] = [
	{
		// Tag mixes yo and ye ("Ребёнок рожденный"), Discogs has "Ребёнок Рождённый" and matches letters exactly
		name: 'yo-mixed-title',
		mp3: 'test/fixtures/mp3/Элджей - Ребёнок рожденный сиять.mp3',
		expectedReleaseId: 15726928,
		expectedStage: '5.0',
	},
	{
		// Title tag ends with the file extension: "АЙ-АЙ-АЙ (1979).mp3". Without the fix the tag stages
		// search "ай-ай-ай .mp3" and only the filename stage 2.1 finds the release
		name: 'extension-in-title',
		mp3: 'test/fixtures/mp3/ТРИЖДЫ ТРИ - АЙ-АЙ-АЙ (1979).mp3',
		expectedReleaseId: 16029378,
		expectedStage: '1.0',
	},
];

export type RecordedRequest = { url: string; params?: Record<string, unknown>; response: unknown };
export type DiscogsFixture = { recordedAt: string; requests: RecordedRequest[] };

export function requestKey(url: string, params: Record<string, unknown> = {}): string {
	const sorted = Object.keys(params)
		.sort()
		.map((key) => [key, params[key]]);
	return `${url} ${JSON.stringify(sorted)}`;
}

export function fixturePath(caseName: string): string {
	return path.join(discogsFixturesDir, `${caseName}.json`);
}

export function loadFixture(caseName: string): DiscogsFixture {
	return JSON.parse(fs.readFileSync(fixturePath(caseName), 'utf8'));
}

/**
 * Replays recorded responses. A request missing from the fixture is not answered with
 * "no results" - that would silently mask a stale fixture - it is collected in `unrecorded`
 * and rejected, so the test can fail with a "re-record" hint.
 */
export function createReplayClient(fixture: DiscogsFixture): { client: DiscogsClient; unrecorded: string[] } {
	const byKey = new Map(fixture.requests.map((req) => [requestKey(req.url, req.params), req.response]));
	const unrecorded: string[] = [];
	const client: DiscogsClient = {
		async get(url, config) {
			const key = requestKey(url, config?.params);
			if (!byKey.has(key)) {
				unrecorded.push(key);
				throw new Error(`Unrecorded Discogs request: ${key}`);
			}
			return { data: structuredClone(byKey.get(key)) };
		},
	};
	return { client, unrecorded };
}

/** Same steps as processAudioFile in src/main.ts: read tags, fix them, search */
export async function searchByMp3(deps: DiscogsSearchDeps, mp3RelativePath: string) {
	const mp3Path = path.join(repoRoot, mp3RelativePath);
	const tags = ID3.read(mp3Path);
	const fileNameWithoutExt = path.basename(mp3Path, path.extname(mp3Path));
	const { fixedTagArtist, fixedTagTitle } = getAllKindsOfNames(tags.artist, tags.title, fileNameWithoutExt);
	return getDataFromDiscogs(deps, fixedTagArtist, fixedTagTitle, fileNameWithoutExt);
}
