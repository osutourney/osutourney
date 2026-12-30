"use client"

import { useStaffPage } from "@/features/staff/use-staff-page"
import { StaffView } from "@/features/staff/staff-view"

export default function StaffPage() {
  const model = useStaffPage()

  return <StaffView model={model} />
}
