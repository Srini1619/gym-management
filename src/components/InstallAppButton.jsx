import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'

export default function InstallAppButton({ label = 'Install App' }) {
  const [promptEvent, setPromptEvent] = useState(null)

  useEffect(() => {
    function handleBeforeInstall(event) {
      event.preventDefault()
      setPromptEvent(event)
    }
    function handleInstalled() {
      setPromptEvent(null)
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  if (!promptEvent) {
    return null
  }

  async function install() {
    promptEvent.prompt()
    await promptEvent.userChoice.catch(() => {})
    setPromptEvent(null)
  }

  return (
    <button className="secondary-button" onClick={install} type="button">
      <Download size={14} aria-hidden="true" />
      {label}
    </button>
  )
}
