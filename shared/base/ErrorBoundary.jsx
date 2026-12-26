import React from 'react';
import { recoverOutdatedAppBuild, RouteChunkLoadError } from './routeChunkRecovery.js';

/** One view that fails leaves the rest of the page standing. */
export default class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) {
    console.error(`${this.props.label || 'A view'} could not be shown.`, import.meta.env.DEV ? error : '');
    if (error instanceof RouteChunkLoadError) void recoverOutdatedAppBuild();
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const missing = error instanceof RouteChunkLoadError, label = this.props.label || 'Page';
    return <div className="error-boundary" role="alert"><strong>{label} encountered an error</strong>
      <p>{missing ? 'Reload this page to try again. If you are offline, reconnect first.' : 'This view could not load. Try again.'}</p>
      <button type="button" onClick={() => (missing ? window.location.reload() : this.setState({ error: null }))}>{missing ? 'Reload page' : 'Retry'}</button></div>;
  }
}
