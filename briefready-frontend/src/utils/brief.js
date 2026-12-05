// Brief and checklist are generated from CONFIRMED details only.
// Anything unresolved reads "To be confirmed" — nothing is invented.
export const TBC = 'To be confirmed';
const lines = (arr) => (arr.length ? arr.join('\n') : TBC);

export const BRIEF_FIELDS = [
  ['overview', 'Project overview'],
  ['deliverables', 'Confirmed deliverables'],
  ['features', 'Required features'],
  ['constraints', 'Project constraints'],
  ['deadline', 'Deadline'],
  ['responsibilities', 'Responsibilities'],
  ['milestones', 'Milestones'],
  ['acceptance', 'Acceptance criteria'],
  ['pending', 'Pending decisions'],
  ['excluded', 'Explicitly excluded work'],
];

const confirmedIn = (p) => p.requirements.filter((r) => r.status === 'confirmed' && r.scope === 'included');

export function buildBrief(p) {
  const conf = confirmedIn(p);
  const by = (key) => conf.filter((r) => r.key === key);
  const deliverable = by('deliverable')[0];
  const pending = [
    ...p.requirements.filter((r) => ['missing', 'unclear', 'proposed', 'deferred', 'conflict'].includes(r.status)).map((r) => `- ${r.name}${r.status === 'conflict' ? ' (conflict)' : r.status === 'deferred' ? ' (deferred)' : r.status === 'proposed' ? ' (proposed — needs approval)' : r.value && r.status === 'unclear' ? ` (“${r.value}” needs clarifying)` : ''}`),
    ...(p.proposals || []).filter((x) => x.decision === 'pending').map((x) => `- Proposed by client reply, awaiting review: ${x.reqName}`),
  ];
  return {
    name: p.name,
    overview: deliverable
      ? `${p.name}: ${deliverable.value.toLowerCase()} based on the client's request. This brief lists only details the client has confirmed.`
      : TBC,
    deliverables: lines([...by('deliverable'), ...by('pages')].map((r) => `- ${r.value}`)),
    features: lines(conf.filter((r) => r.category === 'Features').map((r) => `- ${r.name}`)),
    constraints: lines(conf.filter((r) => r.category === 'Constraints').map((r) => `- ${r.name}: ${r.value}`)),
    deadline: by('deadline')[0] ? by('deadline')[0].value : TBC,
    responsibilities: lines(conf.filter((r) => ['content', 'responsibilities'].includes(r.key)).map((r) => `- ${r.name}: ${r.value}`)),
    milestones: lines(conf.filter((r) => r.key === 'milestones').map((r) => `- ${r.value}`)),
    acceptance: lines(conf.filter((r) => r.key === 'acceptance').map((r) => `- ${r.value}`)),
    pending: lines(pending),
    excluded: lines(p.requirements.filter((r) => r.scope === 'excluded').map((r) => `- ${r.name}`)),
  };
}

export function effectiveBrief(p) {
  const base = p.briefBase?.fields || buildBrief(p);
  return { ...base, name: p.name, ...(p.briefOverrides || {}) };
}

export function briefToText(fields) {
  const body = BRIEF_FIELDS.map(([k, label]) => `${label.toUpperCase()}\n${fields[k] || TBC}`).join('\n\n');
  return `PROJECT BRIEF: ${fields.name}\n\n${body}\n`;
}

export function buildChecklist(p) {
  const conf = confirmedIn(p);
  const items = [];
  conf.forEach((r) => {
    if (r.key === 'deliverable' || r.key === 'pages') items.push(`Deliver: ${r.value}`);
    else if (r.category === 'Features') items.push(`Build feature: ${r.name}`);
    else if (r.key === 'deadline') items.push(`Deliver by: ${r.value}`);
    else if (r.key === 'content' || r.key === 'responsibilities') items.push(`Responsibility: ${r.value || r.name}`);
    else if (r.category === 'Constraints') items.push(`Respect constraint: ${r.name} ${r.value}`);
  });
  p.requirements
    .filter((r) => ['missing', 'unclear', 'proposed', 'deferred', 'conflict'].includes(r.status))
    .forEach((r) => items.push(`Confirm with client: ${r.name}`));
  return items.length ? `DELIVERABLES CHECKLIST: ${p.name}\n\n${items.map((i) => `[ ] ${i}`).join('\n')}\n` : `DELIVERABLES CHECKLIST: ${p.name}\n\n${TBC}\n`;
}
