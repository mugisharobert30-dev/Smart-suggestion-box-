import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import Footer from './components/Footer'
import Home from './pages/Home'
import SubmitSuggestion from './pages/SubmitSuggestion'
import SubmitSuccess from './pages/SubmitSuccess'
import TrackSuggestion from './pages/TrackSuggestion'
import AdminLogin from './pages/AdminLogin'
import AdminDashboard from './pages/AdminDashboard'

function App() {
  return (
    <Router>
      <div className="app-shell">
        <Routes>
          <Route path="/" element={<><Home /><Footer /></>} />
          <Route path="/submit" element={<><SubmitSuggestion /><Footer /></>} />
          <Route path="/submit/success" element={<><SubmitSuccess /><Footer /></>} />
          <Route path="/track" element={<><TrackSuggestion /><Footer /></>} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
        </Routes>
      </div>
    </Router>
  )
}

export default App
