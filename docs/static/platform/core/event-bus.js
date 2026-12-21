export function createEventBus() {
  const listeners = new Map();
  return {
    on(type, listener) {
      const group = listeners.get(type) || new Set();
      group.add(listener); listeners.set(type, group);
      return () => group.delete(listener);
    },
    emit(type, detail = {}) {
      (listeners.get(type) || []).forEach(listener => listener(detail));
    }
  };
}
