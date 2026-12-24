/** Goes back to the open tab, or opens one. */
async function open() {
	const [tab] = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
	if (!tab) {
		await chrome.tabs.create({ url: 'index.html#/jobs' });
		return;
	}
	await chrome.tabs.update(tab.tabId, { active: true });
	await chrome.windows.update(tab.windowId, { focused: true });
}

chrome.action.onClicked.addListener(() => void open());
