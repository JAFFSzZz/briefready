// Turns evidence offsets into renderable segments for the annotated original message.
// Offsets are validated against the text, so a stale offset never highlights the wrong words.
export function buildSegments(text, requirements, messageId = 'msg_1') {
  const spans = [];
  requirements.forEach((r) => {
    if (!['confirmed', 'unclear', 'proposed', 'conflict', 'deferred'].includes(r.status)) return;
    (r.evidence || []).forEach((e) => {
      if (e.messageId === messageId && e.end > e.start && text.slice(e.start, e.end) === e.quote) {
        spans.push({ start: e.start, end: e.end, reqId: r.id, status: r.status });
      }
    });
  });
  spans.sort((a, b) => a.start - b.start);

  const segments = [];
  let cursor = 0;
  spans.forEach((s) => {
    if (s.start < cursor) return; // skip overlaps
    if (s.start > cursor) segments.push({ text: text.slice(cursor, s.start) });
    segments.push({ text: text.slice(s.start, s.end), reqId: s.reqId, status: s.status });
    cursor = s.end;
  });
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}
