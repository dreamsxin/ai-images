// @ts-check
import html, { For, useEffect } from '../html.js';

import {
	allImages,
	imageErrored,
	imageLoaded,
	imagesCache,
	initialize,
	initialized,
	loadImagesFromActiveTab,
	pinterestDownloadChanged,
	reloadImagesWhenPageLoads,
	updatePinterestImages,
} from './data.js';
import { ErrorBoundary } from './ErrorBoundary.js';
import { Footer } from './Footer.js';
import { Header } from './Header.js';
import { Images } from './Images.js';
import { useTheme } from './useTheme.js';

export function App() {
	return html`<${ErrorBoundary}><${AppWithoutErrorBoundary} /><//>`;
}

function AppWithoutErrorBoundary() {
	useTheme();

	useEffect(() => {
		const tabActivated = (/** @type {chrome.tabs.OnActivatedInfo} */ { tabId }) =>
			reloadImagesWhenPageLoads(tabId, {}, null);
		chrome.tabs.onUpdated.addListener(reloadImagesWhenPageLoads);
		chrome.tabs.onActivated.addListener(tabActivated);
		chrome.downloads?.onChanged?.addListener(pinterestDownloadChanged);
		const refresh = setInterval(updatePinterestImages, 1250);

		initialize().then(() => loadImagesFromActiveTab({ waitForIdleDOM: false }));
		return () => {
			clearInterval(refresh);
			chrome.tabs.onUpdated.removeListener(reloadImagesWhenPageLoads);
			chrome.tabs.onActivated.removeListener(tabActivated);
			chrome.downloads?.onChanged?.removeListener(pinterestDownloadChanged);
		};
	}, []);

	if (!initialized.value) {
		return html`<div class="p-4">Initializing...</div>`;
	}

	return html`
		<${Header} class="sticky top-0 z-1 bg-white shadow-md dark:bg-slate-900" />

		<div id="images_cache" ref=${(/** @type {HTMLDivElement} */ element) => (imagesCache.value = element)} hidden>
			<${For} each=${allImages}>
				${(/** @type {string} */ url) => html`
					<img key=${url} src=${url} onLoad=${() => imageLoaded(url)} onError=${() => imageErrored(url)} />
				`}
			<//>
		</div>

		<${Images} id="images_container" />

		<${Footer}
			class="sticky bottom-0 mt-auto bg-white p-2 dark:bg-slate-900"
			style=${{
				boxShadow:
					'0 -4px 6px -1px var(--tw-shadow-color, rgb(0 0 0 / 0.1)), 0 2px 4px -2px var(--tw-shadow-color, rgb(0 0 0 / 0.1))',
			}}
		/>
	`;
}
