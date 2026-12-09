import { useEffect, type ReactNode } from 'react'

interface ModalProps {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  error?: string | null
  closeDisabled?: boolean
  className?: string
}

export function Modal({ title, open, onClose, children, footer, error, closeDisabled = false, className = '' }: ModalProps) {
  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !closeDisabled) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [open, onClose, closeDisabled])

  if (!open) return null

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!closeDisabled) onClose()
      }}
      role="presentation"
    >
      <div
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <strong>{title}</strong>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={closeDisabled}>
            Close
          </button>
        </header>
        <div className="body">
          {error ? <p className="modal-error" role="alert">{error}</p> : null}
          {children}
        </div>
        {footer ? <footer>{footer}</footer> : null}
      </div>
    </div>
  )
}
