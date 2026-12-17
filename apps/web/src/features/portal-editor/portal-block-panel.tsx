"use client"

import type {
  EditionPortalDto,
  PortalBlockDto,
  PortalBlockStyleDto,
} from "@osutourney/contracts"
import {
  Button,
  Checkbox,
  HexColorField,
  IconButton,
  Input,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import {
  IconAlignCenter,
  IconAlignLeft,
  IconAlignRight,
  IconArrowDown,
  IconArrowUp,
  IconChevronRight,
  IconCopy,
  IconLayoutColumns,
  IconLayoutList,
  IconLayoutRows,
  IconTrash,
} from "@tabler/icons-react"
import { Children, isValidElement, type ReactNode } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import {
  PortalMediaPicker,
  type PortalMediaSource,
} from "./portal-media-picker"
import { RichTextField } from "./rich-text-field"
import { RadiusBoxEditor } from "./radius-box-editor"
import { SpacingBoxEditor } from "./spacing-box-editor"
import { SIZE_PRESETS, SPACING_PRESETS, UnitField } from "./unit-field"
import { updateBlock } from "./portal-tree"

function setProp(
  blocks: PortalBlockDto[],
  id: string,
  key: string,
  value: unknown,
): PortalBlockDto[] {
  return updateBlock(blocks, id, (b) => {
    const nextProps = { ...asRecord(b.props) }
    if (value === undefined) delete nextProps[key]
    else nextProps[key] = value
    return { ...b, props: nextProps } as PortalBlockDto
  })
}

function patchStyle(
  blocks: PortalBlockDto[],
  id: string,
  patch: Partial<PortalBlockStyleDto>,
): PortalBlockDto[] {
  return updateBlock(blocks, id, (b) => {
    const next = { ...asRecord(b.style), ...patch } as PortalBlockStyleDto & Record<string, unknown>
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === "") delete next[key]
    }
    return { ...b, style: next }
  })
}

function InspectorSection({
  title,
  defaultOpen = true,
  children,
}: {
  title: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <details className="portal-editor__section" open={defaultOpen}>
      <summary className="portal-editor__section-summary">
        <IconChevronRight size={14} className="portal-editor__section-chevron" aria-hidden />
        <span>{title}</span>
      </summary>
      <div className="portal-editor__section-body">{children}</div>
    </details>
  )
}

function IconToggleGroup({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (next: string) => void
  options: Array<{ value: string; label: string; icon: ReactNode }>
}) {
  return (
    <div className="portal-editor__icon-group" role="group">
      {options.map((option) => (
        <IconButton
          key={option.value}
          size="icon-sm"
          variant={value === option.value ? "default" : "outline"}
          aria-label={option.label}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
        </IconButton>
      ))}
    </div>
  )
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {}
}

/** Themed select fed by `<option>` children (keeps call sites readable). */
function NativeSelect({
  value,
  onChange,
  children,
}: {
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  const options = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ value?: string; children?: ReactNode }>(child)) return []
    return [{ value: String(child.props.value ?? ""), label: String(child.props.children ?? "") }]
  })
  return <EntitySelect value={value} onValueChange={(next) => onChange(next ?? "")} options={options} />
}

export function PortalBlockInspector({
  block,
  blocks,
  onBlocksChange,
  index,
  total,
  label,
  onMove,
  onDuplicate,
  onDelete,
  t,
  mediaOwnerId,
  mediaScope = "edition",
  mediaSource,
  onMediaLibraryChange,
  divisionOptions,
  divisionsEnabled = true,
  onError,
  components = [],
  onDetachInstance,
  onEditComponentMaster,
}: {
  block: PortalBlockDto
  blocks: PortalBlockDto[]
  onBlocksChange: (next: PortalBlockDto[]) => void
  index: number
  total: number
  label: string
  onMove: (direction: -1 | 1) => void
  onDuplicate: () => void
  onDelete: () => void
  t: (key: string, vars?: Record<string, string | number>) => string
  mediaOwnerId: string
  mediaScope?: "edition" | "tournament"
  mediaSource?: PortalMediaSource | null
  onMediaLibraryChange?: (portal: Record<string, unknown>) => void
  divisionOptions: Array<{ value: string; label: string }>
  divisionsEnabled?: boolean
  onError: (message: string) => void
  components?: NonNullable<EditionPortalDto["components"]>
  onDetachInstance?: () => void
  onEditComponentMaster?: (componentId: string, variantId?: string) => void
}) {
  function updateProps(key: string, value: unknown) {
    onBlocksChange(setProp(blocks, block.id, key, value))
  }

  function updateStyleField(key: keyof PortalBlockStyleDto, value: string) {
    onBlocksChange(patchStyle(blocks, block.id, { [key]: value || undefined }))
  }

  const props = block.props as Record<string, unknown>
  const style = (block.style ?? {}) as PortalBlockStyleDto

  return (
    <Stack spacing="tight" className="portal-editor__inspector">
      <div className="portal-editor__inspector-head">
        <Text className="portal-editor__inspector-type">{label}</Text>
        <Text muted>{t("dashboard:portal.blockSelectedHint")}</Text>
      </div>

      <InspectorSection title={t("dashboard:portal.sectionContent")}>
        <Stack spacing="tight">
          {block.type === "collection" ? (
            <Stack spacing="tight">
              <FormField label={t("dashboard:portal.dataSource")}>
                <NativeSelect
                  value={String(props.source ?? "matches")}
                  onChange={(v) => updateProps("source", v || "matches")}
                >
                  {(
                    [
                      "matches_live",
                      "matches",
                      "rounds",
                      "teams",
                      "staff",
                      "referees",
                    ] as const
                  ).map((source) => (
                    <option key={source} value={source}>
                      {t(`dashboard:portal.dataSources.${source}`)}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <FormField label={t("dashboard:portal.fieldLimit")}>
                <Input
                  inputMode="numeric"
                  value={props.limit == null ? "" : String(props.limit)}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    updateProps("limit", Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined)
                  }}
                />
              </FormField>
              {divisionsEnabled ? (
                <FormField label={t("dashboard:portal.fieldDivision")}>
                  <EntitySelect
                    value={props.division_id == null ? "" : String(props.division_id)}
                    onValueChange={(v) => updateProps("division_id", v ? Number(v) : undefined)}
                    options={[
                      { value: "", label: t("dashboard:portal.divisionAny") },
                      ...divisionOptions,
                    ]}
                  />
                </FormField>
              ) : null}
              <label className="portal-editor__check-row">
                <Checkbox
                  checked={props.live === true || props.source === "matches_live"}
                  onCheckedChange={(checked) => updateProps("live", checked === true)}
                />
                <span>{t("dashboard:portal.collectionLive")}</span>
              </label>
              <FormField label={t("dashboard:portal.collectionEmptyText")}>
                <Input
                  value={String(props.emptyText ?? "")}
                  onChange={(e) => updateProps("emptyText", e.target.value || undefined)}
                />
              </FormField>
              <FormField label={t("dashboard:portal.filterRole")}>
                <Input
                  value={String((props.filter as { role?: string } | undefined)?.role ?? "")}
                  onChange={(e) =>
                    updateProps("filter", {
                      ...((props.filter as object) ?? {}),
                      role: e.target.value || undefined,
                    })
                  }
                  placeholder="Referee"
                />
              </FormField>
            </Stack>
          ) : null}

          {block.type === "field" ? (
            <Stack spacing="tight">
              <FormField label={t("dashboard:portal.fieldPath")}>
                <Input
                  value={String(props.path ?? "label")}
                  onChange={(e) => updateProps("path", e.target.value || "label")}
                />
              </FormField>
              <FormField label={t("dashboard:portal.fieldDisplayAs")}>
                <NativeSelect
                  value={String(props.variant ?? "text")}
                  onChange={(v) => updateProps("variant", v || "text")}
                >
                  {(["text", "image", "avatar", "chip", "datetime", "link", "score"] as const).map(
                    (variant) => (
                      <option key={variant} value={variant}>
                        {t(`dashboard:portal.fieldVariants.${variant}`)}
                      </option>
                    ),
                  )}
                </NativeSelect>
              </FormField>
              <FormField label={t("dashboard:portal.fieldFallback")}>
                <Input
                  value={String(props.fallback ?? "")}
                  onChange={(e) => updateProps("fallback", e.target.value || undefined)}
                />
              </FormField>
              <FormField label={t("dashboard:portal.fieldHrefPath")}>
                <Input
                  value={String(props.hrefPath ?? "")}
                  onChange={(e) => updateProps("hrefPath", e.target.value || undefined)}
                />
              </FormField>
            </Stack>
          ) : null}

          {block.type === "instance" ? (
            <Stack spacing="tight">
              <Text muted>
                {t("dashboard:portal.instanceOf", {
                  name:
                    components.find((item) => item.id === String(props.componentId ?? ""))?.name
                    ?? String(props.componentId ?? "—"),
                })}
              </Text>
              <FormField label={t("dashboard:portal.variantName")}>
                <NativeSelect
                  value={String(props.variantId ?? "")}
                  onChange={(v) => updateProps("variantId", v || undefined)}
                >
                  <option value="">{t("dashboard:portal.componentMasterOption")}</option>
                  {(components.find((item) => item.id === String(props.componentId ?? ""))?.variants
                    ?? []).map((variant) => (
                      <option key={variant.id} value={variant.id}>
                        {variant.name}
                      </option>
                    ))}
                </NativeSelect>
              </FormField>
              <Toolbar>
                {onEditComponentMaster && typeof props.componentId === "string" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      onEditComponentMaster(
                        props.componentId as string,
                        typeof props.variantId === "string" ? props.variantId : undefined,
                      )
                    }
                  >
                    {t("dashboard:portal.editComponentMaster")}
                  </Button>
                ) : null}
                {onDetachInstance ? (
                  <Button size="sm" variant="outline" onClick={onDetachInstance}>
                    {t("dashboard:portal.detachInstance")}
                  </Button>
                ) : null}
              </Toolbar>
            </Stack>
          ) : null}

          {block.type === "heading" ? (
            <Stack spacing="tight">
              <FormField
                label={t("dashboard:portal.fieldHeading")}
                description={t("dashboard:portal.richTextHint")}
              >
                <RichTextField
                  value={String(props.text ?? "")}
                  onChange={(next) => updateProps("text", next)}
                  t={t}
                  minRows={2}
                />
              </FormField>
              <FormField
                label={t("dashboard:portal.fieldLevel")}
                description={t("dashboard:portal.fieldLevelHint")}
                optionsHelp={[
                  {
                    label: t("dashboard:portal.optionLevel1"),
                    description: t("dashboard:portal.levelHelp.1"),
                  },
                  {
                    label: t("dashboard:portal.optionLevel2"),
                    description: t("dashboard:portal.levelHelp.2"),
                  },
                  {
                    label: t("dashboard:portal.optionLevel3"),
                    description: t("dashboard:portal.levelHelp.3"),
                  },
                ]}
              >
                <NativeSelect
                  value={String(props.level ?? 2)}
                  onChange={(v) => updateProps("level", Number(v) || 2)}
                >
                  <option value="1">{t("dashboard:portal.optionLevel1")}</option>
                  <option value="2">{t("dashboard:portal.optionLevel2")}</option>
                  <option value="3">{t("dashboard:portal.optionLevel3")}</option>
                </NativeSelect>
              </FormField>
            </Stack>
          ) : null}

          {block.type === "text" ? (
            <FormField
              label={t("dashboard:portal.fieldText")}
              description={t("dashboard:portal.richTextHint")}
            >
              <RichTextField
                value={String(props.text ?? "")}
                onChange={(next) => updateProps("text", next)}
                t={t}
                minRows={4}
              />
            </FormField>
          ) : null}

          {block.type === "hero" ? (
            <Stack spacing="tight">
              <FormField label={t("dashboard:portal.fieldTitle")}>
                <Input
                  value={String(props.title ?? "")}
                  onChange={(e) => updateProps("title", e.target.value)}
                />
              </FormField>
              <FormField
                label={t("dashboard:portal.fieldSubtitle")}
                description={t("dashboard:portal.richTextHint")}
              >
                <RichTextField
                  value={String(props.subtitle ?? "")}
                  onChange={(next) => updateProps("subtitle", next)}
                  t={t}
                  minRows={2}
                />
              </FormField>
              <FormField
                label={t("dashboard:portal.fieldImageUrl")}
                description={t("dashboard:portal.fieldImageUrlHint")}
              >
                <Input
                  value={String(props.imageUrl ?? "")}
                  onChange={(e) => updateProps("imageUrl", e.target.value || null)}
                  placeholder="https://…"
                />
              </FormField>
              <PortalMediaPicker
                ownerId={mediaOwnerId}
                scope={mediaScope}
                source={mediaSource}
                value={typeof props.imageUrl === "string" ? props.imageUrl : null}
                onPick={(url) => updateProps("imageUrl", url)}
                onLibraryChange={onMediaLibraryChange}
                t={t}
                onError={onError}
              />
              <FormField label={t("dashboard:portal.fieldCtaLabel")}>
                <Input
                  value={String(props.ctaLabel ?? "")}
                  onChange={(e) => updateProps("ctaLabel", e.target.value)}
                />
              </FormField>
              <FormField label={t("dashboard:portal.fieldCtaUrl")}>
                <Input
                  value={String(props.ctaUrl ?? "")}
                  onChange={(e) => updateProps("ctaUrl", e.target.value || null)}
                />
              </FormField>
              <FormField label="Hero variant">
                <EntitySelect
                  value={String(props.variant ?? "banner")}
                  onValueChange={(next) => updateProps("variant", next ?? "banner")}
                  options={[
                    { value: "banner", label: "Banner" },
                    { value: "panel", label: "Panel" },
                  ]}
                />
              </FormField>
              <FormField label="Use brand banner">
                <Checkbox
                  checked={props.useBrandBanner !== false}
                  onCheckedChange={(checked) => updateProps("useBrandBanner", checked !== false)}
                />
              </FormField>
            </Stack>
          ) : null}

          {block.type === "form" ? (
            <Stack spacing="tight">
              <FormField label="Form action">
                <EntitySelect
                  value={String(props.action ?? "")}
                  onValueChange={(next) => updateProps("action", next || undefined)}
                  options={[
                    { value: "register_player", label: "register_player" },
                    { value: "register_team", label: "register_team" },
                    { value: "register_free_agent", label: "register_free_agent" },
                    { value: "register_staff", label: "register_staff" },
                    { value: "schedule_propose", label: "schedule_propose" },
                  ]}
                />
              </FormField>
              <Text muted>{t("dashboard:portal.moduleHint")}</Text>
            </Stack>
          ) : null}

          {block.type === "input" ? (
            <Stack spacing="tight">
              <FormField label="Name">
                <Input
                  value={String(props.name ?? "")}
                  onChange={(e) => updateProps("name", e.target.value)}
                />
              </FormField>
              <FormField label="Label">
                <Input
                  value={String(props.label ?? "")}
                  onChange={(e) => updateProps("label", e.target.value)}
                />
              </FormField>
              <FormField label="Input type">
                <EntitySelect
                  value={String(props.inputType ?? "text")}
                  onValueChange={(next) => updateProps("inputType", next ?? "text")}
                  options={[
                    { value: "text", label: "text" },
                    { value: "datetime", label: "datetime" },
                    { value: "select", label: "select" },
                    { value: "textarea", label: "textarea" },
                    { value: "hidden", label: "hidden" },
                  ]}
                />
              </FormField>
              <FormField label="Required">
                <Checkbox
                  checked={props.required === true}
                  onCheckedChange={(checked) => updateProps("required", checked === true)}
                />
              </FormField>
            </Stack>
          ) : null}

          {block.type === "action" ? (
            <Stack spacing="tight">
              <FormField label="Label">
                <Input
                  value={String(props.label ?? "")}
                  onChange={(e) => updateProps("label", e.target.value)}
                />
              </FormField>
              <FormField label="Action">
                <EntitySelect
                  value={String(props.action ?? "navigate")}
                  onValueChange={(next) => updateProps("action", next ?? "navigate")}
                  options={[
                    { value: "navigate", label: "navigate" },
                    { value: "lobby_join", label: "lobby_join" },
                    { value: "schedule_propose", label: "schedule_propose" },
                    { value: "schedule_peer_accept", label: "schedule_peer_accept" },
                    { value: "register_player", label: "register_player" },
                    { value: "register_team", label: "register_team" },
                    { value: "register_free_agent", label: "register_free_agent" },
                    { value: "register_staff", label: "register_staff" },
                  ]}
                />
              </FormField>
            </Stack>
          ) : null}

          {block.type === "bracket" ? (
            <Text muted>{t("dashboard:portal.embedHint")}</Text>
          ) : null}

          {block.type === "image" ? (
            <Stack spacing="tight">
              <FormField
                label={t("dashboard:portal.fieldImageUrl")}
                description={t("dashboard:portal.fieldImageUrlHint")}
              >
                <Input
                  value={String(props.src ?? "")}
                  onChange={(e) => updateProps("src", e.target.value || null)}
                  placeholder="https://…"
                />
              </FormField>
              <PortalMediaPicker
                ownerId={mediaOwnerId}
                scope={mediaScope}
                source={mediaSource}
                value={typeof props.src === "string" ? props.src : null}
                onPick={(url) => updateProps("src", url)}
                onLibraryChange={onMediaLibraryChange}
                t={t}
                onError={onError}
              />
              <FormField
                label={t("dashboard:portal.fieldAlt")}
                description={t("dashboard:portal.fieldAltHint")}
              >
                <Input
                  value={String(props.alt ?? "")}
                  onChange={(e) => updateProps("alt", e.target.value)}
                />
              </FormField>
              <FormField
                label={t("dashboard:portal.fieldObjectFit")}
                description={t("dashboard:portal.fieldObjectFitHint")}
                optionsHelp={[
                  {
                    label: t("dashboard:portal.optionFitCover"),
                    description: t("dashboard:portal.fitHelp.cover"),
                  },
                  {
                    label: t("dashboard:portal.optionFitContain"),
                    description: t("dashboard:portal.fitHelp.contain"),
                  },
                ]}
              >
                <NativeSelect
                  value={String(props.objectFit ?? "cover")}
                  onChange={(v) => updateProps("objectFit", v)}
                >
                  <option value="cover">{t("dashboard:portal.optionFitCover")}</option>
                  <option value="contain">{t("dashboard:portal.optionFitContain")}</option>
                </NativeSelect>
              </FormField>
            </Stack>
          ) : null}

          {block.type === "video" ? (
            <Stack spacing="tight">
              <FormField
                label={t("dashboard:portal.fieldProvider")}
                description={t("dashboard:portal.fieldProviderHint")}
                optionsHelp={[
                  {
                    label: t("dashboard:portal.optionProviderYoutube"),
                    description: t("dashboard:portal.providerHelp.youtube"),
                  },
                  {
                    label: t("dashboard:portal.optionProviderVimeo"),
                    description: t("dashboard:portal.providerHelp.vimeo"),
                  },
                  {
                    label: t("dashboard:portal.optionProviderFile"),
                    description: t("dashboard:portal.providerHelp.file"),
                  },
                ]}
              >
                <NativeSelect
                  value={String(props.provider ?? "youtube")}
                  onChange={(v) => updateProps("provider", v)}
                >
                  <option value="youtube">{t("dashboard:portal.optionProviderYoutube")}</option>
                  <option value="vimeo">{t("dashboard:portal.optionProviderVimeo")}</option>
                  <option value="file">{t("dashboard:portal.optionProviderFile")}</option>
                </NativeSelect>
              </FormField>
              <FormField
                label={t("dashboard:portal.fieldVideoSrc")}
                description={t("dashboard:portal.fieldVideoSrcHint")}
              >
                <Input
                  value={String(props.src ?? "")}
                  onChange={(e) => updateProps("src", e.target.value || null)}
                />
              </FormField>
              <FormField label={t("dashboard:portal.fieldTitle")}>
                <Input
                  value={String(props.title ?? "")}
                  onChange={(e) => updateProps("title", e.target.value)}
                />
              </FormField>
            </Stack>
          ) : null}

          {block.type === "button" ? (
            <Stack spacing="tight">
              <FormField label={t("dashboard:portal.fieldLabel")}>
                <Input
                  value={String(props.label ?? "")}
                  onChange={(e) => updateProps("label", e.target.value)}
                />
              </FormField>
              <FormField label={t("dashboard:portal.fieldUrl")}>
                <Input
                  value={String(props.url ?? "")}
                  onChange={(e) => updateProps("url", e.target.value || null)}
                />
              </FormField>
              <FormField
                label={t("dashboard:portal.fieldVariant")}
                description={t("dashboard:portal.fieldVariantHint")}
                optionsHelp={[
                  {
                    label: t("dashboard:portal.optionVariantSolid"),
                    description: t("dashboard:portal.variantHelp.solid"),
                  },
                  {
                    label: t("dashboard:portal.optionVariantOutline"),
                    description: t("dashboard:portal.variantHelp.outline"),
                  },
                  {
                    label: t("dashboard:portal.optionVariantGhost"),
                    description: t("dashboard:portal.variantHelp.ghost"),
                  },
                ]}
              >
                <NativeSelect
                  value={String(props.variant ?? "solid")}
                  onChange={(v) => updateProps("variant", v)}
                >
                  <option value="solid">{t("dashboard:portal.optionVariantSolid")}</option>
                  <option value="outline">{t("dashboard:portal.optionVariantOutline")}</option>
                  <option value="ghost">{t("dashboard:portal.optionVariantGhost")}</option>
                </NativeSelect>
              </FormField>
            </Stack>
          ) : null}

          {block.type === "spacer" ? (
            <FormField
              label={t("dashboard:portal.styleHeight")}
              description={t("dashboard:portal.styleHeightHint")}
            >
              <Input
                value={String(style.height ?? "")}
                onChange={(e) => updateStyleField("height", e.target.value)}
                placeholder="2rem"
              />
            </FormField>
          ) : null}

          {block.type.startsWith("embed_") || block.type.startsWith("module_") ? (
            <Stack spacing="tight">
              <Text muted>
                {block.type.startsWith("module_")
                  ? t("dashboard:portal.moduleHint")
                  : t("dashboard:portal.embedHint")}
              </Text>
              {divisionsEnabled ? (
                <FormField
                  label={t("dashboard:portal.fieldDivision")}
                  description={t("dashboard:portal.fieldDivisionHint")}
                >
                  <EntitySelect
                    value={
                      props.division_id != null && props.division_id !== ""
                        ? String(props.division_id)
                        : "any"
                    }
                    onValueChange={(next) =>
                      updateProps(
                        "division_id",
                        !next || next === "any" ? undefined : Number(next),
                      )
                    }
                    placeholder={t("dashboard:portal.divisionAny")}
                    options={[
                      { value: "any", label: t("dashboard:portal.divisionAny") },
                      ...divisionOptions,
                    ]}
                  />
                </FormField>
              ) : null}
              <FormField
                label={t("dashboard:portal.fieldLimit")}
                description={t("dashboard:portal.fieldLimitHint")}
              >
                <Input
                  value={String(props.limit ?? 20)}
                  onChange={(e) => updateProps("limit", Number(e.target.value) || 20)}
                />
              </FormField>
            </Stack>
          ) : null}
        </Stack>
      </InspectorSection>

      {block.type === "box" ? (
        <InspectorSection title={t("dashboard:portal.sectionLayout")}>
          <Text muted>{t("dashboard:portal.boxHint")}</Text>
          <FormField label={t("dashboard:portal.fieldLayout")}>
            <IconToggleGroup
              value={String(props.layout ?? "stack")}
              onChange={(v) => updateProps("layout", v)}
              options={[
                {
                  value: "stack",
                  label: t("dashboard:portal.optionLayoutStack"),
                  icon: <IconLayoutList aria-hidden />,
                },
                {
                  value: "row",
                  label: t("dashboard:portal.optionLayoutRow"),
                  icon: <IconLayoutRows aria-hidden />,
                },
                {
                  value: "grid",
                  label: t("dashboard:portal.optionLayoutGrid"),
                  icon: <IconLayoutColumns aria-hidden />,
                },
              ]}
            />
          </FormField>
          <FormField
            label={t("dashboard:portal.fieldGap")}
            description={t("dashboard:portal.unitFieldHint")}
          >
            <UnitField
              value={typeof props.gap === "string" || typeof props.gap === "number" ? props.gap : undefined}
              onChange={(next) => updateProps("gap", next)}
              allowAuto={false}
              presets={SPACING_PRESETS.map((p) => ({
                ...p,
                label: t(
                  `dashboard:portal.spacingPreset.${
                    p.value === "0" ? "none" : p.value === "8" ? "compact" : p.value === "16" ? "normal" : "wide"
                  }`,
                ),
              }))}
              ariaLabel={t("dashboard:portal.fieldGap")}
            />
          </FormField>
          {props.layout === "grid" ? (
            <FormField label={t("dashboard:portal.fieldColumns")}>
              <NativeSelect
                value={String(props.columns ?? 2)}
                onChange={(v) => updateProps("columns", Number(v) || 2)}
              >
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
              </NativeSelect>
            </FormField>
          ) : null}
          <FormField label={t("dashboard:portal.fieldAlignItems")}>
            <NativeSelect
              value={String(props.alignItems || "stretch")}
              onChange={(v) => updateProps("alignItems", v === "stretch" ? undefined : v)}
            >
              <option value="start">Start</option>
              <option value="center">Center</option>
              <option value="end">End</option>
              <option value="stretch">{t("dashboard:portal.alignStretch")}</option>
            </NativeSelect>
          </FormField>
          <FormField label={t("dashboard:portal.fieldJustify")}>
            <NativeSelect
              value={String(props.justifyContent || "start")}
              onChange={(v) => updateProps("justifyContent", v === "start" ? undefined : v)}
            >
              <option value="start">{t("dashboard:portal.justifyStart")}</option>
              <option value="center">Center</option>
              <option value="end">End</option>
              <option value="space-between">Space between</option>
            </NativeSelect>
          </FormField>
        </InspectorSection>
      ) : null}

      <InspectorSection title={t("dashboard:portal.sectionSpacing")}>
        <SpacingBoxEditor
          style={style}
          onChange={(patch) => onBlocksChange(patchStyle(blocks, block.id, patch))}
          t={t}
        />
      </InspectorSection>

      <InspectorSection title={t("dashboard:portal.sectionSize")} defaultOpen={false}>
        <div className="portal-editor__size-grid">
          <FormField
            label={t("dashboard:portal.styleMaxWidth")}
            description={t("dashboard:portal.unitFieldHint")}
          >
            <UnitField
              value={style.maxWidth}
              onChange={(next) => updateStyleField("maxWidth", next ?? "")}
              presets={SIZE_PRESETS.map((p) => ({
                ...p,
                label: t(`dashboard:portal.sizePreset.${p.value === "100%" ? "full" : p.value === "50%" ? "half" : p.value === "720" ? "720" : "auto"}`),
              }))}
              ariaLabel={t("dashboard:portal.styleMaxWidth")}
            />
          </FormField>
          <FormField label={t("dashboard:portal.styleMinHeight")} description={t("dashboard:portal.unitFieldHint")}>
            <UnitField
              value={style.minHeight}
              onChange={(next) => updateStyleField("minHeight", next ?? "")}
              ariaLabel={t("dashboard:portal.styleMinHeight")}
            />
          </FormField>
          <FormField label={t("dashboard:portal.styleWidth")} description={t("dashboard:portal.unitFieldHint")}>
            <UnitField
              value={style.width}
              onChange={(next) => updateStyleField("width", next ?? "")}
              presets={SIZE_PRESETS.map((p) => ({
                ...p,
                label: t(`dashboard:portal.sizePreset.${p.value === "100%" ? "full" : p.value === "50%" ? "half" : p.value === "720" ? "720" : "auto"}`),
              }))}
              ariaLabel={t("dashboard:portal.styleWidth")}
            />
          </FormField>
          <FormField label={t("dashboard:portal.styleHeight")} description={t("dashboard:portal.unitFieldHint")}>
            <UnitField
              value={style.height}
              onChange={(next) => updateStyleField("height", next ?? "")}
              ariaLabel={t("dashboard:portal.styleHeight")}
            />
          </FormField>
        </div>
      </InspectorSection>

      <InspectorSection title={t("dashboard:portal.sectionTextColor")} defaultOpen={false}>
        <FormField label={t("dashboard:portal.styleAlign")}>
          <IconToggleGroup
            value={String(style.textAlign ?? "")}
            onChange={(v) => updateStyleField("textAlign", v)}
            options={[
              {
                value: "left",
                label: t("dashboard:portal.optionAlignLeft"),
                icon: <IconAlignLeft aria-hidden />,
              },
              {
                value: "center",
                label: t("dashboard:portal.optionAlignCenter"),
                icon: <IconAlignCenter aria-hidden />,
              },
              {
                value: "right",
                label: t("dashboard:portal.optionAlignRight"),
                icon: <IconAlignRight aria-hidden />,
              },
            ]}
          />
        </FormField>
        <FormField label={t("dashboard:portal.styleFontSize")} description={t("dashboard:portal.unitFieldHint")}>
          <UnitField
            value={style.fontSize}
            onChange={(next) => updateStyleField("fontSize", next ?? "")}
            allowAuto={false}
            ariaLabel={t("dashboard:portal.styleFontSize")}
          />
        </FormField>
        <FormField label={t("dashboard:portal.styleFontWeight")}>
          <NativeSelect
            value={String(style.fontWeight || "normal")}
            onChange={(v) => {
              if (v === "normal") {
                onBlocksChange(patchStyle(blocks, block.id, { fontWeight: undefined }))
                return
              }
              if (v === "bold") {
                onBlocksChange(patchStyle(blocks, block.id, { fontWeight: v }))
                return
              }
              onBlocksChange(patchStyle(blocks, block.id, { fontWeight: Number(v) || undefined }))
            }}
          >
            <option value="normal">{t("dashboard:portal.fontWeightNormal")}</option>
            <option value="bold">{t("dashboard:portal.fontWeightBold")}</option>
            <option value="600">600</option>
            <option value="700">700</option>
          </NativeSelect>
        </FormField>
        <FormField label={t("dashboard:portal.styleFontStyle")}>
          <NativeSelect
            value={String(style.fontStyle || "normal")}
            onChange={(v) => updateStyleField("fontStyle", v === "normal" ? "" : v)}
          >
            <option value="normal">{t("dashboard:portal.fontStyleNormal")}</option>
            <option value="italic">{t("dashboard:portal.fontStyleItalic")}</option>
          </NativeSelect>
        </FormField>
        <FormField label={t("dashboard:portal.styleTextColor")}>
          <HexColorField
            value={typeof style.color === "string" ? style.color : ""}
            onChange={(next) => updateStyleField("color", next)}
          />
        </FormField>
        <FormField label={t("dashboard:portal.styleBg")}>
          <HexColorField
            value={typeof style.backgroundColor === "string" ? style.backgroundColor : ""}
            onChange={(next) => updateStyleField("backgroundColor", next)}
          />
        </FormField>
        <FormField label={t("dashboard:portal.styleOpacity")} description={t("dashboard:portal.styleOpacityHint")}>
          <NativeSelect
            value={style.opacity === undefined ? "1" : String(style.opacity)}
            onChange={(v) => {
              if (v === "1") onBlocksChange(patchStyle(blocks, block.id, { opacity: undefined }))
              else onBlocksChange(patchStyle(blocks, block.id, { opacity: Number(v) }))
            }}
          >
            <option value="1">100%</option>
            <option value="0.75">75%</option>
            <option value="0.5">50%</option>
            <option value="0.25">25%</option>
            <option value="0">0%</option>
          </NativeSelect>
        </FormField>
        <FormField label={t("dashboard:portal.styleShadow")}>
          <NativeSelect
            value={String(style.boxShadow || "none")}
            onChange={(v) => updateStyleField("boxShadow", v === "none" ? "" : v)}
          >
            <option value="none">{t("dashboard:portal.shadowNone")}</option>
            <option value="sm">{t("dashboard:portal.shadowSm")}</option>
            <option value="md">{t("dashboard:portal.shadowMd")}</option>
            <option value="lg">{t("dashboard:portal.shadowLg")}</option>
          </NativeSelect>
        </FormField>
        <FormField label={t("dashboard:portal.styleRadius")} description={t("dashboard:portal.styleRadiusHint")}>
          <RadiusBoxEditor
            style={style}
            onChange={(patch) => onBlocksChange(patchStyle(blocks, block.id, patch))}
            t={t}
          />
        </FormField>
        <FormField label={t("dashboard:portal.styleBorderWidth")} description={t("dashboard:portal.unitFieldHint")}>
          <UnitField
            value={style.borderWidth}
            onChange={(next) => updateStyleField("borderWidth", next ?? "")}
            allowAuto={false}
            ariaLabel={t("dashboard:portal.styleBorderWidth")}
          />
        </FormField>
        <FormField label={t("dashboard:portal.styleBorderColor")}>
          <HexColorField
            value={typeof style.borderColor === "string" ? style.borderColor : ""}
            onChange={(next) => updateStyleField("borderColor", next)}
          />
        </FormField>
      </InspectorSection>

      <InspectorSection title={t("dashboard:portal.sectionPosition")} defaultOpen={false}>
        <FormField
          label={t("dashboard:portal.stylePosition")}
          description={t("dashboard:portal.stylePositionHint")}
        >
          <NativeSelect
            value={String(style.position || "static")}
            onChange={(v) => updateStyleField("position", v === "static" ? "" : v)}
          >
            <option value="static">{t("dashboard:portal.positionStatic")}</option>
            <option value="relative">{t("dashboard:portal.positionRelative")}</option>
            <option value="absolute">{t("dashboard:portal.positionAbsolute")}</option>
            <option value="sticky">{t("dashboard:portal.positionSticky")}</option>
          </NativeSelect>
        </FormField>
        <div className="portal-editor__size-grid">
          {(["top", "right", "bottom", "left"] as const).map((side) => (
            <FormField key={side} label={side} description={t("dashboard:portal.unitFieldHint")}>
              <UnitField
                value={style[side]}
                onChange={(next) => updateStyleField(side, next ?? "")}
                ariaLabel={side}
              />
            </FormField>
          ))}
        </div>
        <FormField label={t("dashboard:portal.styleOverflow")}>
          <NativeSelect
            value={String(style.overflow || "visible")}
            onChange={(v) => updateStyleField("overflow", v === "visible" ? "" : v)}
          >
            <option value="visible">{t("dashboard:portal.overflowVisible")}</option>
            <option value="hidden">{t("dashboard:portal.overflowHidden")}</option>
            <option value="auto">{t("dashboard:portal.overflowAuto")}</option>
            <option value="scroll">Scroll</option>
          </NativeSelect>
        </FormField>
        <FormField
          label={t("dashboard:portal.styleElevation")}
          description={t("dashboard:portal.elevationHint")}
        >
          <NativeSelect
            value={style.zIndex === undefined ? "auto" : String(style.zIndex)}
            onChange={(v) => {
              if (v === "auto") {
                onBlocksChange(patchStyle(blocks, block.id, { zIndex: undefined }))
                return
              }
              onBlocksChange(patchStyle(blocks, block.id, { zIndex: Number(v) }))
            }}
          >
            <option value="auto">auto</option>
            <option value="0">0</option>
            <option value="1">1</option>
            <option value="10">10</option>
            <option value="20">20</option>
            <option value="50">50</option>
          </NativeSelect>
        </FormField>
      </InspectorSection>

      <InspectorSection title={t("dashboard:portal.sectionResponsive")} defaultOpen={false}>
        <Text muted>{t("dashboard:portal.breakpointHint")}</Text>
        {(["tablet", "mobile"] as const).map((bp) => {
          const override = block.styleByBreakpoint?.[bp] ?? {}
          const patchBreakpoint = (patch: Partial<PortalBlockStyleDto>) => {
            onBlocksChange(
              updateBlock(blocks, block.id, (current) => {
                const nextOverlay = {
                  ...current.styleByBreakpoint?.[bp],
                  ...patch,
                } as PortalBlockStyleDto & Record<string, unknown>
                for (const [key, value] of Object.entries(patch)) {
                  if (value === undefined || value === "") delete nextOverlay[key]
                }
                return {
                  ...current,
                  styleByBreakpoint: {
                    ...current.styleByBreakpoint,
                    [bp]: nextOverlay,
                  },
                }
              }),
            )
          }
          return (
            <Stack key={bp} spacing="tight">
              <Text className="portal-editor__inspector-type">
                {bp === "tablet"
                  ? t("dashboard:portal.breakpointTablet")
                  : t("dashboard:portal.breakpointMobile")}
              </Text>
              <FormField label={t("dashboard:portal.styleWidth")}>
                <UnitField
                  value={override.width}
                  onChange={(next) => patchBreakpoint({ width: next })}
                  ariaLabel={`${bp} width`}
                />
              </FormField>
              <FormField label={t("dashboard:portal.styleMaxWidth")}>
                <UnitField
                  value={override.maxWidth}
                  onChange={(next) => patchBreakpoint({ maxWidth: next })}
                  ariaLabel={`${bp} max width`}
                />
              </FormField>
              <FormField label={t("dashboard:portal.styleHeight")}>
                <UnitField
                  value={override.height}
                  onChange={(next) => patchBreakpoint({ height: next })}
                  ariaLabel={`${bp} height`}
                />
              </FormField>
              <FormField label={t("dashboard:portal.stylePadding")}>
                <UnitField
                  value={override.paddingAll}
                  presets={SPACING_PRESETS}
                  onChange={(next) => patchBreakpoint({ paddingAll: next })}
                  ariaLabel={`${bp} padding`}
                />
              </FormField>
              <FormField label={t("dashboard:portal.styleMargin")}>
                <UnitField
                  value={override.marginAll}
                  presets={SPACING_PRESETS}
                  onChange={(next) => patchBreakpoint({ marginAll: next })}
                  ariaLabel={`${bp} margin`}
                />
              </FormField>
              <FormField label={t("dashboard:portal.styleFontSize")}>
                <UnitField
                  value={override.fontSize}
                  allowAuto={false}
                  onChange={(next) => patchBreakpoint({ fontSize: next })}
                  ariaLabel={`${bp} font size`}
                />
              </FormField>
              <FormField label={t("dashboard:portal.styleTextColor")}>
                <HexColorField
                  value={typeof override.color === "string" ? override.color : ""}
                  onChange={(next) => patchBreakpoint({ color: next || undefined })}
                />
              </FormField>
              <FormField label={t("dashboard:portal.styleBg")}>
                <HexColorField
                  value={typeof override.backgroundColor === "string" ? override.backgroundColor : ""}
                  onChange={(next) =>
                    patchBreakpoint({ backgroundColor: next || undefined })
                  }
                />
              </FormField>
            </Stack>
          )
        })}
      </InspectorSection>

      <InspectorSection title={t("dashboard:portal.sectionStates")} defaultOpen={false}>
        <Text muted>{t("dashboard:portal.statesHint")}</Text>
        {(["hover", "focus"] as const).map((state) => {
          const override = block.styleStates?.[state] ?? {}
          return (
            <Stack key={state} spacing="tight">
              <Text className="portal-editor__inspector-type">
                {state === "hover"
                  ? t("dashboard:portal.stateHover")
                  : t("dashboard:portal.stateFocus")}
              </Text>
              <FormField label={t("dashboard:portal.styleTextColor")}>
                <HexColorField
                  value={typeof override.color === "string" ? override.color : ""}
                  onChange={(next) => {
                    onBlocksChange(
                      updateBlock(blocks, block.id, (current) => ({
                        ...current,
                        styleStates: {
                          ...current.styleStates,
                          [state]: {
                            ...current.styleStates?.[state],
                            color: next,
                          },
                        },
                      })),
                    )
                  }}
                />
              </FormField>
              <FormField label={t("dashboard:portal.styleBg")}>
                <HexColorField
                  value={typeof override.backgroundColor === "string" ? override.backgroundColor : ""}
                  onChange={(next) => {
                    onBlocksChange(
                      updateBlock(blocks, block.id, (current) => ({
                        ...current,
                        styleStates: {
                          ...current.styleStates,
                          [state]: {
                            ...current.styleStates?.[state],
                            backgroundColor: next,
                          },
                        },
                      })),
                    )
                  }}
                />
              </FormField>
              <FormField label={t("dashboard:portal.styleShadow")}>
                <NativeSelect
                  value={String(override.boxShadow ?? "")}
                  onChange={(v) => {
                    onBlocksChange(
                      updateBlock(blocks, block.id, (current) => ({
                        ...current,
                        styleStates: {
                          ...current.styleStates,
                          [state]: {
                            ...current.styleStates?.[state],
                            boxShadow: (v || undefined) as PortalBlockStyleDto["boxShadow"],
                          },
                        },
                      })),
                    )
                  }}
                >
                  <option value="">{t("dashboard:portal.stateBase")}</option>
                  <option value="none">{t("dashboard:portal.shadowNone")}</option>
                  <option value="sm">{t("dashboard:portal.shadowSm")}</option>
                  <option value="md">{t("dashboard:portal.shadowMd")}</option>
                  <option value="lg">{t("dashboard:portal.shadowLg")}</option>
                </NativeSelect>
              </FormField>
            </Stack>
          )
        })}
      </InspectorSection>

      <InspectorSection title={t("dashboard:common.actions")} defaultOpen={false}>
        <Toolbar>
          <IconButton
            size="icon-sm"
            variant="outline"
            disabled={index === 0}
            aria-label={t("dashboard:portal.moveUp")}
            onClick={() => onMove(-1)}
          >
            <IconArrowUp aria-hidden />
          </IconButton>
          <IconButton
            size="icon-sm"
            variant="outline"
            disabled={index >= total - 1}
            aria-label={t("dashboard:portal.moveDown")}
            onClick={() => onMove(1)}
          >
            <IconArrowDown aria-hidden />
          </IconButton>
          <IconButton
            size="icon-sm"
            variant="secondary"
            aria-label={t("dashboard:portal.duplicate")}
            onClick={onDuplicate}
          >
            <IconCopy aria-hidden />
          </IconButton>
          <Button size="sm" variant="destructive" onClick={onDelete}>
            <IconTrash size={16} aria-hidden />
            {t("dashboard:portal.deleteBlock")}
          </Button>
        </Toolbar>
      </InspectorSection>
    </Stack>
  )
}
