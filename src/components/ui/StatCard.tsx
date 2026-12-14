interface StatCardProps {
  label: string
  value: string | number
  meta?: string
}

export function StatCard({ label, value, meta }: StatCardProps) {
  return (
    <div className="stat-card">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {meta ? <div className="meta">{meta}</div> : null}
    </div>
  )
}
