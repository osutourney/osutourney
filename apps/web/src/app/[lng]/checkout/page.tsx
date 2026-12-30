import { redirect } from "next/navigation"

/** The page Paddle links a payment to; buying happens on a tournament's license page. */
export default async function CheckoutPage({ params }: { params: Promise<{ lng: string }> }) {
  const { lng } = await params
  redirect(`/${lng}/pricing`)
}
