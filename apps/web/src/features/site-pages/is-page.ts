/**
 * Whether the router can show an address. Other paths (`/uploads/…`) and downloads of a page's path
 * (`…/calendar.ics`) are files, which the browser opens: the router would wait for a page forever.
 */
export function isPage(href: string): boolean {
  if (!/^\/(es|en)([/?#]|$)/.test(href)) return false;
  const path = href.split(/[?#]/, 1)[0]!;
  return !/\.[a-z][a-z0-9]{1,5}$/i.test(path);
}
