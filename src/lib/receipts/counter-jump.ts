// «Ultimo numero usato» scritto a mano: 2990 al posto di 299 si salvava senza
// una domanda, e le ricevute successive ripartivano da lì
export const COUNTER_JUMP_LIMIT = 50

export function isCounterJump(previous: number, next: number): boolean {
  return Math.abs(next - previous) > COUNTER_JUMP_LIMIT
}
