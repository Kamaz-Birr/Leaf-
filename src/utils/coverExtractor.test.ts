import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractOpfPathFromContainerXml,
  findEpubCoverCandidates,
  findImageHrefsInXhtml,
  getDirectoryPath,
  normalizeZipPath,
} from './coverExtractor.ts';

describe('coverExtractor pure helpers', () => {
  it('resolves zip paths relative to OPF directory', () => {
    assert.equal(normalizeZipPath('OEBPS', 'images/cover.jpg'), 'OEBPS/images/cover.jpg');
    assert.equal(normalizeZipPath('OEBPS/text', '../images/my%20cover.png#frag'), 'OEBPS/images/my cover.png');
    assert.equal(normalizeZipPath('OEBPS', '/Images/cover.jpeg'), 'Images/cover.jpeg');
    assert.equal(getDirectoryPath('OEBPS/content.opf'), 'OEBPS');
    assert.equal(getDirectoryPath('content.opf'), '');
  });

  it('extracts OPF path from META-INF/container.xml', () => {
    const xml = `<?xml version="1.0"?>
      <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
        <rootfiles>
          <rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>
        </rootfiles>
      </container>`;
    assert.equal(extractOpfPathFromContainerXml(xml), 'OEBPS/package.opf');
  });

  it('finds EPUB 3 cover-image manifest items first', () => {
    const opf = `
      <package version="3.0">
        <metadata>
          <meta name="cover" content="legacy-cover"/>
        </metadata>
        <manifest>
          <item id="legacy-cover" href="images/old.jpg" media-type="image/jpeg"/>
          <item id="cimg" href="images/front-art.png" media-type="image/png" properties="cover-image"/>
          <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
        </manifest>
      </package>`;
    const candidates = findEpubCoverCandidates(opf, 'EPUB');
    assert.equal(candidates[0].path, 'EPUB/images/front-art.png');
    assert.equal(candidates[0].isHtml, false);
    assert.equal(candidates[1].path, 'EPUB/images/old.jpg');
  });

  it('supports EPUB 2 meta name="cover" and guide XHTML cover pages', () => {
    const opf = `
      <package version="2.0">
        <metadata>
          <meta content="cover-id" name="cover"/>
        </metadata>
        <manifest>
          <item id="cover-id" href="cover.xhtml" media-type="application/xhtml+xml"/>
          <item id="img1" href="Images/jacket.jpeg" media-type="image/jpeg"/>
        </manifest>
        <guide>
          <reference type="cover" title="Cover" href="cover.xhtml"/>
        </guide>
      </package>`;
    const candidates = findEpubCoverCandidates(opf, 'OEBPS');
    assert.equal(candidates[0].path, 'OEBPS/cover.xhtml');
    assert.equal(candidates[0].isHtml, true);
  });

  it('falls back to manifest image with cover in id or filename', () => {
    const opf = `
      <package version="2.0">
        <manifest>
          <item id="i1" href="images/fig1.png" media-type="image/png"/>
          <item id="i2" href="images/book_cover_final.jpg" media-type="image/jpeg"/>
        </manifest>
      </package>`;
    const candidates = findEpubCoverCandidates(opf, '');
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].path, 'images/book_cover_final.jpg');
  });

  it('extracts img and SVG image hrefs from XHTML cover pages', () => {
    const xhtml = `
      <html><body>
        <svg><image xlink:href="../Images/cover-svg.jpg"/></svg>
        <img src="../Images/cover-img.png" alt="Cover"/>
        <img src="https://example.com/remote.jpg"/>
      </body></html>`;
    const hrefs = findImageHrefsInXhtml(xhtml, 'OEBPS/Text');
    assert.deepEqual(hrefs, ['OEBPS/Images/cover-svg.jpg', 'OEBPS/Images/cover-img.png']);
  });
});
