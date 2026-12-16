import type { ReactNode } from 'react'
import { BrowserRouter as Router, Link, Routes, Route } from 'react-router-dom'
import Footer from './components/Footer'
import Navbar from './components/Navbar'
import { ToastProvider } from './components/ToastProvider'
import Home from './pages/Home'
import SubmitSuggestion from './pages/SubmitSuggestion'
import SubmitSuccess from './pages/SubmitSuccess'
import MySuggestions from './pages/MySuggestions'
import AdminLogin from './pages/AdminLogin'
import RecipientLogin from './pages/RecipientLogin'
import AdminDashboard from './pages/AdminDashboard'
import AssistantDashboard from './pages/AssistantDashboard'
import StaffWorkspace from './pages/StaffWorkspace'

function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Navbar />
      <main id="main-content">{children}</main>
      <Footer />
    </>
  )
}

function NotFound() {
  return (
    <div className="page page--narrow py-8 sm:py-10">
      <div className="card text-center">
        <span className="neu-badge neu-badge--warning">404</span>
        <h1 className="page-title mt-3">Page not found</h1>
        <p className="page-subtitle mx-auto mt-2 max-w-xs">
          The page you are looking for does not exist or has moved.
        </p>
        <Link to="/" className="btn btn-primary mt-5">Back to Home</Link>
      </div>
    </div>
  )
}

function App() {
  return (
    <Router>
      <ToastProvider>
        <div className="app-shell">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[110] focus:rounded-xl focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--solid-ink)]"
          >
            Skip to main content
          </a>
          <Routes>
            <Route path="/" element={<PublicLayout><Home /></PublicLayout>} />
            <Route path="/submit" element={<PublicLayout><SubmitSuggestion /></PublicLayout>} />
            <Route path="/submit/success" element={<PublicLayout><SubmitSuccess /></PublicLayout>} />
            <Route path="/my-suggestions" element={<PublicLayout><MySuggestions /></PublicLayout>} />
            <Route path="/track" element={<StaffWorkspace />} />
            <Route path="/staff/workspace" element={<StaffWorkspace />} />
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
            <Route path="/recipient/login" element={<RecipientLogin />} />
            <Route path="/recipient/dashboard" element={<AdminDashboard />} />
            <Route path="/assistant/dashboard" element={<AssistantDashboard />} />
            <Route path="*" element={<PublicLayout><NotFound /></PublicLayout>} />
          </Routes>
        </div>
      </ToastProvider>
    </Router>
  )
}

export default App
