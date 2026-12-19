export { parse, DEFAULT_LIMITS, type ParseOptions } from "./parse.js"
export { renderToReact, plainText } from "./render.js"
export { defineTag, createRegistry, type TagRegistry } from "./registry.js"
export { coreTags, coreRegistry } from "./core-tags.js"
export { sanitizeUrl, sanitizeColor, sanitizeSize } from "./sanitize.js"
export type {
  AstNode,
  TextNode,
  TagNode,
  RootNode,
  TagDefinition,
  RenderContext,
  ParseLimits,
} from "./types.js"
