/**
 * `[audio]` renders the browser's player, which also starts loading every song of the page. Its
 * place is kept with the url for the player of the site (`BbxControls` mounts it).
 */
export function withSitePlayers(html: string): string {
  return html.replace(/<audio\b([^>]*)>[^]*?<\/audio>/g, (native, attrs: string) => {
    const src = /\ssrc="([^"]*)"/.exec(attrs)?.[1]
    if (!src) return native
    const className = /\sclass="([^"]*)"/.exec(attrs)?.[1] ?? "bbx-audio"
    return `<span class="${className}" data-bbx-audio="${src}"></span>`
  })
}
