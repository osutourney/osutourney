import type { LicensePackId, TournamentLicenseView } from "@osutourney/contracts/licensing"
import { apiGet, apiSend } from "@/lib/api"
import type { PaddleCheckout } from "./paddle-checkout"

export const licenseQueryKey = (tournamentId: string | number) => ["tournament-license", String(tournamentId)]

export async function getTournamentLicense(tournamentId: string | number) {
  return apiGet<TournamentLicenseView>(`/dashboard/tournaments/${tournamentId}/license`)
}

/** Creates the purchase; the answer opens the payment form (`openPaddleCheckout`). */
export async function buyEditionCredits(
  tournamentId: string | number, body: { pack: LicensePackId; successPath: string },
) {
  return apiSend<{ paddle: PaddleCheckout }>(`/dashboard/tournaments/${tournamentId}/license/checkout`, "POST", body)
}

export async function licenseEdition(editionId: string | number) {
  return apiSend<{ tier: "full" }>(`/dashboard/editions/${editionId}/license`, "POST", {})
}
