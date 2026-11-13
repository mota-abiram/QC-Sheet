import React, { Component, ErrorInfo, ReactNode } from "react";
import { BrandLockup } from "./BrandMark";
import { Button } from "./ui/button";
import { AlertCircle, RefreshCw, Home, Copy } from "lucide-react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    window.location.hash = "#/";
    window.location.reload();
  };

  private handleCopy = () => {
    const text = `${this.state.error?.toString()}\n\nComponent Stack:\n${this.state.errorInfo?.componentStack || ""}`;
    navigator.clipboard.writeText(text);
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-screen app-bg flex flex-col items-center justify-center p-6 text-center">
          <div className="w-full max-w-lg bg-white dark:bg-[#1A1922] rounded-card border border-hairline dark:border-[#2D2B35] p-8 shadow-level2 space-y-6">
            <div className="flex justify-center">
              <BrandLockup subtitle="Quality Check Gateway" badgeSize="lg" />
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 text-rose-500 text-xs font-bold uppercase tracking-wider">
                <AlertCircle className="h-3.5 w-3.5" />
                Render Exception
              </div>
              <h2 className="text-xl font-extrabold text-ink dark:text-[#F5F4F0] font-display">
                Something went wrong in this module
              </h2>
              <p className="text-xs text-neutralx-secondary dark:text-[#9E9CA7] leading-relaxed">
                The application encountered an unexpected issue while rendering this view. You can return to the dashboard or reload.
              </p>
            </div>

            {this.state.error && (
              <div className="p-3 bg-neutral-100 dark:bg-[#111013] rounded-field text-left border border-hairline dark:border-[#2D2B35]">
                <p className="text-xs font-mono text-rose-600 dark:text-rose-400 break-words leading-tight">
                  {this.state.error.message || String(this.state.error)}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={this.handleGoHome}
                className="rounded-full px-4 h-9 font-semibold text-xs gap-1.5"
              >
                <Home className="h-3.5 w-3.5" />
                Return Home
              </Button>
              <Button
                size="sm"
                onClick={this.handleReload}
                className="rounded-full px-5 h-9 bg-gold text-ink hover:bg-gold-bright font-semibold text-xs gap-1.5 shadow-level1"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload Page
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={this.handleCopy}
                className="rounded-full px-3 h-9 text-neutralx-secondary text-xs gap-1"
                title="Copy error details"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Error
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

