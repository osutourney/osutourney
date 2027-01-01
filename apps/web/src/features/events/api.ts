import type { CreateEventDto, EditionEventView, EventDiscordTargets, UpdateEventDto } from "@osutourney/contracts/events"
import { apiGet, apiSend } from "@/lib/api"

const base = (editionId: string) => `/dashboard/editions/${editionId}/events`

export const listEvents = (editionId: string) => apiGet<EditionEventView[]>(base(editionId))

export const eventDiscordTargets = (editionId: string) =>
  apiGet<EventDiscordTargets>(`${base(editionId)}/discord-targets`)

export const createEvent = (editionId: string, body: CreateEventDto) =>
  apiSend<EditionEventView>(base(editionId), "POST", body)

export const updateEvent = (editionId: string, id: number, body: UpdateEventDto) =>
  apiSend<EditionEventView>(`${base(editionId)}/${id}`, "PATCH", body)

export const deleteEvent = (editionId: string, id: number) => apiSend(`${base(editionId)}/${id}`, "DELETE")
