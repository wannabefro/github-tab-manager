/**
 * Background service worker for GitHub Tab Manager
 * Handles side panel configuration, context menus, and tracking closed tabs
 */

import { parseGitHubUrl } from './shared/github-parser.js';
import { saveClosedTab } from './shared/tab-manager.js';

// Cache of GitHub tabs: tabId -> { url, title, github }
const gitHubTabsCache = new Map();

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

  // Initialize cache with existing GitHub tabs
  initializeCache();
});

// Also initialize cache when service worker starts
initializeCache();

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'open-side-panel') {
    chrome.sidePanel.open({ windowId: tab.windowId })
      .catch((error) => console.error('Failed to open side panel:', error));
  }
});

/**
 * Initialize the GitHub tabs cache with all currently open GitHub tabs
 */
async function initializeCache() {
  try {
    const tabs = await chrome.tabs.query({ url: 'https://github.com/*' });
    for (const tab of tabs) {
      updateCache(tab);
    }
  } catch (error) {
    console.error('Failed to initialize tab cache:', error);
  }
}

/**
 * Update the cache with tab info
 * @param {chrome.tabs.Tab} tab
 */
function updateCache(tab) {
  if (!tab.url || !tab.url.startsWith('https://github.com')) {
    // Not a GitHub tab, remove from cache if present
    gitHubTabsCache.delete(tab.id);
    return;
  }

  const github = parseGitHubUrl(tab.url, tab.title);
  if (github) {
    gitHubTabsCache.set(tab.id, {
      url: tab.url,
      title: tab.title,
      github,
    });
  }
}

// Listen for tab updates (URL or title changes)
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  // Only process when URL or title changes and the tab is complete
  if (changeInfo.status === 'complete' || changeInfo.url || changeInfo.title) {
    updateCache(tab);
  }
});

// Listen for new tabs
chrome.tabs.onCreated.addListener((tab) => {
  if (tab.url) {
    updateCache(tab);
  }
});

// Listen for tab removal - this is where we save to recently closed
chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  const cachedTab = gitHubTabsCache.get(tabId);

  if (cachedTab) {
    // Save to recently closed
    saveClosedTab(cachedTab).catch((error) => {
      console.error('Failed to save closed tab:', error);
    });

    // Remove from cache
    gitHubTabsCache.delete(tabId);
  }
});
