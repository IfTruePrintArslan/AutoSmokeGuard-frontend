import { createSlice } from '@reduxjs/toolkit'

export const SIDEBAR_COLLAPSED_KEY = 'asg.sidebarCollapsed'

export function loadCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export const MAX_TOASTS = 3

const initialState = {
  // Mobile off-canvas drawer (only relevant below lg). Closed by default.
  mobileNavOpen: false,
  // Rail collapse — only applies at ≥769px in-flow sidebar; ignored on mobile drawer.
  sidebarCollapsed: loadCollapsed(),
  // Global toast queue, rendered by <Toaster/> in AppLayout.
  toasts: [],
}

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    openMobileNav(state) {
      state.mobileNavOpen = true
    },
    closeMobileNav(state) {
      state.mobileNavOpen = false
    },
    toggleMobileNav(state) {
      state.mobileNavOpen = !state.mobileNavOpen
    },
    toggleSidebarCollapse(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed
    },
    pushToast: {
      reducer(state, action) {
        state.toasts.push(action.payload)
        // Cap the stack so a burst of toasts can never pile up over the page.
        if (state.toasts.length > MAX_TOASTS) state.toasts.splice(0, state.toasts.length - MAX_TOASTS)
      },
      prepare({ message, variant = 'info', duration = 4000 } = {}) {
        return { payload: { id: crypto.randomUUID(), message, variant, duration } }
      },
    },
    dismissToast(state, action) {
      state.toasts = state.toasts.filter((t) => t.id !== action.payload)
    },
  },
})

export const {
  openMobileNav,
  closeMobileNav,
  toggleMobileNav,
  toggleSidebarCollapse,
  pushToast,
  dismissToast,
} = uiSlice.actions
export default uiSlice.reducer
