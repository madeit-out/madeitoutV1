import { Component } from "react";
import { reportError } from "../lib/monitoring";
import Button from "./ui/Button";
import Logo from "./ui/Logo";

// Catches render errors anywhere below it, reports them to Sentry (when it
// is configured) and shows a recovery screen instead of a blank page.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    reportError(error, { contexts: { react: { componentStack: info.componentStack } } });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main
        id="main"
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center"
      >
        <Logo />
        <p className="mt-10 text-sm font-semibold text-accent">Something went wrong</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
          This page hit an unexpected error
        </h1>
        <p className="mt-3 text-slate-600">
          It has been logged. Reloading usually fixes it.
        </p>
        <Button className="mt-8" onClick={() => window.location.reload()}>
          Reload page
        </Button>
      </main>
    );
  }
}
