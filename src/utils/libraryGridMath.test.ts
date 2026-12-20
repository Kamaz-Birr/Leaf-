import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeVirtualizedGridWindow,
  getGridColumnsForWidth,
} from './libraryGridMath.ts';

test('getGridColumnsForWidth scales responsively across viewports', () => {
  assert.equal(getGridColumnsForWidth(360), 2);
  assert.equal(getGridColumnsForWidth(640), 3);
  assert.equal(getGridColumnsForWidth(920), 4);
  assert.equal(getGridColumnsForWidth(1200), 5);
  assert.equal(getGridColumnsForWidth(1480), 6);
});

test('computeVirtualizedGridWindow caps rendered items for a 5,000-book library', () => {
  const win = computeVirtualizedGridWindow({
    itemCount: 5000,
    containerWidth: 1200,
    viewportHeight: 800,
    scrollTop: 0,
    overscanRows: 2,
  });
  assert.equal(win.columns, 5);
  assert.equal(win.totalRows, 1000);
  assert.equal(win.startIndex, 0);
  assert.ok(win.endIndex > 0 && win.endIndex <= 40);
  assert.ok(win.totalHeight > 300000);

  const scrolled = computeVirtualizedGridWindow({
    itemCount: 5000,
    containerWidth: 1200,
    viewportHeight: 800,
    scrollTop: win.rowHeight * 50,
    overscanRows: 2,
  });
  assert.equal(scrolled.startRow, 48);
  assert.equal(scrolled.startIndex, 48 * 5);
  assert.ok(scrolled.endIndex - scrolled.startIndex <= 45);
  assert.equal(scrolled.offsetTop, 48 * win.rowHeight);

  const empty = computeVirtualizedGridWindow({
    itemCount: 0,
    containerWidth: 1200,
    viewportHeight: 800,
    scrollTop: 0,
  });
  assert.equal(empty.totalHeight, 0);
  assert.equal(empty.endIndex, 0);
});
