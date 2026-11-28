// `as` is the heading element: h2 by default (pages own the single h1); pass
// "h1" when the empty state is the whole page (e.g. analysis not found).
export default function EmptyState({ title, description, action, icon, className = '', as: Heading = 'h2' }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center py-14 px-6 ${className}`}>
      {icon && <div className="mb-4 text-muted">{icon}</div>}
      <Heading className="text-[14.5px] font-semibold text-text">{title}</Heading>
      {description && (
        <p className="text-[12.5px] text-text-2 mt-1.5 max-w-[380px] leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
