import { matchPath } from 'react-router-dom'

const PAGE_LABELS = {
  '/dashboard': 'Dashboard',
  '/upload': 'Upload',
  '/analysis': 'Live Analysis',
  '/reports': 'Reports',
  '/history': 'History',
  '/settings': 'Settings',
  '/analysis/:analysisId': 'Analysis details',
}

// Resolves the breadcrumb label by matching the pathname against each
// route pattern (so dynamic routes such as /analysis/:analysisId resolve).
// Unknown paths keep the previous 'Dashboard' fallback.
export function pageLabelFor(pathname) {
  for (const pattern of Object.keys(PAGE_LABELS)) {
    if (matchPath({ path: pattern, end: true }, pathname)) return PAGE_LABELS[pattern]
  }
  return 'Dashboard'
}
