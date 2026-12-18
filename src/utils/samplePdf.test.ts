import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSamplePdfBytes, SAMPLE_DOCUMENTS } from './samplePdf';

test('buildSamplePdfBytes generates valid PDF 1.4 structure with accurate xref offsets', () => {
  for (const spec of SAMPLE_DOCUMENTS) {
    const bytes = buildSamplePdfBytes(spec);
    const decoded = new TextDecoder().decode(bytes);
    assert.ok(decoded.startsWith('%PDF-1.4\n'));
    assert.ok(decoded.includes('/Type /Catalog'));
    assert.ok(decoded.includes(`/Count ${spec.pages.length}`));
    assert.ok(decoded.includes('xref\n'));
    assert.ok(decoded.endsWith('%%EOF\n'));

    // Verify startxref points directly to xref
    const match = decoded.match(/startxref\n(\d+)\n%%EOF/);
    assert.ok(match);
    const xrefOffset = Number(match[1]);
    const sliceAtOffset = new TextDecoder().decode(bytes.slice(xrefOffset, xrefOffset + 4));
    assert.equal(sliceAtOffset, 'xref');
  }
});
