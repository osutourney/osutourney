"use client"

import {
  Checkbox,
  Input,
  Stack,
} from "@osutourney/ui"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export type ContributorFormValues = {
  name: string
  roles: string
  linkDiscord: string
  linkGithub: string
  linkTwitter: string
  linkWebsite: string
  linkYoutube: string
  sortOrder: string
  active: boolean
}

export const emptyContributorForm = (): ContributorFormValues => ({
  name: "",
  roles: "",
  linkDiscord: "",
  linkGithub: "",
  linkTwitter: "",
  linkWebsite: "",
  linkYoutube: "",
  sortOrder: "0",
  active: true,
})

export function contributorFormFromRow(row: Record<string, unknown>): ContributorFormValues {
  const links =
    row.links && typeof row.links === "object"
      ? (row.links as Record<string, unknown>)
      : {}
  const roles = Array.isArray(row.roles) ? (row.roles as string[]).join(", ") : ""
  return {
    name: String(row.name ?? ""),
    roles,
    linkDiscord: String(links.discord ?? ""),
    linkGithub: String(links.github ?? ""),
    linkTwitter: String(links.twitter ?? ""),
    linkWebsite: String(links.website ?? ""),
    linkYoutube: String(links.youtube ?? ""),
    sortOrder: String(row.sortOrder ?? 0),
    active: row.active !== false,
  }
}

export function contributorPayloadFromForm(form: ContributorFormValues) {
  const links: Record<string, string> = {}
  if (form.linkDiscord.trim()) links.discord = form.linkDiscord.trim()
  if (form.linkGithub.trim()) links.github = form.linkGithub.trim()
  if (form.linkTwitter.trim()) links.twitter = form.linkTwitter.trim()
  if (form.linkWebsite.trim()) links.website = form.linkWebsite.trim()
  if (form.linkYoutube.trim()) links.youtube = form.linkYoutube.trim()

  const roles = form.roles
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean)

  return {
    name: form.name.trim(),
    links,
    roles,
    sortOrder: Number(form.sortOrder) || 0,
    active: form.active,
  }
}

export function ContributorFormFields({
  form,
  onChange,
}: {
  form: ContributorFormValues
  onChange: (next: ContributorFormValues) => void
}) {
  const { t } = useSiteI18n()
  const set = (patch: Partial<ContributorFormValues>) => onChange({ ...form, ...patch })

  return (
    <Stack spacing="loose">
      <FormField label={t("dashboard:contributors.name")}>
        <Input value={form.name} onChange={(e) => set({ name: e.target.value })} required />
      </FormField>
      <FormField
        label={t("dashboard:contributors.roles")}
        description={t("dashboard:contributors.rolesHint")}
      >
        <Input value={form.roles} onChange={(e) => set({ roles: e.target.value })} />
      </FormField>
      <FormField label={t("dashboard:contributors.discord")}>
        <Input value={form.linkDiscord} onChange={(e) => set({ linkDiscord: e.target.value })} />
      </FormField>
      <FormField label={t("dashboard:contributors.github")}>
        <Input value={form.linkGithub} onChange={(e) => set({ linkGithub: e.target.value })} />
      </FormField>
      <FormField label={t("dashboard:contributors.twitter")}>
        <Input value={form.linkTwitter} onChange={(e) => set({ linkTwitter: e.target.value })} />
      </FormField>
      <FormField label={t("dashboard:contributors.website")}>
        <Input value={form.linkWebsite} onChange={(e) => set({ linkWebsite: e.target.value })} />
      </FormField>
      <FormField label={t("dashboard:contributors.youtube")}>
        <Input value={form.linkYoutube} onChange={(e) => set({ linkYoutube: e.target.value })} />
      </FormField>
      <FormField
        label={t("dashboard:contributors.sortOrder")}
        description={t("dashboard:contributors.sortOrderHint")}
      >
        <Input
          type="number"
          value={form.sortOrder}
          onChange={(e) => set({ sortOrder: e.target.value })}
        />
      </FormField>
      <label className="field">
        <Checkbox
          checked={form.active}
          onCheckedChange={(checked) => set({ active: checked === true })}
        />{" "}
        {t("dashboard:contributors.active")}
      </label>
    </Stack>
  )
}
