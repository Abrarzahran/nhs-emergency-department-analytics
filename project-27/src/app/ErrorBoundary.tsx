import { Component, type ReactNode } from 'react';
import { Button } from '@/ui/primitives';
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (<div className="min-h-dvh grid place-items-center p-6"><div className="max-w-md text-center space-y-3"><h1 className="text-lg font-semibold">Something went wrong</h1><p className="text-sm text-ink-2">Your data is stored safely on this device and was not changed by this error. Reload the page. If it keeps happening, export a backup from Settings.</p><p className="text-xs text-ink-3 break-words num">{this.state.error.message}</p><div className="flex gap-2 justify-center"><Button variant="primary" onClick={() => location.reload()}>Reload</Button><Button to="/more/settings">Settings</Button></div></div></div>);
  }
}
