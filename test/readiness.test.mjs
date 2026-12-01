import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, normalizeIssue } from '../src/readiness.js';

const NOW = new Date('2026-12-10T12:00:00Z');

function issue(key, over = {}) {
  return {
    key,
    summary: `Summary ${key}`,
    type: 'Story',
    status: 'In Progress',
    statusCategory: 'indeterminate',
    priority: 'Medium',
    assignee: 'Dev',
    updated: '2026-12-09T12:00:00Z',
    duedate: null,
    blockedBy: [],
    ...over,
  };
}
const done = (key) => issue(key, { status: 'Done', statusCategory: 'done' });
const ids = (report) => report.findings.map((f) => f.id);

test('all done is GO with full score', () => {
  const r = analyze([done('A-1'), done('A-2')], { now: NOW, targetDate: '2026-12-20' });
  assert.equal(r.verdict, 'GO');
  assert.equal(r.score, 100);
  assert.equal(r.totals.percentDone, 100);
  assert.deepEqual(r.findings, []);
});

test('healthy open work far from the date is GO', () => {
  const r = analyze([done('A-1'), issue('A-2')], { now: NOW, targetDate: '2026-12-30' });
  assert.equal(r.verdict, 'GO');
  assert.equal(r.daysLeft, 19);
});

test('blocked work is a warning early and critical in the crunch window', () => {
  const blocked = issue('A-2', {
    blockedBy: [{ key: 'B-9', summary: 'x', done: false }],
  });
  const early = analyze([blocked], { now: NOW, targetDate: '2026-12-30' });
  assert.equal(early.verdict, 'CAUTION');
  assert.match(early.findings[0].issues[0].why, /B-9 \(outside this scope\)/);

  const late = analyze([blocked], { now: NOW, targetDate: '2026-12-12' });
  assert.equal(late.verdict, 'NO-GO');
  assert.equal(late.findings.find((f) => f.id === 'blocked').severity, 'critical');
});

test('a finished blocker does not count', () => {
  const r = analyze(
    [issue('A-2', { blockedBy: [{ key: 'B-9', summary: 'x', done: true }] })],
    { now: NOW, targetDate: '2026-12-30' }
  );
  assert.equal(r.verdict, 'GO');
});

test('overdue release with open work is NO-GO', () => {
  const r = analyze([issue('A-1'), done('A-2')], { now: NOW, targetDate: '2026-12-05' });
  assert.equal(r.verdict, 'NO-GO');
  assert.ok(ids(r).includes('overdue'));
  assert.match(r.summary, /overdue/);
});

test('overdue release with everything done is still GO', () => {
  const r = analyze([done('A-1')], { now: NOW, targetDate: '2026-12-05' });
  assert.equal(r.verdict, 'GO');
});

test('not-started work near the date is critical', () => {
  const todo = issue('A-1', { status: 'To Do', statusCategory: 'new' });
  assert.equal(analyze([todo], { now: NOW, targetDate: '2026-12-30' }).verdict, 'GO');
  const near = analyze([todo], { now: NOW, targetDate: '2026-12-12' });
  assert.equal(near.verdict, 'NO-GO');
  assert.ok(ids(near).includes('not-started'));
});

test('unassigned, stale, past-due and top-priority are flagged', () => {
  const r = analyze(
    [
      issue('A-1', { assignee: null }),
      issue('A-2', { updated: '2026-12-01T12:00:00Z' }),
      issue('A-3', { duedate: '2026-12-08' }),
      issue('A-4', { priority: 'Highest', type: 'Bug' }),
    ],
    { now: NOW, targetDate: '2026-12-30' }
  );
  assert.equal(r.verdict, 'CAUTION');
  assert.deepEqual(ids(r).sort(), ['past-due', 'stale', 'top-priority-open', 'unassigned']);
  assert.equal(r.score, 100 - 4 * 8);
});

test('missing target date adds an info finding and keeps verdict GO', () => {
  const r = analyze([issue('A-1')], { now: NOW, targetDate: null });
  assert.equal(r.verdict, 'GO');
  assert.deepEqual(ids(r), ['no-date']);
  assert.equal(r.daysLeft, null);
});

test('empty scope does not crash', () => {
  const r = analyze([], { now: NOW, targetDate: null });
  assert.equal(r.verdict, 'GO');
  assert.match(r.summary, /nothing to assess/);
});

test('findings list is capped but count is exact, score never below 0', () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    issue(`A-${i}`, { assignee: null, priority: 'Highest', duedate: '2026-12-01' })
  );
  const r = analyze(many, { now: NOW, targetDate: '2026-12-05' });
  const f = r.findings.find((x) => x.id === 'unassigned');
  assert.equal(f.count, 40);
  assert.equal(f.issues.length, 15);
  assert.equal(r.score, 0);
});

test('normalizeIssue reads Jira REST shape and only inward "is blocked by" links', () => {
  const n = normalizeIssue({
    key: 'A-1',
    fields: {
      summary: 'Do it',
      issuetype: { name: 'Bug' },
      status: { name: 'In Review', statusCategory: { key: 'indeterminate' } },
      priority: { name: 'High' },
      assignee: null,
      updated: '2026-12-09T10:00:00.000+0000',
      issuelinks: [
        {
          type: { inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: {
            key: 'B-1',
            fields: { summary: 'dep', status: { statusCategory: { key: 'new' } } },
          },
        },
        {
          type: { inward: 'is blocked by', outward: 'blocks' },
          outwardIssue: { key: 'C-1', fields: {} },
        },
        {
          type: { inward: 'relates to', outward: 'relates to' },
          inwardIssue: { key: 'D-1', fields: {} },
        },
      ],
    },
  });
  assert.equal(n.type, 'Bug');
  assert.equal(n.statusCategory, 'indeterminate');
  assert.equal(n.assignee, null);
  assert.deepEqual(n.blockedBy, [{ key: 'B-1', summary: 'dep', done: false }]);
});
