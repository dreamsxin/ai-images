// @ts-check
export const defaultDownloadFolderKey = 'default_download_folder';

/** @returns {string | undefined} */
export function normalizeDownloadFolder(/** @type {string} */ value) {
	const path = value.trim().replace(/\\/g, '/');
	if (path.startsWith('/') || /[<>:"|?*\x00-\x1f]/.test(path)) return;

	const folder = path.replace(/\/{2,}/g, '/').replace(/\/$/, '');
	if (folder.split('/').some((part) => /[. ]$/.test(part))) return;
	return folder;
}

export async function readDefaultDownloadFolder() {
	const { [defaultDownloadFolderKey]: value } = await chrome.storage.local.get(defaultDownloadFolderKey);
	return typeof value === 'string' ? (normalizeDownloadFolder(value) ?? '') : '';
}
