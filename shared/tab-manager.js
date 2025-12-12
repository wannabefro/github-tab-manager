/**
 * Manage Chrome tabs - query, organize, and interact with GitHub tabs
 */

import { parseGitHubUrl } from './github-parser.js';

/**
 * @typedef {Object} EnrichedTab
 * @property {number} id - Chrome tab ID
 * @property {string} url - Tab URL
 * @property {string} title - Tab title
 * @property {string} favIconUrl - Favicon URL
 * @property {boolean} active - Is the tab active
 * @property {number} windowId - Window ID
 * @property {import('./github-parser.js').GitHubTabInfo} github - Parsed GitHub info
 */

/**
 * @typedef {Object} GroupedTabs
 * @property {string} repo - Full repo name (owner/repo) or 'Other' for non-repo tabs
 * @property {EnrichedTab[]} tabs - Tabs in this group
 */

/**
 * Get all GitHub tabs from all windows
 * @returns {Promise<EnrichedTab[]>}
 */
export async function getGitHubTabs() {
  const tabs = await chrome.tabs.query({
    url: 'https://github.com/*',
  });

  return tabs
    .map((tab) => {
      const github = parseGitHubUrl(tab.url, tab.title);
      if (!github) return null;

      return {
        id: tab.id,
        url: tab.url,
        title: tab.title,
        favIconUrl: tab.favIconUrl,
        active: tab.active,
        windowId: tab.windowId,
        github,
      };
    })
    .filter(Boolean);
}

/**
 * Group tabs by repository
 * @param {EnrichedTab[]} tabs
 * @returns {GroupedTabs[]}
 */
export function groupTabsByRepo(tabs) {
  const groups = new Map();

  for (const tab of tabs) {
    const repoKey = tab.github.fullRepo || 'Other';

    if (!groups.has(repoKey)) {
      groups.set(repoKey, {
        repo: repoKey,
        tabs: [],
      });
    }

    groups.get(repoKey).tabs.push(tab);
  }

  // Sort groups alphabetically by repo name, with 'Other' at the end
  const sorted = Array.from(groups.values()).sort((a, b) => {
    if (a.repo === 'Other') return 1;
    if (b.repo === 'Other') return -1;
    return a.repo.localeCompare(b.repo);
  });

  // Sort tabs within each group: PRs first, then Issues, then Code, then Others
  const typeOrder = { pr: 0, issue: 1, code: 2, repo: 3, other: 4 };
  for (const group of sorted) {
    group.tabs.sort((a, b) => {
      const orderA = typeOrder[a.github.type] ?? 4;
      const orderB = typeOrder[b.github.type] ?? 4;
      if (orderA !== orderB) return orderA - orderB;
      // Within same type, sort by number (for PRs/Issues) or display name
      if (a.github.number && b.github.number) {
        return parseInt(a.github.number) - parseInt(b.github.number);
      }
      return a.github.displayName.localeCompare(b.github.displayName);
    });
  }

  return sorted;
}

/**
 * Filter tabs based on search query
 * @param {EnrichedTab[]} tabs
 * @param {string} query
 * @returns {EnrichedTab[]}
 */
export function filterTabs(tabs, query) {
  if (!query || !query.trim()) {
    return tabs;
  }

  const lowerQuery = query.toLowerCase().trim();

  return tabs.filter((tab) => {
    // Search in repo name
    if (tab.github.fullRepo?.toLowerCase().includes(lowerQuery)) {
      return true;
    }
    // Search in display name / title
    if (tab.github.displayName?.toLowerCase().includes(lowerQuery)) {
      return true;
    }
    // Search in PR/Issue number
    if (tab.github.number && `#${tab.github.number}`.includes(lowerQuery)) {
      return true;
    }
    // Search in original title
    if (tab.title?.toLowerCase().includes(lowerQuery)) {
      return true;
    }
    return false;
  });
}

/**
 * Switch to a specific tab
 * @param {number} tabId
 * @param {number} windowId
 */
export async function switchToTab(tabId, windowId) {
  // Focus the window first
  await chrome.windows.update(windowId, { focused: true });
  // Then activate the tab
  await chrome.tabs.update(tabId, { active: true });
}

/**
 * Close a specific tab
 * @param {number} tabId
 */
export async function closeTab(tabId) {
  await chrome.tabs.remove(tabId);
}

/**
 * Close all tabs in a group
 * @param {number[]} tabIds
 */
export async function closeTabs(tabIds) {
  await chrome.tabs.remove(tabIds);
}

// Recently Closed Tabs Management
const STORAGE_KEY = 'recentlyClosed';
const MAX_RECENTLY_CLOSED = 10;

/**
 * @typedef {Object} ClosedTab
 * @property {string} url - Tab URL
 * @property {string} title - Tab title
 * @property {number} closedAt - Timestamp when closed
 * @property {import('./github-parser.js').GitHubTabInfo} github - Parsed GitHub info
 */

/**
 * Save a closed tab to storage
 * @param {Object} tab - Tab info to save
 */
export async function saveClosedTab(tab) {
  const { recentlyClosed = [] } = await chrome.storage.local.get(STORAGE_KEY);

  const closedTab = {
    url: tab.url,
    title: tab.title,
    closedAt: Date.now(),
    github: tab.github,
  };

  // Remove any existing entry with the same URL (deduplicate)
  const filtered = recentlyClosed.filter((t) => t.url !== tab.url);

  // Add to beginning (most recent first)
  filtered.unshift(closedTab);

  // Limit to max items
  if (filtered.length > MAX_RECENTLY_CLOSED) {
    filtered.length = MAX_RECENTLY_CLOSED;
  }

  await chrome.storage.local.set({ [STORAGE_KEY]: filtered });
}

/**
 * Get all recently closed tabs
 * @returns {Promise<ClosedTab[]>}
 */
export async function getRecentlyClosed() {
  const { recentlyClosed = [] } = await chrome.storage.local.get(STORAGE_KEY);
  return recentlyClosed;
}

/**
 * Reopen a recently closed tab and remove it from the list
 * @param {string} url - URL to reopen
 * @returns {Promise<chrome.tabs.Tab>}
 */
export async function reopenClosedTab(url) {
  // Remove from recently closed list
  const { recentlyClosed = [] } = await chrome.storage.local.get(STORAGE_KEY);
  const filtered = recentlyClosed.filter((tab) => tab.url !== url);
  await chrome.storage.local.set({ [STORAGE_KEY]: filtered });

  // Open new tab
  return chrome.tabs.create({ url });
}

/**
 * Remove a specific tab from recently closed without reopening
 * @param {string} url - URL to remove
 */
export async function removeFromRecentlyClosed(url) {
  const { recentlyClosed = [] } = await chrome.storage.local.get(STORAGE_KEY);
  const filtered = recentlyClosed.filter((tab) => tab.url !== url);
  await chrome.storage.local.set({ [STORAGE_KEY]: filtered });
}

// =============================================================================
// Todos Management
// =============================================================================

const TODOS_STORAGE_KEY = 'tabTodos';

/**
 * @typedef {Object} TodoItem
 * @property {string} id - Unique ID
 * @property {string} text - Todo text
 * @property {boolean} done - Is completed
 * @property {number} createdAt - Timestamp when created
 */

/**
 * @typedef {Object} TabTodos
 * @property {TodoItem[]} items - List of todo items
 * @property {string} notes - Free-form notes
 */

/**
 * Generate a simple unique ID
 * @returns {string}
 */
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

/**
 * Get all todos data
 * @returns {Promise<Object.<string, TabTodos>>}
 */
export async function getAllTodos() {
  const { [TODOS_STORAGE_KEY]: todos = {} } = await chrome.storage.local.get(TODOS_STORAGE_KEY);
  return todos;
}

/**
 * Get todos for a specific URL
 * @param {string} url - The tab URL
 * @returns {Promise<TabTodos>}
 */
export async function getTodosForUrl(url) {
  const todos = await getAllTodos();
  return todos[url] || { items: [], notes: '' };
}

/**
 * Save todos for a specific URL
 * @param {string} url - The tab URL
 * @param {TabTodos} tabTodos - The todos data
 */
export async function saveTodosForUrl(url, tabTodos) {
  const todos = await getAllTodos();

  // If empty, remove the entry
  if (tabTodos.items.length === 0 && !tabTodos.notes.trim()) {
    delete todos[url];
  } else {
    todos[url] = tabTodos;
  }

  await chrome.storage.local.set({ [TODOS_STORAGE_KEY]: todos });
}

/**
 * Add a todo item to a URL
 * @param {string} url - The tab URL
 * @param {string} text - Todo text
 * @returns {Promise<TodoItem>}
 */
export async function addTodoItem(url, text) {
  const tabTodos = await getTodosForUrl(url);

  const newItem = {
    id: generateId(),
    text,
    done: false,
    createdAt: Date.now(),
  };

  tabTodos.items.push(newItem);
  await saveTodosForUrl(url, tabTodos);

  return newItem;
}

/**
 * Toggle a todo item's done status
 * @param {string} url - The tab URL
 * @param {string} itemId - The todo item ID
 * @returns {Promise<boolean>} New done status
 */
export async function toggleTodoItem(url, itemId) {
  const tabTodos = await getTodosForUrl(url);
  const item = tabTodos.items.find((i) => i.id === itemId);

  if (item) {
    item.done = !item.done;
    await saveTodosForUrl(url, tabTodos);
    return item.done;
  }

  return false;
}

/**
 * Remove a todo item
 * @param {string} url - The tab URL
 * @param {string} itemId - The todo item ID
 */
export async function removeTodoItem(url, itemId) {
  const tabTodos = await getTodosForUrl(url);
  tabTodos.items = tabTodos.items.filter((i) => i.id !== itemId);
  await saveTodosForUrl(url, tabTodos);
}

/**
 * Update notes for a URL
 * @param {string} url - The tab URL
 * @param {string} notes - The notes text
 */
export async function updateNotes(url, notes) {
  const tabTodos = await getTodosForUrl(url);
  tabTodos.notes = notes;
  await saveTodosForUrl(url, tabTodos);
}

/**
 * Get count of incomplete todos for a URL
 * @param {string} url - The tab URL
 * @returns {Promise<number>}
 */
export async function getIncompleteTodoCount(url) {
  const tabTodos = await getTodosForUrl(url);
  return tabTodos.items.filter((i) => !i.done).length;
}

/**
 * Get all URLs that have todos
 * @returns {Promise<string[]>}
 */
export async function getUrlsWithTodos() {
  const todos = await getAllTodos();
  return Object.keys(todos);
}
