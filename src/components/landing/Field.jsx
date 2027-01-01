import { useId, useLayoutEffect, useRef, useState } from 'react'
import { fieldLayout, fieldRects } from './fieldMath'

// One small square for every picture or clip, so the shares are to scale.
// Each group is a patterned area, not thousands of elements. The squares keep
// a whole-pixel size, so the field stays even at every width. `reveal.js` cuts
// the filled part to size on scroll and draws the squares on their way in on a
// canvas of its own; untouched, the field is complete.
export default function Field({ groups, perRow, label }) {
  const id = useId()
  const ref = useRef(null)
  const [width, setWidth] = useState(1215)
  useLayoutEffect(() => {
    const read = () => { if (ref.current?.clientWidth) setWidth(ref.current.clientWidth) }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])

  const total = groups.reduce((sum, g) => sum + g.count, 0)
  const layout = fieldLayout(total, width, perRow)
  const { cell } = layout
  const areas = groups.map((g, i) => {
    const from = groups.slice(0, i).reduce((sum, other) => sum + other.count, 0)
    return { key: g.key, rects: fieldRects(from, from + g.count, layout) }
  })
  return (
    <div ref={ref} className="lp-field" data-field={groups.map((g) => g.count).join()} data-per-row={perRow}>
      <svg width={layout.width} height={layout.height} role="img" aria-label={label}>
        <defs>
          {areas.map(({ key }) => (
            <pattern key={key} id={`${id}-${key}`} width={cell} height={cell} patternUnits="userSpaceOnUse">
              <rect width={cell - (cell > 8 ? 2 : 1)} height={cell - (cell > 8 ? 2 : 1)} className={`is-${key}`} />
            </pattern>
          ))}
          <pattern id={`${id}-empty`} width={cell} height={cell} patternUnits="userSpaceOnUse">
            <rect width={cell - (cell > 8 ? 2 : 1)} height={cell - (cell > 8 ? 2 : 1)} className="is-empty" />
          </pattern>
        </defs>
        <g fill={`url(#${id}-empty)`} data-empty>
          {fieldRects(0, total, layout).map((r) => <rect key={`${r.x}-${r.y}`} {...r} />)}
        </g>
        <g data-filled>
          {areas.map(({ key, rects }) => (
            <g key={key} data-group={key} fill={`url(#${id}-${key})`}>
              {rects.map((r) => <rect key={`${r.x}-${r.y}`} {...r} />)}
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}
