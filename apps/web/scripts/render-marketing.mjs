import { mkdir, readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const marketingDir = path.join(root, "public", "marketing")
const brandDir = path.join(root, "public", "brand")

const FONT = "Segoe UI, Nunito Sans, sans-serif"
const C = {
  bg: "#0b1220",
  window: "#10182a",
  side: "#132038",
  card: "#18243a",
  card2: "#1d2d48",
  line: "rgba(186,220,255,0.12)",
  text: "#eef4fb",
  muted: "#9aadc4",
  mint: "#7ec8f2",
  mintHot: "#b7e0fa",
  onMint: "#0d1624",
  gold: "#e4cf96",
  live: "#f0a36a",
}

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

function text(x, y, value, opts = {}) {
  const {
    size = 26,
    fill = C.text,
    weight = 600,
    anchor = "start",
    opacity = 1,
  } = opts
  return `<text x="${x}" y="${y}" fill="${fill}" fill-opacity="${opacity}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${esc(value)}</text>`
}

function mark(cx, cy, r = 16) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.mint}" stroke-width="${Math.max(2.4, r * 0.16)}"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.3}" fill="${C.mint}"/>`
}

function chip(x, y, label, opts = {}) {
  const fill = opts.fill ?? C.card2
  const color = opts.color ?? C.mint
  const w = opts.w ?? Math.max(88, label.length * 13 + 28)
  const h = opts.h ?? 36
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"/>
    ${text(x + w / 2, y + h * 0.68, label, { size: opts.size ?? 18, fill: color, weight: 700, anchor: "middle" })}`
}

function button(x, y, label, opts = {}) {
  const w = opts.w ?? 168
  const h = opts.h ?? 48
  const fill = opts.fill ?? C.mint
  const color = opts.color ?? C.onMint
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${fill}"/>
    ${text(x + w / 2, y + h * 0.66, label, { size: 20, fill: color, weight: 700, anchor: "middle" })}`
}

function avatar(cx, cy, initials, fill = C.card2) {
  return `<circle cx="${cx}" cy="${cy}" r="22" fill="${fill}"/>
    ${text(cx, cy + 7, initials, { size: 15, fill: C.mintHot, weight: 700, anchor: "middle" })}`
}

function panel(x, y, w, h, fill = C.card) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="${fill}" stroke="${C.line}"/>`
}

function canvas(w, h, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#08101a"/>
        <stop offset="0.55" stop-color="#12304a"/>
        <stop offset="1" stop-color="#0a1520"/>
      </linearGradient>
      <radialGradient id="glow" cx="78%" cy="12%" r="50%">
        <stop offset="0" stop-color="#7ec8f2" stop-opacity="0.28"/>
        <stop offset="1" stop-color="#7ec8f2" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="cover" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#2f5f9a"/>
        <stop offset="1" stop-color="#16324c"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#bg)"/>
    <rect width="${w}" height="${h}" fill="url(#glow)"/>
    ${body}
  </svg>`
}

function windowFrame(w, h, inner) {
  const x = 28
  const y = 24
  const ww = w - 56
  const hh = h - 48
  return `${panel(x, y, ww, hh, C.window)}
    <rect x="${x}" y="${y}" width="${ww}" height="54" rx="22" fill="#152033"/>
    <rect x="${x}" y="${y + 28}" width="${ww}" height="26" fill="#152033"/>
    <circle cx="${x + 28}" cy="${y + 27}" r="6" fill="#d7ecff" opacity="0.28"/>
    <circle cx="${x + 48}" cy="${y + 27}" r="6" fill="#d7ecff" opacity="0.2"/>
    <circle cx="${x + 68}" cy="${y + 27}" r="6" fill="#d7ecff" opacity="0.14"/>
    ${text(x + 96, y + 35, "osutourney.com", { size: 18, fill: C.muted, weight: 600 })}
    ${inner}`
}

function shell(active, content) {
  const items = ["Overview", "Matches", "Lobbies", "Brackets", "Mappools", "Teams", "Staff", "Stats"]
  const side = items
    .map((label, i) => {
      const y = 214 + i * 56
      const on = label === active
      return `${on ? `<rect x="52" y="${y - 28}" width="236" height="46" rx="14" fill="#23406a"/>` : ""}
        ${text(76, y + 2, label, { size: 22, fill: on ? C.mintHot : C.muted, weight: on ? 700 : 600 })}`
    })
    .join("")
  return `${windowFrame(
    1600,
    1000,
    `<rect x="28" y="78" width="292" height="898" fill="${C.side}"/>
      ${mark(78, 128, 18)}
      ${text(108, 136, "Winter Arena", { size: 22, weight: 700 })}
      ${text(108, 164, "Edition 4", { size: 16, fill: C.muted, weight: 600 })}
      ${side}
      ${content}`,
  )}`
}

function mapThumb(x, y, w, h, tone = "#2f5f9a") {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${tone}"/>
    <circle cx="${x + w * 0.72}" cy="${y + h * 0.34}" r="${Math.min(w, h) * 0.18}" fill="#d7ecff" opacity="0.18"/>
    <circle cx="${x + w * 0.28}" cy="${y + h * 0.68}" r="${Math.min(w, h) * 0.22}" fill="#7ec8f2" opacity="0.22"/>`
}

function matchRow(x, y, w, left, right, score, status) {
  return `${panel(x, y, w, 86, C.card)}
    ${avatar(x + 42, y + 43, left.slice(0, 1), "#24507a")}
    ${text(x + 76, y + 52, left, { size: 24, weight: 700 })}
    ${text(x + w / 2, y + 52, score, { size: 24, fill: C.mint, weight: 800, anchor: "middle" })}
    ${text(x + w - 168, y + 52, right, { size: 24, weight: 700, anchor: "end" })}
    ${avatar(x + w - 132, y + 43, right.slice(0, 1), "#3a5d78")}
    ${chip(x + w - 92, y + 25, status, { w: 76, h: 36, size: 15, fill: status === "Live" ? "#3a2a1c" : C.card2, color: status === "Live" ? C.live : C.mint })}`
}

const scenes = {
  hero: () =>
    canvas(
      1600,
      1000,
      shell(
        "Overview",
        `${text(360, 148, "Edition portal", { size: 40, weight: 750 })}
        ${chip(820, 116, "Active", { w: 108 })}
        ${button(1324, 108, "Register", { w: 196 })}
        ${panel(360, 188, 1160, 168, "#1a3558")}
        ${text(392, 250, "Winter Arena · Edition 4", { size: 34, weight: 750 })}
        ${text(392, 296, "Public portal · 4v4 · 16 teams", { size: 22, fill: C.muted })}
        ${chip(392, 316, "Registration closed", { w: 210, fill: "#23406a" })}
        ${panel(360, 380, 360, 150)}
        ${text(392, 436, "Teams", { size: 20, fill: C.muted })}
        ${text(392, 488, "16", { size: 48, weight: 750 })}
        ${panel(744, 380, 360, 150)}
        ${text(776, 436, "Matches", { size: 20, fill: C.muted })}
        ${text(776, 488, "12", { size: 48, weight: 750 })}
        ${panel(1128, 380, 392, 150)}
        ${text(1160, 436, "Format", { size: 20, fill: C.muted })}
        ${text(1160, 488, "4v4 · BO9", { size: 40, weight: 750 })}
        ${text(360, 578, "Upcoming matches", { size: 26, weight: 700 })}
        ${matchRow(360, 604, 1160, "Nova", "Drift", "3 – 2", "Live")}
        ${matchRow(360, 706, 1160, "Kite", "Luna", "0 – 0", "Soon")}
        ${matchRow(360, 808, 1160, "Echo", "Atlas", "1 – 1", "Live")}`,
      ),
    ),
  portal: () =>
    canvas(
      1600,
      1000,
      shell(
        "Overview",
        `${text(360, 148, "Public portal", { size: 40, weight: 750 })}
        ${chip(760, 116, "Share", { w: 96 })}
        ${panel(360, 188, 1160, 150, "#1a3558")}
        ${text(392, 250, "Winter Arena", { size: 34, weight: 750 })}
        ${text(392, 292, "Edition 4 is open for spectators", { size: 22, fill: C.muted })}
        ${[
          ["Matches", "12 live"],
          ["Brackets", "Single elim"],
          ["Mappools", "QF ready"],
          ["Teams", "16 rosters"],
          ["Staff", "Hosts + refs"],
          ["Stats", "Round boards"],
        ]
          .map((item, i) => {
            const col = i % 3
            const row = Math.floor(i / 3)
            const x = 360 + col * 392
            const y = 368 + row * 230
            return `${panel(x, y, 368, 206)}
              <rect x="${x + 28}" y="${y + 32}" width="56" height="56" rx="16" fill="#23406a"/>
              ${mark(x + 56, y + 60, 12)}
              ${text(x + 28, y + 128, item[0], { size: 28, weight: 750 })}
              ${text(x + 28, y + 164, item[1], { size: 20, fill: C.muted })}`
          })
          .join("")}`,
      ),
    ),
  brackets: () =>
    canvas(
      1600,
      1000,
      shell(
        "Brackets",
        `${text(360, 148, "Brackets", { size: 40, weight: 750 })}
        ${chip(620, 116, "Upper", { w: 108 })}
        ${chip(740, 116, "Single elim", { w: 148, fill: C.card2, color: C.muted })}
        ${["Quarters", "Semis", "Final"]
          .map((label, i) => text(392 + i * 380, 210, label, { size: 22, fill: C.muted }))
          .join("")}
        ${[
          [360, 236, "Nova", "7"],
          [360, 332, "Atlas", "4"],
          [360, 500, "Kite", "6"],
          [360, 596, "Echo", "5"],
          [740, 284, "Nova", "7"],
          [740, 548, "Kite", "6"],
          [1120, 416, "Nova", "7"],
        ]
          .map(
            ([x, y, name, score]) => `${panel(x, y, 300, 78)}
              ${text(x + 24, y + 48, name, { size: 24, weight: 700 })}
              ${text(x + 268, y + 48, score, { size: 24, fill: C.mint, weight: 800, anchor: "end" })}`,
          )
          .join("")}
        <path d="M660 275 H700 V323 H740" fill="none" stroke="${C.mint}" stroke-width="4" opacity="0.7"/>
        <path d="M660 371 H700 V323" fill="none" stroke="${C.line}" stroke-width="4"/>
        <path d="M660 539 H700 V587 H740" fill="none" stroke="${C.mint}" stroke-width="4" opacity="0.7"/>
        <path d="M660 635 H700 V587" fill="none" stroke="${C.line}" stroke-width="4"/>
        <path d="M1040 323 H1080 V455 H1120" fill="none" stroke="${C.mint}" stroke-width="4" opacity="0.7"/>
        <path d="M1040 587 H1080 V455" fill="none" stroke="${C.line}" stroke-width="4"/>`,
      ),
    ),
  mappool: () =>
    canvas(
      1600,
      1000,
      shell(
        "Mappools",
        `${text(360, 148, "Mappools", { size: 40, weight: 750 })}
        ${["NM", "HD", "HR", "DT", "FM"]
          .map((mod, i) =>
            chip(360 + i * 92, 176, mod, {
              w: 80,
              fill: i === 0 ? "#23406a" : C.card,
              color: i === 0 ? C.mintHot : C.muted,
            }),
          )
          .join("")}
        ${[
          ["Nacreous Snowmelt", "Sotarks", "5.82★", "#2f5f9a"],
          ["Remote Control", "ProfessionalBox", "6.14★", "#24507a"],
          ["Blue Zenith", "Asphyxia", "5.41★", "#2a5d78"],
          ["Freedom Dive", "Nakagawa-Kanon", "5.96★", "#3d4d68"],
          ["Cycle Hit", "Monstrata", "5.28★", "#4a3d58"],
          ["Time Freeze", "Ekoro", "5.67★", "#5a4a32"],
        ]
          .map((map, i) => {
            const col = i % 2
            const row = Math.floor(i / 2)
            const x = 360 + col * 584
            const y = 240 + row * 220
            return `${panel(x, y, 556, 196)}
              ${mapThumb(x + 20, y + 22, 152, 152, map[3])}
              ${chip(x + 196, y + 28, `NM${i + 1}`, { w: 72, h: 32, size: 15 })}
              ${text(x + 196, y + 96, map[0], { size: 26, weight: 750 })}
              ${text(x + 196, y + 132, map[1], { size: 20, fill: C.muted })}
              ${text(x + 196, y + 168, map[2], { size: 20, fill: C.gold, weight: 700 })}`
          })
          .join("")}`,
      ),
    ),
  draft: () =>
    canvas(
      1600,
      1000,
      shell(
        "Matches",
        `${text(360, 148, "Match rundown", { size: 40, weight: 750 })}
        ${panel(360, 180, 1160, 150, "#1a3558")}
        ${avatar(430, 255, "N", "#24507a")}
        ${text(468, 248, "Nova", { size: 30, weight: 750 })}
        ${text(468, 284, "Blue side", { size: 18, fill: C.muted })}
        ${text(940, 268, "3 – 2", { size: 44, fill: C.mint, weight: 800, anchor: "middle" })}
        ${text(1412, 248, "Drift", { size: 30, weight: 750, anchor: "end" })}
        ${text(1412, 284, "Red side", { size: 18, fill: C.muted, anchor: "end" })}
        ${avatar(1450, 255, "D", "#3a5d78")}
        ${["NM1  Nacreous Snowmelt", "HD2  Remote Control", "HR1  Blue Zenith", "DT1  Freedom Dive", "TB  Cycle Hit"]
          .map((label, i) => {
            const y = 360 + i * 108
            const picked = i < 4
            return `${panel(360, y, 1160, 92)}
              ${mapThumb(384, y + 14, 64, 64, picked ? "#2f5f9a" : "#3d4d68")}
              ${text(468, y + 56, label, { size: 24, weight: 700 })}
              ${chip(1180, y + 28, i % 2 === 0 ? "Nova pick" : "Drift pick", { w: 150 })}
              ${chip(1344, y + 28, picked ? "Played" : "Open", { w: 110, color: picked ? C.mint : C.gold })}`
          })
          .join("")}`,
      ),
    ),
  lobbies: () =>
    canvas(
      1600,
      1000,
      shell(
        "Lobbies",
        `${text(360, 148, "Lobbies", { size: 40, weight: 750 })}
        ${chip(560, 116, "Qualifiers", { w: 140 })}
        ${[
          ["Lobby A", "19:00 UTC", "Remote Control", ["Ka", "Mi", "Lu", "Ren"]],
          ["Lobby B", "19:20 UTC", "Blue Zenith", ["Ash", "Noe", "Pax", "Eli"]],
          ["Lobby C", "19:40 UTC", "Time Freeze", ["Sol", "Vee", "Nia", "Rio"]],
          ["Lobby D", "20:00 UTC", "Cycle Hit", ["Ari", "Ken", "Uma", "Zoe"]],
        ]
          .map((lobby, i) => {
            const col = i % 2
            const row = Math.floor(i / 2)
            const x = 360 + col * 584
            const y = 188 + row * 350
            return `${panel(x, y, 556, 322)}
              ${text(x + 28, y + 52, lobby[0], { size: 30, weight: 750 })}
              ${chip(x + 380, y + 24, lobby[1], { w: 148, h: 36, size: 16 })}
              ${mapThumb(x + 28, y + 80, 500, 92, i % 2 ? "#24507a" : "#2f5f9a")}
              ${text(x + 48, y + 136, lobby[2], { size: 22, weight: 700 })}
              ${lobby[3]
                .map((name, n) => `${avatar(x + 52 + n * 86, y + 214, name.slice(0, 1), n % 2 ? "#3a5d78" : "#24507a")}${text(x + 52 + n * 86, y + 258, name, { size: 16, fill: C.muted, anchor: "middle" })}`)
                .join("")}
              ${button(x + 28, y + 274, "Open room", { w: 160, h: 36 })}`
          })
          .join("")}`,
      ),
    ),
  "referee-hero": () =>
    canvas(
      1600,
      1000,
      shell(
        "Matches",
        `${text(360, 148, "Matches", { size: 40, weight: 750 })}
        ${chip(560, 116, "Staff", { w: 92 })}
        ${[
          ["Nova", "Drift", "3 – 2", "Live", "Rin"],
          ["Kite", "Luna", "1 – 1", "Pending", "Mika"],
          ["Echo", "Atlas", "4 – 3", "Review", "Sol"],
          ["Pax", "Uma", "0 – 0", "Soon", "—"],
        ]
          .map((row, i) => {
            const y = 188 + i * 176
            return `${panel(360, y, 1160, 156)}
              ${text(392, y + 48, `${row[0]}  vs  ${row[1]}`, { size: 28, weight: 750 })}
              ${text(392, y + 92, "Quarterfinals · BO9", { size: 20, fill: C.muted })}
              ${text(820, y + 72, row[2], { size: 32, fill: C.mint, weight: 800 })}
              ${chip(980, y + 40, row[3], { w: 110, fill: row[3] === "Live" ? "#3a2a1c" : C.card2, color: row[3] === "Live" ? C.live : C.mint })}
              ${avatar(1188, y + 78, row[4].slice(0, 1), "#24507a")}
              ${text(1224, y + 72, row[4], { size: 22, fill: C.muted })}
              ${button(1368, y + 52, "Open", { w: 120, h: 44 })}`
          })
          .join("")}`,
      ),
    ),
  staff: () =>
    canvas(
      1600,
      1000,
      `${windowFrame(
        1600,
        1000,
        `${text(72, 128, "Staff", { size: 40, weight: 750 })}
        ${chip(220, 96, "Edition 4", { w: 128 })}
        ${[
          ["Hosts", [["Kael", "Organizer"], ["Mira", "Manager"]]],
          ["Referees", [["Rin", "Head referee"], ["Sol", "Referee"], ["Nia", "Referee"]]],
          ["Mappers", [["Pax", "Mappool"], ["Uma", "Playtester"]]],
        ]
          .map((group, i) => {
            const x = 72 + i * 500
            return `${panel(x, 168, 476, 740)}
              ${text(x + 28, 228, group[0], { size: 28, weight: 750 })}
              ${group[1]
                .map((person, n) => {
                  const y = 270 + n * 140
                  return `${panel(x + 24, y, 428, 116, C.card2)}
                    ${avatar(x + 72, y + 58, person[0].slice(0, 1), "#24507a")}
                    ${text(x + 112, y + 52, person[0], { size: 24, weight: 700 })}
                    ${text(x + 112, y + 84, person[1], { size: 18, fill: C.muted })}
                    ${chip(x + 300, y + 40, "Active", { w: 108, h: 34, size: 15 })}`
                })
                .join("")}`
          })
          .join("")}`,
      )}`,
    ),
  "team-sheet": () =>
    canvas(
      1600,
      1000,
      `${windowFrame(
        1600,
        1000,
        `${panel(72, 108, 1456, 180, "#1a3558")}
        ${avatar(140, 198, "N", "#24507a")}
        ${text(184, 186, "Nova", { size: 40, weight: 750 })}
        ${text(184, 230, "Winter Arena · Captain Mira", { size: 22, fill: C.muted })}
        ${chip(1280, 176, "Roster locked", { w: 180 })}
        ${["Player", "Role", "Rank", "Status"]
          .map((label, i) => text(120 + i * 340, 350, label, { size: 20, fill: C.muted }))
          .join("")}
        ${[
          ["Mira", "Captain", "#1,204", "Ready"],
          ["Kael", "Player", "#2,018", "Ready"],
          ["Luna", "Player", "#2,440", "Ready"],
          ["Ren", "Player", "#3,102", "Ready"],
          ["Sol", "Substitute", "#3,880", "Bench"],
        ]
          .map((row, i) => {
            const y = 378 + i * 100
            return `${panel(88, y, 1424, 84)}
              ${avatar(140, y + 42, row[0].slice(0, 1), i === 0 ? "#23406a" : "#1d2d48")}
              ${text(184, y + 52, row[0], { size: 24, weight: 700 })}
              ${text(460, y + 52, row[1], { size: 22, fill: row[1] === "Captain" ? C.mint : C.text })}
              ${text(800, y + 52, row[2], { size: 22, fill: C.muted })}
              ${chip(1180, y + 24, row[3], { w: 110, color: row[3] === "Bench" ? C.gold : C.mint })}`
          })
          .join("")}`,
      )}`,
    ),
  screening: () =>
    canvas(
      1600,
      1000,
      `${windowFrame(
        1600,
        1000,
        `${text(72, 128, "Screening", { size: 40, weight: 750 })}
        ${chip(280, 96, "12 pending", { w: 140, color: C.gold, fill: "#3a3220" })}
        ${panel(72, 168, 520, 740)}
        ${text(100, 228, "Queue", { size: 26, weight: 750 })}
        ${[
          ["Ash", "Pending"],
          ["Noe", "Pending"],
          ["Pax", "Review"],
          ["Eli", "Approved"],
          ["Rio", "Pending"],
        ]
          .map((row, i) => {
            const y = 260 + i * 120
            return `${panel(96, y, 472, 100, i === 0 ? "#23406a" : C.card2)}
              ${avatar(148, y + 50, row[0].slice(0, 1))}
              ${text(188, y + 58, row[0], { size: 24, weight: 700 })}
              ${chip(400, y + 32, row[1], { w: 120, h: 34, size: 15, color: row[1] === "Approved" ? C.mint : C.gold })}`
          })
          .join("")}
        ${panel(620, 168, 908, 740)}
        ${avatar(700, 250, "A", "#24507a")}
        ${text(748, 242, "Ash", { size: 34, weight: 750 })}
        ${text(748, 282, "osu! profile · registration form", { size: 20, fill: C.muted })}
        ${panel(660, 320, 250, 140, C.card2)}
        ${text(688, 372, "Rank", { size: 18, fill: C.muted })}
        ${text(688, 424, "#4,218", { size: 32, weight: 750 })}
        ${panel(934, 320, 250, 140, C.card2)}
        ${text(962, 372, "PP", { size: 18, fill: C.muted })}
        ${text(962, 424, "6,140", { size: 32, weight: 750 })}
        ${panel(1208, 320, 280, 140, C.card2)}
        ${text(1236, 372, "Country", { size: 18, fill: C.muted })}
        ${text(1236, 424, "ES", { size: 32, weight: 750 })}
        ${panel(660, 488, 828, 180, C.card2)}
        ${text(688, 548, "Notes", { size: 18, fill: C.muted })}
        ${text(688, 596, "Played last edition · roster invite confirmed", { size: 22 })}
        ${button(660, 720, "Approve", { w: 180 })}
        ${button(864, 720, "Hold", { w: 140, fill: C.card2, color: C.text })}
        ${button(1028, 720, "Reject", { w: 150, fill: "#4a2a28", color: "#f0c2bc" })}`,
      )}`,
    ),
  stats: () =>
    canvas(
      1600,
      1000,
      shell(
        "Stats",
        `${text(360, 148, "Stats", { size: 40, weight: 750 })}
        ${chip(520, 116, "Quarterfinals", { w: 160 })}
        ${panel(360, 188, 720, 720)}
        ${text(392, 248, "Leaderboard", { size: 26, weight: 750 })}
        ${[
          ["1", "Mira", "982,140", "98.4%"],
          ["2", "Kael", "954,220", "97.9%"],
          ["3", "Luna", "941,080", "98.1%"],
          ["4", "Ren", "902,660", "96.8%"],
          ["5", "Sol", "881,430", "97.2%"],
          ["6", "Nia", "860,210", "96.4%"],
        ]
          .map((row, i) => {
            const y = 280 + i * 96
            return `${text(404, y + 40, row[0], { size: 24, fill: C.mint, weight: 800 })}
              ${avatar(456, y + 32, row[1].slice(0, 1))}
              ${text(492, y + 40, row[1], { size: 24, weight: 700 })}
              ${text(760, y + 40, row[2], { size: 22, fill: C.muted, anchor: "end" })}
              ${text(1040, y + 40, row[3], { size: 22, fill: C.gold, weight: 700, anchor: "end" })}`
          })
          .join("")}
        ${panel(1108, 188, 412, 720)}
        ${text(1140, 248, "Accuracy", { size: 26, weight: 750 })}
        ${[0.92, 0.84, 0.78, 0.7, 0.62, 0.54]
          .map((value, i) => {
            const y = 300 + i * 90
            return `${text(1140, y + 8, `Map ${i + 1}`, { size: 18, fill: C.muted })}
              <rect x="1140" y="${y + 24}" width="340" height="22" rx="11" fill="#23406a"/>
              <rect x="1140" y="${y + 24}" width="${Math.round(340 * value)}" height="22" rx="11" fill="${C.mint}"/>`
          })
          .join("")}`,
      ),
    ),
  discord: () =>
    canvas(
      1600,
      1000,
      `${windowFrame(
        1600,
        1000,
        `${text(72, 128, "Discord commands", { size: 40, weight: 750 })}
        ${panel(72, 168, 360, 740)}
        ${["Matches", "Mappools", "Lobbies", "Staff", "Players"]
          .map((label, i) => {
            const y = 220 + i * 88
            return `${i === 0 ? `<rect x="96" y="${y - 36}" width="312" height="64" rx="16" fill="#23406a"/>` : ""}
              ${text(120, y + 6, label, { size: 24, fill: i === 0 ? C.mintHot : C.muted, weight: 700 })}`
          })
          .join("")}
        ${[
          ["!mp start", "Open the Bancho lobby and begin the map."],
          ["!mp timer", "Set the pick timer for both captains."],
          ["!roll", "Break a tie when both teams agree."],
          ["/match report", "Confirm the score after the set."],
        ]
          .map((cmd, i) => {
            const y = 168 + i * 185
            return `${panel(460, y, 1068, 168)}
              ${chip(492, y + 28, cmd[0], { w: Math.max(140, cmd[0].length * 16), h: 40, size: 18 })}
              ${text(492, y + 112, cmd[1], { size: 24, fill: C.muted })}
              ${button(1320, y + 56, "Copy", { w: 140, h: 44 })}`
          })
          .join("")}`,
      )}`,
    ),
  lifecycle: () =>
    canvas(
      1600,
      700,
      `${windowFrame(
        1600,
        700,
        `${text(72, 124, "Edition lifecycle", { size: 34, weight: 750 })}
        ${["Draft", "Registration", "Screening", "Assignment", "Active", "Completed"]
          .map((label, i) => {
            const x = 72 + i * 248
            const on = i === 4
            return `${chip(x, 156, label, { w: 200, h: 44, fill: on ? "#23406a" : C.card, color: on ? C.mintHot : C.muted, size: 18 })}
              ${i < 5 ? `<rect x="${x + 208}" y="176" width="32" height="4" rx="2" fill="${C.mint}" opacity="0.55"/>` : ""}`
          })
          .join("")}
        ${panel(72, 232, 470, 388)}
        ${text(100, 292, "Registration", { size: 26, weight: 750 })}
        ${panel(100, 320, 414, 64, C.card2)}
        ${text(124, 360, "Team name", { size: 20, fill: C.muted })}
        ${panel(100, 400, 414, 64, C.card2)}
        ${text(124, 440, "Captain Discord", { size: 20, fill: C.muted })}
        ${button(100, 500, "Submit roster", { w: 200 })}
        ${panel(566, 232, 470, 388)}
        ${text(594, 292, "Assignment", { size: 26, weight: 750 })}
        ${["Group A  ·  8 teams", "Group B  ·  8 teams", "Free agents  ·  3"].map((row, i) => `${panel(594, 324 + i * 84, 414, 68, C.card2)}${text(618, 366 + i * 84, row, { size: 20 })}`).join("")}
        ${panel(1060, 232, 468, 388, "#1a3558")}
        ${text(1088, 292, "Active edition", { size: 26, weight: 750 })}
        ${text(1088, 348, "Portal live · matches in play", { size: 20, fill: C.muted })}
        ${chip(1088, 380, "12 matches", { w: 140 })}
        ${chip(1244, 380, "4 lobbies", { w: 130 })}
        ${button(1088, 500, "Open portal", { w: 180 })}`,
      )}`,
    ),
  cta: () =>
    canvas(
      1600,
      700,
      `${windowFrame(
        1600,
        700,
        `${text(72, 124, "Public tournaments", { size: 34, weight: 750 })}
        ${[
          ["Winter Arena", "Edition 4 · Active", "4v4 · 16 teams", "#1a3558"],
          ["Demo Cup", "Edition 2 · Registration", "1v1 · 32 players", "#18243a"],
        ]
          .map((card, i) => {
            const x = 72 + i * 620
            return `${panel(x, 168, 588, 452, card[3])}
              ${mapThumb(x + 28, 196, 532, 140, i ? "#24507a" : "#2f5f9a")}
              ${text(x + 28, 390, card[0], { size: 32, weight: 750 })}
              ${text(x + 28, 432, card[1], { size: 20, fill: C.muted })}
              ${chip(x + 28, 456, card[2], { w: 180 })}
              ${button(x + 28, 530, "View edition", { w: 180 })}`
          })
          .join("")}
        ${panel(1312, 168, 216, 452, "#1a3558")}
        ${mark(1420, 250, 28)}
        ${text(1420, 330, "Portal", { size: 26, weight: 750, anchor: "middle" })}
        ${text(1420, 368, "ready to share", { size: 16, fill: C.muted, anchor: "middle" })}
        ${button(1340, 520, "Open", { w: 160 })}`,
      )}`,
    ),
}

async function renderPng(svg, file, width, height) {
  await sharp(Buffer.from(svg), { density: 144 })
    .resize(width, height, { fit: "fill" })
    .png()
    .toFile(file)
}

async function main() {
  await mkdir(marketingDir, { recursive: true })
  await mkdir(brandDir, { recursive: true })

  for (const [name, render] of Object.entries(scenes)) {
    const wide = name === "lifecycle" || name === "cta"
    const width = 1600
    const height = wide ? 700 : 1000
    await renderPng(render(), path.join(marketingDir, `${name}.png`), width, height)
  }

  const favicon = await readFile(path.join(brandDir, "favicon.svg"))
  await sharp(favicon).resize(192, 192).png().toFile(path.join(brandDir, "icon-192.png"))
  await sharp(favicon).resize(512, 512).png().toFile(path.join(brandDir, "icon-512.png"))
  await sharp(favicon).resize(180, 180).png().toFile(path.join(brandDir, "apple-touch-icon.png"))
}

await main()
console.log("Rendered simulated UI marketing frames and brand icons.")
