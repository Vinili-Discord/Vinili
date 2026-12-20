/** Contatore: una pagina/board MC montata → jukebox + chrome + no Vinny. */

let retainCount = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      /* ignore */
    }
  });
}

/** Chiama al mount di una superficie MC; il cleanup al unmount. */
export function retainMcPage(): () => void {
  retainCount += 1;
  emit();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    retainCount = Math.max(0, retainCount - 1);
    emit();
  };
}

export function isMcPageActive(): boolean {
  return retainCount > 0;
}

export function subscribeMcPageActive(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
