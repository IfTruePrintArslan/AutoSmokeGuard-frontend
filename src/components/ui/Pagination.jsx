import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from './select'

export default function Pagination({
  page,
  pages,
  onPageChange,
  pageSize,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50],
  className = '',
}) {
  const totalPages = Math.max(pages || 1, 1)
  const canPrev = page > 1
  const canNext = page < totalPages

  return (
    <div className={`flex items-center justify-between gap-3 flex-wrap px-[18px] py-3 border-t border-line ${className}`}>
      <div className="flex items-center gap-2 text-[12px] text-text-2">
        <label htmlFor="pagination-page-size" className="whitespace-nowrap">Rows per page</label>
        <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange?.(Number(v))}>
          <SelectTrigger id="pagination-page-size" aria-label="Rows per page" className="h-11 sm:h-8 w-[76px] px-2.5 text-[12px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pageSizeOptions.map((n) => (
              <SelectItem key={n} value={String(n)}>{n}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="btn btn-ghost h-11 sm:h-8 px-3 disabled:opacity-40 disabled:cursor-not-allowed"
          disabled={!canPrev}
          onClick={() => onPageChange(page - 1)}
        >
          Prev
        </button>
        <span className="text-[12px] text-text-2 mono">Page {page} of {totalPages}</span>
        <button
          type="button"
          className="btn btn-ghost h-11 sm:h-8 px-3 disabled:opacity-40 disabled:cursor-not-allowed"
          disabled={!canNext}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}
