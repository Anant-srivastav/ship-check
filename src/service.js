// Glue between Jira data and the readiness rules. Used by both the Rovo
// actions / MCP tools (index.js) and the project page resolver.
import { analyze, normalizeIssue } from './readiness.js';
import { listVersions, searchIssues, getSprintFieldId } from './jira.js';

const PROJECT_KEY = /^[A-Za-z][A-Za-z0-9_]{1,19}$/;

export function cleanProjectKey(value) {
  const key = String(value || '').trim().toUpperCase();
  return PROJECT_KEY.test(key) ? key : null;
}

function jqlString(value) {
  return '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

export async function getReleases(projectKey) {
  const versions = await listVersions(projectKey);
  return versions
    .filter((v) => !v.released && !v.archived)
    .map((v) => ({
      name: v.name,
      releaseDate: v.releaseDate || null,
      overdue: Boolean(v.overdue),
      description: v.description || '',
    }))
    .sort((a, b) => (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999'));
}

export async function releaseReadiness(projectKey, releaseName) {
  const releases = await getReleases(projectKey);
  if (releases.length === 0) {
    return { error: `Project ${projectKey} has no unreleased versions.` };
  }
  const wanted = String(releaseName || '').trim().toLowerCase();
  const release = wanted
    ? releases.find((r) => r.name.toLowerCase() === wanted) ||
      releases.find((r) => r.name.toLowerCase().includes(wanted))
    : releases[0];
  if (!release) {
    return {
      error: `No unreleased version matching "${releaseName}" in ${projectKey}.`,
      availableReleases: releases.map((r) => r.name),
    };
  }
  const raw = await searchIssues(
    `project = ${projectKey} AND fixVersion = ${jqlString(release.name)}`
  );
  const report = analyze(raw.map(normalizeIssue), { targetDate: release.releaseDate });
  return { scope: 'release', project: projectKey, name: release.name, ...report };
}

export async function sprintReadiness(projectKey) {
  const sprintField = await getSprintFieldId();
  const raw = await searchIssues(
    `project = ${projectKey} AND sprint in openSprints()`,
    sprintField ? [sprintField] : []
  );
  if (raw.length === 0) {
    return { error: `Project ${projectKey} has no issues in an active sprint.` };
  }
  let sprint = null;
  if (sprintField) {
    for (const issue of raw) {
      sprint = (issue.fields[sprintField] || []).find((s) => s.state === 'active');
      if (sprint) break;
    }
  }
  const report = analyze(raw.map(normalizeIssue), { targetDate: sprint?.endDate || null });
  return {
    scope: 'sprint',
    project: projectKey,
    name: sprint?.name || 'Active sprint',
    ...report,
  };
}

// Turn thrown Jira errors into a message an agent can relay to the user.
export async function safely(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e.status === 404 || e.status === 400) {
      return { error: 'Project not found, or you do not have access to it.' };
    }
    if (e.status === 401 || e.status === 403) {
      return { error: 'You do not have permission to view this project in Jira.' };
    }
    console.error('Ship Check failed', e);
    return { error: 'Ship Check could not read Jira right now. Please try again.' };
  }
}
