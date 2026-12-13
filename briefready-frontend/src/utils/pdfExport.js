import { jsPDF } from 'jspdf';
import { BRIEF_FIELDS, TBC, buildChecklist, effectiveBrief } from './brief.js';
import { computeReadiness, openQuestions, projectStatus } from './project.js';
import { load } from './storage.js';
import { formatDate } from './helpers.js';

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 18;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const TOP_Y = 24;
const BOTTOM_Y = 276;

const COLORS = {
  obsidian: [17, 17, 21],
  charcoal: [34, 34, 42],
  crimson: [242, 29, 54],
  crimsonDark: [185, 20, 42],
  crimsonTint: [254, 241, 243],
  emerald: [16, 138, 86],
  emeraldTint: [236, 250, 243],
  amber: [168, 107, 10],
  amberTint: [254, 247, 232],
  slate: [90, 90, 102],
  muted: [120, 120, 134],
  border: [222, 222, 232],
  surface: [247, 247, 250],
  white: [255, 255, 255],
};

/**
 * Normalize untrusted user strings into plain, PDF-safe WinAnsi text.
 * Never interprets HTML and prevents standard-font mojibake on smart quotes or dashes.
 */
export function sanitizePdfText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u20B9\s*/g, 'INR ')
    .replace(/\u20AC\s*/g, 'EUR ')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/[\u2022\u25CF]/g, '-')
    .replace(/\u00A0/g, ' ')
    // Strip control characters except newline and tab
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    // Replace remaining characters outside WinAnsi/Latin-1 range cleanly
    .replace(/[^\x09\x0A\x20-\xFF]/g, '');
}

/**
 * Build a readable, filesystem-safe PDF filename from the project name.
 */
export function buildPdfFilename(projectName) {
  const clean = sanitizePdfText(projectName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return `${clean || 'breifley-project'}-brief.pdf`;
}

function readChecklistCompletionMap(projectId, providedState) {
  if (providedState && typeof providedState === 'object') return providedState;
  if (!projectId) return {};
  return load(`checklist_${projectId}`, {});
}

function parseChecklistItems(project, providedState) {
  const raw = buildChecklist(project);
  const checkedMap = readChecklistCompletionMap(project?.id, providedState);
  return raw
    .split('\n')
    .filter((l) => l.startsWith('[ ] '))
    .map((l, idx) => ({
      text: l.slice(4),
      completed: Boolean(checkedMap[`${project?.id}-${idx}`]),
    }));
}

function createWriter(doc) {
  let y = TOP_Y;

  function addNewPage() {
    doc.addPage();
    y = TOP_Y;
  }

  function ensureSpace(heightNeeded) {
    if (y + heightNeeded > BOTTOM_Y) {
      addNewPage();
      return true;
    }
    return false;
  }

  function setFill(rgb) {
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
  }

  function setDraw(rgb) {
    doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
  }

  function setTextColor(rgb) {
    doc.setTextColor(rgb[0], rgb[1], rgb[2]);
  }

  function drawSectionHeader(num, title, subtitle = '') {
    const subLines = subtitle ? doc.splitTextToSize(sanitizePdfText(subtitle), CONTENT_W) : [];
    const needed = 16 + subLines.length * 4.5;
    ensureSpace(needed);

    setFont(doc, 'bold', 8.5);
    setTextColor(COLORS.crimson);
    doc.text(`SECTION ${num}`, MARGIN_X, y);
    y += 5;

    setFont(doc, 'bold', 14);
    setTextColor(COLORS.obsidian);
    doc.text(sanitizePdfText(title), MARGIN_X, y);
    y += 2.5;

    setDraw(COLORS.crimson);
    doc.setLineWidth(0.6);
    doc.line(MARGIN_X, y, MARGIN_X + 18, y);
    setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X + 18, y, MARGIN_X + CONTENT_W, y);
    y += 5;

    if (subLines.length) {
      setFont(doc, 'normal', 9.2);
      setTextColor(COLORS.slate);
      doc.text(subLines, MARGIN_X, y);
      y += subLines.length * 4.4 + 2;
    }
    y += 2;
  }

  function drawBadge(x, topY, label, fg, bg) {
    const clean = sanitizePdfText(label);
    setFont(doc, 'bold', 7.5);
    const padX = 2.6;
    const textW = doc.getTextWidth(clean);
    const w = textW + padX * 2;
    const h = 4.8;
    setFill(bg);
    doc.roundedRect(x, topY, w, h, 1.2, 1.2, 'F');
    setTextColor(fg);
    doc.text(clean, x + padX, topY + 3.4);
    return w;
  }

  /**
   * Render a wrapped text block inside a bordered card, automatically splitting across
   * pages if a single long requirement/brief section/quotation exceeds remaining space.
   */
  function drawTitledTextCard({ title, badge, body, accentColor = COLORS.border, mutedBody = false }) {
    const cleanTitle = sanitizePdfText(title);
    const bodyText = sanitizePdfText(body) || TBC;
    const bodyWidth = CONTENT_W - 10;

    setFont(doc, 'bold', 10);
    const titleLines = doc.splitTextToSize(cleanTitle, CONTENT_W - 44);
    setFont(doc, mutedBody ? 'italic' : 'normal', 9.5);
    const allLines = doc.splitTextToSize(bodyText, bodyWidth);
    const lineH = 4.5;

    // Ensure at least header + first few lines start cleanly together
    const minChunkLines = Math.min(allLines.length, 4);
    const headerH = 5.2 + titleLines.length * 4.4;
    ensureSpace(headerH + minChunkLines * lineH + 4.5);

    let lineIdx = 0;
    let firstSlice = true;

    while (lineIdx < allLines.length) {
      const availableH = BOTTOM_Y - y;
      const topOverhead = firstSlice ? headerH + 2.2 : 6.2;
      const maxLines = Math.max(1, Math.floor((availableH - topOverhead - 3) / lineH));
      const slice = allLines.slice(lineIdx, lineIdx + maxLines);
      const boxH = topOverhead + slice.length * lineH + 2.2;

      setFill(COLORS.white);
      setDraw(COLORS.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(MARGIN_X, y, CONTENT_W, boxH, 1.8, 1.8, 'FD');

      setFill(accentColor);
      doc.rect(MARGIN_X, y + 1.2, 1.4, boxH - 2.4, 'F');

      let innerY = y + 5.0;
      if (firstSlice) {
        setFont(doc, 'bold', 10);
        setTextColor(COLORS.obsidian);
        doc.text(titleLines, MARGIN_X + 5, innerY);
        if (badge) {
          setFont(doc, 'bold', 7.5);
          const bw = doc.getTextWidth(sanitizePdfText(badge.label)) + 5.2;
          drawBadge(MARGIN_X + CONTENT_W - bw - 4, y + 2.4, badge.label, badge.fg, badge.bg);
        }
        innerY += titleLines.length * 4.4 + 1.4;
      } else {
        setFont(doc, 'italic', 7.8);
        setTextColor(COLORS.muted);
        doc.text(`${cleanTitle.slice(0, 55)} (continued)`, MARGIN_X + 5, innerY - 0.8);
        innerY += 3.8;
      }

      setFont(doc, mutedBody ? 'italic' : 'normal', 9.5);
      setTextColor(mutedBody ? COLORS.amber : COLORS.charcoal);
      doc.text(slice, MARGIN_X + 5, innerY);

      y += boxH + 2.6;
      lineIdx += slice.length;
      firstSlice = false;

      if (lineIdx < allLines.length) {
        addNewPage();
      }
    }
  }

  return {
    getY: () => y,
    setY: (next) => { y = next; },
    advance: (dy) => { y += dy; },
    addNewPage,
    ensureSpace,
    setFill,
    setDraw,
    setTextColor,
    drawSectionHeader,
    drawBadge,
    drawTitledTextCard,
  };
}

function setFont(doc, style, size) {
  doc.setFont('helvetica', style);
  doc.setFontSize(size);
}

function scopeBadgeForStatus(status, scope) {
  if (scope === 'excluded') return { label: 'Excluded', fg: COLORS.crimsonDark, bg: COLORS.crimsonTint };
  if (status === 'conflict') return { label: 'Conflict', fg: COLORS.crimsonDark, bg: COLORS.crimsonTint };
  if (status === 'confirmed' && scope === 'included') {
    return { label: 'Confirmed', fg: COLORS.emerald, bg: COLORS.emeraldTint };
  }
  const label = status ? status[0].toUpperCase() + status.slice(1) : 'Pending';
  return { label, fg: COLORS.amber, bg: COLORS.amberTint };
}

function classifyEvidenceRequirement(req) {
  if (req?.scope === 'excluded') {
    return { label: 'Excluded', fg: COLORS.crimsonDark, bg: COLORS.crimsonTint, accent: COLORS.crimsonDark };
  }
  if (req?.status === 'conflict') {
    return { label: 'Conflict', fg: COLORS.crimsonDark, bg: COLORS.crimsonTint, accent: COLORS.crimson };
  }
  if (req?.status === 'confirmed' && req?.scope === 'included') {
    return { label: 'Confirmed', fg: COLORS.emerald, bg: COLORS.emeraldTint, accent: COLORS.emerald };
  }
  if (req?.status === 'deferred') {
    return { label: 'Deferred (Pending)', fg: COLORS.amber, bg: COLORS.amberTint, accent: COLORS.amber };
  }
  if (req?.status === 'proposed') {
    return { label: 'Proposed (Pending)', fg: COLORS.amber, bg: COLORS.amberTint, accent: COLORS.amber };
  }
  if (req?.status === 'unclear') {
    return { label: 'Unclear (Pending)', fg: COLORS.amber, bg: COLORS.amberTint, accent: COLORS.amber };
  }
  return { label: 'Pending', fg: COLORS.amber, bg: COLORS.amberTint, accent: COLORS.amber };
}

/**
 * Compile Evidence Appendix entries directly from saved requirements & evidence records.
 * Deduplicates identical quotations while preserving all linked requirements and their
 * scope/status classification (confirmed, pending, conflicting, excluded).
 */
export function buildEvidenceAppendixEntries(requirements = [], messages = []) {
  const msgLabelMap = new Map((messages || []).map((m) => [m.id, m.type === 'original' ? 'Original Request' : 'Client Reply']));
  const byQuoteKey = new Map();

  (requirements || []).forEach((r) => {
    const evList = Array.isArray(r?.evidence) ? r.evidence : [];
    const cls = classifyEvidenceRequirement(r);
    evList.forEach((ev) => {
      const quote = sanitizePdfText(ev?.quote).trim();
      if (!quote) return;
      const messageId = sanitizePdfText(ev.messageId || 'msg_1');
      const start = Number.isInteger(ev.start) ? ev.start : null;
      const end = Number.isInteger(ev.end) ? ev.end : null;
      const dedupeKey = `${messageId}::${start ?? ''}::${end ?? ''}::${quote.toLowerCase()}`;

      let entry = byQuoteKey.get(dedupeKey);
      if (!entry) {
        entry = {
          quote,
          messageId,
          msgType: msgLabelMap.get(ev.messageId) || '',
          start,
          end,
          conflicting: ev.role === 'conflicting',
          reqRefs: [],
          primaryClass: cls,
        };
        byQuoteKey.set(dedupeKey, entry);
      } else if (ev.role === 'conflicting') {
        entry.conflicting = true;
      }

      const refId = sanitizePdfText(r.id || r.key || r.name || 'Req');
      if (!entry.reqRefs.some((ref) => ref.id === refId && ref.name === sanitizePdfText(r.name))) {
        entry.reqRefs.push({
          id: sanitizePdfText(r.id || ''),
          name: sanitizePdfText(r.name || 'Requirement'),
          classification: cls.label,
          cls,
        });
      }
    });
  });

  return Array.from(byQuoteKey.values()).map((entry) => {
    const title = entry.reqRefs
      .map((ref) => `${ref.id ? `${ref.id} - ` : ''}${ref.name}`)
      .join(' | ');
    const classifications = Array.from(new Set(entry.reqRefs.map((ref) => ref.classification)));
    const badge = entry.conflicting
      ? { label: 'Conflict Quote', fg: COLORS.crimsonDark, bg: COLORS.crimsonTint }
      : classifications.length === 1
        ? { label: entry.reqRefs[0].cls.label, fg: entry.reqRefs[0].cls.fg, bg: entry.reqRefs[0].cls.bg }
        : { label: 'Multiple Scopes', fg: COLORS.obsidian, bg: COLORS.surface };
    const accent = entry.conflicting
      ? COLORS.crimson
      : classifications.length === 1
        ? entry.reqRefs[0].cls.accent
        : COLORS.charcoal;

    return {
      ...entry,
      title,
      classificationSummary: classifications.join(', '),
      badge,
      accent,
    };
  });
}

/**
 * Build a multi-page BREIFLEY jsPDF document strictly from existing saved project data.
 * Never mutates `project` or invokes AI endpoints.
 */
export function buildProjectPdf(project, options = {}) {
  if (!project || typeof project !== 'object') {
    throw new Error('A valid project object is required to export a PDF.');
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const w = createWriter(doc);

  const exportDateStr = sanitizePdfText(options.exportDate || formatDate(new Date().toISOString()) || new Date().toISOString().slice(0, 10));
  const projectName = sanitizePdfText(project.name || 'Untitled Project');
  const category = sanitizePdfText(project.category || 'General');
  const statusInfo = projectStatus(project);
  const readiness = computeReadiness(project);
  const requirements = Array.isArray(project.requirements) ? project.requirements : [];
  const proposals = Array.isArray(project.proposals) ? project.proposals : [];
  const messages = Array.isArray(project.messages) ? project.messages : [];
  const briefFields = effectiveBrief(project);

  // Categorize requirements for Cover summary & Scope Breakdown
  const confirmedIncluded = requirements.filter((r) => r.status === 'confirmed' && r.scope === 'included');
  const conflictingReqs = requirements.filter((r) => r.status === 'conflict');
  const excludedReqs = requirements.filter((r) => r.scope === 'excluded');
  const pendingReqs = requirements.filter(
    (r) => r.scope !== 'excluded' && r.status !== 'conflict' && !(r.status === 'confirmed' && r.scope === 'included')
  );
  const pendingReplyAdds = proposals.filter((p) => p.decision === 'pending' && p.type === 'Add');

  // ==================== 1. COVER PAGE ====================
  setFont(doc, 'bold', 20);
  const coverNameLines = doc.splitTextToSize(projectName, CONTENT_W - 14);
  const bannerH = Math.max(46, 30 + coverNameLines.length * 8.5);

  w.setFill(COLORS.obsidian);
  doc.rect(0, 0, PAGE_W, bannerH, 'F');
  w.setFill(COLORS.crimson);
  doc.rect(0, bannerH, PAGE_W, 2.2, 'F');

  setFont(doc, 'bold', 9.5);
  w.setTextColor(COLORS.crimson);
  doc.text('BREIFLEY', MARGIN_X, 14);
  setFont(doc, 'normal', 9.5);
  w.setTextColor([190, 190, 204]);
  doc.text('·  CLIENT SCOPE & PROJECT BRIEF', MARGIN_X + doc.getTextWidth('BREIFLEY') + 3, 14);

  setFont(doc, 'bold', 20);
  w.setTextColor(COLORS.white);
  doc.text(coverNameLines.slice(0, 5), MARGIN_X, 27);

  w.setY(bannerH + 12);

  // Project Metadata Table
  const metaRows = [
    ['Project Name', projectName],
    ['Category', category],
    ['Project Status', sanitizePdfText(statusInfo?.label || 'Active')],
    ['Scope Readiness', `${readiness.score}/100 (${sanitizePdfText(readiness.riskLabel)})`],
    ['Export Date', exportDateStr],
  ];

  const metaBoxStart = w.getY();
  let metaCursor = metaBoxStart + 6;
  const labelColW = 42;
  const valColW = CONTENT_W - labelColW - 10;
  const preparedMeta = metaRows.map(([k, v]) => {
    setFont(doc, 'normal', 9.5);
    const lines = doc.splitTextToSize(sanitizePdfText(v), valColW);
    return { k, lines, rowH: Math.max(6.5, lines.length * 4.6 + 2.4) };
  });
  const totalMetaH = preparedMeta.reduce((sum, r) => sum + r.rowH, 0) + 8;

  w.setFill(COLORS.surface);
  w.setDraw(COLORS.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN_X, metaBoxStart, CONTENT_W, totalMetaH, 2.2, 2.2, 'FD');

  preparedMeta.forEach((row, idx) => {
    setFont(doc, 'bold', 9);
    w.setTextColor(COLORS.slate);
    doc.text(row.k, MARGIN_X + 5, metaCursor);
    setFont(doc, 'normal', 9.5);
    w.setTextColor(COLORS.obsidian);
    doc.text(row.lines, MARGIN_X + 5 + labelColW, metaCursor);
    metaCursor += row.rowH;
    if (idx < preparedMeta.length - 1) {
      w.setDraw(COLORS.border);
      doc.setLineWidth(0.15);
      doc.line(MARGIN_X + 5, metaCursor - 3.6, MARGIN_X + CONTENT_W - 5, metaCursor - 3.6);
    }
  });

  w.setY(metaBoxStart + totalMetaH + 10);

  // 4-Metric Scope Summary Cards
  const kpis = [
    { label: 'Confirmed', count: confirmedIncluded.length, fg: COLORS.emerald, bg: COLORS.emeraldTint },
    { label: 'Pending / Proposed', count: pendingReqs.length + pendingReplyAdds.length, fg: COLORS.amber, bg: COLORS.amberTint },
    { label: 'Conflicts', count: conflictingReqs.length, fg: COLORS.crimsonDark, bg: COLORS.crimsonTint },
    { label: 'Excluded', count: excludedReqs.length, fg: COLORS.slate, bg: COLORS.surface },
  ];
  const gap = 3.5;
  const kpiW = (CONTENT_W - gap * 3) / 4;
  const kpiY = w.getY();

  kpis.forEach((kpi, idx) => {
    const x = MARGIN_X + idx * (kpiW + gap);
    w.setFill(kpi.bg);
    w.setDraw(COLORS.border);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, kpiY, kpiW, 22, 1.8, 1.8, 'FD');
    setFont(doc, 'bold', 16);
    w.setTextColor(kpi.fg);
    doc.text(String(kpi.count), x + 4, kpiY + 10.5);
    setFont(doc, 'normal', 8);
    w.setTextColor(COLORS.slate);
    doc.text(kpi.label, x + 4, kpiY + 17.2);
  });

  w.setY(kpiY + 32);

  // ScopeGuard Policy Statement + Document Contents Outline
  w.drawTitledTextCard({
    title: 'ScopeGuard Verification Notice',
    accentColor: COLORS.crimson,
    body:
      'This document was compiled directly from saved BREIFLEY workspace records. Confirmed scope items are backed by recorded client evidence or explicit user review. Any unresolved, vague, proposed, or missing requirement remains explicitly labeled "To be confirmed".',
  });

  w.advance(4);
  const tocY = w.getY();
  const tocItems = [
    ['02', 'Executive Brief', 'Structured brief fields rendered from saved project data'],
    ['03', 'Scope Breakdown', 'Confirmed, pending/proposed, conflicting, and excluded requirements'],
    ['04', 'Evidence Appendix', 'Recorded verbatim client quotations and message references'],
    ['05', 'Open Clarification Questions', 'Prioritized unresolved questions awaiting client input'],
    ['06', 'Deliverables Checklist', 'Actionable build and verification checklist with saved completion status'],
  ];
  const tocH = 11 + tocItems.length * 8.5;
  if (tocY + tocH <= BOTTOM_Y) {
    w.setFill(COLORS.white);
    w.setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(MARGIN_X, tocY, CONTENT_W, tocH, 2, 2, 'FD');
    setFont(doc, 'bold', 9);
    w.setTextColor(COLORS.obsidian);
    doc.text('DOCUMENT CONTENTS', MARGIN_X + 5, tocY + 6.5);
    let ty = tocY + 13;
    tocItems.forEach(([num, name, desc]) => {
      setFont(doc, 'bold', 8.5);
      w.setTextColor(COLORS.crimson);
      doc.text(num, MARGIN_X + 5, ty);
      setFont(doc, 'bold', 9);
      w.setTextColor(COLORS.obsidian);
      doc.text(name, MARGIN_X + 13, ty);
      setFont(doc, 'normal', 8.5);
      w.setTextColor(COLORS.slate);
      doc.text(desc, MARGIN_X + 68, ty);
      ty += 8;
    });
  }

  // ==================== 2. EXECUTIVE BRIEF ====================
  w.addNewPage();
  w.drawSectionHeader(
    '02',
    'Executive Brief',
    'Compiled strictly from confirmed project details. Unresolved sections remain marked "To be confirmed".'
  );

  BRIEF_FIELDS.forEach(([key, label]) => {
    const rawVal = briefFields?.[key];
    const valueStr = sanitizePdfText(rawVal).trim() || TBC;
    const isUnresolved = valueStr === TBC;
    const isProvisionalOnly =
      key === 'constraints' &&
      !isUnresolved &&
      valueStr
        .split('\n')
        .filter((line) => line.trim())
        .every((line) => /\((?:pending confirmation|conflicting)/i.test(line));
    const badge = isUnresolved
      ? { label: 'To be confirmed', fg: COLORS.amber, bg: COLORS.amberTint }
      : isProvisionalOnly
        ? { label: 'Pending Confirmation', fg: COLORS.amber, bg: COLORS.amberTint }
        : key === 'pending'
          ? { label: 'Open Items', fg: COLORS.amber, bg: COLORS.amberTint }
          : key === 'excluded'
            ? { label: 'Excluded Items', fg: COLORS.crimsonDark, bg: COLORS.crimsonTint }
            : { label: 'Confirmed', fg: COLORS.emerald, bg: COLORS.emeraldTint };
    const accentColor = isUnresolved || isProvisionalOnly || key === 'pending'
      ? COLORS.amber
      : key === 'excluded'
        ? COLORS.crimsonDark
        : COLORS.emerald;

    w.drawTitledTextCard({
      title: label,
      badge,
      body: valueStr,
      accentColor,
      mutedBody: isUnresolved,
    });
  });

  // ==================== 3. SCOPE BREAKDOWN ====================
  w.addNewPage();
  w.drawSectionHeader(
    '03',
    'Scope Breakdown',
    'Complete classification of agreed commitments, pending additions, conflicts, and explicitly excluded work.'
  );

  function renderScopeGroup(heading, rows, emptyMsg, accent) {
    w.ensureSpace(14);
    setFont(doc, 'bold', 10.5);
    w.setTextColor(COLORS.obsidian);
    doc.text(`${heading} (${rows.length})`, MARGIN_X, w.getY());
    w.advance(5.5);

    if (!rows.length) {
      w.ensureSpace(10);
      setFont(doc, 'italic', 9);
      w.setTextColor(COLORS.slate);
      doc.text(sanitizePdfText(emptyMsg), MARGIN_X + 2, w.getY());
      w.advance(7);
      return;
    }

    rows.forEach((item) => {
      const valueLine = sanitizePdfText(item.value).trim();
      const explainLine = sanitizePdfText(item.explanation).trim();
      const parts = [];
      parts.push(`Category: ${sanitizePdfText(item.category || 'Scope')}  |  Scope: ${sanitizePdfText(item.scope || 'pending')}`);
      if (valueLine) parts.push(`Detail: ${valueLine}`);
      else parts.push(`Detail: ${TBC}`);
      if (explainLine) parts.push(`Notes: ${explainLine}`);

      w.drawTitledTextCard({
        title: `${item.id ? `${item.id} - ` : ''}${item.name || 'Requirement'}`,
        badge: scopeBadgeForStatus(item.status, item.scope),
        body: parts.join('\n'),
        accentColor: accent,
      });
    });
    w.advance(2);
  }

  renderScopeGroup(
    'Confirmed & Included Requirements',
    confirmedIncluded,
    'No requirements are confirmed and included yet.',
    COLORS.emerald
  );

  const combinedPending = [
    ...pendingReqs,
    ...pendingReplyAdds.map((p) => ({
      id: p.id,
      name: p.reqName || 'Proposed addition',
      category: p.category || 'Scope',
      value: p.proposedValue,
      status: 'proposed',
      scope: 'pending',
      explanation: p.explanation || 'Proposed in a client reply; pending approval.',
    })),
  ];
  renderScopeGroup(
    'Pending & Proposed Requirements',
    combinedPending,
    'No pending, unclear, missing, or proposed requirements remain.',
    COLORS.amber
  );

  renderScopeGroup(
    'Conflicting Requirements',
    conflictingReqs,
    'No conflicting client statements detected.',
    COLORS.crimson
  );

  renderScopeGroup(
    'Explicitly Excluded Requirements',
    excludedReqs,
    'No work has been explicitly excluded by the client.',
    COLORS.crimsonDark
  );

  // ==================== 4. EVIDENCE APPENDIX ====================
  const evidenceEntries = buildEvidenceAppendixEntries(requirements, messages);

  w.addNewPage();
  w.drawSectionHeader(
    '04',
    'Evidence Appendix',
    'Verbatim client quotations linked directly to project requirements and source messages.'
  );

  if (!evidenceEntries.length) {
    w.drawTitledTextCard({
      title: 'Recorded Evidence Quotations',
      body: 'No verbatim client quotations are recorded for this project.',
      accentColor: COLORS.border,
    });
  } else {
    evidenceEntries.forEach((entry) => {
      const offsetStr =
        entry.start !== null && entry.end !== null ? ` (chars ${entry.start}-${entry.end})` : '';
      const classLine = `Classification: ${entry.classificationSummary}`;
      const sourceRef = `Source: ${entry.messageId}${entry.msgType ? ` - ${entry.msgType}` : ''}${offsetStr}`;
      w.drawTitledTextCard({
        title: entry.title,
        badge: entry.badge,
        body: `"${entry.quote}"\n${classLine}  |  ${sourceRef}`,
        accentColor: entry.accent,
      });
    });
  }

  // ==================== 5. OPEN CLARIFICATION QUESTIONS ====================
  const questions = openQuestions(project);
  const unmatchedQuestions = [];
  messages.forEach((m) => {
    (m.unmatched || []).forEach((u) => {
      if (u?.message) {
        unmatchedQuestions.push({
          source: m.id,
          quote: u.quote || '',
          text: u.message,
        });
      }
    });
  });

  w.ensureSpace(32);
  if (w.getY() > 180) w.addNewPage();
  else w.advance(4);

  w.drawSectionHeader(
    '05',
    'Open Clarification Questions',
    'Outstanding decisions ordered by priority to resolve with the client before build execution.'
  );

  if (!questions.length && !unmatchedQuestions.length) {
    w.drawTitledTextCard({
      title: 'Clarification Status',
      badge: { label: 'Resolved', fg: COLORS.emerald, bg: COLORS.emeraldTint },
      body: 'No open clarification questions remain for the current project requirements.',
      accentColor: COLORS.emerald,
    });
  } else {
    questions.forEach((q, idx) => {
      const prio = sanitizePdfText(q.priority || 'medium').toUpperCase();
      const badge =
        prio === 'HIGH'
          ? { label: 'HIGH PRIORITY', fg: COLORS.crimsonDark, bg: COLORS.crimsonTint }
          : prio === 'LOW'
            ? { label: 'LOW PRIORITY', fg: COLORS.slate, bg: COLORS.surface }
            : { label: 'MEDIUM PRIORITY', fg: COLORS.amber, bg: COLORS.amberTint };
      w.drawTitledTextCard({
        title: `Q${idx + 1}. ${q.name || 'Requirement Clarification'}`,
        badge,
        body: q.text,
        accentColor: prio === 'HIGH' ? COLORS.crimson : COLORS.amber,
      });
    });

    unmatchedQuestions.forEach((uq, idx) => {
      w.drawTitledTextCard({
        title: `Follow-up Note ${idx + 1} (${uq.source || 'reply'})`,
        badge: { label: 'UNMATCHED CLAUSE', fg: COLORS.amber, bg: COLORS.amberTint },
        body: `${uq.text}${uq.quote ? `\nExcerpt: "${uq.quote}"` : ''}`,
        accentColor: COLORS.amber,
      });
    });
  }

  // ==================== 6. DELIVERABLES CHECKLIST ====================
  const checklistItems = parseChecklistItems(project, options.checklistState);
  const completedCount = checklistItems.filter((i) => i.completed).length;

  w.ensureSpace(32);
  if (w.getY() > 195) w.addNewPage();
  else w.advance(4);

  w.drawSectionHeader(
    '06',
    'Deliverables Checklist',
    checklistItems.length
      ? `${completedCount} of ${checklistItems.length} checklist items marked complete.`
      : 'Derived from confirmed scope items and pending client confirmations.'
  );

  if (!checklistItems.length) {
    w.drawTitledTextCard({
      title: 'Deliverables Checklist',
      body: TBC,
      accentColor: COLORS.amber,
      mutedBody: true,
    });
  } else {
    checklistItems.forEach((item) => {
      const textLines = doc.splitTextToSize(sanitizePdfText(item.text), CONTENT_W - 22);
      const rowH = Math.max(9.5, textLines.length * 4.5 + 4.5);
      w.ensureSpace(rowH + 2.5);

      const rowY = w.getY();
      w.setFill(item.completed ? COLORS.emeraldTint : COLORS.white);
      w.setDraw(COLORS.border);
      doc.setLineWidth(0.22);
      doc.roundedRect(MARGIN_X, rowY, CONTENT_W, rowH, 1.5, 1.5, 'FD');

      // Checkbox indicator
      const boxX = MARGIN_X + 4;
      const boxY = rowY + 2.8;
      if (item.completed) {
        w.setFill(COLORS.emerald);
        doc.roundedRect(boxX, boxY, 4, 4, 0.8, 0.8, 'F');
        setFont(doc, 'bold', 7.5);
        w.setTextColor(COLORS.white);
        doc.text('x', boxX + 1.25, boxY + 2.95);
      } else {
        w.setDraw(COLORS.slate);
        doc.setLineWidth(0.35);
        doc.roundedRect(boxX, boxY, 4, 4, 0.8, 0.8, 'S');
      }

      setFont(doc, 'normal', 9.2);
      w.setTextColor(item.completed ? COLORS.slate : COLORS.obsidian);
      doc.text(textLines, MARGIN_X + 11.5, rowY + 5.7);

      w.setY(rowY + rowH + 2.2);
    });
  }

  // ==================== HEADERS & FOOTERS PASS ====================
  const totalPages = doc.getNumberOfPages();
  const shortHeaderTitle = projectName.length > 52 ? `${projectName.slice(0, 49)}...` : projectName;

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);

    if (p > 1) {
      w.setDraw(COLORS.border);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_X, 15.5, PAGE_W - MARGIN_X, 15.5);

      setFont(doc, 'bold', 8);
      w.setTextColor(COLORS.crimson);
      doc.text('BREIFLEY', MARGIN_X, 12.5);

      setFont(doc, 'normal', 8);
      w.setTextColor(COLORS.slate);
      doc.text(shortHeaderTitle, PAGE_W - MARGIN_X, 12.5, { align: 'right' });
    }

    // Footer on every page
    w.setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, PAGE_H - 14, PAGE_W - MARGIN_X, PAGE_H - 14);

    setFont(doc, 'normal', 8);
    w.setTextColor(COLORS.muted);
    doc.text('BREIFLEY  |  Evidence-Backed Project Scope Brief', MARGIN_X, PAGE_H - 9.5);
    doc.text(`Page ${p} of ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 9.5, { align: 'right' });
  }

  return {
    doc,
    filename: buildPdfFilename(project.name),
    pageCount: totalPages,
  };
}

/**
 * Generate and download a multi-page PDF brief from existing saved project data.
 */
export function exportProjectPdf(project, options = {}) {
  const { doc, filename, pageCount } = buildProjectPdf(project, options);
  doc.save(filename);
  return { filename, pageCount };
}
