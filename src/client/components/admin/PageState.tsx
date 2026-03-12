import React from "react";
import Loading from "../loading";
import { Link } from "react-router-dom";
import { AlertCircle, LogIn } from "lucide-react";

export function PageStateLoading() {
  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
      <div className="container mx-auto py-16 px-4">
        <div className="flex flex-col items-center justify-center min-h-[60vh]">
          <Loading />
        </div>
      </div>
    </div>
  );
}

interface PageStateErrorProps {
  error: string;
  onRetry?: () => void;
}

export function PageStateError({ error, onRetry }: PageStateErrorProps) {
  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
      <div className="container mx-auto py-16 px-4">
        <div className="flex flex-col items-center justify-center min-h-[60vh]">
          <div className="text-center max-w-md">
            <div className="text-error mb-4 flex justify-center">
              <AlertCircle className="w-12 h-12" />
            </div>
            <h1 className="text-3xl font-bold mb-4" style={{ fontFamily: "var(--font-display)" }}>
              Load Failed
            </h1>
            <p className="text-lg text-base-content/70 mb-8 font-sans">
              {error}
            </p>
            {onRetry ? (
              <button onClick={onRetry} className="btn btn-primary">
                Retry
              </button>
            ) : (
              <button onClick={() => window.location.reload()} className="btn btn-primary">
                Reload
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface PageStateEmptyProps {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function PageStateEmpty({ title, message, actionLabel, onAction }: PageStateEmptyProps) {
  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
      <div className="container mx-auto py-16 px-4">
        <div className="flex flex-col items-center justify-center min-h-[60vh]">
          <div className="text-center max-w-md">
            <h1 className="text-3xl font-bold mb-4" style={{ fontFamily: "var(--font-display)" }}>
              {title}
            </h1>
            <p className="text-lg text-base-content/70 mb-8 font-sans">
              {message}
            </p>
            {actionLabel && onAction && (
              <button onClick={onAction} className="btn btn-primary">
                {actionLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface PageStateAuthRequiredProps {
  title?: string;
  message: string;
  actionLabel?: string;
  actionTo?: string;
}

export function PageStateAuthRequired({ 
  title = "Sign in Required", 
  message, 
  actionLabel = "Go to Home", 
  actionTo = "/" 
}: PageStateAuthRequiredProps) {
  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-md mx-auto text-center flex flex-col items-center justify-center min-h-[60vh]">
          <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-base-200 flex items-center justify-center shadow-sm text-primary">
            <LogIn className="w-10 h-10" />
          </div>
          <h1 className="text-3xl font-bold mb-4" style={{ fontFamily: "var(--font-display)" }}>
            {title}
          </h1>
          <p className="text-base-content/70 mb-8 text-lg font-sans">
            {message}
          </p>
          <Link to={actionTo} className="btn btn-primary">
            {actionLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
