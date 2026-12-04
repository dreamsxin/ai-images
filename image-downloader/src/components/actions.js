// @ts-check
import { folderName, newFileName } from './data.js';
import { readDefaultDownloadFolder } from './downloadLocation.js';

export async function downloadImages(/** @type {string[]} */ imagesToDownload) {
	const fileName = newFileName.value;
	const folder = folderName.value.trim() || (await readDefaultDownloadFolder().catch(() => ''));
	return new Promise((resolve) => {
		chrome.runtime.sendMessage(
			{
				type: 'downloadImages',
				imagesToDownload,
				options: {
					folder_name: folder,
					new_file_name: fileName,
				},
			},
			resolve
		);
	});
}

export const openImage = async (/** @type {string} */ url) => {
	// Browsers refuse to open `data:` URLs in a tab, but open a blob from the extension's own origin
	const tabUrl = url.startsWith('data:') ? URL.createObjectURL(await (await fetch(url)).blob()) : url;
	await chrome.tabs.create({ url: tabUrl, active: false });
};
