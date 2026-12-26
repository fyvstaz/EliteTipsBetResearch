// Small synchronous route boundary. It contains presentation failures without touching domain data.
export function createRouteBoundary({ onError = () => {} } = {}) {
  return {
    run(route, task) {
      try { return { ok: true, value: task() }; }
      catch (error) {
        try { onError(route, error); } catch { /* Error reporting must never break the application. */ }
        return { ok: false, error };
      }
    }
  };
}
