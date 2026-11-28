import type { ReactNode } from 'react'
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import Footer from './components/Footer'
import Navbar from './components/Navbar'
import { ToastProvider } from './components/ToastProvider'
import Home from './pages/Home'
import SubmitSuggestion from './pages/SubmitSuggestion'
import SubmitSuccess from './pages/SubmitSuccess'
import TrackSuggestion from './pages/TrackSuggestion'
import AdminLogin from './pages/AdminLogin'
import AdminDashboard from './pages/AdminDashboard'

function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Navbar />
      <main id="main-content">{children}</main>
      <Footer />
    </>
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
            <Route path="/track" element={<PublicLayout><TrackSuggestion /></PublicLayout>} />
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
          </Routes>
        </div>
      </ToastProvider>
    </Router>
  )
}

export default App
