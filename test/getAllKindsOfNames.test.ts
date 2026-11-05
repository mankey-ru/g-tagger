import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { getAllKindsOfNames } from '../src/string-utils.js';

describe('getAllKindsOfNames', () => {
	describe('audio file extension at the end of the title tag', () => {
		const cases: Record<string, string> = {
			'АЙ-АЙ-АЙ (1979).mp3': 'АЙ-АЙ-АЙ (1979)',
			'Track.MP3': 'Track',
			'Track.flac ': 'Track',
			'Track.m4a': 'Track',
		};
		for (const [tagTitle, expected] of Object.entries(cases)) {
			test(`"${tagTitle}" -> fixed title "${expected}"`, () => {
				const names = getAllKindsOfNames('Artist', tagTitle, `Artist - ${expected}`);
				assert.equal(names.fixedTagTitle, expected);
				assert.equal(names.normalizedTitle.includes('mp3'), false);
			});
		}

		test('the real case normalizes to the plain title', () => {
			const names = getAllKindsOfNames('ТРИЖДЫ ТРИ', 'АЙ-АЙ-АЙ (1979).mp3', 'ТРИЖДЫ ТРИ - АЙ-АЙ-АЙ (1979)');
			assert.equal(names.normalizedTitle, 'ай-ай-ай');
		});
	});

	describe('keeps titles that only look like they have an extension', () => {
		const cases = ['Mp3 Song', 'Live at the .mp3 club', 'Track.mp4ever', 'R.E.M.', ' Spaces around '];
		for (const tagTitle of cases) {
			test(`"${tagTitle}" stays as is`, () => {
				assert.equal(getAllKindsOfNames('Artist', tagTitle, 'Artist - x').fixedTagTitle, tagTitle);
			});
		}
	});
});
