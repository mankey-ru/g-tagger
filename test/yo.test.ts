import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { dropYeWords, foldYo } from '../src/string-utils.js';

describe('foldYo', () => {
	const cases: Record<string, string> = {
		'ребёнок рождённый сиять': 'ребенок рожденный сиять',
		'Ёлка ЁЖ': 'Елка ЕЖ',
		'no cyrillic': 'no cyrillic',
	};
	for (const [input, expected] of Object.entries(cases)) {
		test(`"${input}" -> "${expected}"`, () => assert.equal(foldYo(input), expected));
	}
});

describe('dropYeWords', () => {
	const cases: Record<string, string> = {
		'ребёнок рожденный сиять': 'сиять',
		'Ребенок Рожденный Сиять': 'Сиять',
		'розовое вино': 'вино',
		'серебряный ребенок': '',
		'малиновая лада': 'малиновая лада',
		'  sayonara   boy ': 'sayonara boy',
		'': '',
	};
	for (const [input, expected] of Object.entries(cases)) {
		test(`"${input}" -> "${expected}"`, () => assert.equal(dropYeWords(input), expected));
	}
});
