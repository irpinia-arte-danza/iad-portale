// Campo vuoto, null e campo mai toccato sono la stessa cosa: chi scrive e poi
// cancella non ha modifiche da perdere
function isBlank(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  )
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  )
}

// I valori di un modulo sono ancora quelli di partenza?
export function sameFormValues(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (isBlank(a) && isBlank(b)) return true
  if (a instanceof Date && b instanceof Date) {
    return Object.is(a.getTime(), b.getTime())
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameFormValues(v, b[i]))
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    return [...keys].every((key) => sameFormValues(a[key], b[key]))
  }
  return false
}
