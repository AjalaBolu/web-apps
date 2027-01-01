if (import.meta.env.DEV && location.pathname === '/flow-proof') {
  void import('./proof/editor')
} else {
  void import('./bootstrap')
}
