import { useEffect, useState } from 'react'
import { Download, Dumbbell, ExternalLink, Printer, QrCode, RefreshCw, Save } from 'lucide-react'
import QRCode from 'qrcode'
import { validatePublicBaseUrl } from '../lib/selfRegistration'
import '../Modules.css'
import './RegistrationQr.css'

function getError(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

export default function RegistrationQrPage({ supabase, userId }) {
  const [publicBaseUrl, setPublicBaseUrl] = useState(window.location.origin)
  const [loadState, setLoadState] = useState(supabase ? 'loading' : 'unconfigured')
  const [saveState, setSaveState] = useState('idle')
  const [savedUrl, setSavedUrl] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [generatedQr, setGeneratedQr] = useState({ url: '', dataUrl: '', error: '' })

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
      .then(({ data, error: loadError }) => {
        if (cancelled) {
          return
        }
        if (loadError) {
          setError(loadError.message)
          setLoadState('error')
          return
        }
        const configuredUrl = data?.public_base_url || window.location.origin
        setPublicBaseUrl(configuredUrl)
        setSavedUrl(data?.public_base_url || '')
        setLoadState('ready')
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(getError(loadError, 'The public website URL could not be loaded.'))
          setLoadState('error')
        }
      })

    return () => {
      cancelled = true
    }
  }, [supabase])

  useEffect(() => {
    let cancelled = false
    const validationError = validatePublicBaseUrl(publicBaseUrl)
    if (validationError) {
      return undefined
    }

    const joinUrl = `${publicBaseUrl.trim().replace(/\/+$/, '')}/join`
    QRCode.toDataURL(joinUrl, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#17160f', light: '#fffdf5' },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setGeneratedQr({ url: joinUrl, dataUrl, error: '' })
        }
      })
      .catch((qrGenerationError) => {
        if (!cancelled) {
          setGeneratedQr({
            url: joinUrl,
            dataUrl: '',
            error: getError(qrGenerationError, 'The QR code could not be generated.'),
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [publicBaseUrl])

  const urlValidationError = validatePublicBaseUrl(publicBaseUrl)
  const joinUrl = urlValidationError
    ? ''
    : `${publicBaseUrl.trim().replace(/\/+$/, '')}/join`
  const qrDataUrl = generatedQr.url === joinUrl ? generatedQr.dataUrl : ''
  const qrError = urlValidationError ||
    (generatedQr.url === joinUrl ? generatedQr.error : '')

  async function saveUrl(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    const validationError = validatePublicBaseUrl(publicBaseUrl)
    if (validationError) {
      setError(validationError)
      return
    }
    if (!supabase) {
      setError('Connect Supabase before saving the production URL.')
      return
    }

    setSaveState('saving')
    try {
      const nextUrl = publicBaseUrl.trim().replace(/\/+$/, '')
      const { error: saveError } = await supabase
        .from('gym_public_settings')
        .upsert({
          id: true,
          public_base_url: nextUrl,
          updated_by: userId,
        }, { onConflict: 'id' })
      if (saveError) {
        throw new Error(saveError.message)
      }
      setPublicBaseUrl(nextUrl)
      setSavedUrl(nextUrl)
      setMessage('Public registration URL saved.')
    } catch (saveError) {
      setError(getError(saveError, 'The public registration URL could not be saved.'))
    } finally {
      setSaveState('idle')
    }
  }

  return (
    <div className="dashboard-content registration-qr-page">
      <section className="welcome-row registration-qr-welcome" aria-labelledby="registration-qr-title">
        <div>
          <p className="panel-kicker">Reception tools</p>
          <h1 id="registration-qr-title">Registration QR</h1>
          <p className="welcome-subtitle">
            Print a scan-to-join poster for the gym floor or reception desk.
          </p>
        </div>
        <span className="registration-qr-status">
          <QrCode size={15} aria-hidden="true" />
          Points to /join
        </span>
      </section>

      {loadState === 'error' && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Registration QR settings could not be loaded.</strong>
          <span>{error}</span>
          <span>Apply the QR self-registration migration, then refresh this page.</span>
        </div>
      )}
      {loadState === 'unconfigured' && (
        <div className="data-notice" role="status">
          <strong>Connect Supabase to save a production URL.</strong>
          <span>A QR preview can still use this browser’s current address.</span>
        </div>
      )}
      {error && loadState !== 'error' && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>The registration URL was not saved.</strong><span>{error}</span>
        </div>
      )}
      {message && <div className="data-notice" role="status"><strong>{message}</strong></div>}

      <div className="registration-qr-layout">
        <section className="panel registration-qr-config">
          <div className="registration-qr-panel-heading">
            <span className="registration-qr-icon"><ExternalLink size={17} aria-hidden="true" /></span>
            <div>
              <p className="panel-kicker">Destination</p>
              <h2>Public website URL</h2>
            </div>
          </div>
          <p className="registration-qr-copy">
            Use the deployed HTTPS domain so guests can open the form on their phones. The QR always adds <code>/join</code>.
          </p>
          <form className="registration-qr-url-form" onSubmit={saveUrl}>
            <label className="form-field">
              <span>Website origin</span>
              <input
                autoComplete="url"
                onChange={(event) => {
                  setPublicBaseUrl(event.target.value)
                  setError('')
                  setMessage('')
                }}
                placeholder="https://gym.example.com"
                spellCheck={false}
                type="url"
                value={publicBaseUrl}
              />
            </label>
            <small className="registration-qr-hint">
              {savedUrl
                ? `Saved destination: ${savedUrl}/join`
                : 'Not saved yet. The preview uses the current browser address until you save a URL.'}
            </small>
            <button
              className="primary-button"
              disabled={!supabase || saveState === 'saving' || loadState === 'loading'}
              type="submit"
            >
              <Save size={14} aria-hidden="true" />
              {saveState === 'saving' ? 'Saving URL…' : 'Save public URL'}
            </button>
          </form>

          {qrError && <p className="registration-qr-error" role="alert">{qrError}</p>}
          {joinUrl && (
            <div className="registration-qr-preview">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={`QR code linking to ${joinUrl}`} />
              ) : (
                <div className="registration-qr-placeholder" aria-label="Generating QR code">
                  <RefreshCw size={18} aria-hidden="true" />
                </div>
              )}
              <div>
                <span>Scan destination</span>
                <strong>{joinUrl}</strong>
              </div>
            </div>
          )}
          <div className="registration-qr-actions">
            <a
              className="secondary-button"
              aria-disabled={!qrDataUrl}
              download="gym-management-registration-qr.png"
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
              <Printer size={14} aria-hidden="true" /> Print QR poster
            </button>
          </div>
        </section>

        <section className="panel registration-qr-instructions">
          <p className="panel-kicker">Before printing</p>
          <h2>Make the scan work on every phone.</h2>
          <ul>
            <li>Save your deployed HTTPS address before printing production posters.</li>
            <li>Test the QR on a phone using mobile data, not only gym Wi-Fi.</li>
            <li>Keep the printed code flat, clear, and large enough to scan from reception.</li>
          </ul>
          <div className="registration-qr-target">
            <span>QR destination</span>
            <strong>{joinUrl || 'Enter a valid website URL'}</strong>
          </div>
        </section>
      </div>

      <section className="registration-poster" aria-hidden="true">
        <div className="poster-brand"><Dumbbell size={24} aria-hidden="true" /> THE ROYAL FITNESS MANAGER</div>
        <div className="poster-rule" />
        <h1>Scan to join</h1>
        <p>Start your membership request with us.</p>
        {qrDataUrl && <img src={qrDataUrl} alt="" />}
        <strong>{joinUrl}</strong>
        <span>Membership requests are reviewed by our team.</span>
      </section>
    </div>
  )
}
