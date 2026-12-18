export interface SampleDocumentSpec {
  id: string;
  title: string;
  author: string;
  fileName: string;
  summary: string;
  pages: Array<{
    heading: string;
    paragraphs: string[];
  }>;
}

export const SAMPLE_DOCUMENTS: SampleDocumentSpec[] = [
  {
    id: 'calm-interfaces',
    title: 'The Architecture of Calm Interfaces',
    author: 'Elena Vance',
    fileName: 'architecture-of-calm-interfaces.pdf',
    summary: 'Three-page essay on typographic rhythm, visual hierarchy, and spoken reading ergonomics.',
    pages: [
      {
        heading: 'Chapter 1: Visual Quiet and Typographic Rhythm',
        paragraphs: [
          'Good reading software disappears behind the document it presents. When page margins breathe and typography settles into a steady rhythm, the mind stops negotiating chrome and focuses directly on ideas.',
          'Early desktop document viewers treated every document like an engineering blueprint, surrounding prose with toolbars, rulers, and blinking status indicators. Modern reading studios reverse that priority by keeping structural surfaces subdued and legible.',
          'Typography carries emotional cadence long before a single sentence is spoken aloud. Generous line spacing of 1.5 to 1.65 prevents the eye from skipping lines during long study sessions.'
        ],
      },
      {
        heading: 'Chapter 2: Synchronized Voice and Active Focus',
        paragraphs: [
          'Listening while reading engages two complementary sensory channels at once. When the active sentence is softly illuminated directly on the page, listeners retain technical details significantly longer than with audio alone.',
          'Pacing matters as much as vocal clarity. A reader reviewing dense legal contracts may prefer a measured 0.9x tempo, whereas a researcher skimming literature notes often accelerates to 1.5x or 1.75x.',
          'Instant navigation bridges eye and ear. Clicking any paragraph on the page should immediately anchor narration to that exact sentence without forcing the reader through nested menus.'
        ],
      },
      {
        heading: 'Chapter 3: Designing for Long-Form Comprehension',
        paragraphs: [
          'Full-text search turns static pages into an interactive reference index. Finding every mention of typography or cadence across dozens of pages takes milliseconds when sentences are indexed cleanly.',
          'Accessible controls keep every reader in command. Keyboard shortcuts for play, pause, sentence stepping, and page turning allow effortless study without breaking concentration.',
          'Ultimately, a thoughtful PDF reader respects both the author’s original page layout and the listener’s preferred pace of discovery.'
        ],
      },
    ],
  },
  {
    id: 'acoustic-ecology',
    title: 'Field Notes on Acoustic Ecology',
    author: 'Marcus Thorne',
    fileName: 'field-notes-acoustic-ecology.pdf',
    summary: 'Two-page field monograph exploring soundscapes, cadence, and attentive listening.',
    pages: [
      {
        heading: 'Section 1: Mapping the Everyday Soundscape',
        paragraphs: [
          'Every architectural space possesses an acoustic signature shaped by timber, stone, glass, and distance. Before recording a single tone, field acousticians spend twenty minutes simply listening to ambient reflections.',
          'High-frequency echoes travel cleanly across water and open courtyards, while low-frequency hums linger inside concrete corridors. Understanding these natural resonances helps audio engineers preserve clarity in spoken recordings.'
        ],
      },
      {
        heading: 'Section 2: Cadence, Breath, and Spoken Clarity',
        paragraphs: [
          'Human comprehension relies heavily on micro-pauses between clauses. Without brief moments of silence at punctuation boundaries, even the clearest synthesized voice begins to feel rushed.',
          'By pairing gentle visual cues with natural sentence pauses, assistive reading tools help listeners absorb complex arguments effortlessly across hours of continuous study.'
        ],
      },
    ],
  },
];

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, (ch) => {
      if (ch === '’' || ch === '‘') return "'";
      if (ch === '“' || ch === '”') return '"';
      if (ch === '—' || ch === '–') return '-';
      return ' ';
    })
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a valid, multi-page PDF 1.4 binary buffer from a SampleDocumentSpec.
 */
export function buildSamplePdfBytes(spec: SampleDocumentSpec): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0]; // index 0 unused; 1-based object numbers
  let byteLength = encoder.encode(chunks[0]).length;

  const pushObject = (objNum: number, body: string) => {
    offsets[objNum] = byteLength;
    const serialized = `${objNum} 0 obj\n${body}\nendobj\n`;
    chunks.push(serialized);
    byteLength += encoder.encode(serialized).length;
  };

  const pageCount = spec.pages.length;
  // Object layout:
  // 1: Catalog
  // 2: Pages
  // 3: Font F1 (Helvetica)
  // 4: Font F2 (Helvetica-Bold)
  // 5..4+pageCount*2: Page & Content pairs
  const pageObjIds: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjIds.push(5 + i * 2);
  }

  pushObject(1, `<< /Type /Catalog /Pages 2 0 R >>`);
  pushObject(
    2,
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`
  );
  pushObject(
    3,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`
  );
  pushObject(
    4,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`
  );

  for (let pIdx = 0; pIdx < pageCount; pIdx++) {
    const pageSpec = spec.pages[pIdx];
    const pageObjId = 5 + pIdx * 2;
    const contentObjId = pageObjId + 1;

    const ops: string[] = [];
    let cursorY = 724;

    // Document header on page 1, running header on subsequent pages
    if (pIdx === 0) {
      ops.push(`BT /F2 20 Tf 64 ${cursorY} Td (${escapePdfText(spec.title)}) Tj ET`);
      cursorY -= 24;
      ops.push(`BT /F1 11 Tf 64 ${cursorY} Td (By ${escapePdfText(spec.author)}) Tj ET`);
      cursorY -= 16;
      ops.push(`0.85 0.86 0.88 RG 1 w 64 ${cursorY} m 548 ${cursorY} l S`);
      cursorY -= 32;
    } else {
      ops.push(`BT /F1 9 Tf 64 748 Td (${escapePdfText(spec.title)} - ${escapePdfText(spec.author)}) Tj ET`);
      ops.push(`0.88 0.89 0.91 RG 0.75 w 64 738 m 548 738 l S`);
      cursorY = 706;
    }

    // Section heading
    ops.push(`BT /F2 14 Tf 64 ${cursorY} Td (${escapePdfText(pageSpec.heading)}) Tj ET`);
    cursorY -= 28;

    // Body paragraphs
    for (const para of pageSpec.paragraphs) {
      const lines = wrapLines(para, 74);
      for (const line of lines) {
        ops.push(`BT /F1 11.5 Tf 64 ${cursorY} Td (${escapePdfText(line)}) Tj ET`);
        cursorY -= 18;
      }
      cursorY -= 12;
    }

    // Footer
    ops.push(
      `BT /F1 9.5 Tf 64 44 Td (Page ${pIdx + 1} of ${pageCount}) Tj ET`
    );

    const streamStr = ops.join('\n');
    const streamBytes = encoder.encode(streamStr).length;

    pushObject(
      pageObjId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>`
    );
    pushObject(
      contentObjId,
      `<< /Length ${streamBytes} >>\nstream\n${streamStr}\nendstream`
    );
  }

  const totalObjects = 5 + pageCount * 2;
  const xrefOffset = byteLength;
  let xref = `xref\n0 ${totalObjects}\n0000000000 65535 f \n`;
  for (let i = 1; i < totalObjects; i++) {
    const off = String(offsets[i]).padStart(10, '0');
    xref += `${off} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(xref, trailer);

  return encoder.encode(chunks.join(''));
}
