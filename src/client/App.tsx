import { Component, ErrorInfo, ReactNode } from "react";
import { Recovery } from "@/components/ui/Recovery";
import { Toaster } from "react-hot-toast";
import { AppRouter } from "./router";

// Error Boundary to catch and display runtime errors
class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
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
        <div className="gp gp-error-screen">
          <Recovery
            heading="页面暂时无法显示"
            message="放映出现意外中断，请重新加载页面再试。"
            onRetry={() => window.location.reload()}
            retryLabel="重新加载"
          />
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
      <Toaster
        position="top-center"
        containerStyle={{ top: "var(--gp-toast-top, 16px)" }}
        toastOptions={{
          className: "gp-toast",
          style: {
            pointerEvents: "none",
            background: "#111923f5",
            color: "var(--gp-ink)",
            border: "1px solid var(--gp-rule)",
            boxShadow: "0 16px 45px #0008",
            fontSize: "14px",
            lineHeight: 1.7,
          },
          success: { iconTheme: { primary: "#ffbf87", secondary: "#131b23" } },
        }}
      />
    </ErrorBoundary>
  );
}
