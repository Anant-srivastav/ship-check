import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Heading,
  Inline,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const SPRINT = { label: 'Active sprint', value: '__sprint__' };
const VERDICT_LOOK = { GO: 'success', CAUTION: 'moved', 'NO-GO': 'removed' };
const SEVERITY_LOOK = { critical: 'error', warning: 'warning', info: 'information' };

const Finding = ({ finding }) => (
  <SectionMessage
    appearance={SEVERITY_LOOK[finding.severity]}
    title={finding.count ? `${finding.title} (${finding.count})` : finding.title}
  >
    <Stack space="space.050">
      <Text>{finding.detail}</Text>
      {finding.issues.map((issue) => (
        <Text key={issue.key}>
          <Link href={`/browse/${issue.key}`} openNewTab>
            {issue.key}
          </Link>{' '}
          {issue.summary} — {issue.why}
        </Text>
      ))}
      {finding.count > finding.issues.length && (
        <Text>…and {finding.count - finding.issues.length} more.</Text>
      )}
    </Stack>
  </SectionMessage>
);

const Report = ({ report }) => (
  <Stack space="space.200">
    <Inline space="space.150" alignBlock="center">
      <Lozenge appearance={VERDICT_LOOK[report.verdict]} isBold>
        {report.verdict}
      </Lozenge>
      <Heading as="h3">
        {report.name} · confidence {report.score}/100
      </Heading>
    </Inline>
    <Text>{report.summary}</Text>
    <Box>
      <Text>
        {report.totals.done} of {report.totals.issues} issues done ({report.totals.percentDone}%)
      </Text>
      <ProgressBar value={report.totals.percentDone / 100} ariaLabel="Issues done" />
    </Box>
    {report.findings.length === 0 && report.totals.issues > 0 && (
      <SectionMessage appearance="success" title="No risk signals found">
        <Text>Nothing in this scope looks likely to stop you shipping.</Text>
      </SectionMessage>
    )}
    {report.findings.map((f) => (
      <Finding key={f.id} finding={f} />
    ))}
  </Stack>
);

const App = () => {
  const [options, setOptions] = useState(null);
  const [selected, setSelected] = useState(null);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    invoke('getReleases').then((res) => {
      if (res.error) {
        setError(res.error);
        setOptions([SPRINT]);
        return;
      }
      const releases = res.releases.map((r) => ({
        label: r.releaseDate ? `${r.name} (due ${r.releaseDate})` : r.name,
        value: r.name,
      }));
      setOptions([...releases, SPRINT]);
      setSelected(releases[0] || SPRINT);
    });
  }, []);

  useEffect(() => {
    if (!selected) return;
    setLoading(true);
    setError(null);
    setReport(null);
    const payload =
      selected.value === SPRINT.value
        ? { scope: 'sprint' }
        : { scope: 'release', releaseName: selected.value };
    invoke('getReport', payload).then((res) => {
      if (res.error) setError(res.error);
      else setReport(res);
      setLoading(false);
    });
  }, [selected]);

  if (!options) return <Spinner label="Loading releases" />;

  return (
    <Stack space="space.300">
      <Text>
        Can this release or sprint ship with confidence? Pick a scope to see the verdict and
        the reasons behind it. You can also ask the Ship Check agent in Rovo Chat.
      </Text>
      <Box xcss={{ maxWidth: '400px' }}>
        <Select
          options={options}
          value={selected}
          onChange={setSelected}
          placeholder="Choose a release or sprint"
        />
      </Box>
      {loading && <Spinner label="Checking readiness" />}
      {error && (
        <SectionMessage appearance="information" title="Nothing to check yet">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {report && <Report report={report} />}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
