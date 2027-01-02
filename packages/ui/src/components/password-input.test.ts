import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { PasswordInput } from "./password-input"

describe("PasswordInput", () => {
  it("hides the value and names its reveal button", () => {
    const html = renderToStaticMarkup(createElement(PasswordInput, { defaultValue: "x" }))
    expect(html).toContain('type="password"')
    expect(html).toContain('aria-label="Show password"')
    expect(html).toContain('aria-pressed="false"')
  })

  it("takes the label it is given", () => {
    const html = renderToStaticMarkup(createElement(PasswordInput, { toggleLabel: "Mostrar contraseña" }))
    expect(html).toContain('aria-label="Mostrar contraseña"')
  })
})
