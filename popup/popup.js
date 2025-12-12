import {
  getGitHubTabs,
  groupTabsByRepo,
  filterTabs,
  switchToTab,
  closeTab,
  getRecentlyClosed,
  reopenClosedTab,
  removeFromRecentlyClosed,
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

// State
let allTabs = [];
let recentlyClosed = [];
let isRecentlyClosedExpanded = false;
let currentFocusIndex = -1;
let visibleTabElements = [];

/**
 * Initialize the popup
 */
async function init() {
  await loadTabs();
  await loadRecentlyClosed();
  setupEventListeners();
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
 * Render tabs grouped by repository
 * @param {Array} tabs
 */
function renderTabs(tabs) {
  const searchQuery = searchInput.value;
  const filtered = filterTabs(tabs, searchQuery);
  const grouped = groupTabsByRepo(filtered);

  tabCountEl.textContent = filtered.length;

  if (filtered.length === 0) {
    tabListEl.innerHTML = '';
    showEmptyState(
      searchQuery ? 'No matching tabs found' : 'No GitHub tabs open'
    );
    return;
  }

  hideEmptyState();
  tabListEl.innerHTML = '';
  visibleTabElements = [];

  for (const group of grouped) {
    const groupEl = createRepoGroup(group);
    tabListEl.appendChild(groupEl);
  }

  // Reset focus index
  currentFocusIndex = -1;
}

/**
 * Render recently closed tabs section
 */
function renderRecentlyClosed() {
  if (recentlyClosed.length === 0) {
    recentlyClosedSection.classList.add('hidden');
    return;
  }

  recentlyClosedSection.classList.remove('hidden');
  recentlyClosedList.innerHTML = '';

  // Update toggle text
  const countEl = recentlyClosedToggle.querySelector('.recently-closed-count');
  if (countEl) {
    countEl.textContent = recentlyClosed.length;
  }

  // Only render items if expanded
  if (!isRecentlyClosedExpanded) {
    recentlyClosedList.classList.add('hidden');
    return;
  }

  recentlyClosedList.classList.remove('hidden');

  for (const tab of recentlyClosed) {
    const tabEl = createClosedTabItem(tab);
    recentlyClosedList.appendChild(tabEl);
  }
}

/**
 * Create a repository group element
 * @param {Object} group
 * @returns {HTMLElement}
 */
function createRepoGroup(group) {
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
    const tabEl = createTabItem(tab);
    groupEl.appendChild(tabEl);
    visibleTabElements.push(tabEl);
  }

  return groupEl;
}

/**
 * Create a tab item element
 * @param {Object} tab
 * @returns {HTMLElement}
 */
function createTabItem(tab) {
  const tabEl = document.createElement('div');
  tabEl.className = `tab-item ${tab.active ? 'active' : ''}`;
  tabEl.dataset.tabId = tab.id;
  tabEl.dataset.windowId = tab.windowId;

  const typeLabel = getTypeLabel(tab.github.type);
  const typeClass = getTypeClass(tab.github.type);
  const numberDisplay = tab.github.number ? `#${tab.github.number}` : '';

  tabEl.innerHTML = `
    <span class="tab-type ${typeClass}">${typeLabel}</span>
    <div class="tab-info">
      <div class="tab-title" title="${escapeHtml(tab.title)}">${escapeHtml(tab.github.displayName)}</div>
      ${numberDisplay ? `<div class="tab-number">${numberDisplay}</div>` : ''}
    </div>
    <button class="tab-close" title="Close tab">
      <svg viewBox="0 0 16 16" fill="currentColor">
        <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"></path>
      </svg>
    </button>
  `;

  // Click to switch to tab
  tabEl.addEventListener('click', (e) => {
    if (e.target.closest('.tab-close')) return;
    // Use chrome.tabs directly to avoid async issues with popup closing
    chrome.tabs.update(tab.id, { active: true }, () => {
      chrome.windows.update(tab.windowId, { focused: true });
    });
  });

  // Close button
  const closeBtn = tabEl.querySelector('.tab-close');
  closeBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await closeTab(tab.id);
      // Background script handles saving to recently closed via onRemoved listener
      // Give it a moment to process, then reload the list
      setTimeout(loadRecentlyClosed, 100);
    } catch (error) {
      console.error('Failed to close tab:', error);
    }
    // Remove from our state and re-render
    allTabs = allTabs.filter((t) => t.id !== tab.id);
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
      // Clear search or close popup
      if (searchInput.value) {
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
