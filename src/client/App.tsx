import { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Toaster } from "react-hot-toast";
import { AppRouter } from "./router";

// Error Boundary to catch and display runtime errors
class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("React Error Boundary caught an error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="gp gp-error-screen" role="alert">
          <section className="gp-error-page">
            <div className="gp-error-icon" aria-hidden="true">
              <AlertTriangle size={24} />
            </div>
            <h1>页面暂时无法显示</h1>
            <p>放映出现意外中断，请重新加载页面再试。</p>
            <div className="gp-error-actions">
              <button
                type="button"
                className="gp-btn-primary"
                onClick={() => window.location.reload()}
              >
                重新加载
              </button>
            </div>
          </section>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppRouter />
      <Toaster position="top-center" />
    </ErrorBoundary>
  );
}
