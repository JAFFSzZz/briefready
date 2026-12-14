/**
 * Normalize a project object into safe collections and ScopeGuard status values
 * so missing or partial legacy/demo fields never throw while rendering ScopeGuard.
 */
export function buildScopeGuardData(project) {
  const requirements = Array.isArray(project?.requirements) ? project.requirements : [];
  const proposals = Array.isArray(project?.proposals) ? project.proposals : [];

  const items = { included: [], pending: [], excluded: [] };

  requirements.forEach((r) => {
    if (!r || r.status === 'missing') return;
    const bucket = items[r.scope];
    if (!bucket) return;
    bucket.push({
      id: r.id,
      name: r.name,
      value: r.value,
      status: r.status,
      scope: r.scope,
      category: r.category || 'Uncategorized',
      evidence: Array.isArray(r.evidence) ? r.evidence : [],
      explanation: r.explanation || '',
    });
  });

  proposals
    .filter((p) => p && p.decision === 'pending' && p.type === 'Add')
    .forEach((p) => {
      items.pending.push({
        id: p.id,
        name: p.reqName,
        value: p.proposedValue,
        status: 'unclear',
        scope: 'pending',
        category: p.category || 'Uncategorized',
        proposed: true,
        evidence: p.quote
          ? [{ messageId: p.messageId, quote: p.quote, start: p.start, end: p.end }]
          : [],
        explanation: 'New request from a client reply. Remains outside confirmed scope until accepted.',
      });
    });

  const categories = [...new Set(Object.values(items).flat().map((i) => i.category).filter(Boolean))];
  const missingCount = requirements.filter((r) => r && r.status === 'missing').length;

  const rawCheck = project?.scopeCheck && typeof project.scopeCheck === 'object' ? project.scopeCheck : null;
  const scopeCheckIssues = Array.isArray(rawCheck?.issues) ? rawCheck.issues : [];
  const scopeCheckOk = rawCheck
    ? typeof rawCheck.ok === 'boolean'
      ? rawCheck.ok
      : scopeCheckIssues.length === 0
    : true;

  const scopeCheck = rawCheck
    ? {
        ok: scopeCheckOk,
        issues: scopeCheckIssues,
        summary: typeof rawCheck.summary === 'string' ? rawCheck.summary : '',
        source: typeof rawCheck.source === 'string' ? rawCheck.source : '',
      }
    : null;

  return {
    requirements,
    proposals,
    items,
    categories,
    missingCount,
    scopeCheck,
    scopeCheckOk,
    scopeCheckIssues,
  };
}
