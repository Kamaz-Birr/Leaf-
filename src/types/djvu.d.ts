declare module 'djvujs-dist/library/src/DjVuDocument.js' {
  export interface DjVuTextZone {
    x: number;
    y: number;
    width: number;
    height: number;
    text: string;
  }

  export interface DjVuPageSize {
    width: number;
    height: number;
    dpi: number;
  }

  export interface DjVuPage {
    getWidth(): number;
    getHeight(): number;
    getDpi(): number;
    getRotation(): 0 | 90 | 180 | 270;
    getImageData(rotate?: boolean): ImageData;
    getText(): string;
    getNormalizedTextZones(): DjVuTextZone[] | null;
    reset(): void;
  }

  export default class DjVuDocument {
    constructor(
      arrayBuffer: ArrayBuffer,
      options?: { baseUrl?: string | null; memoryLimit?: number }
    );
    getPagesSizes(): DjVuPageSize[];
    getPagesQuantity(): number;
    getPage(pageNumber: number): Promise<DjVuPage>;
    isBundled(): boolean;
  }
}
