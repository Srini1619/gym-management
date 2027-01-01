import { useEffect, useState } from 'react'
import { Download, Dumbbell, ExternalLink, Printer, QrCode, ShieldCheck } from 'lucide-react'
import QRCode from 'qrcode'
import { validatePublicBaseUrl } from '../lib/selfRegistration'
import '../Modules.css'
import './RegistrationQr.css'

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

export default function CheckInQrPage({ supabase }) {
  const [baseUrl, setBaseUrl] = useState(window.location.origin)
  const [settingsError, setSettingsError] = useState('')
  const [qr, setQr] = useState({ url: '', dataUrl: '', error: '' })

  useEffect(() => {
    if (!supabase) {
      return undefined
    }
    let cancelled = false
    supabase
      .from('gym_public_settings')
      .select('public_base_url')
      .eq('id', true)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          setSettingsError(error.message)
          return
        }
        if (data?.public_base_url) {
          setBaseUrl(data.public_base_url)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setSettingsError(errorText(error, 'The public URL could not be loaded.'))
        }
      })

    return () => {
      cancelled = true
    }
  }, [supabase])

  const urlError = validatePublicBaseUrl(baseUrl)
  const checkInUrl = urlError ? '' : `${baseUrl.trim().replace(/\/+$/, '')}/check-in`

  useEffect(() => {
    let cancelled = false
    const validationError = validatePublicBaseUrl(baseUrl)
    if (validationError) {
      return undefined
    }

    const target = `${baseUrl.trim().replace(/\/+$/, '')}/check-in`
    QRCode.toDataURL(target, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#17160f', light: '#fffdf5' },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setQr({ url: target, dataUrl, error: '' })
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setQr({ url: target, dataUrl: '', error: errorText(error, 'The QR code could not be generated.') })
        }
      })

    return () => {
      cancelled = true
    }
  }, [baseUrl])

  const qrDataUrl = qr.url === checkInUrl ? qr.dataUrl : ''
  const qrError = urlError || (qr.url === checkInUrl ? qr.error : '')

  return (
    <div className="dashboard-content registration-qr-page">
      <section className="welcome-row registration-qr-welcome" aria-labelledby="checkin-qr-title">
        <div>
          <p className="panel-kicker">Reception tools</p>
          <h1 id="checkin-qr-title">Public check-in kiosk</h1>
          <p className="welcome-subtitle">Open the kiosk on a reception tablet or print its QR poster.</p>
        </div>
        <span className="registration-qr-status">
          <QrCode size={15} aria-hidden="true" />
          Today only
        </span>
      </section>

      {settingsError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Saved public URL could not be loaded.</strong>
          <span>{settingsError}</span>
          <span>Set the public URL under Registration QR. This preview currently uses this browser’s address.</span>
        </div>
      )}

      <div className="registration-qr-layout">
        <section className="panel registration-qr-config">
          <div className="registration-qr-panel-heading">
            <span className="registration-qr-icon"><ShieldCheck size={17} aria-hidden="true" /></span>
            <div>
              <p className="panel-kicker">Attendance access</p>
              <h2>Reception kiosk link</h2>
            </div>
          </div>
          <p className="registration-qr-copy">
            Share this kiosk URL or scan the QR. Visitors can only submit today’s check-in; member records and attendance history are not shown.
          </p>
          {qrError && <p className="registration-qr-error" role="alert">{qrError}</p>}
          {checkInUrl && (
            <>
              <div className="registration-qr-preview">
                {qrDataUrl
                  ? <img src={qrDataUrl} alt={`QR code linking to ${checkInUrl}`} />
                  : <div className="registration-qr-placeholder" aria-label="Generating QR code"><QrCode size={18} aria-hidden="true" /></div>}
                <div>
                  <span>Public check-in address</span>
                  <strong>{checkInUrl}</strong>
                </div>
              </div>
              <div className="registration-qr-actions">
                <a
                  className="secondary-button"
                  href={checkInUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  <ExternalLink size={14} aria-hidden="true" /> Open kiosk
                </a>
                <a
                  className="secondary-button"
                  aria-disabled={!qrDataUrl}
                  download="gym-management-check-in-qr.png"
                  href={qrDataUrl || undefined}
                  onClick={(event) => {
                    if (!qrDataUrl) {
                      event.preventDefault()
                    }
                  }}
                >
                  <Download size={14} aria-hidden="true" /> Download QR (PNG)
                </a>
                <button
                  className="primary-button"
                  disabled={!qrDataUrl}
                  onClick={() => window.print()}
                  type="button"
                >
                  <Printer size={14} aria-hidden="true" /> Print check-in poster
                </button>
              </div>
            </>
          )}
        </section>

        <section className="panel registration-qr-instructions">
          <p className="panel-kicker">Privacy by design</p>
          <h2>One lookup. One check-in.</h2>
          <ul>
            <li>The kiosk verifies a roll number or registered phone through a restricted database function.</li>
            <li>Only active memberships can be marked present, and duplicate check-ins are prevented.</li>
            <li>No member directory, phone number, or attendance history is available on this page.</li>
          </ul>
          <a className="secondary-button" href="/check-in" rel="noreferrer" target="_blank">
            Open public check-in <ExternalLink size={13} aria-hidden="true" />
          </a>
        </section>
      </div>

      <section className="registration-poster checkin-poster" aria-hidden="true">
        <div className="poster-brand"><Dumbbell size={24} aria-hidden="true" /> THE ROYAL FITNESS MANAGER</div>
        <div className="poster-rule" />
        <h1>Scan to check in</h1>
        <p>Enter a roll number such as 100 or your registered phone number.</p>
        {qrDataUrl && <img src={qrDataUrl} alt="" />}
        <strong>{checkInUrl}</strong>
        <span>One check-in per member each day.</span>
      </section>
    </div>
  )
}
