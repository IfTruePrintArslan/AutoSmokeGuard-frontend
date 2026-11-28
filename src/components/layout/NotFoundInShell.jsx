import { Link } from 'react-router-dom'

// The signed-in 404. Rendered inside AppLayout, which already provides the
// <main> landmark, so this is a plain block (the standalone page in
// pages/NotFoundPage.jsx stays for signed-out visitors).
export default function NotFoundInShell() {
  return (
    <div className="flex flex-col items-center justify-center w-full text-center px-6 py-20">
      <div className="text-[54px] font-bold tracking-[-0.03em] text-text">404</div>
      <h1 className="text-[18px] font-semibold mt-2">Page not found</h1>
      <p className="text-[13px] text-text-2 mt-2 max-w-[360px]">
        The page you're looking for doesn't exist or may have been moved. Use the menu to pick another page.
      </p>
      <Link to="/dashboard" className="btn btn-pri mt-6 no-underline">
        Back to dashboard
      </Link>
    </div>
  )
}
