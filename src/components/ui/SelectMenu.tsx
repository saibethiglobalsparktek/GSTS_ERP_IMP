import { Check, ChevronDown } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'

export interface SelectMenuOption { value: string; label: string }

interface SelectMenuProps {
  value: string
  options: SelectMenuOption[]
  onChange: (value: string) => void
  label: string
  compact?: boolean
  wide?: boolean
  menuWidth?: number
  searchable?: boolean
}

export function SelectMenu({ value, options, onChange, label, compact = false, wide = false, menuWidth, searchable = false }: SelectMenuProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(Math.max(0, options.findIndex((option) => option.value === value)))
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0, maxHeight: 240 })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const uniqueId = useId().replace(/:/g, '')
  const selected = options.find((option) => option.value === value)
  const filteredOptions = useMemo(() => options.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase())), [options, query])
  const menuId = `select-menu-${uniqueId}`

  function showMenu() {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openAbove = spaceBelow < Math.min(240, options.length * 40) && spaceAbove > spaceBelow
    const maxHeight = Math.max(100, Math.min(searchable ? 340 : 240, openAbove ? spaceAbove : spaceBelow))
    const width = Math.min(window.innerWidth - 16, Math.max(rect.width, menuWidth ?? (wide ? 190 : 0)))
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    setPosition({ left, top: openAbove ? rect.top - maxHeight - 6 : rect.bottom + 6, width, maxHeight })
    setActiveIndex(Math.max(0, options.findIndex((option) => option.value === value)))
    setOpen(true)
    setQuery('')
  }

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false)
    }
    const reposition = () => {
      if (!triggerRef.current) return
      const rect = triggerRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom - 12
      const spaceAbove = rect.top - 12
      const openAbove = spaceBelow < Math.min(240, options.length * 40) && spaceAbove > spaceBelow
      const maxHeight = Math.max(100, Math.min(searchable ? 340 : 240, openAbove ? spaceAbove : spaceBelow))
      const width = Math.min(window.innerWidth - 16, Math.max(rect.width, menuWidth ?? (wide ? 190 : 0)))
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
      setPosition({ left, top: openAbove ? rect.top - maxHeight - 6 : rect.bottom + 6, width, maxHeight })
    }
    document.addEventListener('pointerdown', closeOutside)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    if (searchable) requestAnimationFrame(() => searchRef.current?.focus())
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open, options.length, wide, menuWidth, searchable])

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) { showMenu(); return }
      if (filteredOptions.length === 0) return
      setActiveIndex((index) => (index + (event.key === 'ArrowDown' ? 1 : -1) + filteredOptions.length) % filteredOptions.length)
    } else if (event.key === 'Home' && open) { event.preventDefault(); setActiveIndex(0) }
    else if (event.key === 'End' && open) { event.preventDefault(); setActiveIndex(filteredOptions.length - 1) }
    else if ((event.key === 'Enter' || event.key === ' ') && open) {
      event.preventDefault()
      onChange(filteredOptions[activeIndex]?.value ?? value)
      setOpen(false)
    } else if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false) }
  }

  return <>
    <button
      ref={triggerRef}
      type="button"
      className={`select-menu-trigger${compact ? ' compact' : ''}${wide ? ' wide' : ''}`}
      role="combobox"
      aria-label={label}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      aria-activedescendant={open ? `${menuId}-option-${activeIndex}` : undefined}
      onClick={(event) => { event.stopPropagation(); open ? setOpen(false) : showMenu() }}
      onKeyDown={handleKeyDown}
    >
      <span>{selected?.label ?? 'Select an option'}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && createPortal(<div
      ref={menuRef}
      id={menuId}
      className="select-menu-popup"
      role="listbox"
      aria-label={label}
      style={{ left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }}
    >{searchable && <div className="select-menu-search"><input ref={searchRef} value={query} onChange={(event) => { setQuery(event.target.value); setActiveIndex(0) }} placeholder="Search options…" aria-label={`Search ${label}`} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false) } else if (event.key === 'ArrowDown') { event.preventDefault(); menuRef.current?.querySelector<HTMLButtonElement>('[role=option]')?.focus() } }} />{filteredOptions.length} results</div>}
    {filteredOptions.map((option, index) => <button
      key={option.value}
      id={`${menuId}-option-${index}`}
      type="button"
      role="option"
      tabIndex={-1}
      aria-selected={option.value === value}
      className={`select-menu-option${index === activeIndex ? ' active' : ''}${option.value === value ? ' selected' : ''}`}
      onMouseEnter={() => setActiveIndex(index)}
      onClick={() => { onChange(option.value); setOpen(false); triggerRef.current?.focus() }}
    ><span>{option.label}</span>{option.value === value && <Check size={15} aria-hidden="true" />}</button>)}{filteredOptions.length === 0 && <div className="select-menu-empty">No matching options</div>}</div>, document.body)}
  </>
}
