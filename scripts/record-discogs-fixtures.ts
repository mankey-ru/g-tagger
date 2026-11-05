/**
 * Runs every case from test/helpers/discogs-fixtures.ts against the real Discogs API and saves
 * all requests and responses to test/fixtures/discogs/<case>.json for offline replay in tests.
 * Re-run after changing search logic: new queries are not in the old fixtures.
 *
 *   npm run record-fixtures [-- <case name> ...]
 *
 * Needs DISCOGS_USER_TOKEN in .env. Only params and response bodies are saved, never headers.
 */
import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';
import dotenv from 'dotenv';
import type { DiscogsClient } from '../src/discogs-search.js';
import {
	discogsSearchCases,
	fixturePath,
	repoRoot,
	searchByMp3,
	type DiscogsFixture,
} from '../test/helpers/discogs-fixtures.js';

dotenv.config({ path: path.join(repoRoot, '.env') });
const token = process.env.DISCOGS_USER_TOKEN;
if (!token) {
	throw new Error('DISCOGS_USER_TOKEN is not defined in .env');
}

const http = axios.create({
	baseURL: 'https://api.discogs.com',
	headers: { 'User-Agent': 'GTagger-fixture-recorder/1.0', Authorization: `Discogs token=${token}` },
	timeout: 10000,
});

const onlyNames = process.argv.slice(2);
const cases = onlyNames.length ? discogsSearchCases.filter((c) => onlyNames.includes(c.name)) : discogsSearchCases;

for (const searchCase of cases) {
	const fixture: DiscogsFixture = { recordedAt: new Date().toISOString(), requests: [] };
	const client: DiscogsClient = {
		async get(url, config) {
			const response = await http.get(url, config);
			fixture.requests.push({ url, ...(config?.params && { params: config.params }), response: response.data });
			return response;
		},
	};
	const result = await searchByMp3(
		{ client, log: () => {}, requestDelayMs: 1500, genreDelimiter: '➤' },
		searchCase.mp3,
	);

	const json = JSON.stringify(fixture, null, '\t') + '\n';
	if (json.includes(token)) {
		throw new Error(`Token leaked into fixture ${searchCase.name}, not saving`);
	}
	fs.mkdirSync(path.dirname(fixturePath(searchCase.name)), { recursive: true });
	fs.writeFileSync(fixturePath(searchCase.name), json);
	const foundId = result?.discogsReleaseData?.id ?? null;
	console.log(
		`${searchCase.name}: ${fixture.requests.length} requests, found release ${foundId} at stage ${result?.taggerStage ?? '-'}, expected ${searchCase.expectedReleaseId}`,
	);
}
