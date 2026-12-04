// @ts-check
import {
	defaultDownloadFolderKey,
	normalizeDownloadFolder,
	readDefaultDownloadFolder,
} from '../components/downloadLocation.js';
import { useTheme } from '../components/useTheme.js';
import html, { render, useEffect, useSignal } from '../html.js';
import { About } from './About.js';

function Options() {
	useTheme();
	return html`<${DownloadSettings} /><${About} />`;
}

function DownloadSettings() {
	const folder = useSignal('');
	const busy = useSignal(true);
	const status = useSignal('');
	const browserSettingsHint = useSignal('');

	useEffect(() => {
		readDefaultDownloadFolder()
			.then((value) => (folder.value = value))
			.catch(() => (status.value = 'Could not load the saved folder.'))
			.finally(() => (busy.value = false));
	}, []);

	async function saveFolder(/** @type {SubmitEvent} */ event) {
		event.preventDefault();
		if (busy.value) return;
		const value = normalizeDownloadFolder(folder.value);
		if (value === undefined) {
			status.value = 'Enter a subfolder path such as images/Pinterest.';
			return;
		}

		busy.value = true;
		try {
			await chrome.storage.local.set({ [defaultDownloadFolderKey]: value });
			folder.value = value;
			status.value = 'Saved.';
		} catch {
			status.value = 'Could not save the folder. Try again.';
		} finally {
			busy.value = false;
		}
	}

	async function openBrowserDownloadSettings() {
		const userAgent = navigator.userAgent;
		const url = userAgent.includes('Firefox/')
			? 'about:preferences#general'
			: userAgent.includes('Edg/')
				? 'edge://settings/downloads'
				: 'chrome://settings/downloads';
		try {
			await chrome.tabs.create({ url });
		} catch {
			browserSettingsHint.value = 'Open your browser settings and search for “Downloads” to change its location.';
		}
	}

	return html`
		<section id="download-settings" class="mb-8 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
			<h2 class="mb-3 text-lg font-bold">Download settings</h2>
			<form onSubmit=${saveFolder}>
				<label class="text-sm font-medium" for="default_download_folder">Default download subfolder</label>
				<div class="mt-1 flex flex-wrap items-center gap-2">
					<input
						id="default_download_folder"
						class="w-full sm:w-64"
						type="text"
						placeholder="images/Pinterest"
						value=${folder.value}
						disabled=${busy.value}
						aria-describedby="download_folder_help download_folder_status"
						onInput=${(/** @type {Event} */ event) => {
							folder.value = /** @type {HTMLInputElement} */ (event.currentTarget).value;
							status.value = '';
						}}
					/>
					<button type="submit" class="bg-sky-600 px-3 text-white hover:bg-sky-700" disabled=${busy.value}>Save</button>
					<span id="download_folder_status" role="status" class="text-sm">${status.value}</span>
				</div>
				<div id="download_folder_help" class="mt-2 text-sm text-slate-600 dark:text-slate-300">
					Relative to the browser’s download location. Leave blank to use that location directly.
				</div>
			</form>
			<button type="button" class="mt-3 px-3 text-sm" onClick=${openBrowserDownloadSettings}>
				Choose browser download location
			</button>
			<div role="status" class="text-sm">${browserSettingsHint.value}</div>
		</section>
	`;
}

render(html`<${Options} />`, /** @type {HTMLElement} */ (document.querySelector('main')));
