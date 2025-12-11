/**
 * Parse GitHub URLs to extract structured information
 */

const GITHUB_PATTERNS = {
  // https://github.com/owner/repo/pull/123
  pullRequest: /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/,
  // https://github.com/owner/repo/issues/123
  issue: /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)/,
  // https://github.com/owner/repo/blob/branch/path or /tree/branch/path
  code: /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(blob|tree)\/([^/]+)\/?(.*)/,
  // https://github.com/owner/repo (repo root)
  repo: /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/?$/,
  // https://github.com/owner/repo/actions, /settings, etc.
  repoSection: /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/([^/]+)/,
};

/**
 * @typedef {Object} GitHubTabInfo
 * @property {string} type - 'pr' | 'issue' | 'code' | 'repo' | 'other'
 * @property {string|null} owner - Repository owner
 * @property {string|null} repo - Repository name
 * @property {string|null} number - PR or issue number
 * @property {string|null} branch - Branch name for code URLs
 * @property {string|null} path - File path for code URLs
 * @property {string|null} section - Section like 'actions', 'settings' for repo section URLs
 * @property {string} displayName - Human-readable name for the tab
 * @property {string} fullRepo - Full repo identifier (owner/repo)
 */

/**
 * Parse a GitHub URL into structured information
 * @param {string} url - The URL to parse
 * @param {string} title - The tab title (used as fallback for display name)
 * @returns {GitHubTabInfo|null} Parsed info or null if not a GitHub URL
 */
export function parseGitHubUrl(url, title = '') {
  if (!url || !url.startsWith('https://github.com')) {
    return null;
  }

  let match;

  // Check for PR
  match = url.match(GITHUB_PATTERNS.pullRequest);
  if (match) {
    const [, owner, repo, number] = match;
    return {
      type: 'pr',
      owner,
      repo,
      number,
      branch: null,
      path: null,
      section: null,
      displayName: extractTitleText(title) || `PR #${number}`,
      fullRepo: `${owner}/${repo}`,
    };
  }

  // Check for Issue
  match = url.match(GITHUB_PATTERNS.issue);
  if (match) {
    const [, owner, repo, number] = match;
    return {
      type: 'issue',
      owner,
      repo,
      number,
      branch: null,
      path: null,
      section: null,
      displayName: extractTitleText(title) || `Issue #${number}`,
      fullRepo: `${owner}/${repo}`,
    };
  }

  // Check for Code (blob/tree)
  match = url.match(GITHUB_PATTERNS.code);
  if (match) {
    const [, owner, repo, , branch, path] = match;
    return {
      type: 'code',
      owner,
      repo,
      number: null,
      branch,
      path: path || null,
      section: null,
      displayName: path ? path.split('/').pop() : branch,
      fullRepo: `${owner}/${repo}`,
    };
  }

  // Check for Repo root
  match = url.match(GITHUB_PATTERNS.repo);
  if (match) {
    const [, owner, repo] = match;
    return {
      type: 'repo',
      owner,
      repo,
      number: null,
      branch: null,
      path: null,
      section: null,
      displayName: repo,
      fullRepo: `${owner}/${repo}`,
    };
  }

  // Check for Repo section (actions, settings, etc.)
  match = url.match(GITHUB_PATTERNS.repoSection);
  if (match) {
    const [, owner, repo, section] = match;
    return {
      type: 'other',
      owner,
      repo,
      number: null,
      branch: null,
      path: null,
      section,
      displayName: extractTitleText(title) || `${repo}/${section}`,
      fullRepo: `${owner}/${repo}`,
    };
  }

  // Generic GitHub URL (profile, settings, etc.)
  return {
    type: 'other',
    owner: null,
    repo: null,
    number: null,
    branch: null,
    path: null,
    section: null,
    displayName: extractTitleText(title) || 'GitHub',
    fullRepo: null,
  };
}

/**
 * Extract meaningful text from a GitHub tab title
 * GitHub titles are typically: "Title · Owner/Repo · GitHub" or "Title by Author · PR #123 · Owner/Repo"
 * @param {string} title
 * @returns {string}
 */
function extractTitleText(title) {
  if (!title) return '';

  // Remove common GitHub suffixes
  let cleaned = title
    .replace(/\s*·\s*GitHub\s*$/, '')
    .replace(/\s*[-·]\s*GitHub\s*$/, '');

  // For PR/Issue titles, extract just the title part (before " · Owner/Repo")
  const parts = cleaned.split(' · ');
  if (parts.length > 1) {
    // First part is usually the actual title
    return parts[0].trim();
  }

  return cleaned.trim();
}

/**
 * Get a label for the tab type
 * @param {string} type
 * @returns {string}
 */
export function getTypeLabel(type) {
  const labels = {
    pr: 'PR',
    issue: 'Issue',
    code: 'Code',
    repo: 'Repo',
    other: 'Other',
  };
  return labels[type] || 'Other';
}

/**
 * Get a CSS class for the tab type (for styling)
 * @param {string} type
 * @returns {string}
 */
export function getTypeClass(type) {
  return `type-${type}`;
}
