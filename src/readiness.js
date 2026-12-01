// Pure readiness logic. No Forge or network imports, so it is unit-testable.

export const DEFAULTS = { staleDays: 5, crunchDays: 3 };

const DAY_MS = 24 * 60 * 60 * 1000;
const TOP_PRIORITIES = new Set(['highest', 'blocker', 'critical']);
const MAX_LISTED = 15;

// Turn a raw Jira REST issue into the small shape the rules need.
export function normalizeIssue(raw) {
  const f = raw.fields || {};
  const blockedBy = (f.issuelinks || [])
    .filter(
      (l) => l.inwardIssue && /blocked by/i.test((l.type && l.type.inward) || '')
    )
    .map((l) => ({
      key: l.inwardIssue.key,
      summary: l.inwardIssue.fields?.summary || '',
      done: l.inwardIssue.fields?.status?.statusCategory?.key === 'done',
    }));
  return {
    key: raw.key,
    summary: f.summary || '',
    type: f.issuetype?.name || 'Issue',
    status: f.status?.name || 'Unknown',
    statusCategory: f.status?.statusCategory?.key || 'new',
    priority: f.priority?.name || 'None',
    assignee: f.assignee?.displayName || null,
    updated: f.updated || null,
    duedate: f.duedate || null,
    blockedBy,
  };
}

function daysBetween(from, to) {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}

function finding(id, severity, title, detail, items) {
  return {
    id,
    severity,
    title,
    detail,
    count: items.length,
    issues: items.slice(0, MAX_LISTED),
  };
}

function entry(issue, why) {
  return { key: issue.key, summary: issue.summary, why };
}

/**
 * Analyze a release or sprint.
 * @param issues normalized issues in scope
 * @param opts   { now: Date, targetDate: 'YYYY-MM-DD' | ISO string | null, staleDays, crunchDays }
 */
export function analyze(issues, opts = {}) {
  const now = opts.now || new Date();
  const staleDays = opts.staleDays ?? DEFAULTS.staleDays;
  const crunchDays = opts.crunchDays ?? DEFAULTS.crunchDays;
  const target = opts.targetDate ? new Date(opts.targetDate) : null;
  const daysLeft = target ? daysBetween(now, target) : null;
  const overdue = daysLeft !== null && daysLeft < 0;
  const inCrunch = daysLeft !== null && daysLeft <= crunchDays;
  // Rules that are only a warning early on become blockers close to the date.
  const timeSensitive = inCrunch ? 'critical' : 'warning';

  const open = issues.filter((i) => i.statusCategory !== 'done');
  const done = issues.length - open.length;
  const findings = [];

  if (overdue && open.length > 0) {
    findings.push(
      finding(
        'overdue',
        'critical',
        'Target date has passed with open work',
        `The target date was ${-daysLeft} day(s) ago and ${open.length} issue(s) are still open.`,
        open.map((i) => entry(i, `still ${i.status}`))
      )
    );
  }

  const blocked = open
    .map((i) => ({ i, blockers: i.blockedBy.filter((b) => !b.done) }))
    .filter((x) => x.blockers.length > 0);
  if (blocked.length > 0) {
    const scopeKeys = new Set(issues.map((i) => i.key));
    findings.push(
      finding(
        'blocked',
        timeSensitive,
        'Work is blocked by unfinished issues',
        'These issues cannot be completed until the issues blocking them are done.',
        blocked.map(({ i, blockers }) =>
          entry(
            i,
            'blocked by ' +
              blockers
                .map((b) => b.key + (scopeKeys.has(b.key) ? '' : ' (outside this scope)'))
                .join(', ')
          )
        )
      )
    );
  }

  const top = open.filter((i) => TOP_PRIORITIES.has(i.priority.toLowerCase()));
  if (top.length > 0) {
    findings.push(
      finding(
        'top-priority-open',
        timeSensitive,
        'Top-priority issues are still open',
        'Highest-priority work is not finished yet.',
        top.map((i) => entry(i, `${i.priority} ${i.type}, ${i.status}`))
      )
    );
  }

  const notStarted = open.filter((i) => i.statusCategory === 'new');
  if (inCrunch && !overdue && notStarted.length > 0) {
    findings.push(
      finding(
        'not-started',
        'critical',
        'Issues not started this close to the date',
        `${daysLeft} day(s) left and these issues have not been started.`,
        notStarted.map((i) => entry(i, `still ${i.status}`))
      )
    );
  }

  const unassigned = open.filter((i) => !i.assignee);
  if (unassigned.length > 0) {
    findings.push(
      finding(
        'unassigned',
        'warning',
        'Open issues have no owner',
        'Nobody is assigned, so nobody is accountable for finishing them.',
        unassigned.map((i) => entry(i, 'unassigned'))
      )
    );
  }

  const stale = open.filter(
    (i) =>
      i.statusCategory === 'indeterminate' &&
      i.updated &&
      daysBetween(new Date(i.updated), now) >= staleDays
  );
  if (stale.length > 0) {
    findings.push(
      finding(
        'stale',
        'warning',
        'In-progress issues have gone quiet',
        `In progress but not updated for ${staleDays}+ days.`,
        stale.map((i) =>
          entry(i, `no update for ${daysBetween(new Date(i.updated), now)} days`)
        )
      )
    );
  }

  const pastDue = open.filter(
    (i) => i.duedate && daysBetween(new Date(i.duedate), now) > 0
  );
  if (pastDue.length > 0) {
    findings.push(
      finding(
        'past-due',
        'warning',
        'Issues are past their own due date',
        'These issues missed the due date set on them.',
        pastDue.map((i) => entry(i, `was due ${i.duedate}`))
      )
    );
  }

  if (!target && issues.length > 0) {
    findings.push(
      finding(
        'no-date',
        'info',
        'No target date is set',
        'Without a release or sprint end date, time-based checks are skipped.',
        []
      )
    );
  }

  const penalty = findings.reduce((sum, f) => {
    if (f.severity === 'critical') return sum + Math.min(40, 20 + 5 * (f.count - 1));
    if (f.severity === 'warning') return sum + Math.min(20, 8 + 2 * (f.count - 1));
    return sum;
  }, 0);
  const score = Math.max(0, 100 - penalty);

  let verdict = 'GO';
  if (findings.some((f) => f.severity === 'critical')) verdict = 'NO-GO';
  else if (findings.some((f) => f.severity === 'warning')) verdict = 'CAUTION';

  const percentDone = issues.length ? Math.round((done / issues.length) * 100) : 0;

  return {
    verdict,
    score,
    summary: buildSummary(verdict, issues.length, open.length, daysLeft, findings),
    totals: { issues: issues.length, done, open: open.length, percentDone },
    targetDate: opts.targetDate || null,
    daysLeft,
    findings,
  };
}

function buildSummary(verdict, total, openCount, daysLeft, findings) {
  if (total === 0) return 'No issues found in this scope, so there is nothing to assess.';
  const when =
    daysLeft === null
      ? 'no target date set'
      : daysLeft < 0
        ? `${-daysLeft} day(s) overdue`
        : `${daysLeft} day(s) left`;
  const reasons = findings
    .filter((f) => f.severity !== 'info')
    .map((f) => `${f.title.toLowerCase()} (${f.count})`);
  const base = `${verdict}: ${total - openCount} of ${total} issues done, ${when}.`;
  if (reasons.length === 0) {
    return openCount === 0
      ? `${base} Everything in scope is complete.`
      : `${base} Remaining work has no risk signals.`;
  }
  return `${base} Risks: ${reasons.join('; ')}.`;
}
