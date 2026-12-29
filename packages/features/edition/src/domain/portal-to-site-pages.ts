import type { SitePageInput } from '@osutourney/contracts/site-pages';
import { THEME_COLOR_KEYS } from '@osutourney/contracts/branding';
import { SITE_PAGE_BBCODE_MAX, SITE_PAGES_MAX_PER_SCOPE } from '@osutourney/contracts/site-pages';

/**
 * One-shot conversion of the legacy block-based portal document into BBCode site pages.
 * Lossy by design: only content blocks (hero, heading, text, image, video, button, divider)
 * survive; modules, embeds, forms and styling are dropped (static views replace them).
 */

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const httpUrl = (value: unknown) => {
  const url = str(value);
  return /^https?:\/\/\S+$/i.test(url) && !/[\[\]]/.test(url) ? url : '';
};

/** Literal brackets would be read as tags; swap them for the fullwidth look-alikes. */
const escapeBrackets = (text: string) => text.replace(/\[/g, '［').replace(/\]/g, '］');

function inline(text: string): string {
  let out = escapeBrackets(text);
  out = out.replace(/`([^`\n]+)`/g, '[code]$1[/code]');
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '[b]$1[/b]');
  out = out.replace(/__([^_\n]+)__/g, '[u]$1[/u]');
  out = out.replace(/~~([^~\n]+)~~/g, '[s]$1[/s]');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1[i]$2[/i]');
  return out;
}

/** Markdown-ish inline text used by the old rich text → BBCode. */
export function legacyRichTextToBbcode(text: string): string {
  const link = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let result = '';
  let last = 0;
  for (const match of text.matchAll(link)) {
    const index = match.index ?? 0;
    result += inline(text.slice(last, index));
    result += httpUrl(match[2]) ? `[url=${match[2]}]${inline(match[1] ?? '')}[/url]` : inline(match[0]);
    last = index + match[0].length;
  }
  return result + inline(text.slice(last));
}

function linkTag(url: unknown, label: unknown): string {
  const href = httpUrl(url);
  if (!href) return '';
  const text = str(label) || href;
  return `[url=${href}]${escapeBrackets(text)}[/url]`;
}

function blockToBbcode(block: unknown): string[] {
  if (!isObject(block)) return [];
  const props = isObject(block.props) ? block.props : {};
  const children = Array.isArray(block.children) ? block.children : [];
  switch (block.type) {
    case 'hero': {
      const parts = [
        str(props.title) && `[h1]${escapeBrackets(str(props.title))}[/h1]`,
        str(props.subtitle) && legacyRichTextToBbcode(str(props.subtitle)),
        httpUrl(props.imageUrl) && `[img]${httpUrl(props.imageUrl)}[/img]`,
        linkTag(props.ctaUrl, props.ctaLabel),
      ];
      return parts.filter(Boolean) as string[];
    }
    case 'heading': {
      const level = Math.min(3, Math.max(1, Number(props.level) || 2));
      const text = str(props.text);
      return text ? [`[h${level}]${escapeBrackets(text)}[/h${level}]`] : [];
    }
    case 'text': {
      const text = str(props.text);
      return text ? [legacyRichTextToBbcode(text)] : [];
    }
    case 'image':
      return httpUrl(props.src) ? [`[img]${httpUrl(props.src)}[/img]`] : [];
    case 'video':
      return linkTag(props.src, props.title) ? [linkTag(props.src, props.title)] : [];
    case 'button':
    case 'action':
      return linkTag(props.url, props.label) ? [linkTag(props.url, props.label)] : [];
    case 'divider':
      return ['[hr]'];
    case 'box':
    case 'collection':
    case 'form':
      return children.flatMap(blockToBbcode);
    default:
      return [];
  }
}

/** Blocks → BBCode source; blocks are separated by a blank line. Truncated to the page cap. */
export function portalBlocksToBbcode(blocks: unknown): string {
  const list = Array.isArray(blocks) ? blocks : [];
  return list.flatMap(blockToBbcode).join('\n\n').slice(0, SITE_PAGE_BBCODE_MAX);
}

export function slugifyPageSlug(value: unknown, fallback: string): string {
  const slug = str(value).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/g, '');
  return slug || fallback;
}

export type ConvertedPortalPages = { pages: SitePageInput[]; skippedSystem: number; skippedEmpty: number };

/** Custom pages of an old portal document → site page inputs (system pages are static views now). */
export function portalToSitePages(portal: unknown): ConvertedPortalPages {
  const source = isObject(portal) ? portal : {};
  const rows = (Array.isArray(source.pages) ? source.pages : []).filter(isObject);
  const ordered = [...rows].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
  const taken = new Set<string>();
  const pages: SitePageInput[] = [];
  let skippedSystem = 0;
  let skippedEmpty = 0;
  for (const row of ordered) {
    if (row.kind === 'system') {
      skippedSystem += 1;
      continue;
    }
    const bbcode = portalBlocksToBbcode(row.blocks);
    if (!bbcode) {
      skippedEmpty += 1;
      continue;
    }
    if (pages.length >= SITE_PAGES_MAX_PER_SCOPE) break;
    const base = slugifyPageSlug(row.slug ?? row.title, `page-${pages.length + 1}`);
    let slug = base;
    for (let n = 2; taken.has(slug); n += 1) slug = `${base.slice(0, 60)}-${n}`;
    taken.add(slug);
    pages.push({
      slug,
      title: str(row.title).slice(0, 128) || slug,
      published: row.published === true,
      bbcode,
      viewKey: null,
      seoTitle: str(row.seoTitle).slice(0, 70) || null,
      seoDescription: str(row.seoDescription).slice(0, 160) || null,
      seoKeywords: Array.isArray(row.seoKeywords)
        ? row.seoKeywords.map(str).filter(Boolean).slice(0, 16)
        : [],
    });
  }
  return { pages, skippedSystem, skippedEmpty };
}

const COLOR_RE = /^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\([^)]{1,48}\)|hsla?\([^)]{1,48}\)|transparent)$/i;
const IMAGE_KEYS = ['icon', 'cover', 'banner', 'favicon', 'background'] as const;

/**
 * Old site theme → the reduced contract: the 14 colors and the images only.
 * Legacy flat `primaryColor` / `backgroundColor` fold into `colors`; fonts, sizes,
 * background effects and module toggles are dropped by this function (modules live elsewhere).
 */
export function slimSiteTheme(theme: unknown): { colors?: Record<string, string>; images?: Record<string, string> } {
  const source = isObject(theme) ? theme : {};
  const colors: Record<string, string> = {};
  const legacy: Json = { primary: source.primaryColor, background: source.backgroundColor };
  const rawColors = isObject(source.colors) ? source.colors : {};
  for (const key of THEME_COLOR_KEYS) {
    const value = rawColors[key] ?? legacy[key];
    if (typeof value === 'string' && COLOR_RE.test(value.trim())) colors[key] = value.trim();
  }
  const images: Record<string, string> = {};
  const rawImages = isObject(source.images) ? source.images : {};
  for (const key of IMAGE_KEYS) {
    const url = httpUrl(rawImages[key]);
    if (url) images[key] = url;
  }
  return {
    ...(Object.keys(colors).length ? { colors } : {}),
    ...(Object.keys(images).length ? { images } : {}),
  };
}
