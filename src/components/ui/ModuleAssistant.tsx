import { useEffect, useMemo, useRef, useState } from 'react'
import { Bot, Mic, MicOff, Send, Sparkles, Trash2, X } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { api } from '../../api/client'
import { useAuth } from '../../auth/AuthGate'
import { canAccessRoute } from '../../auth/roles'

type ModuleKey = 'dashboard' | 'inventory' | 'purchasing' | 'users' | 'invoices' | 'payables' | 'customers' | 'leads' | 'field-services' | 'service-requests' | 'assets' | 'contracts'
type Row = Record<string, unknown>

interface SpeechResult { isFinal: boolean; 0: { transcript: string } }
interface SpeechEvent extends Event { results: ArrayLike<SpeechResult> }
interface SpeechErrorEvent extends Event { error: string }
interface BrowserRecognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechEvent) => void) | null
  onerror: ((event: SpeechErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionConstructor = new () => BrowserRecognition
interface VoiceWindow extends Window {
  SpeechRecognition?: RecognitionConstructor
  webkitSpeechRecognition?: RecognitionConstructor
}

const modules: Record<ModuleKey, { title: string; read: () => Promise<unknown>; examples: string[]; createRoles: string[] }> = {
  dashboard: { title: 'Dashboard', read: () => api.dashboard(), examples: ['summarize operations', 'show key metrics'], createRoles: [] },
  inventory: { title: 'Inventory', read: () => api.getProducts(), examples: ['summarize stock', 'show low stock', 'prepare a new product'], createRoles: ['admin', 'inventory'] },
  purchasing: { title: 'Purchasing', read: () => api.getPurchaseOrders(), examples: ['summarize purchase orders', 'show orders awaiting approval', 'prepare a purchase order'], createRoles: ['admin', 'inventory'] },
  users: { title: 'Users & access', read: () => api.getUsers(), examples: ['summarize users by role', 'prepare a new user'], createRoles: ['admin'] },
  invoices: { title: 'Invoices', read: () => api.getInvoices(), examples: ['summarize invoices', 'show overdue invoices', 'prepare an invoice'], createRoles: ['admin', 'finance'] },
  payables: { title: 'Accounts Payable', read: () => api.getVendorInvoices(), examples: ['summarize supplier invoices', 'show unpaid invoices', 'prepare a supplier invoice'], createRoles: ['admin', 'finance'] },
  customers: { title: 'Customers', read: () => api.getCustomers(), examples: ['summarize customers', 'show inactive customers', 'prepare a customer'], createRoles: ['admin', 'sales'] },
  leads: { title: 'Leads', read: () => api.getLeads(), examples: ['summarize leads', 'show open leads', 'prepare a lead'], createRoles: ['admin', 'sales'] },
  'field-services': { title: 'Field Services', read: () => api.getWorkOrders(), examples: ['summarize work orders', 'show open work orders', 'prepare a work order'], createRoles: ['admin', 'service_manager'] },
  'service-requests': { title: 'Service Requests', read: () => api.getServiceRequests(), examples: ['summarize service requests', 'show open requests', 'prepare a service request'], createRoles: ['admin', 'service_manager'] },
  assets: { title: 'Assets', read: () => api.getAssets(), examples: ['summarize assets', 'show active assets', 'prepare an asset'], createRoles: ['admin', 'service_manager'] },
  contracts: { title: 'Contracts', read: () => api.getContracts(), examples: ['summarize contracts', 'show active contracts', 'prepare a contract'], createRoles: ['admin', 'sales', 'service_manager'] },
}

function rowsOf(value: unknown): Row[] {
  if (Array.isArray(value)) return value.filter((row): row is Row => Boolean(row) && typeof row === 'object')
  return value && typeof value === 'object' ? [value as Row] : []
}

export function ModuleAssistant() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const moduleKey = (pathname.replace(/^\//, '').split('/')[0] || 'dashboard') as ModuleKey
  const config = modules[moduleKey]
  const [records, setRecords] = useState<Row[]>([])
  const [contextReady, setContextReady] = useState(false)
  const [input, setInput] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  const [reply, setReply] = useState('Ask about this module or request a draft action. I will show a review step before opening its form.')
  const [proposal, setProposal] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [voiceListening, setVoiceListening] = useState(false)
  const [voiceSupported, setVoiceSupported] = useState(false)
  const recognitionRef = useRef<BrowserRecognition | null>(null)
  const canCreate = Boolean(config && config.createRoles.includes(user.role))

  useEffect(() => {
    const voiceWindow = window as VoiceWindow
    setVoiceSupported(Boolean(voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition))
    return () => recognitionRef.current?.abort()
  }, [])

  useEffect(() => {
    let active = true
    setRecords([])
    setContextReady(false)
    const route = moduleKey === 'dashboard' ? '/' : `/${moduleKey}`
    if (config && canAccessRoute(user.role, route)) void config.read().then((result) => { if (active) { setRecords(rowsOf(result)); setContextReady(true) } }).catch(() => { if (active) { setReply('I could not load this module data. Check your access and try again.'); setContextReady(true) } })
    return () => { active = false }
  }, [config, moduleKey, user.role])

  const statusCounts = useMemo(() => records.reduce<Record<string, number>>((counts, row) => {
    const status = String(row.status ?? 'unspecified').replaceAll('_', ' ')
    counts[status] = (counts[status] ?? 0) + 1
    return counts
  }, {}), [records])
  if (!config || moduleKey === 'orders') return null
  const starterPrompts = config.examples.filter((example) => canCreate || !/\b(prepare|new|add|create)\b/i.test(example)).slice(0, 3)

  function ask(message: string) {
    const text = message.trim().toLowerCase()
    if (!text || busy) return
    setLastQuestion(message.trim())
    setInput('')
    setProposal(false)
    setLoading(true)
    const summary = Object.entries(statusCounts).map(([status, count]) => `${count} ${status}`).join(', ') || 'no records'
    if (/\b(help|what can|commands)\b/.test(text)) setReply(`I can summarize ${config.title} records, filter by status, and prepare a new record for review. Try: ${config.examples.join('; ')}.`)
    else if (/\b(create|add|new|prepare|draft|make)\b/.test(text) && canCreate) {
      setReply(`I can prepare a new ${config.title.toLowerCase()} record. Review the request, then open the existing form to complete and save it.`)
      setProposal(true)
    } else if (/\b(low|out of stock)\b/.test(text) && moduleKey === 'inventory') {
      const matches = records.filter((row) => ['low_stock', 'out_of_stock'].includes(String(row.status)))
      setReply(matches.length ? `${matches.length} products need stock attention: ${matches.slice(0, 6).map((row) => `${String(row.sku ?? row.name ?? 'Product')} (${String(row.status).replaceAll('_', ' ')})`).join(', ')}.` : 'No low or out of stock products were found.')
    } else {
      const statusMatch = text.match(/\b(open|active|overdue|draft|pending|inactive|paid|closed|completed|cancelled|approved|unpaid|awaiting approval)\b/)
      if (statusMatch) {
        const matches = records.filter((row) => String(row.status ?? '').replaceAll('_', ' ').toLowerCase().includes(statusMatch[1]))
        setReply(matches.length ? `${matches.length} ${statusMatch[1]} ${config.title.toLowerCase()}: ${matches.slice(0, 6).map((row) => String(row.orderNo ?? row.invoiceNo ?? row.poNo ?? row.name ?? row.id ?? 'Record')).join(', ')}.` : `I found no ${statusMatch[1]} ${config.title.toLowerCase()}.`)
      } else if (moduleKey === 'dashboard' && records[0]) {
        const metrics = Object.entries(records[0]).filter(([, value]) => typeof value === 'number').map(([key, value]) => `${key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}: ${value}`).join(', ')
        setReply(`Current operations metrics — ${metrics || 'No metrics are available'}.`)
      } else setReply(`${config.title} has ${records.length} records${Object.keys(statusCounts).length ? ` (${summary})` : ''}. Try asking for a summary or a status, or ask me to prepare a new record.`)
    }
    setLoading(false)
  }

  function toggleVoice() {
    if (voiceListening) {
      recognitionRef.current?.stop()
      return
    }
    const voiceWindow = window as VoiceWindow
    const Recognition = voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition
    if (!Recognition) {
      setReply('Voice input is not supported by this browser. Type your request instead.')
      return
    }
    const recognition = new Recognition()
    recognition.continuous = false
    recognition.interimResults = true
    recognition.lang = 'en-US'
    recognition.onresult = (event) => {
      let finalTranscript = ''
      let interimTranscript = ''
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index]
        if (result.isFinal) finalTranscript += result[0].transcript
        else interimTranscript += result[0].transcript
      }
      const transcript = (finalTranscript || interimTranscript).trim()
      if (transcript) setInput(transcript)
      if (finalTranscript.trim()) {
        recognition.stop()
        ask(finalTranscript.trim())
      }
    }
    recognition.onerror = (event) => {
      setReply(event.error === 'not-allowed'
        ? 'Microphone access was denied. Allow microphone permission or type your request.'
        : event.error === 'no-speech'
          ? 'No voice was detected. Try again or type the request.'
          : 'Voice recognition was unavailable. Type the request instead.')
    }
    recognition.onend = () => setVoiceListening(false)
    recognitionRef.current = recognition
    setVoiceListening(true)
    try {
      recognition.start()
    } catch {
      setVoiceListening(false)
      setReply('Voice recognition could not start. Try again or type your request.')
    }
  }

  return <div className="module-agent-dock">
    <button className="module-agent-launcher" type="button" aria-expanded={assistantOpen} aria-controls="module-agent-panel" onClick={() => setAssistantOpen((open) => !open)}>
      <Sparkles size={18} /><span>AI assistant</span>
    </button>
    {assistantOpen && <section id="module-agent-panel" className="panel module-agent" aria-label={`${config.title} assistant`}>
      <div className="module-agent-title"><div className="order-agent-heading"><span className="order-agent-icon"><Sparkles size={17} /></span><div><strong>ERP Copilot</strong><small>{config.title} workspace</small></div></div><div className="module-agent-title-actions"><button className="module-agent-close" type="button" aria-label="Clear conversation" title="Clear conversation" onClick={() => { setLastQuestion(''); setProposal(false); setReply('Hi! I can help you understand this module and prepare a new record for review.') }}><Trash2 size={16} /></button><button className="module-agent-close" type="button" aria-label="Close assistant" onClick={() => setAssistantOpen(false)}><X size={18} /></button></div></div>
      <div className="module-agent-context"><span className={`module-agent-online-dot${contextReady ? '' : ' is-loading'}`} />{contextReady ? `Connected to ${records.length} ${records.length === 1 ? 'record' : 'records'} in ${config.title}` : `Loading ${config.title.toLowerCase()} context...`}</div>
      <div className="module-agent-chat" aria-live="polite">
        {!lastQuestion && <div className="module-agent-greeting"><span className="module-agent-bot"><Bot size={16} /></span><p>Hi {user.name.split(' ')[0]}, what would you like to do in {config.title}?</p></div>}
        {lastQuestion && <><div className="module-agent-user-message">{lastQuestion}</div><div className="module-agent-reply"><span className="module-agent-bot"><Bot size={16} /></span><p>{reply}</p></div></>}
        {loading && <div className="module-agent-reply"><span className="module-agent-bot"><Bot size={16} /></span><p className="module-agent-thinking">Thinking<span>...</span></p></div>}
      </div>
      {proposal && canCreate && <div className="order-agent-proposal"><span>Prepared action: <strong>Create a {config.title.toLowerCase()} record</strong>. The module form will open for review and completion.</span><button type="button" className="btn btn-primary" disabled={busy} onClick={() => { setBusy(true); window.dispatchEvent(new CustomEvent('erp-agent-open-create', { detail: moduleKey })); setReply('The module form is open. Review its fields and save when ready.'); setProposal(false); setBusy(false) }}>Open form</button></div>}
      {!lastQuestion && <div className="module-agent-prompts">{starterPrompts.map((prompt) => <button key={prompt} type="button" className="module-agent-prompt" onClick={() => ask(prompt)}>{prompt}</button>)}</div>}
      <form className="order-agent-form" onSubmit={(event) => { event.preventDefault(); ask(input) }}><input aria-label={`Ask ${config.title} assistant`} value={input} onChange={(event) => setInput(event.target.value)} placeholder={`Ask about ${config.title.toLowerCase()}...`} /><button className="btn btn-secondary order-agent-mic" type="button" disabled={loading} onClick={toggleVoice} aria-label={voiceListening ? 'Stop voice input' : 'Start voice input'} title={voiceSupported ? 'Voice input' : 'Voice input is not supported by this browser'}>{voiceListening ? <MicOff size={16} /> : <Mic size={16} />}{voiceListening ? 'Stop' : 'Voice'}</button><button className="btn btn-primary" type="submit" disabled={loading || !input.trim()}><Send size={15} />{loading ? 'Thinking...' : 'Ask'}</button></form>
      <div className="order-agent-prompt-help"><small>Try: {config.examples.slice(0, 2).join(' · ')}</small></div>
    </section>}
  </div>
}
