import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { mockChrome } from '../test-helpers';

let chrome: ReturnType<typeof mockChrome>;

beforeEach(() => {
	chrome = mockChrome();
	(globalThis as any).chrome = chrome;
});

describe('downloadImages', () => {
	it('uses the configured default folder when the download field is empty', async () => {
		const { downloadImages } = await import('./actions.js');
		await chrome.storage.local.set({ default_download_folder: 'images/Pinterest' });
		chrome.runtime.sendMessage = mock((_message: unknown, respond: () => void) => respond());

		await downloadImages(['https://example.com/a.png']);
		expect(chrome.runtime.sendMessage.mock.calls[0][0].options.folder_name).toBe('images/Pinterest');
	});
});

describe('openImage', () => {
	it('opens a regular image URL as is', async () => {
		const { openImage } = await import('./actions.js');
		await openImage('https://example.com/a.png');

		expect(chrome.tabs.create.mock.calls).toEqual([[{ url: 'https://example.com/a.png', active: false }]]);
	});

	it('opens a data: URL as a blob, because browsers refuse data: URLs in tabs', async () => {
		const { openImage } = await import('./actions.js');
		await openImage(`data:image/webp;base64,${btoa('webp bytes')}`);

		const { url } = chrome.tabs.create.mock.calls[0][0];
		expect(url).toStartWith('blob:');
		const blob = await (await fetch(url)).blob();
		expect([blob.type, await blob.text()]).toEqual(['image/webp', 'webp bytes']);
	});
});
