// Entry points: three Rovo actions (also exposed as MCP tools) and the
// resolver behind the Jira project page.
import Resolver from '@forge/resolver';
import {
  cleanProjectKey,
  getReleases,
  releaseReadiness,
  sprintReadiness,
  safely,
} from './service.js';

const NO_PROJECT = {
  error: 'Please give a valid Jira project key, for example "SHIP".',
};

// Prefer the key the user gave; fall back to the Jira page they are on.
function projectFrom(payload) {
  return (
    cleanProjectKey(payload.projectKey) ||
    cleanProjectKey(payload.context?.jira?.projectKey)
  );
}

export async function listReleases(payload) {
  const projectKey = projectFrom(payload);
  if (!projectKey) return NO_PROJECT;
  return safely(async () => ({
    project: projectKey,
    releases: await getReleases(projectKey),
  }));
}

export async function checkReleaseReadiness(payload) {
  const projectKey = projectFrom(payload);
  if (!projectKey) return NO_PROJECT;
  return safely(() => releaseReadiness(projectKey, payload.releaseName));
}

export async function checkSprintReadiness(payload) {
  const projectKey = projectFrom(payload);
  if (!projectKey) return NO_PROJECT;
  return safely(() => sprintReadiness(projectKey));
}

const resolver = new Resolver();

resolver.define('getReleases', ({ context }) => {
  const projectKey = cleanProjectKey(context.extension?.project?.key);
  if (!projectKey) return NO_PROJECT;
  return safely(async () => ({
    project: projectKey,
    releases: await getReleases(projectKey),
  }));
});

resolver.define('getReport', ({ payload, context }) => {
  const projectKey = cleanProjectKey(context.extension?.project?.key);
  if (!projectKey) return NO_PROJECT;
  return safely(() =>
    payload.scope === 'sprint'
      ? sprintReadiness(projectKey)
      : releaseReadiness(projectKey, payload.releaseName)
  );
});

export const pageResolver = resolver.getDefinitions();
