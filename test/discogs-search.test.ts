import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import ID3 from 'node-id3';
import { findMatchingTrack } from '../src/discogs-search.js';
import {
	createReplayClient,
	discogsSearchCases,
	loadFixture,
	repoRoot,
	searchByMp3,
} from './helpers/discogs-fixtures.js';

describe('findMatchingTrack', () => {
	const tracklist = [{ title: 'Sayonara Boy' }, { title: 'Ребёнок Рождённый Сиять' }, { title: 'Розовое вино' }];

	test('finds a track spelled exactly like the release', () => {
		assert.equal(findMatchingTrack(tracklist, 'ребёнок рождённый сиять')?.title, 'Ребёнок Рождённый Сиять');
	});

	test('finds a track when the tag mixes yo and ye', () => {
		assert.equal(findMatchingTrack(tracklist, 'ребёнок рожденный сиять')?.title, 'Ребёнок Рождённый Сиять');
	});

	test('finds a track when the tag has ye instead of every yo', () => {
		assert.equal(findMatchingTrack(tracklist, 'ребенок рожденный сиять')?.title, 'Ребёнок Рождённый Сиять');
	});

	test('ignores punctuation in the release title', () => {
		const withComma = [{ title: 'LEGO' }, { title: 'Ребёнок, Рождённый Сиять' }];
		assert.equal(findMatchingTrack(withComma, 'ребёнок рожденный сиять')?.title, 'Ребёнок, Рождённый Сиять');
	});

	test('does not match an unrelated title', () => {
		assert.equal(findMatchingTrack(tracklist, 'малиновая лада'), undefined);
	});

	test('does not match anything by an empty or punctuation-only title', () => {
		const withEmpty = [{ title: '' }, { title: '---' }, { title: 'LEGO' }];
		assert.equal(findMatchingTrack(withEmpty, 'малиновая лада'), undefined);
		assert.equal(findMatchingTrack(withEmpty, ''), undefined);
	});
});

describe('getDataFromDiscogs on recorded Discogs responses', () => {
	for (const searchCase of discogsSearchCases) {
		const title = `${searchCase.name}: finds release ${searchCase.expectedReleaseId}`;
		test(title, { todo: searchCase.todo }, async () => {
			const { client, unrecorded } = createReplayClient(loadFixture(searchCase.name));
			const logs: string[] = [];
			const result = await searchByMp3(
				{ client, log: (...args) => logs.push(args.join(' ')), requestDelayMs: 0, genreDelimiter: '➤' },
				searchCase.mp3,
			);

			assert.deepEqual(
				unrecorded,
				[],
				`Search made requests missing from the fixture, run: npm run record-fixtures -- ${searchCase.name}`,
			);
			const searchLog = `Search log:\n${logs.join('\n')}`;
			assert.equal(result?.discogsReleaseData.id, searchCase.expectedReleaseId, searchLog);
			if (searchCase.expectedStage) {
				assert.equal(result?.taggerStage, searchCase.expectedStage, searchLog);
			}
		});
	}
});

describe('stub mp3 fixtures', () => {
	const mp3Dir = path.join(repoRoot, 'test', 'fixtures', 'mp3');
	for (const fileName of fs.readdirSync(mp3Dir).filter((name) => name.endsWith('.mp3'))) {
		test(`${fileName} is a stub without real audio, cover or lyrics`, () => {
			const filePath = path.join(mp3Dir, fileName);
			assert.ok(fs.statSync(filePath).size < 16 * 1024, 'too big for a stub, use npm run make-stub-mp3');
			const tags = ID3.read(filePath);
			assert.equal(tags.image, undefined);
			assert.equal(tags.unsynchronisedLyrics, undefined);
		});
	}
});
