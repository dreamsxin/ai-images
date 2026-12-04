// @ts-check
import { action, batch, computed, effect, signal } from '../html.js';
import { findImageBySrc, isIncludedIn, isNotIncludedIn, isNotStrictEqual, unique } from '../utils.js';
import { deduplicateImages } from './deduplicateImages.js';
import { findImages } from './findImages.js';
import { readBlobUrls } from './readBlobUrls.js';

// Options
/** @typedef {typeof defaults} Options */
export const defaults = {
	// UI
	open_mode: 'sidebar',
	theme: 'light',
	// Filters
	filter_url: '',
	filter_url_mode: 'normal',
	// Advanced filters
	show_advanced_filters: true,
	filter_min_width_enabled: false,
	filter_min_width: 0,
	filter_max_width_enabled: false,
	filter_max_width: 3000,
	filter_min_height_enabled: false,
	filter_min_height: 0,
	filter_max_height_enabled: false,
	filter_max_height: 3000,
	only_unique_images: true,
	only_images_from_links: false,
	hide_errored_images: false,
	// Download
	folder_name: '',
	new_file_name: '',
	show_download_confirmation: true,
	// Images
	selected_images: /** @type {string[]} */ ([]),
	columns: 2,
};

/** @template {keyof Options} K */
function storedSignal(/** @type {K} */ key) {
	const ss = signal(defaults[key]);

	effect(() => {
		if (initialized.value) {
			chrome.storage.local.set({ [key]: ss.value });
		}
	});

	return ss;
}

export const initialized = signal(false);

// UI
export const openMode = storedSignal('open_mode');

export const theme = storedSignal('theme');

// Filters
export const filterUrl = storedSignal('filter_url');

export const filterUrlMode = storedSignal('filter_url_mode');

// Advanced filters
export const showAdvancedFilters = storedSignal('show_advanced_filters');

export const filterMinWidthEnabled = storedSignal('filter_min_width_enabled');
export const filterMinWidth = storedSignal('filter_min_width');

export const filterMaxWidthEnabled = storedSignal('filter_max_width_enabled');
export const filterMaxWidth = storedSignal('filter_max_width');

export const filterMinHeightEnabled = storedSignal('filter_min_height_enabled');
export const filterMinHeight = storedSignal('filter_min_height');

export const filterMaxHeightEnabled = storedSignal('filter_max_height_enabled');
export const filterMaxHeight = storedSignal('filter_max_height');

export const onlyUniqueImages = storedSignal('only_unique_images');

export const onlyImagesFromLinks = storedSignal('only_images_from_links');

export const hideErroredImages = storedSignal('hide_errored_images');

// Download
export const folderName = storedSignal('folder_name');

export const newFileName = storedSignal('new_file_name');

export const showDownloadConfirmation = storedSignal('show_download_confirmation');

// Images
/** @type {import('@preact/signals').Signal<string[]>} */
export const selectedImages = storedSignal('selected_images');

export const columns = storedSignal('columns');

export const initialize = action(async () => {
	await migrateFromLocalStorage();
	const stored = await chrome.storage.local.get(null);

	const options = {
		open_mode: openMode,
		theme: theme,
		filter_url: filterUrl,
		filter_url_mode: filterUrlMode,
		show_advanced_filters: showAdvancedFilters,
		filter_min_width_enabled: filterMinWidthEnabled,
		filter_max_width_enabled: filterMaxWidthEnabled,
		filter_min_height_enabled: filterMinHeightEnabled,
		filter_max_height_enabled: filterMaxHeightEnabled,
		filter_min_width: filterMinWidth,
		filter_max_width: filterMaxWidth,
		filter_min_height: filterMinHeight,
		filter_max_height: filterMaxHeight,
		only_unique_images: onlyUniqueImages,
		only_images_from_links: onlyImagesFromLinks,
		hide_errored_images: hideErroredImages,
		folder_name: folderName,
		new_file_name: newFileName,
		show_download_confirmation: showDownloadConfirmation,
		selected_images: selectedImages,
		columns: columns,
	};
	for (const key in options) {
		const defaultValue = defaults[/** @type {keyof Options} */ (key)];
		if (Array.isArray(defaultValue) ? Array.isArray(stored[key]) : typeof stored[key] === typeof defaultValue) {
			options[/** @type {keyof Options} */ (key)].value = /** @type {Options[keyof Options]} */ (stored[key]);
		}
	}

	initialized.value = true;
});

async function migrateFromLocalStorage() {
	if (localStorage.length === 0) return;

	const existing = await chrome.storage.local.get(null);

	/** @type {Record<string, unknown>} */
	const toMigrate = {};
	for (let index = localStorage.length - 1; index >= 0; index--) {
		const key = localStorage.key(index);
		if (key && key in defaults && !(key in existing)) {
			toMigrate[key] = parseLocalStorageValue(localStorage.getItem(key), defaults[/** @type {keyof Options} */ (key)]);
		}
	}

	if (Object.keys(toMigrate).length > 0) {
		await chrome.storage.local.set(toMigrate);
	}

	localStorage.clear();
}

/** @returns {Options[keyof Options]} */
function parseLocalStorageValue(
	/** @type {string | null} */ value,
	/** @type {Options[keyof Options]} */ defaultValue
) {
	if (value == null) return defaultValue;

	switch (typeof defaultValue) {
		case 'number': {
			const number = parseFloat(value);
			return isNaN(number) ? defaultValue : number;
		}
		case 'boolean':
			return value === 'true';
		case 'object':
			try {
				return JSON.parse(value);
			} catch {
				return defaultValue;
			}
		default:
			return value;
	}
}

// State
export const allImages = signal(/** @type {string[]} */ ([]));
export const linkedImages = signal(/** @type {string[]} */ ([]));

export const imagesCache = { value: /** @type {HTMLDivElement | null} */ (null) }; // Not displayed; used for loading images and their stats like size or resolution

const imageDimensionsChanged = signal(0);
/** @type {ReturnType<typeof setTimeout> | undefined} */ let dimensionUpdate;

export const imageLoaded = action((/** @type {string | undefined} */ url) => {
	if (!url) return;
	if (pinterestPage && !dimensionUpdate) {
		dimensionUpdate = setTimeout(() => {
			dimensionUpdate = undefined;
			imageDimensionsChanged.value += 1;
		}, 50);
	}

	batch(() => {
		if (erroredImages.peek().includes(url)) {
			erroredImages.value = erroredImages.value.filter(isNotStrictEqual(url));
		}
	});
});

export const erroredImages = signal(/** @type {string[]} */ ([]));
export const imageErrored = action((/** @type {string | undefined} */ url) => {
	if (!url) return;

	if (pinterestPage) {
		const image = pinterestPage.images.get(pinterestImageId(url));
		if (image && currentPinterestUrl(image) === url) {
			image.failed.add(url);
			if (currentPinterestUrl(image) !== url) {
				publishPinterestImages(pinterestPage);
				return;
			}
		} else if (image) {
			return;
		}
	}

	batch(() => {
		if (!erroredImages.peek().includes(url)) {
			// Use `allImages` to preserve order
			erroredImages.value = allImages.value.filter(isIncludedIn([...erroredImages.value, url]));
		}
	});
});

// Tabs
export const tab = signal('matching');

export const matchingImages = computed(() => {
	let filtered = onlyImagesFromLinks.value ? linkedImages.value : allImages.value;

	let filterValue = filterUrl.value;
	if (filterValue) {
		switch (filterUrlMode.value) {
			case 'normal':
				const terms = filterValue.split(/\s+/);
				filtered = filtered.filter((url) => {
					for (let index = 0; index < terms.length; index++) {
						let term = terms[index];
						if (term.length !== 0) {
							const expected = term[0] !== '-';
							if (!expected) {
								term = term.substr(1);
								if (term.length === 0) {
									continue;
								}
							}
							const found = url.indexOf(term) !== -1;
							if (found !== expected) {
								return false;
							}
						}
					}
					return true;
				});
				break;
			case 'wildcard':
				filterValue = filterValue
					.replace(/([.^$[\]\\(){}|+-])/g, '\\$1')
					.replace(/\*/g, '.*')
					.replace(/\?/g, '.');
			/* fall through */
			case 'regex':
				filtered = filtered.filter((url) => {
					try {
						return url.match(filterValue);
					} catch (error) {
						return false;
					}
				});
				break;
		}
	}

	if (
		filterMinWidthEnabled.value ||
		filterMaxWidthEnabled.value ||
		filterMinHeightEnabled.value ||
		filterMaxHeightEnabled.value
	) {
		// Measure again after the hidden image elements finish loading.
		void imageDimensionsChanged.value;
	}
	filtered = filtered.filter((url) => {
		if (!imagesCache.value) return false;

		const image = findImageBySrc(imagesCache.value, url);

		return (
			// image && <-- we don't want this, it results in overly filtered images on initial load
			(!filterMinWidthEnabled.value || filterMinWidth.value <= (image?.naturalWidth || 0)) &&
			(!filterMaxWidthEnabled.value || (image?.naturalWidth || 0) <= filterMaxWidth.value) &&
			(!filterMinHeightEnabled.value || filterMinHeight.value <= (image?.naturalHeight || 0)) &&
			(!filterMaxHeightEnabled.value || (image?.naturalHeight || 0) <= filterMaxHeight.value) &&
			(!hideErroredImages.value || !erroredImages.value.includes(url))
		);
	});

	if (onlyUniqueImages.value && imagesCache.value) {
		filtered = deduplicateImages(filtered, imagesCache.value);
	}

	return filtered;
});

export const filteredOutImages = computed(() => allImages.value.filter(isNotIncludedIn(matchingImages.value)));

export const displayedImages = computed(() => {
	return (
		{
			matching: matchingImages.value,
			filtered_out: filteredOutImages.value,
		}[tab.value] ?? []
	);
});

// Selection
export const selectedMatchingImages = computed(() => selectedImages.value.filter(isIncludedIn(matchingImages.value)));
export const selectedFilteredOutImages = computed(() =>
	selectedImages.value.filter(isIncludedIn(filteredOutImages.value))
);

// Loading
export const hostname = signal('');
export const limitedAccessHostnames = /\.google\.com/;

export const scriptError = signal('');

const browserPageUrl = /^(about|chrome|chrome-extension|edge|moz-extension|view-source):/;
const pinterestHost = /^(?:[\w-]+\.)*pinterest\.(?:com(?:\.[a-z]{2})?|co\.[a-z]{2}|[a-z]{2})$/i;
const pinterestAsset =
	/^https?:\/\/i\.pinimg\.com\/(?:originals|\d+x[^/]*)\/((?:[a-f0-9]{2}\/){3}[a-f0-9]{32})\.[a-z0-9]+(?:[?#]|$)/i;

/** @typedef {{ urls: string[]; failed: Set<string>; linked: boolean }} PinterestImage */
/** @typedef {{ tabId: number; url: string; images: Map<string, PinterestImage>; downloaded: Set<string>; ready: boolean; scanning: boolean }} PinterestPage */

/** @type {PinterestPage | undefined} */ let pinterestPage;
let tabScanRequest = 0;

function pinterestImageId(/** @type {string} */ url) {
	return pinterestAsset.exec(url)?.[1].toLowerCase() ?? '';
}

function pinterestVariantWidth(/** @type {string} */ url) {
	return Number(/\/(\d+)x/.exec(url)?.[1] ?? 0);
}

function currentPinterestUrl(/** @type {PinterestImage} */ image) {
	return image.urls.find((url) => !image.failed.has(url)) ?? image.urls[0];
}

function publishPinterestImages(/** @type {PinterestPage} */ page) {
	if (!page.ready || page !== pinterestPage) return;

	const images = [];
	const links = [];
	const selection = new Set(selectedImages.peek().map(pinterestImageId));
	const selected = [];
	for (const [id, image] of page.images) {
		if (page.downloaded.has(id)) continue;
		const url = currentPinterestUrl(image);
		images.push(url);
		if (image.linked) links.push(url);
		if (selection.has(id)) selected.push(url);
	}

	batch(() => {
		updateImagesIfChanged(allImages, images);
		updateImagesIfChanged(linkedImages, links);
		updateImagesIfChanged(selectedImages, selected);
		updateImagesIfChanged(erroredImages, erroredImages.peek().filter(isIncludedIn(images)));
	});
}

function updateImagesIfChanged(
	/** @type {import('@preact/signals').Signal<string[]>} */ value,
	/** @type {string[]} */ images
) {
	const previous = value.peek();
	if (previous.length !== images.length || images.some((url, index) => url !== previous[index])) value.value = images;
}

async function readPinterestDownloads(
	/** @type {PinterestPage} */ page,
	/** @type {number | undefined} */ id = undefined
) {
	if (!chrome.downloads?.search) return;
	const downloads = await chrome.downloads
		.search(
			id === undefined
				? { state: 'complete', urlRegex: '^https?://i\\.pinimg\\.com/', limit: 0 }
				: { state: 'complete', id }
		)
		.catch(() => []);
	for (const download of downloads) {
		for (const url of [download.url, download.finalUrl]) {
			const imageId = pinterestImageId(url);
			if (imageId) page.downloaded.add(imageId);
		}
	}
}

export function pinterestDownloadChanged(/** @type {chrome.downloads.DownloadDelta} */ delta) {
	const page = pinterestPage;
	if (page && delta.state?.current === 'complete') {
		void readPinterestDownloads(page, delta.id).then(() => publishPinterestImages(page));
	}
}

export async function updatePinterestImages() {
	const page = pinterestPage;
	if (!page || page.scanning) return;
	page.scanning = true;
	try {
		const [[injection]] = await Promise.all([
			chrome.scripting.executeScript({ target: { tabId: page.tabId }, func: findImages, args: [{}] }),
			page.ready ? undefined : readPinterestDownloads(page),
		]);
		if (page !== pinterestPage) return;
		const result = injection?.result;
		if (!result?.pinterestFallbacks) return;
		const linked = new Set(result.linkedImages);
		for (const original of result.allImages) {
			const id = pinterestImageId(original);
			const existing = page.images.get(id);
			const fallbacks = result.pinterestFallbacks[original] ?? [];
			if (existing) {
				// Keep images and variants from cards that Pinterest removes from the DOM while scrolling.
				const [bestOriginal, ...previousFallbacks] = existing.urls;
				const mergedFallbacks = unique([...previousFallbacks, ...fallbacks]);
				mergedFallbacks.sort((a, b) => pinterestVariantWidth(b) - pinterestVariantWidth(a));
				existing.urls = [bestOriginal, ...mergedFallbacks];
				existing.linked ||= linked.has(original);
			} else {
				page.images.set(id, { urls: [original, ...fallbacks], failed: new Set(), linked: linked.has(original) });
			}
		}
		page.ready = true;
		scriptError.value = '';
		publishPinterestImages(page);
	} catch (error) {
		if (page === pinterestPage && !page.ready && error instanceof Error) scriptError.value = error.message;
	} finally {
		page.scanning = false;
	}
}

export const loadImagesFromActiveTab = action(
	(/** @type {{ waitForIdleDOM: number | false }} */ { waitForIdleDOM } = { waitForIdleDOM: false }) => {
		const scanRequest = ++tabScanRequest;
		chrome.windows.getCurrent((currentWindow) => {
			chrome.tabs.query({ active: true, windowId: currentWindow.id }, (activeTabs) => {
				if (scanRequest !== tabScanRequest || activeTabs.length === 0) return;

				const activeTab = activeTabs[0];
				if (activeTab.url) {
					try {
						hostname.value = new URL(activeTab.url).hostname;
					} catch (error) {
						hostname.value = activeTab.url;
					}
				}

				scriptError.value = '';
				if (activeTab.id == null) return;
				const tabId = activeTab.id;

				if (activeTab.url && pinterestHost.test(hostname.value)) {
					if (pinterestPage?.tabId !== tabId || pinterestPage.url !== activeTab.url) {
						pinterestPage = {
							tabId,
							url: activeTab.url,
							images: new Map(),
							downloaded: new Set(),
							ready: false,
							scanning: false,
						};
						batch(() => {
							allImages.value = [];
							linkedImages.value = [];
							erroredImages.value = [];
						});
					}
					void updatePinterestImages();
					return;
				}
				pinterestPage = undefined;

				chrome.scripting
					.executeScript({
						target: { tabId, allFrames: true },
						func: findImages,
						args: [{ waitForIdleDOM }],
					})
					.then((messages) => Promise.all(messages.map((message) => withBlobUrlsRead(tabId, message))))
					.then((messages) => {
						if (scanRequest !== tabScanRequest) return;
						batch(() => {
							allImages.value = unique(messages.flatMap((message) => message.result?.allImages || []));
							linkedImages.value = unique(messages.flatMap((message) => message.result?.linkedImages || []));
							// Use `allImages` to preserve original DOM order.
							erroredImages.value = allImages.value.filter(isIncludedIn(erroredImages.value));
							selectedImages.value = allImages.value.filter(isIncludedIn(selectedImages.value));

							for (const message of messages) {
								if (message.result?.origin) {
									try {
										hostname.value = new URL(message?.result?.origin).hostname;
									} catch (error) {
										// ignore
									}
								}
							}
						});

						if (!waitForIdleDOM) {
							loadImagesFromActiveTab({ waitForIdleDOM: 1000 });
						}
					})
					.catch((error) => {
						if (scanRequest !== tabScanRequest) return;
						// Ignore some errors that happen regularly when navigating around
						if (error.message === 'Cannot access a chrome:// URL') return;
						// Extensions can't access browser pages, and Firefox's error for them is the same as for losing access to a web page
						if (activeTab.url && browserPageUrl.test(activeTab.url)) return;

						scriptError.value = error.message;
					});
			});
		});
	}
);

/**
 * Neither the popup nor `findImages()` can read the page's `blob:` URLs - see `readBlobUrls()`.
 * @template {{ frameId: number, result?: ReturnType<typeof findImages> extends Promise<infer R> ? R : never }} Message
 */
async function withBlobUrlsRead(/** @type {number} */ tabId, /** @type {Message} */ message) {
	const { result } = message;
	if (!result) return message;

	const blobUrls = unique([...result.allImages, ...result.linkedImages].filter((url) => url.startsWith('blob:')));
	if (blobUrls.length === 0) return message;

	const [injection] = await chrome.scripting
		.executeScript({
			target: { tabId, frameIds: [message.frameId] },
			world: 'MAIN',
			func: readBlobUrls,
			args: [blobUrls],
		})
		.catch(() => []);
	/** @type {string[]} */
	const dataUrls = injection?.result || [];

	// The page's world can return anything, so keep only image `data:` URLs
	const dataUrlsByBlobUrl = new Map(
		blobUrls.map((url, index) => [url, dataUrls[index]?.startsWith('data:image/') ? dataUrls[index] : url])
	);
	const read = (/** @type {string} */ url) => dataUrlsByBlobUrl.get(url) ?? url;
	return {
		...message,
		result: { ...result, allImages: result.allImages.map(read), linkedImages: result.linkedImages.map(read) },
	};
}

export const reloadImagesWhenPageLoads = action(
	(/** @type {number | undefined}*/ tabId, /** @type {any} */ changeInfo, /** @type {any} */ tab) => {
		if (!tab) {
			hostname.value = '';
			loadImagesFromActiveTab({ waitForIdleDOM: 1 });
			return;
		}

		if (tab?.active) {
			if (changeInfo?.url) {
				try {
					hostname.value = new URL(tab.url).hostname;
				} catch (error) {
					hostname.value = tab.url;
				}
			}

			if (
				changeInfo?.status === 'complete' ||
				(changeInfo?.url && (pinterestPage || pinterestHost.test(hostname.value)))
			) {
				loadImagesFromActiveTab({ waitForIdleDOM: false });
			}
		}
	}
);
