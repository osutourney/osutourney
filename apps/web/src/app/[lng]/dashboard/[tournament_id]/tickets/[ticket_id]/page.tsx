"use client"

import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import type { TicketStatus } from '@osutourney/contracts/tickets';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getTicket, replyTicket, setTicketStatus } from "@/features/tickets/api"
import { formatDateTime } from "@/lib/format-date"

export default function GuildTicketPage() {
  const { lng, ticket_id, tournament_id } = useParams<{
    lng: string
    ticket_id: string
    tournament_id: string
  }>()
  const guild_id = useTournamentGuildId(tournament_id)
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const qc = useQueryClient()
  const [reply, setReply] = useState("")
  const key = ["guild-ticket", guild_id, ticket_id]
  const listHref = `/${lng}/dashboard/${tournament_id}/tickets`

  const detail = useQuery({ queryKey: key, queryFn: () => getTicket(guild_id, ticket_id), enabled: Boolean(guild_id) })

  const send = useMutation({
    mutationFn: () => replyTicket(guild_id, ticket_id, reply.trim()),
    onSuccess: () => {
      notify.success(t("dashboard:tickets.replySent"))
      setReply("")
      void qc.invalidateQueries({ queryKey: key })
    },
    onError: (e) => notify.error(e),
  })

  const changeStatus = useMutation({
    mutationFn: (status: TicketStatus) => setTicketStatus(guild_id, ticket_id, status),
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: key })
      void qc.invalidateQueries({ queryKey: ["guild-tickets", guild_id] })
    },
    onError: (e) => notify.error(e),
  })

  if (detail.isLoading) return <LoadingState />
  if (detail.isError || !detail.data) {
    return (
      <EmptyState title={t("dashboard:tickets.notFound")}>
        <Button variant="outline" render={<Link href={listHref} />}>
          {t("dashboard:tickets.back")}
        </Button>
      </EmptyState>
    )
  }

  const { ticket, messages } = detail.data
  const open = ticket.status === "open"

  return (
    <Stack spacing="loose" className="dash-page">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href={listHref} />}>
              {t("dashboard:tickets.title")}
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{ticket.subject}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <PageHeader
        title={ticket.subject}
        description={t(`dashboard:tickets.categories.${ticket.category}`)}
        actions={
          <Toolbar>
            <StatusChip
              kind="generic"
              status={ticket.status}
              label={t(`dashboard:tickets.statuses.${ticket.status}`)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={changeStatus.isPending}
              onClick={() => changeStatus.mutate(open ? "closed" : "open")}
            >
              {open ? t("dashboard:tickets.close") : t("dashboard:tickets.reopen")}
            </Button>
          </Toolbar>
        }
      />

      <Stack spacing="tight">
        {messages.map((message) => (
          <Panel key={message.id} variant="glass" tight>
            <Stack spacing="tight">
              <Text style={{ fontWeight: 600 }}>
                {message.fromSupport ? t("dashboard:tickets.support") : t("dashboard:tickets.you")}
                {" · "}
                <Text as="span" muted>
                  {formatDateTime(message.createdAt, { locale: lng })}
                </Text>
              </Text>
              <Text style={{ whiteSpace: "pre-wrap" }}>{message.body}</Text>
            </Stack>
          </Panel>
        ))}
      </Stack>

      {open ? (
        <Stack spacing="tight">
          <Textarea
            value={reply}
            rows={4}
            maxLength={4000}
            placeholder={t("dashboard:tickets.replyPlaceholder")}
            onChange={(e) => setReply(e.target.value)}
          />
          <Toolbar>
            <Button disabled={!reply.trim()} loading={send.isPending} onClick={() => send.mutate()}>
              {t("dashboard:tickets.reply")}
            </Button>
          </Toolbar>
        </Stack>
      ) : (
        <Text muted>{t("dashboard:tickets.closedNote")}</Text>
      )}
    </Stack>
  )
}
