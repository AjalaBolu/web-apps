// Read redirect errors before the auth client initializes. Leave successful links intact.
const params = new URLSearchParams(window.location.hash.slice(1))
export const authLinkMessage = params.has('error')
  ? params.get('error_code') === 'otp_expired' ? 'Link expired, send a new one.' : 'This sign-in link could not be used. Please sign in again.'
  : ''

if (authLinkMessage) {
  history.replaceState(history.state, '', window.location.pathname + window.location.search)
}
