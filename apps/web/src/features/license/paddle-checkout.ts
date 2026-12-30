const PADDLE_SCRIPT = "https://cdn.paddle.com/paddle/v2/paddle.js"

/** The part of Paddle.js we use: https://developer.paddle.com/paddlejs/overview */
type PaddleJs = {
  Environment: { set: (environment: "sandbox") => void }
  Initialize: (options: { token: string }) => void
  Checkout: {
    open: (options: { transactionId: string; settings: { successUrl: string; locale: string } }) => void
  }
}

export type PaddleCheckout = { clientToken: string; transactionId: string; successUrl: string }

let loading: Promise<PaddleJs> | null = null

function loadPaddle(clientToken: string): Promise<PaddleJs> {
  loading ??= new Promise<PaddleJs>((resolve, reject) => {
    const script = document.createElement("script")
    script.src = PADDLE_SCRIPT
    script.onload = () => {
      const paddle = (window as unknown as { Paddle?: PaddleJs }).Paddle
      if (!paddle) {
        reject(new Error("Paddle.js did not load"))
        return
      }
      if (clientToken.startsWith("test_")) paddle.Environment.set("sandbox")
      paddle.Initialize({ token: clientToken })
      resolve(paddle)
    }
    script.onerror = () => {
      script.remove()
      reject(new Error("Paddle.js did not load"))
    }
    document.head.append(script)
  }).catch((error: unknown) => {
    // The next click tries again.
    loading = null
    throw error
  })
  return loading
}

/** Opens Paddle's payment form over the page; after paying it goes to `successUrl`. */
export async function openPaddleCheckout(checkout: PaddleCheckout, locale: string): Promise<void> {
  const paddle = await loadPaddle(checkout.clientToken)
  paddle.Checkout.open({
    transactionId: checkout.transactionId,
    settings: { successUrl: checkout.successUrl, locale },
  })
}
