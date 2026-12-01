// Jira REST calls. All calls run as the invoking user, so Ship Check only
// ever sees issues that user is allowed to see.
import api, { route } from '@forge/api';

const ISSUE_FIELDS = [
  'summary',
  'status',
  'priority',
  'assignee',
  'issuetype',
  'issuelinks',
  'updated',
  'duedate',
];
const MAX_ISSUES = 500;

async function getJson(path) {
  const res = await api.asUser().requestJira(path, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    const err = new Error(`Jira returned ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export async function listVersions(projectKey) {
  return getJson(route`/rest/api/3/project/${projectKey}/versions`);
}

export async function searchIssues(jql, extraFields = []) {
  const fields = [...ISSUE_FIELDS, ...extraFields].join(',');
  const issues = [];
  let nextPageToken;
  do {
    const params = new URLSearchParams({ jql, fields, maxResults: '100' });
    if (nextPageToken) params.set('nextPageToken', nextPageToken);
    const page = await getJson(route`/rest/api/3/search/jql?${params}`);
    issues.push(...(page.issues || []));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && issues.length < MAX_ISSUES);
  return issues;
}

// The sprint field is a custom field whose id differs per site.
export async function getSprintFieldId() {
  const fields = await getJson(route`/rest/api/3/field`);
  const sprint = fields.find(
    (f) => f.schema?.custom === 'com.pyxis.greenhopper.jira:gh-sprint'
  );
  return sprint ? sprint.id : null;
}
