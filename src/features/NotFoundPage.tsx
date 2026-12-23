import { Link } from 'react-router-dom'
import { Page } from '../components/Page'

export function NotFoundPage() {
  return (
    <Page title="Page not found" narrow lead="The page you were looking for does not exist or has moved.">
      <div className="card">
        <p>Try one of these instead:</p>
        <ul>
          <li>
            <Link to="/">Overview</Link>
          </li>
          <li>
            <Link to="/analyser">Phishing Analyser</Link>
          </li>
          <li>
            <Link to="/learn">Learning Centre</Link>
          </li>
          <li>
            <Link to="/training">SOC Training</Link>
          </li>
          <li>
            <Link to="/help">Help &amp; About</Link>
          </li>
        </ul>
      </div>
    </Page>
  )
}
