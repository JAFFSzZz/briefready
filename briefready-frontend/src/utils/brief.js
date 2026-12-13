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

const confirmedIn = (p) =>
  (p?.requirements || []).filter((r) => r.status === 'confirmed' && r.scope === 'included');

const norm = (val) => String(val || '').trim().toLowerCase();

function formatRequirementLine(r) {
  const name = String(r?.name || r?.key || 'Requirement').trim();
  const value = String(r?.value || '').trim();
  if (!value || value.toLowerCase() === name.toLowerCase()) {
    return `- ${name}`;
  }
  return `- ${name}: ${value}`;
}

function classifyConfirmedSection(r) {
  const cat = norm(r?.category);
  const key = norm(r?.key);

  if (cat === 'deliverables' || cat === 'pages' || key === 'deliverable' || key === 'deliverables' || key === 'pages') {
    return 'deliverables';
  }
  if (cat === 'constraints' || cat === 'dependencies' || key === 'budget' || key.startsWith('constraint')) {
    return 'constraints';
  }
  if (cat === 'deadline' || key === 'deadline') {
    return 'deadline';
  }
  if (
    cat === 'responsibilities' ||
    cat === 'content' ||
    cat === 'assets' ||
    ['content', 'responsibilities', 'brand_logo', 'hosting'].includes(key) ||
    key.startsWith('responsibilities:')
  ) {
    return 'responsibilities';
  }
  if (cat === 'milestones' || key === 'milestones') {
    return 'milestones';
  }
  if (cat === 'acceptance criteria' || cat === 'acceptance' || key === 'acceptance') {
    return 'acceptance';
  }
  // Features, Design & style, Scope, or any custom category fall under required features so nothing confirmed is lost
  return 'features';
}

export function buildBrief(p) {
  const conf = confirmedIn(p);
  const buckets = {
    deliverables: [],
    features: [],
    constraints: [],
    deadline: [],
    responsibilities: [],
    milestones: [],
    acceptance: [],
  };

  conf.forEach((r) => {
    const section = classifyConfirmedSection(r);
    buckets[section].push(r);
  });

  const deliverableSummary = buckets.deliverables[0] || conf[0] || null;
  const projectName = p?.name || 'Untitled Project';

  const pending = [
    ...(p?.requirements || [])
      .filter((r) => r.scope !== 'excluded' && ['missing', 'unclear', 'proposed', 'deferred', 'conflict'].includes(r.status))
      .map((r) => {
        const tag =
          r.status === 'conflict'
            ? ' (conflict)'
            : r.status === 'deferred'
              ? ' (deferred)'
              : r.status === 'proposed'
                ? ' (proposed — needs approval)'
                : r.value && r.status === 'unclear'
                  ? ` (“${r.value}” needs clarifying)`
                  : '';
        return `- ${r.name}${tag}`;
      }),
    ...(p?.proposals || [])
      .filter((x) => x.decision === 'pending')
      .map((x) => `- Proposed by client reply, awaiting review: ${x.reqName}`),
  ];

  const excluded = (p?.requirements || [])
    .filter((r) => r.scope === 'excluded')
    .map((r) => {
      const val = String(r.value || '').trim();
      if (val && val.toLowerCase() !== 'explicitly excluded by client' && val.toLowerCase() !== norm(r.name)) {
        return `- ${r.name}: ${val}`;
      }
      return `- ${r.name}`;
    });

  const confirmedConstraintLines = buckets.constraints.map(formatRequirementLine);
  const provisionalConstraintLines = (p?.requirements || [])
    .filter(
      (r) =>
        r.scope !== 'excluded' &&
        !(r.status === 'confirmed' && r.scope === 'included') &&
        classifyConfirmedSection(r) === 'constraints' &&
        String(r.value || '').trim()
    )
    .map((r) => {
      const base = formatRequirementLine(r);
      const tag = r.status === 'conflict' ? 'conflicting — needs clarification' : 'pending confirmation';
      return `${base} (${tag})`;
    });
  const allConstraintLines = [...confirmedConstraintLines, ...provisionalConstraintLines];

  const deadlineText = buckets.deadline.length
    ? buckets.deadline.map((r) => String(r.value || r.name).trim()).filter(Boolean).join('; ') || TBC
    : TBC;

  return {
    name: projectName,
    overview: deliverableSummary
      ? `${projectName}: ${(deliverableSummary.value || deliverableSummary.name).toLowerCase()} based strictly on confirmed client requirements.`
      : TBC,
    deliverables: lines(buckets.deliverables.map((r) => (r.value ? `- ${r.value}` : `- ${r.name}`))),
    features: lines(buckets.features.map(formatRequirementLine)),
    constraints: lines(allConstraintLines),
    deadline: deadlineText,
    responsibilities: lines(buckets.responsibilities.map(formatRequirementLine)),
    milestones: lines(buckets.milestones.map(formatRequirementLine)),
    acceptance: lines(buckets.acceptance.map(formatRequirementLine)),
    pending: lines(pending),
    excluded: lines(excluded),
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
    const section = classifyConfirmedSection(r);
    const label = r.value && norm(r.value) !== norm(r.name) ? `${r.name}: ${r.value}` : r.name || r.value;
    if (section === 'deliverables') items.push(`Deliver: ${r.value || r.name}`);
    else if (section === 'features') items.push(`Build feature: ${label}`);
    else if (section === 'deadline') items.push(`Deliver by: ${r.value || r.name}`);
    else if (section === 'responsibilities') items.push(`Responsibility: ${label}`);
    else if (section === 'constraints') items.push(`Respect constraint: ${label}`);
    else if (section === 'milestones') items.push(`Complete milestone: ${r.value || r.name}`);
    else if (section === 'acceptance') items.push(`Verify acceptance: ${r.value || r.name}`);
  });

  (p?.requirements || [])
    .filter((r) => r.scope !== 'excluded' && ['missing', 'unclear', 'proposed', 'deferred', 'conflict'].includes(r.status))
    .forEach((r) => items.push(`Confirm with client: ${r.name}`));

  const projectName = p?.name || 'Untitled Project';
  return items.length
    ? `DELIVERABLES CHECKLIST: ${projectName}\n\n${items.map((i) => `[ ] ${i}`).join('\n')}\n`
    : `DELIVERABLES CHECKLIST: ${projectName}\n\n${TBC}\n`;
}
