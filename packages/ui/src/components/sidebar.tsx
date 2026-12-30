"use client"

import * as React from "react"
import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { IconArrowLeft, IconChevronDown, IconLayoutSidebar } from "@tabler/icons-react"
import { useIsMobile } from "../hooks/use-mobile"
import { cn, type ClassValue } from "../lib/cn"
import { useUiLabels } from "../lib/ui-labels"
import { Button } from "./button"
import { Input } from "./input"
import { Separator } from "./separator"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./sheet"
import { Skeleton } from "./loading-state"
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip"

const SIDEBAR_COOKIE_NAME = "sidebar_state"
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7
const SIDEBAR_WIDTH = "16rem"
const SIDEBAR_WIDTH_MOBILE = "18rem"
const SIDEBAR_WIDTH_ICON = "3rem"
const SIDEBAR_KEYBOARD_SHORTCUT = "b"

type SidebarContextProps = {
  state: "expanded" | "collapsed"
  open: boolean
  setOpen: (open: boolean) => void
  openMobile: boolean
  setOpenMobile: (open: boolean) => void
  isMobile: boolean
  toggleSidebar: () => void
}

const SidebarContext = React.createContext<SidebarContextProps | null>(null)

function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider.")
  }
  return context
}

function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange: setOpenProp,
  className,
  style,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const isMobile = useIsMobile()
  const [openMobile, setOpenMobile] = React.useState(false)
  const [_open, _setOpen] = React.useState(defaultOpen)
  const open = openProp ?? _open
  const setOpen = React.useCallback(
    (value: boolean | ((value: boolean) => boolean)) => {
      const openState = typeof value === "function" ? value(open) : value
      if (setOpenProp) setOpenProp(openState)
      else _setOpen(openState)
      document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`
    },
    [setOpenProp, open],
  )

  const toggleSidebar = React.useCallback(() => {
    return isMobile ? setOpenMobile((o) => !o) : setOpen((o) => !o)
  }, [isMobile, setOpen, setOpenMobile])

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === SIDEBAR_KEYBOARD_SHORTCUT && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        toggleSidebar()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [toggleSidebar])

  const state = open ? "expanded" : "collapsed"
  const contextValue = React.useMemo<SidebarContextProps>(
    () => ({ state, open, setOpen, isMobile, openMobile, setOpenMobile, toggleSidebar }),
    [state, open, setOpen, isMobile, openMobile, setOpenMobile, toggleSidebar],
  )

  return (
    <SidebarContext.Provider value={contextValue}>
      <div
        data-slot="sidebar-wrapper"
        style={
          {
            "--sidebar-width": SIDEBAR_WIDTH,
            "--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
            ...style,
          } as React.CSSProperties
        }
        className={cn("sidebar-provider", className as ClassValue)}
        {...props}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  )
}

function Sidebar({
  side = "left",
  variant = "sidebar",
  collapsible = "offcanvas",
  className,
  children,
  dir,
  ...props
}: React.ComponentProps<"div"> & {
  side?: "left" | "right"
  variant?: "sidebar" | "floating" | "inset"
  collapsible?: "offcanvas" | "icon" | "none"
}) {
  const { isMobile, state, openMobile, setOpenMobile } = useSidebar()
  const uiLabels = useUiLabels()

  if (collapsible === "none") {
    return (
      <div data-slot="sidebar" className={cn("sidebar sidebar--static", className as ClassValue)} {...props}>
        {children}
      </div>
    )
  }

  if (isMobile) {
    return (
      <Sheet open={openMobile} onOpenChange={setOpenMobile} {...props}>
        <SheetContent
          dir={dir}
          data-sidebar="sidebar"
          data-slot="sidebar"
          data-mobile="true"
          className="sidebar sidebar--mobile"
          style={{ "--sidebar-width": SIDEBAR_WIDTH_MOBILE } as React.CSSProperties}
          side={side}
          showCloseButton={false}
        >
          <SheetHeader className="u-sr-only">
            <SheetTitle>{uiLabels.sidebar}</SheetTitle>
          </SheetHeader>
          {/* A drawer that stayed open would cover the page just asked for. */}
          <div
            className="sidebar__inner"
            onClickCapture={(event) => {
              if ((event.target as Element).closest("a[href], .sidebar__menu-button:not([aria-haspopup])")) setOpenMobile(false)
            }}
          >
            {children}
          </div>
        </SheetContent>
      </Sheet>
    )
  }

  const isCollapsed = state === "collapsed"

  return (
    <div
      className="sidebar-wrap"
      data-state={state}
      data-collapsible={isCollapsed ? collapsible : ""}
      data-variant={variant}
      data-side={side}
      data-slot="sidebar"
    >
      <div data-slot="sidebar-gap" className="sidebar-gap" />
      <div
        data-slot="sidebar-container"
        data-side={side}
        className={cn(
          "sidebar sidebar--fixed",
          `sidebar--${side}`,
          variant !== "sidebar" && `sidebar--${variant}`,
          isCollapsed && collapsible === "icon" && "sidebar--collapsed",
          isCollapsed && collapsible === "offcanvas" && "sidebar--collapsed-offcanvas", className as ClassValue, )}
        {...props}
      >
        <div data-sidebar="sidebar" data-slot="sidebar-inner" className="sidebar__inner">
          {children}
        </div>
      </div>
    </div>
  )
}

function SidebarTrigger({ className, onClick, ...props }: React.ComponentProps<typeof Button>) {
  const { toggleSidebar } = useSidebar()
  const uiLabels = useUiLabels()
  return (
    <Button
      data-sidebar="trigger"
      data-slot="sidebar-trigger"
      variant="ghost"
      size="icon-sm"
      className={cn("sidebar-trigger", className as ClassValue)}
      onClick={(event) => {
        onClick?.(event)
        toggleSidebar()
      }}
      {...props}
    >
      <IconLayoutSidebar className="u-rtl-flip" />
      <span className="u-sr-only">{uiLabels.toggleSidebar}</span>
    </Button>
  )
}

function SidebarRail({ className, ...props }: React.ComponentProps<"button">) {
  const { toggleSidebar } = useSidebar()
  const uiLabels = useUiLabels()
  return (
    <button
      data-sidebar="rail"
      data-slot="sidebar-rail"
      aria-label={uiLabels.toggleSidebar}
      tabIndex={-1}
      onClick={toggleSidebar}
      title={uiLabels.toggleSidebar}
      className={cn("sidebar__rail", className as ClassValue)}
      {...props}
    />
  )
}

function SidebarInset({ className, ...props }: React.ComponentProps<"main">) {
  return <main data-slot="sidebar-inset" className={cn("sidebar-inset", className as ClassValue)} {...props} />
}

function SidebarInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <Input data-slot="sidebar-input" data-sidebar="input" className={cn("sidebar__input", className as ClassValue)} {...props} />
  )
}

function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="sidebar-header" data-sidebar="header" className={cn("sidebar__header", className as ClassValue)} {...props} />
  )
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="sidebar-footer" data-sidebar="footer" className={cn("sidebar__footer", className as ClassValue)} {...props} />
  )
}

function SidebarSeparator({ className, ...props }: React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="sidebar-separator"
      data-sidebar="separator"
      className={cn("sidebar__separator", className as ClassValue)}
      {...props}
    />
  )
}

function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
  const ref = React.useRef<HTMLDivElement>(null)
  const shown = React.useRef<Element | null>(null)
  // The current page stays in view in a long menu; only when it changes, so scrolling is never fought.
  React.useEffect(() => {
    const active = ref.current?.querySelector(".sidebar__menu-button[data-active]") ?? null
    if (active && active !== shown.current) active.scrollIntoView({ block: "nearest" })
    shown.current = active
  })
  return (
    <div
      ref={ref}
      data-slot="sidebar-content"
      data-sidebar="content"
      className={cn("sidebar__content", className as ClassValue)}
      {...props}
    />
  )
}

function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="sidebar-group" data-sidebar="group" className={cn("sidebar__group", className as ClassValue)} {...props} />
  )
}

/** A titled group of links that folds away; `storageKey` remembers it, the current page reopens it. */
function SidebarSection({
  label,
  storageKey,
  active = false,
  accent,
  children,
}: {
  label: React.ReactNode
  storageKey: string
  active?: boolean
  accent?: string
  children: React.ReactNode
}) {
  const { state, isMobile } = useSidebar()
  const contentId = React.useId()
  const key = `sidebar_section:${storageKey}`
  const [open, setOpen] = React.useState(true)
  React.useEffect(() => {
    setOpen(active || localStorage.getItem(key) !== "closed")
  }, [active, key])
  // Icon-only sidebars have no title to unfold from.
  const iconOnly = state === "collapsed" && !isMobile

  function toggle() {
    localStorage.setItem(key, open ? "closed" : "open")
    setOpen(!open)
  }

  return (
    <SidebarGroup data-accent={accent}>
      <button type="button" className="sidebar__group-label" aria-expanded={open} aria-controls={contentId} onClick={toggle}>
        <span>{label}</span>
        <IconChevronDown aria-hidden />
      </button>
      <SidebarGroupContent id={contentId} hidden={!open && !iconOnly}>
        {children}
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

/** One level up: a quiet link above the thing the menu belongs to. */
function SidebarBack({ label, render }: { label: string; render: React.ReactElement }) {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton size="sm" className="sidebar__back" tooltip={label} render={render}>
          <IconArrowLeft aria-hidden />
          <span>{label}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function SidebarGroupLabel({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">({ className: cn("sidebar__group-label", className as ClassValue) }, props),
    render,
    state: { slot: "sidebar-group-label", sidebar: "group-label" },
  })
}

function SidebarGroupAction({
  className,
  render,
  ...props
}: useRender.ComponentProps<"button"> & React.ComponentProps<"button">) {
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">({ className: cn("sidebar__group-action", className as ClassValue) }, props),
    render,
    state: { slot: "sidebar-group-action", sidebar: "group-action" },
  })
}

function SidebarGroupContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-group-content"
      data-sidebar="group-content"
      className={cn("sidebar__group-content", className as ClassValue)}
      {...props}
    />
  )
}

function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul data-slot="sidebar-menu" data-sidebar="menu" className={cn("sidebar__menu", className as ClassValue)} {...props} />
  )
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="sidebar-menu-item"
      data-sidebar="menu-item"
      className={cn("sidebar__menu-item", className as ClassValue)}
      {...props}
    />
  )
}

type SidebarMenuButtonVariant = "default" | "outline"
type SidebarMenuButtonSize = "default" | "sm" | "lg"

function sidebarMenuButtonVariants({
  variant = "default",
  size = "default",
  className,
}: {
  variant?: SidebarMenuButtonVariant | null
  size?: SidebarMenuButtonSize | null
  className?: string
} = {}) {
  return cn(
    "sidebar__menu-button",
    variant === "outline" && "sidebar__menu-button--outline",
    size === "sm" && "sidebar__menu-button--sm",
    size === "lg" && "sidebar__menu-button--lg", className as ClassValue, )
}

function SidebarMenuButton({
  render,
  isActive = false,
  variant = "default",
  size = "default",
  tooltip,
  className,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    isActive?: boolean
    tooltip?: string | React.ComponentProps<typeof TooltipContent>
    variant?: SidebarMenuButtonVariant
    size?: SidebarMenuButtonSize
  }) {
  const { isMobile, state } = useSidebar()
  const comp = useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      { className: sidebarMenuButtonVariants({ variant, size, className }) },
      props,
    ),
    render: !tooltip ? render : <TooltipTrigger render={render} />,
    state: { slot: "sidebar-menu-button", sidebar: "menu-button", size, active: isActive },
  })

  if (!tooltip) return comp

  const tipProps = typeof tooltip === "string" ? { children: tooltip } : tooltip

  return (
    <Tooltip>
      {comp}
      <TooltipContent side="right" align="center" hidden={state !== "collapsed" || isMobile} {...tipProps} />
    </Tooltip>
  )
}

function SidebarMenuAction({
  className,
  render,
  showOnHover = false,
  ...props
}: useRender.ComponentProps<"button"> & React.ComponentProps<"button"> & { showOnHover?: boolean }) {
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        className: cn("sidebar__menu-action", showOnHover && "sidebar__menu-action--hover", className as ClassValue),
      },
      props,
    ),
    render,
    state: { slot: "sidebar-menu-action", sidebar: "menu-action" },
  })
}

function SidebarMenuBadge({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-menu-badge"
      data-sidebar="menu-badge"
      className={cn("sidebar__menu-badge", className as ClassValue)}
      {...props}
    />
  )
}

function SidebarMenuSkeleton({
  className,
  showIcon = false,
  ...props
}: React.ComponentProps<"div"> & { showIcon?: boolean }) {
  const [width] = React.useState(() => `${Math.floor(Math.random() * 40) + 50}%`)
  return (
    <div
      data-slot="sidebar-menu-skeleton"
      data-sidebar="menu-skeleton"
      className={cn("sidebar__menu-skeleton", className as ClassValue)}
      {...props}
    >
      {showIcon ? (
        <Skeleton className="sidebar__menu-skeleton-icon" data-sidebar="menu-skeleton-icon" />
      ) : null}
      <Skeleton
        className="sidebar__menu-skeleton-text"
        data-sidebar="menu-skeleton-text"
        style={{ "--skeleton-width": width } as React.CSSProperties}
      />
    </div>
  )
}

function SidebarMenuSub({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul data-slot="sidebar-menu-sub" data-sidebar="menu-sub" className={cn("sidebar__menu-sub", className as ClassValue)} {...props} />
  )
}

function SidebarMenuSubItem({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="sidebar-menu-sub-item"
      data-sidebar="menu-sub-item"
      className={cn("sidebar__menu-sub-item", className as ClassValue)}
      {...props}
    />
  )
}

function SidebarMenuSubButton({
  render,
  size = "md",
  isActive = false,
  className,
  ...props
}: useRender.ComponentProps<"a"> &
  React.ComponentProps<"a"> & {
    size?: "sm" | "md"
    isActive?: boolean
  }) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">({ className: cn("sidebar__menu-sub-button", className as ClassValue) }, props),
    render,
    state: { slot: "sidebar-menu-sub-button", sidebar: "menu-sub-button", size, active: isActive },
  })
}

export {
  Sidebar,
  SidebarBack,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSection,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
  sidebarMenuButtonVariants,
}
