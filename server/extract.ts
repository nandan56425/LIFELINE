import path from 'node:path';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const SUPPORTED_EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'json', 'pdf', 'docx'];
const MAX_TEXT_CHARS = 200_000;

export class DocumentExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentExtractionError';
  }
}

export function getExtension(fileName: string): string {
  return path.extname(fileName).toLowerCase().replace('.', '');
}

function normalizeText(raw: string): string {
  return raw
    .replace(/\uFEFF/g, '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

export async function extractDocumentText(originalName: string, buffer: Buffer): Promise<{ text: string; note: string | null }> {
  const ext = getExtension(originalName);
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    throw new DocumentExtractionError(
      `Unsupported file type ".${ext || '?'}". Upload a PDF, DOCX, TXT, Markdown, CSV or JSON file.`,
    );
  }
  if (buffer.length === 0) throw new DocumentExtractionError('The file is empty.');

  let text = '';
  let note: string | null = null;

  try {
    if (['txt', 'md', 'markdown', 'csv', 'json'].includes(ext)) {
      const decoded = buffer.toString('utf8');
      const nullCount = (decoded.match(/\u0000/g) || []).length;
      if (nullCount > Math.max(4, decoded.length * 0.02)) {
        throw new DocumentExtractionError('This file looks like binary data, not readable text.');
      }
      text = normalizeText(decoded);
      if (!text) throw new DocumentExtractionError('No readable text was found in this file.');
    } else if (ext === 'docx') {
      const mammoth = await import('mammoth');
      const result = await mammoth.extractRawText({ buffer });
      text = normalizeText(result.value || '');
      if (!text) note = 'No readable text was found in this DOCX file.';
    } else if (ext === 'pdf') {
      const { extractText } = await import('unpdf');
      const result = await extractText(new Uint8Array(buffer), { mergePages: true });
      const raw = Array.isArray(result.text) ? result.text.join('\n\n') : result.text;
      text = normalizeText(typeof raw === 'string' ? raw : '');
      if (!text) {
        note = 'This PDF has no extractable text. Scanned or image-only PDFs are not supported.';
      }
    }
  } catch (error) {
    if (error instanceof DocumentExtractionError) throw error;
    if (ext === 'pdf') {
      throw new DocumentExtractionError('Could not extract text from this PDF. It may be corrupt or password-protected.');
    }
    if (ext === 'docx') {
      throw new DocumentExtractionError('Could not read this DOCX file. It may be corrupt or not a real Word document.');
    }
    throw new DocumentExtractionError('Could not extract text from this file.');
  }

  if (text.length > MAX_TEXT_CHARS) {
    text = text.slice(0, MAX_TEXT_CHARS);
    note = note ? `${note} Text was truncated to the first 200,000 characters.` : 'Text was truncated to the first 200,000 characters.';
  }
  return { text, note };
}

function stripInline(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimTo(value: string, max = 220): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}

const ACTION_VERBS =
  /^(send|confirm|draft|review|schedule|submit|prepare|create|update|follow[- ]?up|book|pay|call|email|complete|finalize|share|plan|test|fix|deliver|write|research|contact|organize|set up|sign|renew|check|interview|publish|approve|collect|reach out|ask|buy|file|register|clean|build|record|request)\b/i;

const ACTION_HEADING = /^(action items?|next steps?|to[- ]?dos?|tasks?|follow[- ]?ups?|recommendations?)\b/i;
const KEY_LABEL =
  /^(deadline|due date|timeline|budget|owner|goal|objective|scope|success measures?|milestones?|requirements?|constraints?|key dates?|deliverables?|contact|cost|target|outcome|decision)\s*[:\-]\s*(.+)$/i;

export function localAnalyze(text: string, fileName: string): { summary: string | null; keyPoints: string[]; actionItems: string[] } {
  if (!text.trim()) return { summary: null, keyPoints: [], actionItems: [] };
  const rawLines = text.split('\n');
  const actions: string[] = [];
  const keyPoints: string[] = [];
  const plainLines: string[] = [];
  const actionSet = new Set<string>();
  const keySet = new Set<string>();

  const addAction = (value: string) => {
    const clean = trimTo(stripInline(value).replace(/^[-*+]\s*/, '').replace(/^\d+[.)]\s*/, '').replace(/[.;]+$/, ''), 170);
    const key = clean.toLowerCase();
    if (clean.length < 4 || actionSet.has(key)) return;
    actionSet.add(key);
    actions.push(clean);
  };
  const addKey = (value: string) => {
    const clean = trimTo(stripInline(value).replace(/^[-*+]\s*/, '').replace(/^\d+[.)]\s*/, '').replace(/[.;]+$/, ''), 240);
    const key = clean.toLowerCase();
    if (clean.length < 8 || keySet.has(key)) return;
    keySet.add(key);
    keyPoints.push(clean);
  };

  let inActionSection = false;
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('```')) continue;
    const isHeading = /^#{1,6}\s+/.test(trimmed);
    if (isHeading) {
      const heading = stripInline(trimmed.replace(/^#{1,6}\s+/, ''));
      inActionSection = ACTION_HEADING.test(heading);
      continue;
    }

    // Unchecked markdown checkboxes are always action candidates.
    const checkbox = trimmed.match(/^[-*+]\s*\[( |x|X)\]\s+(.+)$/);
    if (checkbox) {
      if (checkbox[1] === ' ') addAction(checkbox[2]);
      continue;
    }

    const explicit = trimmed.match(/^(?:action item|action|todo|to-do|next step|follow[- ]?up)s?\s*[:\-]\s*(.+)$/i);
    if (explicit) {
      addAction(explicit[1]);
      continue;
    }

    const bullet = trimmed.match(/^([-*+]|\d+[.)])\s+(.+)$/);
    const bulletText = bullet ? stripInline(bullet[2]) : '';
    if (bullet && inActionSection) {
      addAction(bulletText);
      continue;
    }

    if (bullet) {
      if (ACTION_VERBS.test(bulletText)) addAction(bulletText);
      else if (/\d|%|\$|by\s+\w+day|within\s+\w+|deadline|budget|must|should|key|goal|target|reduce|increase/i.test(bulletText)) {
        addKey(bulletText);
      }
      plainLines.push(bulletText);
      continue;
    }

    const labelled = trimmed.match(KEY_LABEL);
    if (labelled) addKey(`${labelled[1]}: ${labelled[2]}`);

    if (/^(please|remember to|don't forget to)\s+/i.test(trimmed)) {
      const rest = trimmed.replace(/^(please|remember to|don't forget to)\s+/i, '');
      if (ACTION_VERBS.test(rest)) addAction(rest);
    }

    const plain = stripInline(trimmed.replace(/^>\s?/, ''));
    if (plain.length >= 20) plainLines.push(plain);

    const sentences = plain.split(/(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      if (
        sentence.length >= 24 &&
        sentence.length <= 260 &&
        /\d|%|\$|deadline|budget|must|should|key|goal|target|important|reduce|increase|within\s+\w+/i.test(sentence)
      ) {
        addKey(sentence);
      }
    }
  }

  // Keep the action list focused and the key points short.
  const actionItems = actions.slice(0, 8);
  const keyPointsFinal = keyPoints.slice(0, 6);

  const summarySentences: string[] = [];
  for (const line of plainLines) {
    for (const sentence of line.split(/(?<=[.!?])\s+/)) {
      const clean = sentence.trim();
      if (clean.length < 35) continue;
      if (summarySentences.some((s) => s.toLowerCase() === clean.toLowerCase())) continue;
      const projected = [...summarySentences, clean].join(' ').length;
      if (summarySentences.length >= 3 || projected > 360) break;
      summarySentences.push(clean);
    }
    if (summarySentences.length >= 3) break;
  }
  let summary = summarySentences.join(' ') || null;
  if (summary && summary.length > 380) summary = `${summary.slice(0, 377).trimEnd()}…`;
  if (!summary && fileName) summary = `Text extracted from ${fileName}. Review the extracted text for details.`;

  return { summary, keyPoints: keyPointsFinal, actionItems };
}
