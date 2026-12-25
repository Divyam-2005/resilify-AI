/**
 * Resilify AI — Theme-Aware Resilience Error Boundary (ErrorBoundary.jsx)
 *
 * Wraps WebGL2 LuminousHalo canvases, the Operator Console workspace, and
 * Telemetry visualizations so unexpected runtime edge cases render a calm,
 * dual-theme recovery panel with a "Reload Panel" action instead of a blank screen.
 */
import React from "react";
import { AlertTriangle, RotateCw } from "lucide-react";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
    this.handleReload = this.handleReload.bind(this);
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch() {
    // Error state is surfaced via calm fallback UI without polluting production console
  }

  handleReload() {
    this.setState({ hasError: false, errorMessage: "" });
    if (typeof this.props.onReset === "function") {
      this.props.onReset();
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.fallback) {
      return this.props.fallback;
    }

    const {
      title = "Panel temporarily unavailable",
      description = "A runtime edge case interrupted rendering in this panel.",
      compact = false,
      className = "",
    } = this.props;

    if (compact) {
      return (
        <div
          role="alert"
          className={`flex items-center justify-center rounded-xl border border-subtle bg-surface/90 p-3 text-xs text-ink-secondary ${className}`}
        >
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-1.5 text-ink-primary hover:opacity-80 transition-opacity"
          >
            <RotateCw className="w-3.5 h-3.5 text-accent-secondary" />
            Reload Panel
          </button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className={`rounded-2xl border border-subtle bg-surface p-6 sm:p-8 text-center shadow-calm space-y-3.5 ${className}`}
      >
        <div className="w-10 h-10 mx-auto rounded-full border border-status-warn/30 bg-status-warn/12 flex items-center justify-center text-status-warn">
          <AlertTriangle className="w-4 h-4" />
        </div>
        <div className="space-y-1 max-w-md mx-auto">
          <h3 className="font-display font-medium text-base text-ink-primary">{title}</h3>
          <p className="text-xs text-ink-secondary leading-relaxed">{description}</p>
          {this.state.errorMessage && (
            <p className="font-mono text-[11px] text-ink-secondary/80 pt-1 break-words">
              {this.state.errorMessage}
            </p>
          )}
        </div>
        <div className="pt-1">
          <button
            type="button"
            onClick={this.handleReload}
            className="btn-glass inline-flex items-center gap-1.5 text-xs px-4 py-2"
          >
            <RotateCw className="w-3.5 h-3.5 text-accent-primary" />
            Reload Panel
          </button>
        </div>
      </div>
    );
  }
}
