No persistent content scripts are registered (minimum permissions). Page reading happens only on
click, through `chrome.scripting.executeScript` with the `activeTab` grant. See `adapters/index.js#readPage`.
