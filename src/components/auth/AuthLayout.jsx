import AuthHero from './AuthHero'
import AuthBrand from './AuthBrand'

// Shared frame for the four auth pages. The form is top-aligned at a fixed
// offset so the heading sits at the same height on every page and nothing
// shifts when error messages appear. Below md the hero is hidden, so the
// brand is shown above the form instead.
export default function AuthLayout({ children }) {
  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full bg-bg">
      <AuthHero />

      <main className="flex-1 flex justify-center items-start px-6 pt-10 pb-10 sm:px-8 md:pt-[18vh]">
        <div className="w-full max-w-[380px]">
          <AuthBrand className="md:hidden mb-8" />
          {children}
        </div>
      </main>
    </div>
  )
}
