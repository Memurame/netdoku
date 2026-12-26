import { useEffect, useState } from 'react'

/** Theme: 'system' | 'light' | 'dark'. «system» regelt das CSS über prefers-color-scheme. */
export function useTheme() {
  const [mode, setMode] = useState(() => localStorage.getItem('theme') || 'system')
  useEffect(() => {
    localStorage.setItem('theme', mode)
    if (mode === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', mode)
  }, [mode])
  return { mode, setMode }
}
