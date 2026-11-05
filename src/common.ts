import fs, { type WriteStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Both src/ (tsx) and dist/ (tsc) are one level below the repo root,
// so resolve root-level files from the module, not from cwd.
export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------
// Переменные окружения
// ---------------------------------------------------------------------
import dotenv from 'dotenv';
dotenv.config({ path: path.join(projectRoot, '.env') });
export const discogsUserToken = process.env.DISCOGS_USER_TOKEN;
if (!discogsUserToken) {
	throw new Error('DISCOGS_USER_TOKEN is not defined. See README.md for instructions.');
}

// ---------------------------------------------------------------------
// Данные из package.json
// ---------------------------------------------------------------------
// npm 7+ exports only npm_package_name/version/json to scripts, so read package.json directly.
const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as {
	name: string;
	version: string;
	description: string;
};
export const { name: appName, version: appVersion, description: appDescription } = packageJson;

export { trPad } from './constants.js';

export async function createWriteStreamWithDirs(filePath: string, options = {}): Promise<WriteStream> {
	const dir = path.dirname(filePath);

	// Check if directory exists in an async way
	await new Promise<void>((resolve, reject) => {
		fs.stat(dir, (err, stats) => {
			if (err) {
				if (err.code === 'ENOENT') {
					// Directory doesn't exist, create it
					fs.mkdir(dir, { recursive: true }, (mkdirErr) => {
						if (mkdirErr) reject(mkdirErr);
						else resolve();
					});
				} else {
					reject(err);
				}
			} else if (!stats.isDirectory()) {
				reject(new Error(`Path exists but is not a directory: ${dir}`));
			} else {
				resolve();
			}
		});
	});

	// Now create and return the write stream
	return fs.createWriteStream(filePath, options);
}
