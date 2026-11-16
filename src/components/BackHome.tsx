import { Link } from 'react-router-dom'
import { Icon } from './Icon'

export function BackHome() {
  return <Link to="/" className="back-link"><Icon name="chevronLeft" size={16} />Home</Link>
}
