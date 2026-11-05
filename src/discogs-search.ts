import axios from 'axios';
import { trPad } from './constants.js';
import { getAllKindsOfNames, foldYo, dropYeWords } from './string-utils.js';

/** Minimal HTTP client surface used here: an axios instance in prod, a fixture replayer in tests */
export type DiscogsClient = {
	get(url: string, config?: { params?: Record<string, unknown> }): Promise<{ data: any }>;
};

export type DiscogsSearchDeps = {
	client: DiscogsClient;
	log: (...args: any[]) => void;
	/** pause before the first search request of each file */
	requestDelayMs: number;
	genreDelimiter: string;
};

/**
 * Finds the release track whose title contains the searched title or vice versa.
 * Compared loosely: yo equals ye (tags often have "е" where the release has "ё") and punctuation
 * is ignored ("Ребёнок, Рождённый Сиять" on Discogs vs "Ребёнок рожденный сиять" in the tag).
 */
export function findMatchingTrack<T extends { title: string }>(tracklist: T[], normalizedTitle: string): T | undefined {
	const searched = toMatchKey(normalizedTitle);
	if (!searched) return undefined;
	return tracklist.find((track) => {
		const trackTitle = toMatchKey(track.title);
		return trackTitle !== '' && (trackTitle.includes(searched) || searched.includes(trackTitle));
	});
}

function toMatchKey(title: string): string {
	return foldYo(title.toLowerCase())
		.replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

export async function getDataFromDiscogs(
	deps: DiscogsSearchDeps,
	tagArtist: string | undefined,
	tagTitle: string | undefined,
	fileName: string,
): Promise<GetDataFromDiscogsResult | null> {
	const { client, log, requestDelayMs, genreDelimiter } = deps;
	const allKindsOfNames = getAllKindsOfNames(tagArtist, tagTitle, fileName);
	const {
		fixedTagArtist,
		fixedTagTitle,
		filenameArtist,
		filenameTitle,
		normalizedArtist,
		normalizedTitle,
		normalizedTitleCut1,
		normalizedTitleCut2,
		normalizedFilenameArtist,
		normalizedFilenameTitle,
		normalizedFilenameTitleCut,
	} = allKindsOfNames;

	try {
		// Be nice to Discogs API
		// throw new Error('111');
		console.log(`----------> Ждём ${requestDelayMs}мс перед следующим запросом...`);
		await new Promise((resolve) => setTimeout(resolve, requestDelayMs));

		let stage = '0.0';
		if (!tagArtist || !tagTitle) {
			logStage(
				`Теги артиста и/или тайтла не заданы. Берём "теги"из имени файла («${filenameArtist}»/«${filenameTitle}»)`,
			);
		}

		const paramsConst = {
			type: 'release',
			per_page: 3,
			sort: 'year',
			sort_order: 'asc',
		};

		let searchResponse;
		stage = '1.0';
		// Пробуем искать целиком
		{
			const newParams = {
				artist: normalizedArtist,
				track: normalizedTitle,
			};
			logStage(`Ищем из тегов артист + тайтл`, formatParams(newParams));
			searchResponse = await client.get('/database/search', {
				params: {
					...newParams,
					...paramsConst,
				},
			});
		}

		// Затем, если пусто, обрезаем скобки
		if (!searchResponse.data?.results?.length) {
			stage = '1.1';
			if (normalizedTitleCut1 !== normalizedTitle) {
				const newParams = {
					artist: normalizedArtist,
					track: normalizedTitleCut1,
				};
				logStage(`ищем из тегов артист + тайтлОбрез1`, formatParams(newParams));
				searchResponse = await client.get('/database/search', {
					params: {
						...newParams,
						...paramsConst,
					},
				});
			} else {
				logStage(`✗ НЕ ищем из тегов артист + тайтлОбрез1, т.к. тайтлОбрез совпадает c тайтл`);
			}
		}

		// Затем, если пусто, обрезаем последнюю часть названия
		if (!searchResponse.data?.results?.length) {
			stage = '1.2';

			if (normalizedTitleCut2 !== normalizedTitleCut1) {
				const newParams = {
					artist: normalizedArtist,
					track: normalizedTitleCut2,
				};
				logStage(`ищем из тегов артист + тайтлОбрез2`, formatParams(newParams));
				searchResponse = await client.get('/database/search', {
					params: {
						...newParams,
						...paramsConst,
					},
				});
			} else {
				logStage(`✗ НЕ ищем из тегов артист + тайтлОбрез2, т.к. тайтлОбрез2 совпадает с тайтлОбрез1`);
			}
		}

		const infoInFilenameIsOtherThanInTags =
			normalizedFilenameArtist !== normalizedArtist || normalizedFilenameTitle !== normalizedTitle;

		// да, такое странное условие
		if (!searchResponse.data?.results?.length) {
			if (infoInFilenameIsOtherThanInTags) {
				if (!searchResponse.data?.results?.length) {
					stage = '2.1';
					const newParams = {
						artist: normalizedFilenameArtist,
						track: normalizedFilenameTitle,
					};
					logStage(`ищем из имени файла артист + тайтл`, formatParams(newParams));
					searchResponse = await client.get('/database/search', {
						params: {
							...newParams,
							...paramsConst,
						},
					});
				}
				if (!searchResponse.data?.results?.length) {
					stage = '2.2';
					if (normalizedFilenameTitle !== normalizedFilenameTitleCut) {
						const newParams = {
							artist: normalizedFilenameArtist,
							track: normalizedFilenameTitleCut,
						};
						logStage(`ищем из имени файла артист + тайтлОбрез`, formatParams(newParams));
						searchResponse = await client.get('/database/search', {
							params: {
								...newParams,
								...paramsConst,
							},
						});
					} else {
						logStage(`✗ НЕ ищем из имени файла артист + тайтлОбрез, т.к. тайтлОбрез совпадает`);
					}
				}
			} else {
				stage = '2.*';
				logStage(`✗ НЕ ищем из имени файла, т.к. значения в тегах и в имени файла совпадают`);
			}
		}

		if (!searchResponse.data?.results?.length) {
			stage = '3.0';
			const newParams = {
				q: `${normalizedArtist} - ${normalizedTitle}`,
			};
			logStage(`НЕСТРОГО ищем из тегов`, formatParams(newParams));
			searchResponse = await client.get('/database/search', {
				params: {
					...newParams,
					type: 'release',
					per_page: 3,
					// ...paramsConst, - здесь это вредно, т.к. можно найти левый трек
				},
			});
		}

		// да, такое странное условие
		if (!searchResponse.data?.results?.length) {
			if (infoInFilenameIsOtherThanInTags) {
				if (!searchResponse.data?.results?.length) {
					stage = '4.1';
					const newParams = {
						q: `${normalizedFilenameArtist} - ${normalizedFilenameTitle}`,
					};
					logStage(`НЕСТРОГО ищем из имени файла артист + тайтл`, formatParams(newParams));
					searchResponse = await client.get('/database/search', {
						params: {
							...newParams,
							...paramsConst,
						},
					});
				}
				if (!searchResponse.data?.results?.length) {
					stage = '4.2';
					if (normalizedFilenameTitle !== normalizedFilenameTitleCut) {
						const newParams = {
							q: `${normalizedFilenameArtist} - ${normalizedFilenameTitleCut}`,
						};
						logStage(`НЕСТРОГО ищем из имени файла артист + тайтлОбрез`, formatParams(newParams));
						searchResponse = await client.get('/database/search', {
							params: {
								...newParams,
								...paramsConst,
							},
						});
					} else {
						logStage(
							`✗ НЕ ищем НЕСТРОГО из имени файла артист + тайтлОбрез, т.к. тайтлОбрез совпадает`,
						);
					}
				}
			} else {
				stage = '4.*';
				logStage(`✗ НЕ ищем НЕСТРОГО из имени файла, т.к. значения в тегах и в имени файла совпадают`);
			}
		}

		// TODO искать вообще по qValue отдельно по имени артиста и по треку, например Zolotoy Everyday - Золотой Эвридей. Если результатов немного, брать их. Учитывать длину имени трека и артиста

		// Discogs matches "е" and "ё" exactly, and a tag cannot tell where the release has "ё"
		// ("Ребёнок рожденный" vs "Ребёнок Рождённый"). So search by the words without "е" only;
		// such a partial query is loose, so a release counts only if its tracklist has the track.
		let requireTrackMatch = false;
		if (!searchResponse.data?.results?.length) {
			stage = '5.0';
			const titleWithoutYeWords = dropYeWords(normalizedTitle);
			if (titleWithoutYeWords && titleWithoutYeWords !== normalizedTitle) {
				const newParams = {
					artist: normalizedArtist,
					track: titleWithoutYeWords,
				};
				logStage(`ищем из тегов артист + тайтл без слов с е/ё`, formatParams(newParams));
				searchResponse = await client.get('/database/search', {
					params: {
						...newParams,
						...paramsConst,
					},
				});
				requireTrackMatch = true;
			} else {
				logStage(`✗ НЕ ищем без слов с е/ё, т.к. таких слов нет или остаются только они`);
			}
		}

		if (!searchResponse.data?.results?.length) {
			log(`${trPad}✗ Релиз не найден!`);
			return null;
		}

		// Search through results to find matching track
		for (const releaseData of searchResponse.data.results) {
			try {
				const releaseLink = `https://www.discogs.com/release/${releaseData.id}`;
				log(`${trPad}${trPad}✓ Релиз найден: «${releaseData.title}» ${releaseLink}`);
				const releaseResponse = await client.get(`/releases/${releaseData.id}`);
				const release = releaseResponse.data;

				// Check tracklist for matching title
				if (release.tracklist) {
					const matchingTrack = findMatchingTrack(release.tracklist, normalizedTitle);

					if (matchingTrack) {
						log(`${trPad}${trPad}✓ Трек найден: «${matchingTrack.title}»`);
					} else if (requireTrackMatch) {
						log(`${trPad}${trPad}✗ Трек НЕ найден в релизе ${releaseData.id}, неточный поиск - релиз не берём`);
						continue;
					} else {
						log(
							`${trPad}${trPad}Трек НЕ найден в релизе ${releaseData.id}, берём теги релиза не глядя. Искали название трека «${normalizedTitle}»`,
						);
					}
					let genresStr =
						// Заменяю длинное слово Electronic на короткое, потому что оно почти везде.
						release?.genres
							?.map?.((ge: string) => (ge.toLowerCase() === 'electronic' ? 'El.' : ge))
							?.join(', ') || '';
					const stylesStr = release?.styles?.join(', ') || '';
					const genreStyle = [genresStr, stylesStr].filter(Boolean).join(` ${genreDelimiter} `);
					return { genreStyle, discogsReleaseData: release, taggerStage: stage };
				}
			} catch (e) {
				log(`${trPad}Error checking release ${releaseData.id}: ${(e as Error).message}`);
			}
		}

		log(`${trPad}Трек не найден ни в одном релизе`);
		return null;

		function logStage(...args: any[]) {
			if (args.length === 2) {
				log(`${trPad}[${stage}]`, args[0].padEnd(60), args[1]);
			} else {
				log(`${trPad}[${stage}]`, ...args);
			}
		}
	} catch (error) {
		const errorFileArg = `${fileName} (tagArtist: ${tagArtist}, tagTitle: ${tagTitle})`;
		if (axios.isAxiosError(error)) {
			log(
				`${trPad}Discogs API responded error for ${errorFileArg}: ${error.response?.status} - ${error.response?.data.message} (requestDelayMs: ${requestDelayMs}ms)`,
			);
		} else {
			log(
				`${trPad}getDataFromDiscogs error for ${errorFileArg}: ${(error as Error).message}.\n${
					(error as Error).stack
				}`,
			);
		}
		return null;
	}
}

function formatParams(params: Record<string, unknown>): string {
	return Object.entries(params)
		.map(([key, value]) => `${key}: «${value}»`)
		.join(', ');
}
