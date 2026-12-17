import { describe, expect, it } from "vitest"
import type { PortalBlockDto } from "@osutourney/contracts"
import {
  blockTrail,
  cloneBlockDeep,
  containsBlock,
  findBlock,
  insertBlock,
  moveBlock,
  removeBlock,
  uniquifyPortalPages,
} from "./portal-tree"

function box(id: string, children: PortalBlockDto[] = []): PortalBlockDto {
  return {
    id,
    type: "box",
    style: {},
    props: { layout: "stack" },
    children,
  }
}

function text(id: string): PortalBlockDto {
  return { id, type: "text", style: {}, props: { text: id } }
}

describe("portal-tree", () => {
  it("finds nested blocks and prevents cyclic moves", () => {
    const tree = [box("root", [box("child", [text("leaf")])])]
    expect(findBlock(tree, "leaf")?.parentId).toBe("child")
    expect(containsBlock(tree, "root", "leaf")).toBe(true)
    expect(moveBlock(tree, "root", { parentId: "child", index: 0 })).toEqual(tree)
    expect(blockTrail(tree, "leaf").map((b) => b.id)).toEqual(["root", "child", "leaf"])
  })

  it("moves, inserts, removes and deep-clones", () => {
    let tree: PortalBlockDto[] = [text("a"), text("b")]
    tree = insertBlock(tree, null, 1, box("box", [text("c")]))
    expect(tree.map((b) => b.id)).toEqual(["a", "box", "b"])
    tree = moveBlock(tree, "c", { parentId: null, index: 0 })
    expect(tree[0]?.id).toBe("c")
    const clone = cloneBlockDeep(box("x", [text("y")]), (prefix) => `${prefix}-new`)
    expect(clone.id).toBe("block-new")
    expect(clone.children?.[0]?.id).toBe("block-new")
    tree = removeBlock(tree, "box")
    expect(tree.some((b) => b.id === "box")).toBe(false)
  })

  it("uniquifies duplicate ids so the editor can load pages", () => {
    const pages = uniquifyPortalPages([{
      id: "home",
      blocks: [box("row", [text("row"), text("row")])],
    }]) as Array<{ blocks: Array<{ id: string; children?: Array<{ id: string }> }> }>
    const ids = [
      pages[0]?.blocks[0]?.id,
      pages[0]?.blocks[0]?.children?.[0]?.id,
      pages[0]?.blocks[0]?.children?.[1]?.id,
    ]
    expect(new Set(ids).size).toBe(3)
  })
})
