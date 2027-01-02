"use client"

import { type InviteResponse } from '@osutourney/contracts';
import {
  APPEAL_FILE_TYPES,
  APPEAL_MAX_FILE_BYTES,
  APPEAL_MAX_FILES,
} from '@osutourney/contracts/screening-appeal';
import type { Action } from "@bbxlang/html/runtime"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useMemo } from "react"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { follow, listFollows, unfollow } from "@/features/community/api"
import { applyStaffMember } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { mergeAppealFiles, type AppealFileIssue } from "@/features/screening/appeal-files"
import { ensureEditionTeamWorkspace } from "@/features/sheets/api"
import {
  createEditionTeamAsPlayer,
  inviteTeamPlayer,
  registerAsPlayer,
  requestToJoinTeam,
  respondTeamInvite,
  submitMyAppeal,
  uploadTeamBanner,
  uploadTeamIcon,
} from "@/features/site/api"
import { sheetIdFromEnsureResult } from "@/lib/workspace-rows"

type Values = Record<string, unknown>
const values = (value: unknown): Values =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Values) : {}
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")

/** Opens the browser's file picker; resolves with the chosen files (none when cancelled). */
function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = accept
    input.multiple = multiple
    input.addEventListener("change", () => resolve(Array.from(input.files ?? [])), { once: true })
    input.addEventListener("cancel", () => resolve([]), { once: true })
    input.click()
  })
}

/**
 * Handlers for the site actions of `BBX_SITE_ACTIONS` (contracts). Each one reports
 * through the toasts and re-renders the view (`refresh`) after a change.
 */
export function useBbxSiteActions({
  lng,
  editionId,
  base,
  teamId,
  refresh,
}: {
  lng: string
  editionId: string
  /** Path of the edition site (`/es/tournaments/1/editions/2`). */
  base: string
  /** Team of the visitor (`me.teamId`), for `team.*`. */
  teamId: string | null
  refresh: () => void
}): Record<string, Action> {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { user, login, linkProvider, refresh: refreshAuth } = useAuth()

  return useMemo(() => {
    const done = (message: string) => {
      notify.success(message)
      void refreshAuth()
      refresh()
    }
    const appealIssue = (issue: AppealFileIssue) =>
      issue.reason === "too_many"
        ? t("screening.tooManyFiles", { max: APPEAL_MAX_FILES })
        : t(`screening.file.${issue.reason}`, {
            name: issue.name,
            size: APPEAL_MAX_FILE_BYTES / (1024 * 1024),
          })
    const requireTeam = () => {
      if (teamId) return teamId
      notify.error(t("edition.myTeamEmpty"))
      return null
    }
    const uploadImage = async (upload: (team: string, file: File) => Promise<unknown>) => {
      const team = requireTeam()
      if (!team) return
      const [file] = await pickFiles("image/*", false)
      if (!file) return
      await upload(team, file)
      done(t("common.save"))
    }
    const toggleFollow = async (type: "event" | "match", value: unknown) => {
      if (!user) return login(window.location.href)
      const id = Number(value)
      const active = (await listFollows()).some((row) => row.type === type && Number(row.id) === id)
      await (active ? unfollow : follow)({ type, id })
      notify.success(t(active ? "edition.eventUnfollowed" : "common:community.followHint"))
      await queryClient.invalidateQueries({ queryKey: ["follows"] })
    }
    const respond = async (id: unknown, response: InviteResponse) => {
      await respondTeamInvite(String(id), response)
      done(t(`edition.inviteDone.${response}`))
    }
    const sendAppeal = async (message: string, files: File[]) => {
      if (!message) {
        notify.error(t("screening.messageLabel"))
        return
      }
      await submitMyAppeal(editionId, message, files)
      done(t("screening.sent"))
    }

    return {
      "auth.login": () => login(window.location.href),
      "auth.linkDiscord": () => linkProvider("discord"),
      "event.follow": (value) => toggleFollow("event", value),
      "match.follow": (value) => toggleFollow("match", value),
      "registration.player": async () => {
        await registerAsPlayer(editionId)
        done(t("edition.registerOptionDone"))
      },
      "registration.team": async (value) => {
        const form = values(value)
        await createEditionTeamAsPlayer(editionId, {
          name: text(form.name),
          memberNames: text(form.members)
            .split(/[\n,;]+/)
            .map((part) => part.trim())
            .filter(Boolean),
        })
        notify.success(t("edition.registerTeamDone"))
        void refreshAuth()
        router.push(`${base}/my-team`)
      },
      "registration.staff": async (value) => {
        const picked = values(value).roles
        const roles = Array.isArray(picked) ? picked.map(String) : []
        if (!roles.length) {
          notify.error(t("edition.registerStaffHint"))
          return
        }
        await applyStaffMember(editionId, roles)
        done(t("edition.registerStaffDone"))
      },
      "team.invite": async (value) => {
        await inviteTeamPlayer(editionId, text(values(value).member))
        done(t("edition.inviteSentDone"))
      },
      "team.requestJoin": async (id) => {
        const invite = await requestToJoinTeam(editionId, String(id))
        done(t(invite?.status === "accepted" ? "edition.inviteDone.accept" : "edition.joinRequestDone"))
      },
      "team.acceptInvite": (id) => respond(id, "accept"),
      "team.rejectInvite": (id) => respond(id, "reject"),
      "team.cancelInvite": (id) => respond(id, "cancel"),
      "team.sheet": async () => {
        const sheetId = sheetIdFromEnsureResult(
          (await ensureEditionTeamWorkspace(editionId)) as Record<string, unknown>,
        )
        if (!sheetId) {
          notify.error(t("edition.myTeamSheetMissing"))
          return
        }
        router.push(`/${lng}/sheets/${sheetId}`)
      },
      "team.icon": () => uploadImage(uploadTeamIcon),
      "team.banner": () => uploadImage(uploadTeamBanner),
      "screening.appeal": (value) => sendAppeal(text(values(value).message), []),
      "screening.attach": async (_value, event) => {
        const form = (event.target as Element | null)?.closest("form")
        const message = text(form ? new FormData(form).get("message") : "")
        if (!message) {
          notify.error(t("screening.messageLabel"))
          return
        }
        const picked = await pickFiles(Object.keys(APPEAL_FILE_TYPES).join(","), true)
        if (!picked.length) return
        const merged = mergeAppealFiles([], picked)
        for (const issue of merged.issues) notify.error(appealIssue(issue))
        if (!merged.files.length) return
        await sendAppeal(message, merged.files)
      },
    }
  }, [base, editionId, lng, linkProvider, login, notify, queryClient, refresh, refreshAuth, router, t, teamId, user])
}
