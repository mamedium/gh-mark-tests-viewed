const send = (tabId, type) => tabId && chrome.tabs.sendMessage(tabId, { type }).catch(() => {});

chrome.action.onClicked.addListener((tab) => send(tab.id, "mark-tests-viewed"));

chrome.commands.onCommand.addListener((command, tab) => send(tab?.id, command));
