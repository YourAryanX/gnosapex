/**
 * Shared viewport classification helpers so JS layout math and CSS media queries
 * agree across portrait phones, landscape phones, tablets, and desktops.
 */
export function isMobileLandscape(width: number, height: number): boolean {
  return width >= 500 && height < 520 && width > height;
}

export function isDesktopSpreadView(width: number, height: number): boolean {
  return width >= 1024 && height >= 520;
}
