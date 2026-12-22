import { useEffect } from 'react'

export function useAgentCreateRequest(module: string, openCreate: () => void) {
  useEffect(() => {
    const handle = (event: Event) => {
      if (event instanceof CustomEvent && event.detail === module) openCreate()
    }
    window.addEventListener('erp-agent-open-create', handle)
    return () => window.removeEventListener('erp-agent-open-create', handle)
  }, [module, openCreate])
}
