export function registerSuite(name: string): void {
  const register = (globalThis as { it?: (name: string, fn: () => void) => void }).it;
  if (typeof register === "function") register(name, () => {});
}

export function testCase(name: string, fn: () => void | Promise<void>): void {
  const register = (
    globalThis as {
      it?: (name: string, fn: () => void | Promise<void>) => void;
    }
  ).it;
  if (typeof register === "function") {
    register(name, fn);
    return;
  }
  const result = fn();
  if (result instanceof Promise) {
    throw new Error(`testCase is async but the runner has no it(): ${name}`);
  }
}
