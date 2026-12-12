import { Component } from 'react';

// Last line of defence: without this, any error thrown while rendering unmounts the whole app and
// leaves a blank white page. Shows what went wrong and offers a reload or a reset of this browser's saved data.
const resetSavedData = () => {
  for (const store of [localStorage, sessionStorage]) {
    try {
      Object.keys(store)
        .filter((k) => k.startsWith('ms_') && k !== 'ms_theme')
        .forEach((k) => store.removeItem(k));
    } catch {
      /* storage blocked */
    }
  }
  window.location.assign('/');
};

export default class AppErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('MealScout crashed while rendering:', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main role="alert" className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-[20px] border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-700 dark:bg-[#1F2937]">
          <p className="text-2xl font-extrabold text-[#F97316]">MealScout</p>
          <h1 className="mt-3 text-lg font-bold">Something went wrong on this page</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Reload to try again. If it keeps happening, reset the data MealScout saved in this browser (location, cart and recent searches). Your account is not affected.
          </p>
          {import.meta.env.DEV && <pre className="mt-4 max-h-40 overflow-auto rounded-lg bg-slate-100 p-3 text-left text-xs text-red-700 dark:bg-slate-900 dark:text-red-300">{String(error?.stack || error)}</pre>}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="h-10 rounded-full bg-[#F97316] px-5 text-sm font-bold text-white" onClick={() => window.location.reload()}>Reload</button>
            <button type="button" className="h-10 rounded-full border border-slate-300 px-5 text-sm font-semibold dark:border-slate-600" onClick={resetSavedData}>Reset saved data</button>
          </div>
        </div>
      </main>
    );
  }
}
