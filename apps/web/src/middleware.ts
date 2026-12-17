import { NextResponse, type NextRequest } from "next/server"
import { defaultLocale, isLocale, locales } from "@osutourney/i18n"

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.includes(".")
  ) {
    return NextResponse.next()
  }

  const segment = pathname.split("/")[1]
  if (segment && isLocale(segment)) {
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set("x-osutourney-locale", segment)
    return NextResponse.next({
      request: { headers: requestHeaders },
    })
  }

  // Accept-Language soft hint when bare path
  const header = request.headers.get("accept-language") ?? ""
  const preferred =
    locales.find((code) => header.toLowerCase().includes(code)) ?? defaultLocale

  const url = request.nextUrl.clone()
  url.pathname = `/${preferred}${pathname === "/" ? "" : pathname}`
  return NextResponse.redirect(url)
}

export const config = {
  // Skip Next internals and any path with a file extension (public/ assets).
  // Matching those in middleware makes Next skip public/ and return 404 HTML.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
}
