import { useEffect, useState } from 'react'
import { Copy, ExternalLink, QrCode } from 'lucide-react'
import QRCode from 'qrcode'
import { formatCurrency } from '../lib/membership'
import { buildUpiPaymentUri } from '../lib/upi'
import './UpiQrCard.css'

export default function UpiQrCard({
  upiId,
  payeeName,
  amount,
  note = 'Gym Membership',
  heading,
  subtitle = 'Scan with GPay, PhonePe, Paytm, or any UPI app.',
  compact = false,
}) {
  const [qrState, setQrState] = useState({ uri: '', dataUrl: '', error: '' })
  const [copyMessage, setCopyMessage] = useState('')

  let upiUri = ''
  let uriError = ''
  if (upiId && payeeName && Number(amount) > 0) {
    try {
      upiUri = buildUpiPaymentUri(upiId, payeeName, amount, note)
    } catch (error) {
      uriError = error instanceof Error ? error.message : 'UPI payment details are invalid.'
    }
  }

  useEffect(() => {
    if (!upiUri) {
      return undefined
    }
    let cancelled = false
    QRCode.toDataURL(upiUri, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#121214', light: '#F1F5F9' },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setQrState({ uri: upiUri, dataUrl, error: '' })
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setQrState({
            uri: upiUri,
            dataUrl: '',
            error: error instanceof Error ? error.message : 'Could not generate UPI QR.',
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [upiUri])

  async function copyUpiId() {
    if (!upiId) {
      return
    }
    setCopyMessage('')
    try {
      await navigator.clipboard.writeText(upiId)
      setCopyMessage('UPI ID copied.')
    } catch {
      setCopyMessage('Copy manually from the box above.')
    }
  }

  if (!upiId || !payeeName) {
    return (
      <div className="upi-qr-card upi-qr-card-empty">
        <QrCode size={18} aria-hidden="true" />
        <p>Configure your real UPI ID and custom payee name in <strong>Settings</strong> to show the scanner.</p>
      </div>
    )
  }

  if (uriError) {
    return (
      <div className="upi-qr-card upi-qr-card-empty" role="alert">
        <p>{uriError}</p>
      </div>
    )
  }

  const qrUrl = qrState.uri === upiUri ? qrState.dataUrl : ''
  const qrError = qrState.uri === upiUri ? qrState.error : ''

  return (
    <div className={`upi-qr-card${compact ? ' is-compact' : ''}`}>
      {heading && (
        <div className="upi-qr-card-head">
          <QrCode size={16} aria-hidden="true" />
          <div>
            <strong>{heading}</strong>
            <small>{subtitle}</small>
          </div>
        </div>
      )}
      <div className="upi-qr-card-body">
        {qrUrl ? (
          <img
            className="upi-qr-card-image"
            src={qrUrl}
            alt={`UPI QR code for ${payeeName} - ${formatCurrency(amount)}`}
          />
        ) : (
          <div className="upi-qr-card-placeholder" role="status">
            {qrError || 'Generating QR…'}
          </div>
        )}
        <div className="upi-qr-card-meta">
          <span className="upi-qr-card-payee">{payeeName}</span>
          <strong className="upi-qr-card-amount">{formatCurrency(amount)}</strong>
          <button
            className="upi-qr-card-copy"
            onClick={copyUpiId}
            type="button"
            aria-label={`Copy UPI ID ${upiId}`}
          >
            <span>{upiId}</span>
            <Copy size={13} aria-hidden="true" />
          </button>
          {copyMessage && <small className="upi-qr-card-copy-note" role="status">{copyMessage}</small>}
          <a className="upi-qr-card-app-link" href={upiUri}>
            <ExternalLink size={13} aria-hidden="true" />
            Open GPay / UPI App
          </a>
        </div>
      </div>
    </div>
  )
}
