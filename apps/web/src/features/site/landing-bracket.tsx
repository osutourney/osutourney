import { IconTrophy } from "@tabler/icons-react"

/** Seeds of the drawing; the champion's road is the one that lights up. */
const SEEDS = [1, 8, 4, 5, 2, 7, 3, 6]
const ROW = 40

/**
 * A bracket that plays itself: rounds draw from left to right and the winner's road lights up
 * to the trophy. Decoration only; motion stops under `prefers-reduced-motion`.
 */
export function LandingBracket() {
  const y = (slot: number) => 20 + slot * ROW
  const join = (x: number, top: number, bottom: number) =>
    `M ${x} ${top} H ${x + 24} V ${bottom} H ${x} M ${x + 24} ${(top + bottom) / 2} H ${x + 48}`
  return (
    <div className="landing-bracket" aria-hidden>
      <svg viewBox="0 0 250 320" focusable="false">
        {SEEDS.map((seed, slot) => (
          <g key={seed} className="landing-bracket__seed" style={{ animationDelay: `${slot * 0.06}s` }}>
            <rect x="0" y={y(slot) - 13} width="44" height="26" rx="8" />
            <text x="22" y={y(slot) + 4}>#{seed}</text>
          </g>
        ))}
        {[0, 1, 2, 3].map((i) => (
          <path key={i} pathLength={1} className="landing-bracket__line landing-bracket__line--1" d={join(48, y(i * 2), y(i * 2 + 1))} />
        ))}
        {[0, 1].map((i) => (
          <path key={i} pathLength={1} className="landing-bracket__line landing-bracket__line--2" d={join(100, y(i * 4 + 0.5), y(i * 4 + 2.5))} />
        ))}
        <path pathLength={1} className="landing-bracket__line landing-bracket__line--3" d={join(152, y(1.5), y(5.5))} />
        <path
          pathLength={1}
          className="landing-bracket__road"
          d={`M 48 ${y(0)} H 72 V ${y(0.5)} H 100 H 124 V ${y(1.5)} H 152 H 176 V ${y(3.5)} H 204`}
        />
      </svg>
      <span className="landing-bracket__trophy">
        <IconTrophy />
      </span>
    </div>
  )
}
