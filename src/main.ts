import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';
import { discogsUserToken, appVersion, trPad } from './common.js';
import { log, notFoundLogger, logStart, logEnd } from './logging.js';
import { processAudioFile as processAudioFileWithDeps, type ProcessAudioFileDeps } from './process-audio-file.js';

export async function mainFunc(musDir: string, cliOptions: GtaggerCliOptions): Promise<void> {
	await logStart();

	const includeSubdirectories = cliOptions.subdir;
	const forceWriteTags: boolean = cliOptions.force;
	const discogsRequestDelay: number = Number(cliOptions.request_delay);
	const fileExtensions = ['.mp3', '.flac'];
	const genreDelimiter = '➤';
	// Конфигурим запросы в Discogs
	const discogsRequest = axios.create({
		baseURL: 'https://api.discogs.com',
		headers: {
			'User-Agent': `GTagger/${appVersion}`,
			Authorization: `Discogs token=${discogsUserToken}`,
		},
		timeout: 10000,
	});
	const processAudioFileDeps: ProcessAudioFileDeps = {
		client: discogsRequest,
		log,
		requestDelayMs: discogsRequestDelay,
		genreDelimiter,
		appVersion,
		forceWriteTags,
		afterSearchDelayMs: 1000,
	};
	const processAudioFile = (filePath: string) => processAudioFileWithDeps(processAudioFileDeps, filePath);
	// ---------------------------------------------------------------------
	// Погнали!
	// Всё ниже - функции
	// ---------------------------------------------------------------------
	await mainFuncInternal();

	async function mainFuncInternal(): Promise<void> {
		try {
			if (!fs.existsSync(musDir)) {
				throw new Error(`Папка «${musDir}» не существует.`);
			}

			log(`Стартуем обработку папки ${musDir}`);
			const audioFiles = await findAudioFiles(musDir);
			const audioFilesExtStr = fileExtensions.join(', ');
			if (audioFiles.length === 0) {
				throw new Error(`Не найдено файлов с заданными расширениями (${audioFilesExtStr})`);
			}
			log(
				`${trPad}Начинаем обработку ${audioFiles.length} файлов (искали по расширениям ${audioFilesExtStr})...`,
			);
			const stats: GtaggerStats = {
				qtyWrittenTags: 0,
				qtyUnchangedTags: 0,
				qtySkipped: 0,
				skippedList: [],
				failed: 0,
			};

			for (const file of audioFiles) {
				const result = await processAudioFile(file);

				if (result.isWroteTags) {
					stats.qtyWrittenTags++;
				} else if (result.isTagsUnchanged) {
					stats.qtyUnchangedTags++;
				} else if (result.isSkipped) {
					stats.qtySkipped++;
					if (result.skippedItem) {
						stats.skippedList.push(result.skippedItem);
						// notfound.json feeds copy-notfound, so already processed files do not belong there
						if (result.skippedItem.skippedReason === 'NO_DISCOGS_RESULT') {
							notFoundLogger.writeItem(result.skippedItem);
						}
					}
				} else {
					stats.failed++;
				}
			}

			log('\nУспех:');
			const qtyAlreadyProcessed = stats.skippedList.filter(
				(item) => item.skippedReason === 'ALREADY_PROCESSED',
			).length;
			log(`${trPad}Теги прописаны в ${stats.qtyWrittenTags} файлов`);
			log(`${trPad}Теги совпали, файл не перезаписан: ${stats.qtyUnchangedTags} файлов`);
			log(`${trPad}Пропущено как уже обработанные этой версией: ${qtyAlreadyProcessed} файлов`);
			log(`${trPad}Обработано с ошибкой: ${stats.failed}`);
			const skippedFilesSep = `\n${trPad}${trPad}`;
			const skippedFilesStr = stats.skippedList.length
				? `${skippedFilesSep}${stats.skippedList
						.map((item) => (item ? `[${item.skippedReason}] ${item.filePath}` : ''))
						.join(skippedFilesSep)}`
				: '';
			// const skippedFilesObjStr = JSON.stringify(stats.skippedList, null, '\t');
			log(
				`${trPad}Не найдено в Discogs: ${stats.qtySkipped - qtyAlreadyProcessed} шт. Все пропущенные:${skippedFilesStr}`,
			);
		} catch (error) {
			log(`Фатальная ошибка: ${(error as Error).message}`);
			process.exit(1);
		} finally {
			await logEnd();
			await notFoundLogger.close();
		}
	}

	async function findAudioFiles(directory: string): Promise<string[]> {
		const files: string[] = [];

		async function walkDir(currentPath: string): Promise<void> {
			const entries = await fs.promises.readdir(currentPath, { withFileTypes: true });

			for (const entry of entries) {
				const fullPath = path.join(currentPath, entry.name);
				if (entry.isDirectory() && includeSubdirectories) {
					await walkDir(fullPath);
				} else if (entry.isFile() && fileExtensions.includes(path.extname(entry.name).toLowerCase())) {
					files.push(fullPath);
				}
			}
		}

		await walkDir(directory);
		return files;
	}
}
