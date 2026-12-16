import { useEffect, useState, type ReactNode } from 'react'
import {
  Check,
  CircleAlert,
  Clock3,
  Leaf,
  LoaderCircle,
  LockKeyhole,
  QrCode,
  Smartphone,
} from 'lucide-react'
import {
  consumeSetupToken,
  type SetupResult,
} from './setup-api'

const setupUrl = new URL(window.location.href)
const initialSetupToken = setupUrl.searchParams.get('token') || setupUrl.searchParams.get('k')

if (setupUrl.searchParams.has('token') || setupUrl.searchParams.has('k')) {
  setupUrl.searchParams.delete('token')
  setupUrl.searchParams.delete('k')
  window.history.replaceState(null, '', `${setupUrl.pathname}${setupUrl.search}${setupUrl.hash}`)
}

type PageState =
  | { kind: 'loading' }
  | { kind: 'setup'; setup: Extract<SetupResult, { state: 'pending' }> }
  | { kind: 'configured'; email?: string }
  | { kind: 'expired'; message: string }
  | { kind: 'error'; message: string }

function App() {
  const [page, setPage] = useState<PageState>(() => initialSetupToken
    ? { kind: 'loading' }
    : {
        kind: 'expired',
        message: 'This page needs the private setup link from your Frappe email.',
      })
  const [companyName, setCompanyName] = useState('')

  useEffect(() => {
    let active = true
    const token = initialSetupToken

    if (!token) {
      return () => {
        active = false
      }
    }

    consumeSetupToken(token)
      .then((result) => {
        if (!active) return
        setCompanyName(result.company_name?.trim() || '')
        if (result.state === 'configured') {
          setPage({ kind: 'configured', email: result.email })
          return
        }
        setPage({ kind: 'setup', setup: result })
      })
      .catch((error: Error) => {
        if (!active) return
        const message = error.message || 'The setup link could not be validated.'
        if (message.toLowerCase().includes('expired') || message.toLowerCase().includes('invalid')) {
          setPage({ kind: 'expired', message })
        } else {
          setPage({ kind: 'error', message })
        }
      })

    return () => {
      active = false
    }
  }, [])

  return (
    <main className="min-h-screen bg-[#f3f7f5] px-4 py-8 text-slate-900 sm:px-6 sm:py-12">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-[42rem] flex-col items-center justify-center">
        <header className="mb-7 flex items-center gap-3 sm:mb-9">
          <div className="brand-icon"><Leaf size={22} strokeWidth={2.2} /></div>
          <span className="text-lg font-semibold tracking-tight text-slate-900">
            {companyName || 'Authenticator Setup'}
          </span>
        </header>

        <section className="w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_16px_48px_rgba(15,23,42,0.07)]">
          <div className="h-1 w-full bg-gradient-to-r from-emerald-700 via-emerald-500 to-teal-300" />
          <div className="px-5 py-7 sm:px-10 sm:py-10">
            {page.kind === 'loading' && <LoadingPanel />}
            {page.kind === 'setup' && <SetupPanel setup={page.setup} />}
            {page.kind === 'configured' && <ConfiguredPanel email={page.email} />}
            {page.kind === 'expired' && <MessagePanel kind="expired" message={page.message} />}
            {page.kind === 'error' && <MessagePanel kind="error" message={page.message} />}
          </div>
        </section>

        <footer className="mt-6 flex items-center gap-2 text-center text-xs text-slate-500">
          <LockKeyhole size={13} />
          <span>Secure authenticator setup managed by Frappe</span>
        </footer>
      </div>
    </main>
  )
}

function LoadingPanel() {
  return (
    <div className="flex min-h-[24rem] flex-col items-center justify-center text-center" role="status">
      <div className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
        <LoaderCircle className="animate-spin" size={27} />
      </div>
      <p className="text-lg font-semibold text-slate-900">Validating your setup link</p>
      <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
        Frappe is securely checking this one-time link and preparing your authenticator QR code.
      </p>
    </div>
  )
}

function SetupPanel({ setup }: { setup: Extract<SetupResult, { state: 'pending' }> }) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
        <QrCode size={23} />
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Account security</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-slate-900 sm:text-[1.8rem]">
        Set Up Two-Factor Authentication
      </h1>
      <p className="mt-3 max-w-lg text-sm leading-6 text-slate-600">
        Scan this Frappe-generated QR code using Google Authenticator. Your authenticator will then
        generate the verification code needed to finish setup.
      </p>

      <div className="mt-6 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left sm:max-w-md">
        <p className="text-[0.68rem] font-semibold uppercase tracking-wider text-slate-500">Frappe account</p>
        <p className="mt-1 break-all text-sm font-medium text-slate-800">{setup.email}</p>
      </div>

      <div className="qr-frame mt-6">
        <img
          alt="Authenticator QR code generated by Frappe"
          className="h-full w-full object-contain"
          draggable="false"
          referrerPolicy="no-referrer"
          src={setup.qr_data_uri}
        />
      </div>

      <div className="mt-6 grid w-full gap-3 text-left sm:max-w-md">
        <Instruction number="1" icon={<Smartphone size={17} />}>
          Open Google Authenticator and choose <strong>Add a code</strong>.
        </Instruction>
        <Instruction number="2" icon={<QrCode size={17} />}>
          Scan the QR code above. Keep this page private while it is displayed.
        </Instruction>
        <Instruction number="3" icon={<Check size={17} />}>
          Return to the Frappe login tab and enter the current six-digit code to confirm setup.
        </Instruction>
      </div>

      <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-left text-xs leading-5 text-amber-950">
        <Clock3 className="mt-0.5 shrink-0 text-amber-700" size={15} />
        <p>
          Scanning registers Frappe's authenticator secret. Finish setup by entering the current
          six-digit code on the original Frappe verification page.
        </p>
      </div>
    </div>
  )
}

function Instruction({ number, icon, children }: { number: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
        {icon}
      </span>
      <p className="pt-1 text-sm leading-5 text-slate-600">
        <span className="mr-1.5 font-semibold text-slate-800">{number}.</span>
        {children}
      </p>
    </div>
  )
}

function ConfiguredPanel({ email }: { email?: string }) {
  return (
    <div className="flex min-h-[24rem] flex-col items-center justify-center text-center">
      <div className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-700">
        <Check size={27} strokeWidth={2.5} />
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Setup complete</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-slate-900">
        Two-factor authentication is ready
      </h1>
      {email && <p className="mt-3 break-all text-sm font-medium text-slate-600">{email}</p>}
      <p className="mt-3 max-w-md text-sm leading-6 text-slate-500">
        Frappe confirmed the authenticator code and completed enrollment. You can close this page.
      </p>
    </div>
  )
}

function MessagePanel({ kind, message }: { kind: 'expired' | 'error'; message: string }) {
  const expired = kind === 'expired'
  return (
    <div className="flex min-h-[22rem] flex-col items-center justify-center text-center">
      <div className={`mb-5 grid h-14 w-14 place-items-center rounded-2xl ${expired ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
        {expired ? <Clock3 size={26} /> : <CircleAlert size={26} />}
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
        {expired ? 'Link unavailable' : 'Unable to continue'}
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-slate-900">
        {expired ? 'This setup link is invalid or expired' : 'We could not load your setup'}
      </h1>
      <p className="mt-3 max-w-md text-sm leading-6 text-slate-600">{message}</p>
      <p className="mt-5 max-w-md text-xs leading-5 text-slate-500">
        For a new secure link, return to the Frappe sign-in process or contact your system administrator.
      </p>
    </div>
  )
}

export default App
