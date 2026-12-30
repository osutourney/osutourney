import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"
import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { buttonVariants } from "../lib/button-variants"
import { cn } from "../lib/cn"
import { pageWindow } from "../lib/page-window"

export type LinkPaginationProps = Omit<ComponentPropsWithoutRef<"nav">, "children"> & {
  page: number
  pages: number
  /** Address of each page. */
  hrefOf: (page: number) => string
  previousLabel: string
  nextLabel: string
  /** What this page shows: `1–20 / 98`. */
  range?: ReactNode
}

/** Pages as links: they work before hydration, open in a new tab, and search engines follow them. */
export function LinkPagination({
  page, pages, hrefOf, previousLabel, nextLabel, range, className, ...props
}: LinkPaginationProps) {
  const link = (target: number, label: string, icon: ReactNode) =>
    target >= 1 && target <= pages ? (
      <a className={buttonVariants({ variant: "ghost", size: "sm" })} href={hrefOf(target)} aria-label={label}>
        {icon}
      </a>
    ) : null
  return (
    <nav {...props} className={cn("list-pagination", className)}>
      <div className="list-pagination__main">
        {pages > 1 ? (
          <div className="list-pagination__controls">
            {link(page - 1, previousLabel, <IconChevronLeft aria-hidden />)}
            <ol className="list-pagination__pages">
              {pageWindow(page, pages).map((item, index) =>
                item === "gap" ? (
                  <li key={`gap-${index}`} className="list-pagination__gap" aria-hidden>…</li>
                ) : (
                  <li key={item}>
                    <a
                      className={buttonVariants({
                        variant: item === page ? "secondary" : "ghost",
                        size: "sm",
                        className: cn("list-pagination__page", item === page && "list-pagination__page--current"),
                      })}
                      href={hrefOf(item)}
                      aria-current={item === page ? "page" : undefined}
                    >
                      {item}
                    </a>
                  </li>
                ),
              )}
            </ol>
            {link(page + 1, nextLabel, <IconChevronRight aria-hidden />)}
          </div>
        ) : null}
        {range ? (
          <div className="list-pagination__tools">
            <p className="list-pagination__range">{range}</p>
          </div>
        ) : null}
      </div>
    </nav>
  )
}
