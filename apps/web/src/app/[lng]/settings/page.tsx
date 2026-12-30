"use client"

import "@osutourney/i18n/dashboard"
import "./settings.css"
import { useAccountSettingsPage } from "@/features/settings/use-account-settings-page"
import { AccountSettingsView } from "@/features/settings/account-settings-view"

export default function SettingsPage() {
  const model = useAccountSettingsPage()

  return <AccountSettingsView model={model} />
}
