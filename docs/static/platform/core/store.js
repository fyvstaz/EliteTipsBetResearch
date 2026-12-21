export function createStore(initialState) {
  let state = Object.freeze({ ...initialState });
  const listeners = new Set();
  return {
    getState: () => state,
    setState(patch) {
      state = Object.freeze({ ...state, ...(typeof patch === "function" ? patch(state) : patch) });
      listeners.forEach(listener => listener(state));
      return state;
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  };
}
