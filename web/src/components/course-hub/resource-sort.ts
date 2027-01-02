export interface SortableResourceLike {
  title: string;
  kind?: string | null;
  mime_type?: string | null;
  subfolder?: string | null;
}

export function extractLeadingNum(s: string): number | null {
  // Match 1–3 digit leading sequence numbers (01_, 02 -, 10 ·) while ignoring 4+ digit years or 6-digit course codes
  const m = /^\s*0*(\d{1,3})(?:[\s._\-·)]|$)/.exec(s);
  return m ? Number.parseInt(m[1]!, 10) : null;
}

export function extractSequenceNum(title: string): number | null {
  // 1. Explicit EP / Episode number anywhere in title.
  //    Allow Thai characters right before EP (e.g. "สรุปเนื้อหาEP3.mp4") while rejecting ASCII words like "step2" or "prep1".
  const epMatch =
    /(?:^|[\s_\-·([/\u0E00-\u0E7F])(?:ep|episode)\s*[-_.]?\s*0*(\d+)(?:\b|(?=\D)|$)/i.exec(
      title,
    );
  if (epMatch) return Number.parseInt(epMatch[1]!, 10);

  // 2. Leading sequence number (e.g. "01 [Part 1] ...", "00_แผน...", "02 - ...")
  const lead = extractLeadingNum(title);
  if (lead !== null) return lead;

  // 3. Explicit academic sequence keywords (Thai & English), keeping EP > Leading Number > Named priority.
  const namedMatch =
    /(?:^|[\s_\-·([/\u0E00-\u0E7F])(?:คลิป|วิดีโอ|ตอน(?:ที่)?|บท(?:ที่)?|lecture|lec|lab|week|wk|ho)\s*[-_.]?\s*0*(\d+)(?:\b|(?=\D)|$)/i.exec(
      title,
    );
  if (namedMatch) return Number.parseInt(namedMatch[1]!, 10);

  return null;
}

export function resourceSortBucket(r: SortableResourceLike): number {
  const titleLower = r.title.toLowerCase();
  if (
    titleLower.endsWith(".md") ||
    (r.mime_type ?? "").toLowerCase().includes("markdown")
  ) {
    return 0;
  }
  if (
    r.kind === "drive_folder" ||
    r.mime_type === "application/vnd.google-apps.folder"
  ) {
    return 2;
  }
  return 1;
}

export function compareSubfoldersSmart(a: string, b: string): number {
  const na = extractLeadingNum(a);
  const nb = extractLeadingNum(b);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  if (na !== null && nb === null) return -1;
  if (na === null && nb !== null) return 1;
  return a.localeCompare(b, "th", { numeric: true, sensitivity: "base" });
}

export function compareResourcesSmart(
  a: SortableResourceLike,
  b: SortableResourceLike,
): number {
  const ba = resourceSortBucket(a);
  const bb = resourceSortBucket(b);
  if (ba !== bb) return ba - bb;

  const seqA = extractSequenceNum(a.title);
  const seqB = extractSequenceNum(b.title);
  if (seqA !== null && seqB !== null && seqA !== seqB) {
    return seqA - seqB;
  }
  if (seqA !== null && seqB === null) return -1;
  if (seqA === null && seqB !== null) return 1;

  return a.title.localeCompare(b.title, "th", {
    numeric: true,
    sensitivity: "base",
  });
}
