import { shotSrc, type ShotName } from "@/features/site/landing-model"

/** A screen of the app in a window frame. Both themes are in the page; CSS shows one. */
export function LandingShot({ lng, name, alt }: { lng: string; name: ShotName; alt: string }) {
  return (
    <figure className="landing-window">
      <span className="landing-window__bar" aria-hidden>
        <i />
        <i />
        <i />
      </span>
      {(["dark", "light"] as const).map((theme) => (
        <img
          key={theme}
          className={`landing-window__shot landing-window__shot--${theme}`}
          src={shotSrc(lng, theme, name)}
          alt={alt}
          width={1600}
          height={1000}
          loading="lazy"
          decoding="async"
        />
      ))}
    </figure>
  )
}
