import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { coreRegistry, createRegistry, defineTag, parse, renderToReact, sanitizeColor, sanitizeSize, sanitizeUrl } from "./index.js"

const html = (src: string, registry = coreRegistry, opts?: Parameters<typeof parse>[1]) =>
  renderToStaticMarkup(createElement("div", null, renderToReact(parse(src, { registry, ...opts }), registry)))

describe("parse", () => {
  it("parses nested tags, args and attrs", () => {
    const ast = parse('[b]a[i]b[/i][/b][color=red]x[/color][url=https://a.b x="1 2"]l[/url]')
    expect(ast.children[0]).toMatchObject({ type: "tag", name: "b" })
    const url = ast.children[2]
    expect(url).toMatchObject({ name: "url", arg: "https://a.b", attrs: { x: "1 2" } })
  })
  it("keeps spaces in args", () => {
    expect(parse("[quote=John Doe]hi[/quote]").children[0]).toMatchObject({ arg: "John Doe" })
  })
  it("is case-insensitive", () => {
    expect(html("[B]x[/B]")).toContain("<strong")
  })
  it("closes unclosed tags and keeps stray closers as text", () => {
    expect(html("[b]bold [i]both")).toContain("<em")
    expect(html("a[/b]b")).toContain("a[/b]b")
  })
  it("treats unknown tags and lone brackets as text", () => {
    expect(html("[foo]x[/foo] [ [b")).toContain("[foo]x[/foo] [ [b")
  })
  it("closing an outer tag auto-closes inner ones", () => {
    expect(html("[b][i]x[/b]y")).toBe('<div><strong class="bbcode-b"><em class="bbcode-i">x</em></strong>y</div>')
  })
  it("handles list items", () => {
    const out = html("[list][*]a[*]b[/list]")
    expect(out.match(/<li>/g)).toHaveLength(2)
    expect(html("[list=1][*]a[/list]")).toContain("<ol")
  })
  it("code is raw", () => {
    const out = html("[code][b]x[/b] <script>[/code]")
    expect(out).toContain("[b]x[/b] &lt;script&gt;")
    expect(out).not.toContain("<strong")
  })
  it("enforces limits", () => {
    expect(parse("a".repeat(70_000)).truncated).toBe(true)
    const deep = parse("[b]".repeat(100) + "x", { limits: { maxDepth: 10 } })
    expect(deep.truncated).toBe(true)
    let d = 0
    let n: any = deep
    while (n.children?.find((c: any) => c.type === "tag")) {
      n = n.children.find((c: any) => c.type === "tag")
      d++
    }
    expect(d).toBe(10)
    const many = parse("[b]x[/b]".repeat(10_000), { limits: { maxNodes: 100 } })
    expect(many.truncated).toBe(true)
  })
  it("survives huge hostile input quickly", () => {
    const t = Date.now()
    for (const s of ["[".repeat(60_000), "[b=".repeat(20_000), "[/b]".repeat(15_000), "[b]".repeat(20_000), "[url=" + "a".repeat(60_000)]) {
      html(s)
    }
    expect(Date.now() - t).toBeLessThan(3000)
  })
})

describe("core rendering", () => {
  it("renders tables, headings, hr, quote, spoiler", () => {
    const out = html("[h1]T[/h1][hr][table][tr][th]a[/th][td]b[/td][/tr][/table][quote=Bob]q[/quote][spoiler=Hid]s[/spoiler]")
    for (const s of ["<h1", "<hr", "<table", "<th", "<td", "<cite", "Bob", "<details", "Hid"]) expect(out).toContain(s)
  })
  it("renders links with safe rel", () => {
    const out = html("[url=https://osu.ppy.sh]osu[/url] [url]http://a.com/x[/url]")
    expect(out.match(/rel="noopener noreferrer nofollow"/g)).toHaveLength(2)
    expect(out).toContain('href="https://osu.ppy.sh/"')
  })
  it("renders images", () => {
    expect(html("[img]https://a.com/i.png[/img]")).toContain('src="https://a.com/i.png"')
  })
  it("applies validated color and size", () => {
    expect(html("[color=#f00]x[/color]")).toContain("color:#f00")
    expect(html("[size=150]x[/size]")).toContain("font-size:150%")
  })
})

describe("sanitizers", () => {
  it("urls", () => {
    expect(sanitizeUrl("https://a.com")).toBe("https://a.com/")
    for (const bad of ["javascript:alert(1)", " javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "data:text/html,x", "//evil.com", "/rel", "ftp://a.com", "https://u:p@a.com", "https://a.com/ x", "vbscript:x", "file:///etc/passwd", ""])
      expect(sanitizeUrl(bad), bad).toBeNull()
  })
  it("colors and sizes", () => {
    expect(sanitizeColor("Red")).toBe("red")
    for (const bad of ["red;background:url(x)", "expression(1)", "url(x)", "#12", "var(--x)", "rgb(0,0,0)"]) expect(sanitizeColor(bad)).toBeNull()
    expect(sanitizeSize("100")).toBe("100%")
    for (const bad of ["10", "500", "100px", "1e2", "100;x", "-100"]) expect(sanitizeSize(bad)).toBeNull()
  })
})

describe("XSS corpus", () => {
  const corpus = [
    "[url=javascript:alert(1)]x[/url]",
    "[url]javascript:alert(1)[/url]",
    "[url=JAVASCRIPT:alert(1)]x[/url]",
    "[url=&#106;avascript:alert(1)]x[/url]",
    "[url=data:text/html;base64,PHNjcmlwdD4=]x[/url]",
    '[url="https://a.com" onclick="alert(1)"]x[/url]',
    '[url=https://a.com" onmouseover="alert(1)]x[/url]',
    "[img]javascript:alert(1)[/img]",
    '[img]https://a.com/x.png" onerror="alert(1)[/img]',
    "[img]https://a.com/x.png onerror=alert(1)[/img]",
    "[color=red;background:url(javascript:alert(1))]x[/color]",
    '[color="red" onclick=alert(1)]x[/color]',
    "[size=100;position:fixed]x[/size]",
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "[b]<svg onload=alert(1)>[/b]",
    "[code]</code><script>alert(1)</script>[/code]",
    "[b][i][u][s]<script>alert(1)</script>",
    "[spoiler=<script>alert(1)</script>]x[/spoiler]",
    "[quote=<img src=x onerror=alert(1)>]x[/quote]",
    "[list=<script>][*]<script>alert(1)</script>[/list]",
    "[td colspan=<script>]x[/td]",
    "[b\x00]x[/b]",
    "[url=https://a.com]<script>[/url]",
  ]
  for (const src of corpus) {
    it(src, () => {
      const out = html(src)
      expect(out).not.toMatch(/<script/i)
      expect(out).not.toMatch(/<svg/i)
      expect(out).not.toMatch(/<img[^>]+onerror/i)
      // no attribute starting an event handler / javascript href
      expect(out).not.toMatch(/<[^>]*\son[a-z]+=/i)
      expect(out).not.toMatch(/href="\s*javascript:/i)
      expect(out).not.toMatch(/src="\s*javascript:/i)
      expect(out).not.toMatch(/style="[^"]*(url|expression|position)/i)
    })
  }
})

describe("registry extensibility", () => {
  it("registers extra tags without touching the parser", () => {
    const reg = coreRegistry.extend(
      defineTag({
        name: "button",
        render: ({ key, node, children }) => createElement("button", { key, type: "button", "data-action": node.attrs.action }, children),
      }),
      defineTag({ name: "form", render: ({ key, children }) => createElement("form", { key }, children) }),
    )
    const out = html("[form][button action=save]Go[/button][/form]", reg)
    expect(out).toBe('<div><form><button type="button" data-action="save">Go</button></form></div>')
    expect(html("[button]x[/button]")).toContain("[button]x[/button]")
  })
  it("rejects invalid tag names", () => {
    expect(() => defineTag({ name: "a b", render: () => null })).toThrow()
    expect(createRegistry([]).names()).toEqual([])
  })
})
