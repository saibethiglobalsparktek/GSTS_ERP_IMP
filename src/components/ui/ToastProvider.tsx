import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'

export type ToastKind = 'success' | 'error' | 'warning' | 'info'

type Toast = {
  id: number
  message: string
  kind: ToastKind
}

type ToastNotifier = (message: string, kind?: ToastKind) => void

const ToastContext = createContext<ToastNotifier | null>(null)

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: TriangleAlert,
  info: Info,
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef(new Map<number, number>())
  const nextId = useRef(0)

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id)
    if (timer !== undefined) window.clearTimeout(timer)
    timers.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const notify = useCallback<ToastNotifier>((message, kind = 'info') => {
    const text = message.trim()
    if (!text) return

    const id = ++nextId.current
    setToasts((current) => [...current, { id, message: text, kind }])
    timers.current.set(id, window.setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 5000))
  }, [dismiss])

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer))
    timers.current.clear()
  }, [])

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toast-viewport" aria-live="off">
        {toasts.map((toast) => {
          const Icon = icons[toast.kind]
          return (
            <div
              className={`app-toast app-toast--${toast.kind}`}
              key={toast.id}
              role={toast.kind === 'error' ? 'alert' : 'status'}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{toast.message}</span>
              <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToastMessage(kind: ToastKind = 'error') {
  const notify = useContext(ToastContext)
  if (!notify) throw new Error('useToastMessage must be used inside ToastProvider')

  return useCallback((message: string | null | undefined) => {
    if (message) notify(message, kind)
  }, [kind, notify])
}
