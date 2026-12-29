import type { TicketView } from '@osutourney/contracts/read-views';
import type { CreateTicketDto, TicketStatus } from '@osutourney/contracts/tickets';
import { apiGet, apiSend } from "@/lib/api"

export type Ticket = TicketView

export type TicketMessage = {
  id: number
  ticket_id: number
  user_id: number | null
  fromSupport: boolean
  body: string
  createdAt: string
}

const base = (guild_id: string) => `/dashboard/guilds/${guild_id}/tickets`

export function listTickets(guild_id: string, status?: TicketStatus, params?: Record<string, string>) {
  const qs = new URLSearchParams(params)
  if (status) qs.set("status", status)
  const suffix = qs.toString() ? `?${qs}` : ""
  return apiGet<Ticket[] | { items: Ticket[]; meta: { page: number; limit: number; total: number; pages: number } }>(`${base(guild_id)}${suffix}`)
}

export function getTicket(guild_id: string, ticket_id: string) {
  return apiGet<{ ticket: Ticket; messages: TicketMessage[] }>(`${base(guild_id)}/${ticket_id}`)
}

export function createTicket(guild_id: string, body: CreateTicketDto) {
  return apiSend<Ticket>(base(guild_id), "POST", body)
}

export function replyTicket(guild_id: string, ticket_id: string, body: string) {
  return apiSend<TicketMessage>(`${base(guild_id)}/${ticket_id}/messages`, "POST", { body })
}

export function setTicketStatus(guild_id: string, ticket_id: string, status: TicketStatus) {
  return apiSend<Ticket>(`${base(guild_id)}/${ticket_id}/status`, "PATCH", { status })
}
