import { Component, type ReactNode } from 'react';

interface Props {
  name: string;
  children: ReactNode;
  resetKey?: string; // a new key clears an earlier error (for example after switching the property)
}

/** One broken block must not take the whole page down. */
export class ErrorBoundary extends Component<Props, { error: Error | null; key?: string }> {
  state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: { error: Error | null; key?: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error) {
    console.error(`[${this.props.name}]`, error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="card wide err-block">
          <b>“{this.props.name}” could not be drawn.</b>
          <div className="muted small">{this.state.error.message}</div>
          <div className="muted small">The other blocks are not affected. Changing a filter or the property tries again.</div>
        </div>
      );
    }
    return this.props.children;
  }
}
