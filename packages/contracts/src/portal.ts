import { z } from 'zod';
import { themeColorValueSchema } from './branding.js';
import { idSchema } from './ids.js';
import { httpUrlSchema, portalLinkUrlSchema } from './json.js';

const jsonRecord = z.record(z.unknown());
const colorValueSchema = themeColorValueSchema;
const httpUrl = httpUrlSchema(2048);
const portalLinkUrl = portalLinkUrlSchema.nullable();

/** CSS length: number (px), short unit string, or `auto`. */
const cssLengthSchema = z.union([
  z.number().finite(),
  z.literal('auto'),
  z.string().max(32).regex(/^-?\d+(\.\d+)?(px|%|em|rem)?$/i),
]);
const spacingBoxSchema = z.object({
  top: cssLengthSchema.optional(),
  right: cssLengthSchema.optional(),
  bottom: cssLengthSchema.optional(),
  left: cssLengthSchema.optional(),
}).strict();
const cornersBoxSchema = z.object({
  topLeft: cssLengthSchema.optional(),
  topRight: cssLengthSchema.optional(),
  bottomRight: cssLengthSchema.optional(),
  bottomLeft: cssLengthSchema.optional(),
}).strict();

export const PORTAL_MAX_DEPTH = 6;
export const PORTAL_MAX_CHILDREN = 100;
export const PORTAL_MAX_NODES_PER_PAGE = 200;
export const PORTAL_MAX_NODES_PER_PORTAL = 500;
export const PORTAL_MAX_PAGES = 50;

/** Shared CSS-like style on every portal block (Elementor-style panel). */
export const portalBlockStyleSchema = z.object({
  margin: spacingBoxSchema.optional(),
  padding: spacingBoxSchema.optional(),
  marginAll: cssLengthSchema.optional(),
  paddingAll: cssLengthSchema.optional(),
  width: cssLengthSchema.optional(),
  height: cssLengthSchema.optional(),
  maxWidth: cssLengthSchema.optional(),
  minHeight: cssLengthSchema.optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  justify: z.enum(['start', 'center', 'end', 'space-between']).optional(),
  fontFamily: z.string().max(128).optional(),
  fontSize: cssLengthSchema.optional(),
  fontWeight: z.union([
    z.enum(['normal', 'bold']),
    z.number().int().min(100).max(900),
  ]).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  lineHeight: cssLengthSchema.optional(),
  letterSpacing: cssLengthSchema.optional(),
  textAlign: z.enum(['left', 'center', 'right', 'justify']).optional(),
  color: colorValueSchema.optional(),
  backgroundColor: colorValueSchema.optional(),
  backgroundImage: httpUrl.optional(),
  borderRadius: cssLengthSchema.optional(),
  borderRadiusCorners: cornersBoxSchema.optional(),
  borderWidth: cssLengthSchema.optional(),
  borderColor: colorValueSchema.optional(),
  opacity: z.number().min(0).max(1).optional(),
  boxShadow: z.enum(['none', 'sm', 'md', 'lg']).optional(),
  position: z.enum(['relative', 'absolute', 'sticky']).optional(),
  top: cssLengthSchema.optional(),
  right: cssLengthSchema.optional(),
  bottom: cssLengthSchema.optional(),
  left: cssLengthSchema.optional(),
  overflow: z.enum(['visible', 'hidden', 'auto', 'scroll']).optional(),
  zIndex: z.union([
    z.literal('auto'),
    z.number().int().min(-20).max(100),
  ]).optional(),
}).strict();

export const portalBlockStylePartialSchema = portalBlockStyleSchema.partial();

export const portalBoxLayoutSchema = z.enum(['stack', 'row', 'grid']);

/** Curated portal data sources (no free-form API / WS for organizers). */
export const portalDataSourceIdSchema = z.enum([
  'rounds',
  'matches',
  'matches_live',
  'teams',
  'players',
  'staff',
  'referees',
  'standings',
  'mappools',
  'mappool_maps',
  'media',
  'stats_mvp',
  'lobbies',
]);

export const portalFieldVariantSchema = z.enum([
  'text',
  'image',
  'avatar',
  'chip',
  'datetime',
  'link',
  'score',
]);

/** Curated portal actions for editable form / action blocks (host app wires handlers). */
export const portalActionIdSchema = z.enum([
  'register_player',
  'register_team',
  'register_free_agent',
  'register_staff',
  'schedule_propose',
  'schedule_peer_accept',
  'lobby_join',
  'navigate',
]);

export const portalContentBlockTypeSchema = z.enum([
  'box',
  'collection',
  'field',
  'form',
  'input',
  'action',
  'hero',
  'heading',
  'text',
  'image',
  'video',
  'button',
  'spacer',
  'divider',
  'instance',
  'bracket',
  'embed_roster',
  'embed_schedule',
  'embed_standings',
  'embed_mappool',
]);

export const portalModuleBlockTypeSchema = z.enum([
  'module_overview',
  'module_live_matches',
  'module_mvp',
  'module_schedule',
  'module_standings',
  'module_brackets',
  'module_groups',
  'module_teams',
  'module_players',
  'module_staff',
  'module_mappools',
  'module_rounds',
  'module_lobbies',
  'module_stats',
  'module_free_agents',
  'module_register',
  'module_screening',
  'module_my_team',
  'module_team_detail',
  'module_player_detail',
  'module_match_detail',
  'module_mappool_detail',
  'module_edition_grid',
]);

export const portalBlockTypeSchema = z.enum([
  ...portalContentBlockTypeSchema.options,
  ...portalModuleBlockTypeSchema.options,
]);

export const editionPortalSystemKeySchema = z.enum([
  'home',
  'rules',
  'about',
  'schedule',
  'matches',
  'match_detail',
  'standings',
  'brackets',
  'groups',
  'teams',
  'team_detail',
  'players',
  'player_detail',
  'staff',
  'mappools',
  'mappool_detail',
  'rounds',
  'lobbies',
  'stats',
  'free_agents',
  'register',
  'screening',
  'my_team',
]);

export const tournamentPortalSystemKeySchema = z.enum(['home']);

export const portalPageKindSchema = z.enum(['custom', 'system']);

const blockIdSchema = z.string().min(1).max(64);
const plainText = (max: number) => z.string().max(max);

const portalBlockBase = {
  id: blockIdSchema,
  /** Optional staff-facing label in the editor (does not change `type`). */
  name: plainText(64).optional(),
  style: portalBlockStyleSchema.default({}),
  styleByBreakpoint: z.object({
    tablet: portalBlockStylePartialSchema.optional(),
    mobile: portalBlockStylePartialSchema.optional(),
  }).strict().optional(),
  styleStates: z.object({
    hover: portalBlockStylePartialSchema.optional(),
    focus: portalBlockStylePartialSchema.optional(),
  }).strict().optional(),
};

const embedPropsSchema = z.object({
  limit: z.number().int().positive().max(500).optional(),
  /** Preferred division filter (bigint identity). */
  division_id: idSchema.optional(),
  /** Legacy portal config value; retained for read compatibility only. */
  phase_id: idSchema.optional(),
}).strict();

const embedMappoolPropsSchema = z.object({
  limit: z.number().int().positive().max(500).optional(),
  mappool_id: idSchema.optional(),
  division_id: idSchema.optional(),
}).strict();

const modulePropsSchema = z.object({
  limit: z.number().int().positive().max(500).optional(),
  division_id: idSchema.optional(),
  /** Optional sub-view for modules that host tabs/routes (e.g. my_team). */
  view: plainText(64).optional(),
}).strict().default({});

const boxPropsObjectSchema = z.object({
  layout: portalBoxLayoutSchema.default('stack'),
  gap: cssLengthSchema.optional(),
  columns: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
  ]).optional(),
  wrap: z.boolean().optional(),
  alignItems: z.enum(['start', 'center', 'end', 'stretch']).optional(),
  justifyContent: z.enum(['start', 'center', 'end', 'space-between']).optional(),
}).strict();
const boxPropsSchema = boxPropsObjectSchema.default({});

const collectionFilterSchema = z.object({
  status: plainText(64).optional(),
  role: plainText(64).optional(),
  round_id: idSchema.optional(),
  liveOnly: z.boolean().optional(),
}).strict();

const collectionPropsSchema = z.object({
  source: portalDataSourceIdSchema.default('matches'),
  limit: z.number().int().positive().max(500).optional(),
  division_id: idSchema.optional(),
  filter: collectionFilterSchema.optional(),
  sort: z.enum([
    'asc',
    'desc',
    'scheduled_at',
    'scheduled_at_desc',
    'name',
    'name_desc',
  ]).optional(),
  emptyText: plainText(256).optional(),
  live: z.boolean().optional(),
  layout: portalBoxLayoutSchema.default('stack'),
  gap: cssLengthSchema.optional(),
  columns: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
  ]).optional(),
  wrap: z.boolean().optional(),
  alignItems: z.enum(['start', 'center', 'end', 'stretch']).optional(),
  justifyContent: z.enum(['start', 'center', 'end', 'space-between']).optional(),
}).strict().default({});

const fieldPropsSchema = z.object({
  /** Dot path into the current collection item (closed catalog per source). */
  path: plainText(64).default('label'),
  variant: portalFieldVariantSchema.default('text'),
  fallback: plainText(128).optional(),
  hrefPath: plainText(64).optional(),
}).strict().default({});

type PortalBlockStyle = z.infer<typeof portalBlockStyleSchema>;

type PortalLeafProps =
  | Record<string, never>
  | {
      title?: string;
      subtitle?: string;
      i18nKey?: string;
      i18nSubtitleKey?: string;
      i18nCtaKey?: string;
      imageUrl?: string | null;
      variant?: 'panel' | 'banner';
      useBrandBanner?: boolean;
      ctaLabel?: string;
      ctaUrl?: string | null;
    }
  | { text?: string; i18nKey?: string; level?: number }
  | { text?: string; i18nKey?: string }
  | {
      src?: string | null;
      alt?: string;
      objectFit?: 'cover' | 'contain';
      loading?: 'lazy' | 'eager';
      decoding?: 'async' | 'sync' | 'auto';
      fetchPriority?: 'high' | 'low' | 'auto';
    }
  | {
      provider?: 'youtube' | 'vimeo' | 'file';
      src?: string | null;
      poster?: string | null;
      title?: string;
      autoplay?: boolean;
      muted?: boolean;
      loop?: boolean;
      controls?: boolean;
      preload?: 'none' | 'metadata' | 'auto';
      lazy?: boolean;
      aspectRatio?: '16:9' | '4:3' | '1:1' | '9:16';
    }
  | {
      label?: string;
      i18nKey?: string;
      url?: string | null;
      variant?: 'solid' | 'outline' | 'ghost';
    }
  | {
      name?: string;
      label?: string;
      i18nLabelKey?: string;
      inputType?: 'text' | 'datetime' | 'select' | 'hidden' | 'textarea';
      placeholder?: string;
      required?: boolean;
      options?: Array<{ value: string; label: string }>;
    }
  | {
      label?: string;
      i18nKey?: string;
      action?: z.infer<typeof portalActionIdSchema>;
      variant?: 'solid' | 'outline' | 'ghost';
      payloadFromItem?: string[];
      url?: string | null;
    }
  | {
      division_id?: number;
      bracket_id?: number;
      emptyText?: string;
    }
  | { thickness?: number | string }
  | { limit?: number; division_id?: number; phase_id?: number }
  | { limit?: number; mappool_id?: number; division_id?: number }
  | { limit?: number; division_id?: number; view?: string };

type BoxProps = {
  layout?: 'stack' | 'row' | 'grid';
  gap?: number | string;
  columns?: 1 | 2 | 3 | 4;
  wrap?: boolean;
  alignItems?: 'start' | 'center' | 'end' | 'stretch';
  justifyContent?: 'start' | 'center' | 'end' | 'space-between';
};

type FormProps = BoxProps & {
  action?: z.infer<typeof portalActionIdSchema>;
  submitLabel?: string;
  i18nSubmitKey?: string;
};

type CollectionProps = BoxProps & {
  source?: z.infer<typeof portalDataSourceIdSchema>;
  limit?: number;
  division_id?: number;
  filter?: {
    status?: string;
    role?: string;
    round_id?: number;
    liveOnly?: boolean;
  };
  sort?: 'asc' | 'desc' | 'scheduled_at' | 'scheduled_at_desc' | 'name' | 'name_desc';
  emptyText?: string;
  live?: boolean;
};

type FieldProps = {
  path?: string;
  variant?: z.infer<typeof portalFieldVariantSchema>;
  fallback?: string;
  hrefPath?: string;
};

/** Recursive portal block — `box` and `collection` may own `children`. */
export type PortalBlockDto = {
  id: string;
  type: z.infer<typeof portalBlockTypeSchema>;
  /** Optional staff-facing label in the editor (does not change `type`). */
  name?: string;
  style: PortalBlockStyle;
  styleByBreakpoint?: {
    tablet?: Partial<PortalBlockStyle>;
    mobile?: Partial<PortalBlockStyle>;
  };
  styleStates?: {
    hover?: Partial<PortalBlockStyle>;
    focus?: Partial<PortalBlockStyle>;
  };
  props:
    | PortalLeafProps
    | BoxProps
    | CollectionProps
    | FieldProps
    | FormProps
    | { componentId?: string; variantId?: string }
    | {
      src?: string | null;
      alt?: string;
      objectFit?: 'cover' | 'contain';
      loading?: 'lazy' | 'eager';
      decoding?: 'async' | 'sync' | 'auto';
      fetchPriority?: 'high' | 'low' | 'auto';
      /** Bind `src` from the current collection item field path. */
      srcField?: string;
    };
  children?: PortalBlockDto[];
};

function leafBlock<T extends string, P extends z.ZodTypeAny>(type: T, props: P) {
  return z.object({
    ...portalBlockBase,
    type: z.literal(type),
    props,
  });
}

const portalInputTypeSchema = z.enum(['text', 'datetime', 'select', 'hidden', 'textarea']);

const formPropsSchema = boxPropsObjectSchema.extend({
  action: portalActionIdSchema.optional(),
  submitLabel: plainText(64).optional(),
  i18nSubmitKey: plainText(160).optional(),
}).default({});

const portalLeafBlockSchema = z.discriminatedUnion('type', [
  leafBlock('hero', z.object({
    title: plainText(256).default(''),
    subtitle: plainText(512).default(''),
    i18nKey: plainText(160).optional(),
    i18nSubtitleKey: plainText(160).optional(),
    i18nCtaKey: plainText(160).optional(),
    imageUrl: httpUrl.nullable().optional(),
    /** `banner` uses cover/bleed art; `panel` is the compact card hero. */
    variant: z.enum(['panel', 'banner']).default('banner'),
    /** When true and imageUrl is empty, public CSS uses `--site-cover` / `--site-banner`. */
    useBrandBanner: z.boolean().default(true),
    ctaLabel: plainText(64).optional(),
    ctaUrl: portalLinkUrl.optional(),
  }).strict().default({})),
  leafBlock('heading', z.object({
    text: plainText(256).default(''),
    i18nKey: plainText(160).optional(),
    level: z.number().int().min(1).max(3).default(2),
  }).strict().default({})),
  leafBlock('text', z.object({
    text: plainText(20_000).default(''),
    i18nKey: plainText(160).optional(),
  }).strict().default({})),
  leafBlock('field', fieldPropsSchema),
  leafBlock('image', z.object({
    src: httpUrl.nullable().optional(),
    /** When set inside a collection, resolves `src` from the item. */
    srcField: plainText(64).optional(),
    alt: plainText(256).default(''),
    objectFit: z.enum(['cover', 'contain']).default('cover'),
    loading: z.enum(['lazy', 'eager']).default('lazy'),
    decoding: z.enum(['async', 'sync', 'auto']).default('async'),
    fetchPriority: z.enum(['high', 'low', 'auto']).optional(),
  }).strict().default({})),
  leafBlock('video', z.object({
    provider: z.enum(['youtube', 'vimeo', 'file']).default('youtube'),
    src: httpUrl.nullable().optional(),
    poster: httpUrl.nullable().optional(),
    title: plainText(128).optional(),
    autoplay: z.boolean().default(false),
    muted: z.boolean().default(true),
    loop: z.boolean().default(false),
    controls: z.boolean().default(true),
    preload: z.enum(['none', 'metadata', 'auto']).default('metadata'),
    lazy: z.boolean().default(true),
    aspectRatio: z.enum(['16:9', '4:3', '1:1', '9:16']).default('16:9'),
  }).strict().default({})),
  leafBlock('button', z.object({
    label: plainText(64).default(''),
    i18nKey: plainText(160).optional(),
    url: portalLinkUrl.optional(),
    variant: z.enum(['solid', 'outline', 'ghost']).default('solid'),
  }).strict().default({})),
  leafBlock('input', z.object({
    name: plainText(64).default('field'),
    label: plainText(128).default(''),
    i18nLabelKey: plainText(160).optional(),
    inputType: portalInputTypeSchema.default('text'),
    placeholder: plainText(128).optional(),
    required: z.boolean().default(false),
    options: z.array(z.object({
      value: plainText(64),
      label: plainText(128),
    }).strict()).max(32).optional(),
  }).strict().default({})),
  leafBlock('action', z.object({
    label: plainText(64).default('Submit'),
    i18nKey: plainText(160).optional(),
    action: portalActionIdSchema.default('navigate'),
    variant: z.enum(['solid', 'outline', 'ghost']).default('solid'),
    /** Merge paths from the current collection item into the action payload. */
    payloadFromItem: z.array(plainText(64)).max(16).optional(),
    url: portalLinkUrl.optional(),
  }).strict().default({})),
  leafBlock('bracket', z.object({
    division_id: idSchema.optional(),
    bracket_id: idSchema.optional(),
    emptyText: plainText(256).optional(),
  }).strict().default({})),
  leafBlock('spacer', z.object({}).strict().default({})),
  leafBlock('divider', z.object({
    thickness: cssLengthSchema.optional(),
  }).strict().default({})),
  leafBlock('instance', z.object({
    componentId: blockIdSchema,
    variantId: blockIdSchema.optional(),
  }).strict()),
  leafBlock('embed_roster', embedPropsSchema.default({})),
  leafBlock('embed_schedule', embedPropsSchema.default({})),
  leafBlock('embed_standings', embedPropsSchema.default({})),
  leafBlock('embed_mappool', embedMappoolPropsSchema.default({})),
  ...portalModuleBlockTypeSchema.options.map((type) => leafBlock(type, modulePropsSchema)),
]);

export const portalBlockSchema: z.ZodType<PortalBlockDto> = z.lazy(() =>
  z.union([
    z.object({
      ...portalBlockBase,
      type: z.literal('box'),
      props: boxPropsSchema,
      children: z.array(portalBlockSchema).max(PORTAL_MAX_CHILDREN).default([]),
    }),
    z.object({
      ...portalBlockBase,
      type: z.literal('collection'),
      props: collectionPropsSchema,
      children: z.array(portalBlockSchema).max(PORTAL_MAX_CHILDREN).default([]),
    }),
    z.object({
      ...portalBlockBase,
      type: z.literal('form'),
      props: formPropsSchema,
      children: z.array(portalBlockSchema).max(PORTAL_MAX_CHILDREN).default([]),
    }),
    portalLeafBlockSchema,
  ]),
) as z.ZodType<PortalBlockDto>;

function hasPortalChildren(block: PortalBlockDto): boolean {
  return block.type === 'box' || block.type === 'collection' || block.type === 'form';
}

function countPortalNodes(blocks: PortalBlockDto[], depth = 1): { nodes: number; maxDepth: number } {
  let nodes = 0;
  let maxDepth = depth;
  for (const block of blocks) {
    nodes += 1;
    if (hasPortalChildren(block) && Array.isArray(block.children) && block.children.length) {
      const nested = countPortalNodes(block.children, depth + 1);
      nodes += nested.nodes;
      maxDepth = Math.max(maxDepth, nested.maxDepth);
    }
  }
  return { nodes, maxDepth };
}

function collectBlockIds(blocks: PortalBlockDto[], into: string[]) {
  for (const block of blocks) {
    into.push(block.id);
    if (hasPortalChildren(block) && block.children?.length) collectBlockIds(block.children, into);
  }
}

export const portalPageSchema = z.object({
  id: blockIdSchema,
  slug: z.string().min(1).max(64),
  title: z.string().min(1).max(128),
  published: z.boolean().default(false),
  order: z.number().int().nonnegative().default(0),
  kind: portalPageKindSchema.default('custom'),
  systemKey: z.union([editionPortalSystemKeySchema, tournamentPortalSystemKeySchema]).optional(),
  /** Optional HTML title override (≤70). Falls back to `title` in public metadata. */
  seoTitle: z.string().max(70).optional(),
  /** Optional meta description (≤160). */
  seoDescription: z.string().max(160).optional(),
  /** Optional keyword tags for meta keywords / internal SEO hints. */
  seoKeywords: z.array(z.string().min(1).max(40)).max(16).optional(),
  blocks: z.array(portalBlockSchema).default([]),
}).superRefine((page, ctx) => {
  if (page.kind === 'system' && !page.systemKey) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'system pages require systemKey',
      path: ['systemKey'],
    });
  }
  if (page.kind === 'custom' && page.systemKey) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'custom pages cannot set systemKey',
      path: ['systemKey'],
    });
  }
  const { nodes, maxDepth } = countPortalNodes(page.blocks);
  if (nodes > PORTAL_MAX_NODES_PER_PAGE) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `page exceeds ${PORTAL_MAX_NODES_PER_PAGE} blocks`,
      path: ['blocks'],
    });
  }
  if (maxDepth > PORTAL_MAX_DEPTH) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `page nesting exceeds depth ${PORTAL_MAX_DEPTH}`,
      path: ['blocks'],
    });
  }
  const ids: string[] = [];
  collectBlockIds(page.blocks, ids);
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `duplicate block id ${id}`,
        path: ['blocks'],
      });
      break;
    }
    seen.add(id);
  }
});

export const portalComponentVariantSchema = z.object({
  id: blockIdSchema,
  name: plainText(64),
  master: portalBlockSchema,
}).strict();

export const portalComponentSchema = z.object({
  id: blockIdSchema,
  name: plainText(64),
  description: plainText(256).optional(),
  master: portalBlockSchema,
  variants: z.array(portalComponentVariantSchema).max(24).default([]),
}).strict();

export const editionPortalSchema = z.object({
  theme: jsonRecord.optional(),
  pages: z.array(portalPageSchema).max(PORTAL_MAX_PAGES).default([]),
  components: z.array(portalComponentSchema).max(48).default([]),
}).passthrough().superRefine((portal, ctx) => {
  let total = 0;
  for (const page of portal.pages) {
    total += countPortalNodes(page.blocks).nodes;
  }
  if (total > PORTAL_MAX_NODES_PER_PORTAL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `portal exceeds ${PORTAL_MAX_NODES_PER_PORTAL} blocks`,
      path: ['pages'],
    });
  }
});

/** Tournament hub uses the same document shape under `settings.portal`. */
export const tournamentPortalSchema = editionPortalSchema;

export const updateEditionPortalSchema = z.object({
  portal: editionPortalSchema,
});
export const updateTournamentPortalSchema = z.object({
  portal: tournamentPortalSchema,
});
export const patchEditionThemeSchema = z.object({ theme: jsonRecord });

export type PortalBlockStyleDto = z.infer<typeof portalBlockStyleSchema>;
export type PortalBlockTypeDto = z.infer<typeof portalBlockTypeSchema>;
export type PortalPageDto = z.infer<typeof portalPageSchema>;
export type EditionPortalDto = z.infer<typeof editionPortalSchema>;
export type TournamentPortalDto = z.infer<typeof tournamentPortalSchema>;
export type EditionPortalSystemKey = z.infer<typeof editionPortalSystemKeySchema>;
export type TournamentPortalSystemKey = z.infer<typeof tournamentPortalSystemKeySchema>;
export type PortalPageKind = z.infer<typeof portalPageKindSchema>;
export type PortalDataSourceId = z.infer<typeof portalDataSourceIdSchema>;
export type PortalFieldVariant = z.infer<typeof portalFieldVariantSchema>;
export type PortalModuleBlockType = z.infer<typeof portalModuleBlockTypeSchema>;
