export interface VirtualizedGridWindow {
  columns: number;
  columnWidth: number;
  coverHeight: number;
  rowHeight: number;
  totalRows: number;
  totalHeight: number;
  startRow: number;
  endRow: number;
  startIndex: number;
  endIndex: number;
  offsetTop: number;
}

export const GRID_COLUMN_GAP_PX = 20;
export const GRID_ROW_GAP_PX = 32;
export const TILE_CAPTION_HEIGHT_PX = 62;
export const DEFAULT_OVERSCAN_ROWS = 3;

/**
 * Matches the responsive Tailwind grid column breakpoints used by LibraryView.
 */
export function getGridColumnsForWidth(containerWidth: number): number {
  if (containerWidth >= 1400) return 6;
  if (containerWidth >= 1120) return 5;
  if (containerWidth >= 860) return 4;
  if (containerWidth >= 560) return 3;
  return 2;
}

/**
 * Computes the visible row and item slice for a virtualized responsive book-cover grid.
 */
export function computeVirtualizedGridWindow(params: {
  itemCount: number;
  containerWidth: number;
  viewportHeight: number;
  scrollTop: number;
  overscanRows?: number;
  columnGap?: number;
  rowGap?: number;
  captionHeight?: number;
}): VirtualizedGridWindow {
  const {
    itemCount,
    containerWidth,
    viewportHeight,
    scrollTop,
    overscanRows = DEFAULT_OVERSCAN_ROWS,
    columnGap = GRID_COLUMN_GAP_PX,
    rowGap = GRID_ROW_GAP_PX,
    captionHeight = TILE_CAPTION_HEIGHT_PX,
  } = params;

  const safeWidth = Math.max(280, containerWidth);
  const safeViewport = Math.max(320, viewportHeight);
  const safeScroll = Math.max(0, scrollTop);
  const columns = getGridColumnsForWidth(safeWidth);
  const columnWidth = Math.max(
    110,
    (safeWidth - columnGap * (columns - 1)) / columns
  );
  // Cover tiles use aspect-[2/3]
  const coverHeight = Math.round(columnWidth * 1.5);
  const rowHeight = coverHeight + captionHeight + rowGap;

  if (itemCount <= 0) {
    return {
      columns,
      columnWidth,
      coverHeight,
      rowHeight,
      totalRows: 0,
      totalHeight: 0,
      startRow: 0,
      endRow: 0,
      startIndex: 0,
      endIndex: 0,
      offsetTop: 0,
    };
  }

  const totalRows = Math.ceil(itemCount / columns);
  const totalHeight = Math.max(0, totalRows * rowHeight - rowGap);
  const firstVisibleRow = Math.floor(safeScroll / rowHeight);
  const lastVisibleRow = Math.ceil((safeScroll + safeViewport) / rowHeight);

  const startRow = Math.max(0, firstVisibleRow - overscanRows);
  const endRow = Math.min(totalRows, lastVisibleRow + overscanRows);
  const startIndex = startRow * columns;
  const endIndex = Math.min(itemCount, endRow * columns);
  const offsetTop = startRow * rowHeight;

  return {
    columns,
    columnWidth,
    coverHeight,
    rowHeight,
    totalRows,
    totalHeight,
    startRow,
    endRow,
    startIndex,
    endIndex,
    offsetTop,
  };
}
