import {
  getGitHubTabs,
  groupTabsByRepo,
  filterTabs,
  switchToTab,
  closeTab,
  closeTabs,
  getRecentlyClosed,
  reopenClosedTab,
  removeFromRecentlyClosed,
  getAllTodos,
  getTodosForUrl,
  addTodoItem,
  toggleTodoItem,
  removeTodoItem,
  updateNotes,
} from '../shared/tab-manager.js';
import { getTypeLabel, getTypeClass } from '../shared/github-parser.js';

// DOM Elements
const searchInput = document.getElementById('search-input');
const tabCountEl = document.getElementById('tab-count');
const tabListEl = document.getElementById('tab-list');
const emptyStateEl = document.getElementById('empty-state');
const emptyMessageEl = document.getElementById('empty-message');
const recentlyClosedSection = document.getElementById('recently-closed-section');
const recentlyClosedList = document.getElementById('recently-closed-list');
const recentlyClosedToggle = document.getElementById('recently-closed-toggle');

// Todo panel elements
const todoPanel = document.getElementById('todo-panel');
const todoPanelBack = document.getElementById('todo-panel-back');
const todoPanelType = document.getElementById('todo-panel-type');
const todoPanelName = document.getElementById('todo-panel-name');
const todoItemsContainer = document.getElementById('todo-items');
const todoInput = document.getElementById('todo-input');
const todoAddBtn = document.getElementById('todo-add-btn');
const todoNotesEl = document.getElementById('todo-notes');

// All Todos section elements
const allTodosSection = document.getElementById('all-todos-section');
const allTodosToggle = document.getElementById('all-todos-toggle');
const allTodosList = document.getElementById('all-todos-list');
const allTodosCount = document.getElementById('all-todos-count');

// Tab header elements (for side panel mode)
const tabHeaders = document.querySelectorAll('.tab-header');
const tabHeaderTodosCount = document.getElementById('tab-header-todos-count');
const tabHeaderClosedCount = document.getElementById('tab-header-closed-count');

// State
let allTabs = [];
let recentlyClosed = [];
let allTodosData = {};
let isRecentlyClosedExpanded = false;
let isAllTodosExpanded = false;
let currentFocusIndex = -1;
let visibleTabElements = [];
let currentTodoPanelUrl = null;
let currentTodoPanelTab = null;
let activeBottomTab = 'all-todos'; // 'all-todos' or 'recently-closed'

/**
 * Normalize a URL for comparison (remove trailing slash, query params, hash)
 * @param {string} url
 * @returns {string}
 */
function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    // Keep only origin and pathname, remove trailing slash
    return (parsed.origin + parsed.pathname).replace(/\/$/, '');
  } catch {
    return url;
  }
}

/**
 * Find todos for a tab by normalized URL matching
 * @param {string} normalizedUrl
 * @returns {Object|null}
 */
function findTodosForTab(normalizedUrl) {
  // Try exact match first
  if (allTodosData[normalizedUrl]) {
    return allTodosData[normalizedUrl];
  }
  // Try normalized matching against all stored URLs
  for (const storedUrl of Object.keys(allTodosData)) {
    if (normalizeUrl(storedUrl) === normalizedUrl) {
      return allTodosData[storedUrl];
    }
  }
  return null;
}

/**
 * Initialize the popup
 */
async function init() {
  // Load todos first so they're available when rendering tabs
  await loadAllTodos();
  await loadTabs();
  await loadRecentlyClosed();
  // Re-render All Todos now that we have tab info for matching
  renderAllTodosSection();
  setupEventListeners();
  updateTabHeaderCounts();
}

/**
 * Load and render GitHub tabs
 */
async function loadTabs() {
  try {
    allTabs = await getGitHubTabs();
    renderTabs(allTabs);
  } catch (error) {
    console.error('Failed to load tabs:', error);
    showEmptyState('Failed to load tabs');
  }
}

/**
 * Load recently closed tabs
 */
async function loadRecentlyClosed() {
  try {
    recentlyClosed = await getRecentlyClosed();
    renderRecentlyClosed();
  } catch (error) {
    console.error('Failed to load recently closed:', error);
  }
}

/**
 * Load all todos data
 */
async function loadAllTodos() {
  try {
    allTodosData = await getAllTodos();
    renderAllTodosSection();
  } catch (error) {
    console.error('Failed to load todos:', error);
  }
}

/**
 * Deduplicate tabs by normalized URL, keeping track of duplicates
 * @param {Array} tabs
 * @returns {Array} Array of {tab, allTabs} where allTabs contains all tabs with same URL
 */
function deduplicateTabs(tabs) {
  const urlMap = new Map();

  for (const tab of tabs) {
    const normalizedUrl = normalizeUrl(tab.url);
    if (!urlMap.has(normalizedUrl)) {
      urlMap.set(normalizedUrl, []);
    }
    urlMap.get(normalizedUrl).push(tab);
  }

  // Return first tab from each group along with all matching tabs
  return Array.from(urlMap.values()).map((tabGroup) => ({
    tab: tabGroup[0], // Primary tab to display
    allTabs: tabGroup, // All tabs with this URL (for closing all)
    count: tabGroup.length,
  }));
}

/**
 * Render tabs grouped by repository
 * @param {Array} tabs
 */
function renderTabs(tabs) {
  const searchQuery = searchInput.value;
  const filtered = filterTabs(tabs, searchQuery);

  // Deduplicate tabs by URL
  const deduped = deduplicateTabs(filtered);
  const dedupedTabs = deduped.map((d) => d.tab);

  const grouped = groupTabsByRepo(dedupedTabs);

  // Show total unique tabs count
  tabCountEl.textContent = deduped.length;

  if (deduped.length === 0) {
    tabListEl.innerHTML = '';
    showEmptyState(
      searchQuery ? 'No matching tabs found' : 'No GitHub tabs open'
    );
    return;
  }

  hideEmptyState();
  tabListEl.innerHTML = '';
  visibleTabElements = [];

  // Create a map for quick lookup of duplicate info
  const dupeMap = new Map();
  for (const d of deduped) {
    dupeMap.set(normalizeUrl(d.tab.url), d);
  }

  for (const group of grouped) {
    const groupEl = createRepoGroup(group, dupeMap);
    tabListEl.appendChild(groupEl);
  }

  // Reset focus index
  currentFocusIndex = -1;
}

/**
 * Render recently closed tabs section
 */
function renderRecentlyClosed() {
  // Filter out tabs that are now open
  const openUrls = new Set(allTabs.map((t) => normalizeUrl(t.url)));
  const filteredClosed = recentlyClosed.filter(
    (tab) => !openUrls.has(normalizeUrl(tab.url))
  );

  // Update tab header count
  updateTabHeaderCounts();

  // Hide section if no items (in popup mode only - side panel uses tabs)
  if (filteredClosed.length === 0 && !isSidePanelMode()) {
    recentlyClosedSection.classList.add('hidden');
    return;
  }

  recentlyClosedSection.classList.remove('hidden');
  recentlyClosedList.innerHTML = '';

  // Update toggle text (for popup mode)
  const countEl = recentlyClosedToggle.querySelector('.recently-closed-count');
  if (countEl) {
    countEl.textContent = filteredClosed.length;
  }

  // Only render items if expanded (popup mode) or always in side panel mode
  if (!isRecentlyClosedExpanded && !isSidePanelMode()) {
    recentlyClosedList.classList.add('hidden');
    return;
  }

  recentlyClosedList.classList.remove('hidden');

  // Show empty state if no closed tabs
  if (filteredClosed.length === 0) {
    recentlyClosedList.innerHTML = `
      <div class="empty-tab-content">
        <p>No recently closed tabs</p>
      </div>
    `;
    return;
  }

  for (const tab of filteredClosed) {
    const tabEl = createClosedTabItem(tab);
    recentlyClosedList.appendChild(tabEl);
  }
}

/**
 * Create a repository group element
 * @param {Object} group
 * @param {Map} dupeMap - Map of normalized URL to duplicate info
 * @returns {HTMLElement}
 */
function createRepoGroup(group, dupeMap) {
  const groupEl = document.createElement('div');
  groupEl.className = 'repo-group';

  // Repo header
  const headerEl = document.createElement('div');
  headerEl.className = 'repo-header';
  headerEl.innerHTML = `
    <span class="repo-name">${escapeHtml(group.repo)}</span>
    <span class="repo-count">${group.tabs.length}</span>
  `;
  groupEl.appendChild(headerEl);

  // Tab items
  for (const tab of group.tabs) {
    const dupeInfo = dupeMap.get(normalizeUrl(tab.url));
    const tabEl = createTabItem(tab, dupeInfo);
    groupEl.appendChild(tabEl);
    visibleTabElements.push(tabEl);
  }

  return groupEl;
}

/**
 * Create a tab item element
 * @param {Object} tab
 * @param {Object} dupeInfo - Info about duplicate tabs {tab, allTabs, count}
 * @returns {HTMLElement}
 */
function createTabItem(tab, dupeInfo) {
  const tabEl = document.createElement('div');
  tabEl.className = `tab-item ${tab.active ? 'active' : ''}`;
  tabEl.dataset.tabId = tab.id;
  tabEl.dataset.windowId = tab.windowId;

  const typeLabel = getTypeLabel(tab.github.type);
  const typeClass = getTypeClass(tab.github.type);
  const numberDisplay = tab.github.number ? `#${tab.github.number}` : '';

  // Get todo count for this tab (normalize URL for matching)
  const normalizedUrl = normalizeUrl(tab.url);
  const tabTodos = findTodosForTab(normalizedUrl) || { items: [], notes: '' };
  const incompleteTodos = tabTodos.items.filter((i) => !i.done).length;
  const hasTodos = incompleteTodos > 0 || tabTodos.notes.trim();

  // Duplicate count
  const dupeCount = dupeInfo?.count || 1;
  const hasDupes = dupeCount > 1;

  tabEl.innerHTML = `
    <span class="tab-type ${typeClass}">${typeLabel}</span>
    <div class="tab-info">
      <div class="tab-title" title="${escapeHtml(tab.title)}">${escapeHtml(tab.github.displayName)}</div>
      ${numberDisplay ? `<div class="tab-number">${numberDisplay}</div>` : ''}
    </div>
    ${hasDupes ? `<span class="dupe-badge" title="${dupeCount} tabs open">×${dupeCount}</span>` : ''}
    <button class="tab-todo-btn ${hasTodos ? 'has-todos' : ''}" title="Todos & Notes">
      <svg viewBox="0 0 16 16" fill="currentColor">
        <path d="M2.75 1h10.5c.966 0 1.75.784 1.75 1.75v10.5A1.75 1.75 0 0 1 13.25 15H2.75A1.75 1.75 0 0 1 1 13.25V2.75C1 1.784 1.784 1 2.75 1Zm10.5 1.5H2.75a.25.25 0 0 0-.25.25v10.5c0 .138.112.25.25.25h10.5a.25.25 0 0 0 .25-.25V2.75a.25.25 0 0 0-.25-.25ZM7.25 8a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 0 1.5H8a.75.75 0 0 1-.75-.75Zm.75 2.25a.75.75 0 0 0 0 1.5h3a.75.75 0 0 0 0-1.5h-3Zm-3-5a.75.75 0 0 0 0 1.5h6a.75.75 0 0 0 0-1.5H5Z"></path>
      </svg>
      ${incompleteTodos > 0 ? `<span class="todo-badge">${incompleteTodos}</span>` : ''}
    </button>
    <button class="tab-close" title="${hasDupes ? 'Close all ' + dupeCount + ' tabs' : 'Close tab'}">
      <svg viewBox="0 0 16 16" fill="currentColor">
        <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"></path>
      </svg>
    </button>
  `;

  // Click to switch to tab
  tabEl.addEventListener('click', (e) => {
    if (e.target.closest('.tab-close')) return;
    if (e.target.closest('.tab-todo-btn')) return;
    // Use chrome.tabs directly to avoid async issues with popup closing
    chrome.tabs.update(tab.id, { active: true }, () => {
      chrome.windows.update(tab.windowId, { focused: true });
    });
  });

  // Todo button click
  const todoBtn = tabEl.querySelector('.tab-todo-btn');
  todoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openTodoPanel(tab);
  });

  // Close button - closes all matching tabs if duplicates exist
  const closeBtn = tabEl.querySelector('.tab-close');
  closeBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      // Close all tabs with this URL
      const tabsToClose = dupeInfo?.allTabs || [tab];
      const tabIds = tabsToClose.map((t) => t.id);
      await closeTabs(tabIds);
      // Background script handles saving to recently closed via onRemoved listener
      // Give it a moment to process, then reload the list
      setTimeout(loadRecentlyClosed, 100);
    } catch (error) {
      console.error('Failed to close tab(s):', error);
    }
    // Remove from our state and re-render
    const closedIds = new Set((dupeInfo?.allTabs || [tab]).map((t) => t.id));
    allTabs = allTabs.filter((t) => !closedIds.has(t.id));
    renderTabs(allTabs);
  });

  return tabEl;
}

/**
 * Create a closed tab item element
 * @param {Object} tab
 * @returns {HTMLElement}
 */
function createClosedTabItem(tab) {
  const tabEl = document.createElement('div');
  tabEl.className = 'tab-item closed-tab';

  const typeLabel = getTypeLabel(tab.github.type);
  const typeClass = getTypeClass(tab.github.type);
  const numberDisplay = tab.github.number ? `#${tab.github.number}` : '';

  tabEl.innerHTML = `
    <span class="tab-type ${typeClass}">${typeLabel}</span>
    <div class="tab-info">
      <div class="tab-title" title="${escapeHtml(tab.title)}">${escapeHtml(tab.github.displayName)}</div>
      ${numberDisplay ? `<div class="tab-number">${numberDisplay}</div>` : ''}
    </div>
    <button class="tab-close" title="Remove from list">
      <svg viewBox="0 0 16 16" fill="currentColor">
        <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"></path>
      </svg>
    </button>
  `;

  // Click to reopen tab
  tabEl.addEventListener('click', (e) => {
    if (e.target.closest('.tab-close')) return;
    // Reopen the tab
    reopenClosedTab(tab.url);
  });

  // Remove button (X)
  const closeBtn = tabEl.querySelector('.tab-close');
  closeBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await removeFromRecentlyClosed(tab.url);
      recentlyClosed = recentlyClosed.filter((t) => t.url !== tab.url);
      renderRecentlyClosed();
    } catch (error) {
      console.error('Failed to remove from recently closed:', error);
    }
  });

  return tabEl;
}

/**
 * Toggle recently closed section
 */
function toggleRecentlyClosed() {
  isRecentlyClosedExpanded = !isRecentlyClosedExpanded;
  recentlyClosedToggle.classList.toggle('expanded', isRecentlyClosedExpanded);
  renderRecentlyClosed();
}

// =============================================================================
// Todo Panel Functions
// =============================================================================

/**
 * Open the todo panel for a specific tab
 * @param {Object} tab
 */
async function openTodoPanel(tab) {
  currentTodoPanelUrl = tab.url;
  currentTodoPanelTab = tab;

  // Set header info
  const typeLabel = getTypeLabel(tab.github.type);
  const typeClass = getTypeClass(tab.github.type);
  todoPanelType.textContent = typeLabel;
  todoPanelType.className = `tab-type ${typeClass}`;
  todoPanelName.textContent = tab.github.displayName;

  // Load and render todos
  await renderTodoPanelContent();

  // Show panel
  todoPanel.classList.remove('hidden');
  todoInput.focus();
}

/**
 * Close the todo panel
 */
function closeTodoPanel() {
  todoPanel.classList.add('hidden');
  currentTodoPanelUrl = null;
  currentTodoPanelTab = null;
}

/**
 * Render the todo panel content
 */
async function renderTodoPanelContent() {
  if (!currentTodoPanelUrl) return;

  const tabTodos = await getTodosForUrl(currentTodoPanelUrl);

  // Render todo items
  todoItemsContainer.innerHTML = '';
  for (const item of tabTodos.items) {
    const itemEl = createTodoItemElement(item);
    todoItemsContainer.appendChild(itemEl);
  }

  // Set notes
  todoNotesEl.value = tabTodos.notes || '';
}

/**
 * Create a todo item element
 * @param {Object} item
 * @returns {HTMLElement}
 */
function createTodoItemElement(item) {
  const itemEl = document.createElement('div');
  itemEl.className = `todo-item ${item.done ? 'done' : ''}`;
  itemEl.dataset.todoId = item.id;

  itemEl.innerHTML = `
    <div class="todo-checkbox">
      <svg viewBox="0 0 16 16" fill="currentColor">
        <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"></path>
      </svg>
    </div>
    <span class="todo-text">${escapeHtml(item.text)}</span>
    <button class="todo-delete" title="Delete">
      <svg viewBox="0 0 16 16" fill="currentColor">
        <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"></path>
      </svg>
    </button>
  `;

  // Toggle done on click
  itemEl.addEventListener('click', async (e) => {
    if (e.target.closest('.todo-delete')) return;
    await toggleTodoItem(currentTodoPanelUrl, item.id);
    await refreshTodoData();
  });

  // Delete button
  const deleteBtn = itemEl.querySelector('.todo-delete');
  deleteBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await removeTodoItem(currentTodoPanelUrl, item.id);
    await refreshTodoData();
  });

  return itemEl;
}

/**
 * Add a new todo item
 */
async function handleAddTodo() {
  const text = todoInput.value.trim();
  if (!text || !currentTodoPanelUrl) return;

  await addTodoItem(currentTodoPanelUrl, text);
  todoInput.value = '';
  await refreshTodoData();
}

/**
 * Handle notes change with debounce
 */
let notesDebounceTimer = null;
function handleNotesChange() {
  if (notesDebounceTimer) {
    clearTimeout(notesDebounceTimer);
  }
  notesDebounceTimer = setTimeout(async () => {
    if (currentTodoPanelUrl) {
      await updateNotes(currentTodoPanelUrl, todoNotesEl.value);
      await loadAllTodos();
      renderTabs(allTabs);
    }
  }, 500);
}

/**
 * Refresh todo data after changes
 */
async function refreshTodoData() {
  await renderTodoPanelContent();
  await loadAllTodos();
  renderTabs(allTabs);
}

// =============================================================================
// All Todos Section
// =============================================================================

/**
 * Render the All Todos overview section
 */
function renderAllTodosSection() {
  // Update tab header count
  updateTabHeaderCounts();

  const urlsWithTodos = Object.keys(allTodosData);

  // Count total incomplete todos
  let totalIncompleteTodos = 0;
  for (const url of urlsWithTodos) {
    const tabTodos = allTodosData[url];
    totalIncompleteTodos += tabTodos.items.filter((i) => !i.done).length;
  }

  // Hide section if no todos (in popup mode only - side panel uses tabs)
  if (urlsWithTodos.length === 0 && !isSidePanelMode()) {
    allTodosSection.classList.add('hidden');
    return;
  }

  allTodosSection.classList.remove('hidden');
  allTodosCount.textContent = totalIncompleteTodos;

  // Only render if expanded (popup mode) or always in side panel mode
  if (!isAllTodosExpanded && !isSidePanelMode()) {
    allTodosList.classList.add('hidden');
    return;
  }

  allTodosList.classList.remove('hidden');
  allTodosList.innerHTML = '';

  // Show empty state if no incomplete todos
  if (totalIncompleteTodos === 0) {
    allTodosList.innerHTML = `
      <div class="empty-tab-content">
        <p>No todos yet</p>
        <p class="empty-hint">Click the todo icon on any tab to add todos</p>
      </div>
    `;
    return;
  }

  // Group todos by matching tabs (if any are open)
  for (const url of urlsWithTodos) {
    const tabTodos = allTodosData[url];
    const incompleteTodos = tabTodos.items.filter((i) => !i.done);

    if (incompleteTodos.length === 0) continue;

    // Find matching open tab for URL info (use normalized URL matching)
    const normalizedTodoUrl = normalizeUrl(url);
    const matchingTab = allTabs.find((t) => normalizeUrl(t.url) === normalizedTodoUrl);
    const displayName = matchingTab
      ? matchingTab.github.displayName
      : extractDisplayNameFromUrl(url);
    const typeLabel = matchingTab ? getTypeLabel(matchingTab.github.type) : 'OTHER';
    const typeClass = matchingTab ? getTypeClass(matchingTab.github.type) : 'type-other';

    // Group header
    const groupEl = document.createElement('div');
    groupEl.className = 'all-todos-group';

    const headerEl = document.createElement('div');
    headerEl.className = 'all-todos-group-header';
    headerEl.innerHTML = `
      <span class="tab-type ${typeClass}">${typeLabel}</span>
      <span class="all-todos-group-name">${escapeHtml(displayName)}</span>
      <button class="all-todos-open-btn" title="${matchingTab ? 'Switch to tab' : 'Open in new tab'}">
        <svg viewBox="0 0 16 16" fill="currentColor">
          <path d="M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z"></path>
        </svg>
      </button>
    `;

    // Click handler to open/switch to tab
    // Capture url in closure
    const tabUrl = url;
    const openBtn = headerEl.querySelector('.all-todos-open-btn');
    openBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (matchingTab) {
        // Switch to existing tab
        chrome.tabs.update(matchingTab.id, { active: true }, () => {
          chrome.windows.update(matchingTab.windowId, { focused: true });
        });
      } else {
        // Open in new tab and refresh list
        chrome.tabs.create({ url: tabUrl }, () => {
          // Small delay to ensure tab is loaded, then refresh list
          setTimeout(async () => {
            await loadTabs();
          }, 300);
        });
      }
    });

    groupEl.appendChild(headerEl);

    // Todo items
    for (const item of incompleteTodos) {
      const itemEl = document.createElement('div');
      itemEl.className = 'all-todos-item';
      itemEl.innerHTML = `
        <div class="todo-checkbox">
          <svg viewBox="0 0 16 16" fill="currentColor">
            <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"></path>
          </svg>
        </div>
        <span class="todo-text">${escapeHtml(item.text)}</span>
      `;

      // Toggle on click
      itemEl.addEventListener('click', async () => {
        await toggleTodoItem(url, item.id);
        await loadAllTodos();
        renderTabs(allTabs);
      });

      groupEl.appendChild(itemEl);
    }

    allTodosList.appendChild(groupEl);
  }
}

/**
 * Extract a display name from a URL (fallback when tab not open)
 * @param {string} url
 * @returns {string}
 */
function extractDisplayNameFromUrl(url) {
  try {
    const urlObj = new URL(url);
    const parts = urlObj.pathname.split('/').filter(Boolean);
    if (parts.length >= 4) {
      // e.g., owner/repo/pull/123 -> #123
      return `${parts[0]}/${parts[1]} #${parts[3]}`;
    }
    if (parts.length >= 2) {
      return `${parts[0]}/${parts[1]}`;
    }
    return urlObj.pathname;
  } catch {
    return url;
  }
}

/**
 * Toggle All Todos section
 */
function toggleAllTodos() {
  isAllTodosExpanded = !isAllTodosExpanded;
  allTodosToggle.classList.toggle('expanded', isAllTodosExpanded);
  renderAllTodosSection();
}

/**
 * Check if we're in side panel mode
 * @returns {boolean}
 */
function isSidePanelMode() {
  return window.innerHeight >= 600;
}

/**
 * Switch bottom section tab (for side panel mode)
 * @param {string} tabName - 'all-todos' or 'recently-closed'
 */
function switchBottomTab(tabName) {
  activeBottomTab = tabName;

  // Update tab header active states
  tabHeaders.forEach((header) => {
    header.classList.toggle('active', header.dataset.tab === tabName);
  });

  // Update section active states
  allTodosSection.classList.toggle('active-tab', tabName === 'all-todos');
  recentlyClosedSection.classList.toggle('active-tab', tabName === 'recently-closed');
}

/**
 * Update tab header counts
 */
function updateTabHeaderCounts() {
  // Update todos count
  let totalIncompleteTodos = 0;
  for (const url of Object.keys(allTodosData)) {
    const tabTodos = allTodosData[url];
    totalIncompleteTodos += tabTodos.items.filter((i) => !i.done).length;
  }
  if (tabHeaderTodosCount) {
    tabHeaderTodosCount.textContent = totalIncompleteTodos;
  }

  // Update recently closed count (excluding tabs that are now open)
  const openUrls = new Set(allTabs.map((t) => normalizeUrl(t.url)));
  const filteredClosedCount = recentlyClosed.filter(
    (tab) => !openUrls.has(normalizeUrl(tab.url))
  ).length;
  if (tabHeaderClosedCount) {
    tabHeaderClosedCount.textContent = filteredClosedCount;
  }
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
  // Search input
  searchInput.addEventListener('input', () => {
    renderTabs(allTabs);
  });

  // Keyboard navigation
  document.addEventListener('keydown', handleKeyDown);

  // Side panel button
  const sidePanelBtn = document.getElementById('open-sidepanel');
  if (sidePanelBtn) {
    sidePanelBtn.addEventListener('click', openSidePanel);
  }

  // Recently closed toggle
  if (recentlyClosedToggle) {
    recentlyClosedToggle.addEventListener('click', toggleRecentlyClosed);
  }

  // All Todos toggle
  if (allTodosToggle) {
    allTodosToggle.addEventListener('click', toggleAllTodos);
  }

  // Todo panel back button
  if (todoPanelBack) {
    todoPanelBack.addEventListener('click', closeTodoPanel);
  }

  // Todo add button
  if (todoAddBtn) {
    todoAddBtn.addEventListener('click', handleAddTodo);
  }

  // Todo input enter key
  if (todoInput) {
    todoInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddTodo();
      }
    });
  }

  // Notes textarea change
  if (todoNotesEl) {
    todoNotesEl.addEventListener('input', handleNotesChange);
  }

  // Tab headers for side panel mode
  tabHeaders.forEach((header) => {
    header.addEventListener('click', () => {
      switchBottomTab(header.dataset.tab);
    });
  });

  // Initialize tab state for side panel mode
  if (isSidePanelMode()) {
    switchBottomTab(activeBottomTab);
  }
}

/**
 * Open the side panel
 */
async function openSidePanel() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.sidePanel.open({ windowId: tab.windowId });
    window.close();
  } catch (error) {
    console.error('Failed to open side panel:', error);
  }
}

/**
 * Handle keyboard navigation
 * @param {KeyboardEvent} e
 */
function handleKeyDown(e) {
  const { key } = e;

  switch (key) {
    case 'ArrowDown':
      e.preventDefault();
      focusNextTab();
      break;
    case 'ArrowUp':
      e.preventDefault();
      focusPreviousTab();
      break;
    case 'Enter':
      if (currentFocusIndex >= 0) {
        e.preventDefault();
        const tabEl = visibleTabElements[currentFocusIndex];
        if (tabEl) {
          tabEl.click();
        }
      }
      break;
    case 'Escape':
      // Close todo panel, clear search, or close popup
      if (!todoPanel.classList.contains('hidden')) {
        closeTodoPanel();
      } else if (searchInput.value) {
        searchInput.value = '';
        renderTabs(allTabs);
      } else {
        window.close();
      }
      break;
    case 'Delete':
    case 'Backspace':
      // Only handle when not in search input or search is empty
      if (document.activeElement !== searchInput && currentFocusIndex >= 0) {
        e.preventDefault();
        const tabEl = visibleTabElements[currentFocusIndex];
        if (tabEl) {
          const closeBtn = tabEl.querySelector('.tab-close');
          closeBtn.click();
        }
      }
      break;
  }
}

/**
 * Focus the next tab in the list
 */
function focusNextTab() {
  if (visibleTabElements.length === 0) return;

  // Remove current focus
  if (currentFocusIndex >= 0 && visibleTabElements[currentFocusIndex]) {
    visibleTabElements[currentFocusIndex].classList.remove('focused');
  }

  // Move to next
  currentFocusIndex = (currentFocusIndex + 1) % visibleTabElements.length;
  visibleTabElements[currentFocusIndex].classList.add('focused');
  visibleTabElements[currentFocusIndex].scrollIntoView({ block: 'nearest' });

  // Remove focus from search
  searchInput.blur();
}

/**
 * Focus the previous tab in the list
 */
function focusPreviousTab() {
  if (visibleTabElements.length === 0) return;

  // Remove current focus
  if (currentFocusIndex >= 0 && visibleTabElements[currentFocusIndex]) {
    visibleTabElements[currentFocusIndex].classList.remove('focused');
  }

  // Move to previous
  if (currentFocusIndex <= 0) {
    currentFocusIndex = visibleTabElements.length - 1;
  } else {
    currentFocusIndex--;
  }
  visibleTabElements[currentFocusIndex].classList.add('focused');
  visibleTabElements[currentFocusIndex].scrollIntoView({ block: 'nearest' });

  // Remove focus from search
  searchInput.blur();
}

/**
 * Show empty state
 * @param {string} message
 */
function showEmptyState(message) {
  emptyMessageEl.textContent = message;
  emptyStateEl.classList.remove('hidden');
  tabListEl.classList.add('hidden');
}

/**
 * Hide empty state
 */
function hideEmptyState() {
  emptyStateEl.classList.add('hidden');
  tabListEl.classList.remove('hidden');
}

/**
 * Escape HTML to prevent XSS
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);

// Listen for tab changes to keep the list updated (useful in side panel mode)
chrome.tabs.onCreated.addListener(async () => {
  await loadTabs();
  renderRecentlyClosed();
});

chrome.tabs.onRemoved.addListener(async () => {
  await loadTabs();
  await loadRecentlyClosed();
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  // Only refresh when URL changes or page finishes loading
  if (changeInfo.url || changeInfo.status === 'complete') {
    await loadTabs();
    renderRecentlyClosed();
  }
});

chrome.tabs.onActivated.addListener(async () => {
  await loadTabs();
});
