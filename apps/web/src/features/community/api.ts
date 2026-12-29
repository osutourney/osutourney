import type { CommunityOverview, CommunitySubject, CreateCommentDto, FollowTarget, ThreadView, VoteSummary } from "@osutourney/contracts"
import { apiGet, apiSend } from "@/lib/api"

type Vote = -1 | 0 | 1
const base = (subject: CommunitySubject) =>
  `/community/${encodeURIComponent(subject.type)}/${encodeURIComponent(subject.key)}`

export const getThread = (subject: CommunitySubject) => apiGet<ThreadView>(`/site${base(subject)}/thread`)
export const getCommunityOverview = (tournamentId: string) =>
  apiGet<CommunityOverview>(`/site/community/tournaments/${tournamentId}/overview`)
export const postComment = (subject: CommunitySubject, body: CreateCommentDto) =>
  apiSend(`${base(subject)}/comments`, "POST", body)
export const voteSubject = (subject: CommunitySubject, value: Vote) =>
  apiSend<VoteSummary>(`${base(subject)}/vote`, "POST", { value })
export const voteComment = (id: number, value: Vote) =>
  apiSend<VoteSummary>(`/community/comments/${id}/vote`, "POST", { value })
export const editComment = (id: number, body: string) => apiSend(`/community/comments/${id}`, "PATCH", { body })
export const deleteComment = (id: number) => apiSend(`/community/comments/${id}`, "DELETE")
export const hideComment = (id: number, hidden: boolean) =>
  apiSend(`/community/comments/${id}/hidden`, "POST", { hidden })

export const listFollows = () => apiGet<FollowTarget[]>("/community/follows")
export const follow = ({ type, id }: FollowTarget) => apiSend(`/community/follows/${type}/${id}`, "PUT", {})
export const unfollow = ({ type, id }: FollowTarget) => apiSend(`/community/follows/${type}/${id}`, "DELETE")
