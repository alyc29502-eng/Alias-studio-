declare module 'page-flip' {
  export class PageFlip {
    constructor(element: HTMLElement, setting: Record<string, any>);
    loadFromHTML(items: NodeListOf<Element> | Element[]): void;
    loadFromImages(imagesPaths: string[]): void;
    turnToPrevPage(): void;
    turnToNextPage(): void;
    flipNext(corner?: 'top' | 'bottom'): void;
    flipPrev(corner?: 'top' | 'bottom'): void;
    flip(pageIndex: number, corner?: 'top' | 'bottom'): void;
    destroy(): void;
    on(event: string, callback: (e: any) => void): void;
    off(event: string): void;
    getCurrentPageIndex(): number;
    getPageCount(): number;
    getOrientation(): 'portrait' | 'landscape';
    update(): void;
  }
}
