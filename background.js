/**
 * Background service worker for GitHub Tab Manager
 * Handles side panel configuration and any background tasks
 */

// Set up side panel behavior - open on action click if side panel is preferred
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: false })
  .catch((error) => console.error('Failed to set panel behavior:', error));

// Listen for installation and updates
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('GitHub Tab Manager installed');
  }

  // Remove existing menus to avoid duplicate ID errors on update
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'open-side-panel',
      title: 'Open GitHub Tabs in Side Panel',
      contexts: ['action'],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'open-side-panel') {
    chrome.sidePanel.open({ windowId: tab.windowId })
      .catch((error) => console.error('Failed to open side panel:', error));
  }
});
