type ApiEnvelope = {
  message?: unknown
  exc?: unknown
  _server_messages?: unknown
}

export type SetupResult =
  | { state: 'pending'; email: string; company_name?: string | null; qr_data_uri: string }
  | { state: 'configured'; email?: string; company_name?: string | null }

type SetupTokenValidation = {
  valid?: unknown
  setup_completed?: unknown
}

type SetupQrResponse = {
  qr_svg?: unknown
  user?: unknown
  setup_completed?: unknown
}

const apiBase = (import.meta.env.VITE_FRAPPE_API_BASE_URL ?? '').replace(/\/+$/, '')
const setupTokenRequests = new Map<string, Promise<SetupResult>>()

function messageFrom(payload: ApiEnvelope, status: number): string {
  if (typeof payload._server_messages === 'string') {
    try {
      const entries: unknown = JSON.parse(payload._server_messages)
      if (Array.isArray(entries)) {
        const messages = entries.flatMap((entry) => {
          if (typeof entry !== 'string') return []
          try {
            const parsed: unknown = JSON.parse(entry)
            if (parsed && typeof parsed === 'object' && 'message' in parsed) {
              const value = (parsed as { message?: unknown }).message
              return typeof value === 'string' ? [value] : []
            }
          } catch {
            return [entry]
          }
          return []
        })
        if (messages.length) return plainText(messages.join(' '))
      }
    } catch {
      return plainText(payload._server_messages)
    }
  }

  if (typeof payload.message === 'string') return plainText(payload.message)
  return `Frappe could not process this setup request (HTTP ${status}).`
}

function plainText(value: string): string {
  return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

async function post<T extends ApiEnvelope>(method: string, values: Record<string, string>): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${apiBase}/api/method/${method}`, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(values),
      referrerPolicy: 'no-referrer',
    })
  } catch {
    throw new Error('Unable to reach Frappe. Check your connection and try again.')
  }

  let payload: T
  try {
    payload = (await response.json()) as T
  } catch {
    throw new Error(`Frappe returned an unreadable response (HTTP ${response.status}).`)
  }

  if (!response.ok || payload.exc) {
    throw new Error(messageFrom(payload, response.status))
  }
  return payload
}

function methodMessage<T>(envelope: ApiEnvelope): T {
  if (!('message' in envelope)) throw new Error('Frappe returned an incomplete setup response.')
  return envelope.message as T
}

export function consumeSetupToken(token: string): Promise<SetupResult> {
  const pendingRequest = setupTokenRequests.get(token)
  if (pendingRequest) return pendingRequest

  const request = (async (): Promise<SetupResult> => {
    const validationEnvelope = await post<ApiEnvelope>(
      'frappe_2fa_frontend.frappe_2fa_frontend.api.validate_setup_token',
      { key: token },
    )
    const validation = methodMessage<SetupTokenValidation>(validationEnvelope)
    if (validation.valid !== true || typeof validation.setup_completed !== 'boolean') {
      throw new Error('Frappe returned an invalid setup-token response.')
    }
    if (validation.setup_completed) return { state: 'configured' }

    const qrEnvelope = await post<ApiEnvelope>(
      'frappe_2fa_frontend.frappe_2fa_frontend.api.get_setup_qr',
      { key: token },
    )
    const qr = methodMessage<SetupQrResponse>(qrEnvelope)
    if (qr.setup_completed === true) return { state: 'configured' }
    if (
      qr.setup_completed !== false
      || typeof qr.user !== 'string'
      || !qr.user
      || typeof qr.qr_svg !== 'string'
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(qr.qr_svg)
    ) {
      throw new Error('Frappe returned an invalid authenticator QR response.')
    }

    return {
      state: 'pending',
      email: qr.user,
      qr_data_uri: `data:image/svg+xml;base64,${qr.qr_svg}`,
    }
  })()

  setupTokenRequests.set(token, request)
  return request
}
