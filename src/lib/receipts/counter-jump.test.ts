import { expect, it } from "vitest"

import { isCounterJump } from "./counter-jump"

it.each([
  [299, 2990, true],
  [299, 350, true],
  [299, 349, false],
  [299, 249, false],
  [299, 248, true],
  [299, 299, false],
])("da %i a %i: conferma %s", (previous, next, expected) => {
  expect(isCounterJump(previous, next)).toBe(expected)
})
