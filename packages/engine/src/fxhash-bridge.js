// thin wrapper over the fxhash snippet API.
// keeps the rest of the codebase ignorant of `$fx.*` globals, and falls back
// cleanly when mounted natively inside Apofenia Station (/console/) without fxhash.min.js.

function getFx() {
  return typeof globalThis !== "undefined" && globalThis.$fx ? globalThis.$fx : null
}

export const hash = (getFx() && getFx().hash) || "apofenia-station-live"

export function rand() {
  const fx = getFx()
  return fx && typeof fx.rand === "function" ? fx.rand() : Math.random()
}

// returns a float in [min, max).
export function randRange(min, max) {
  return min + rand() * (max - min)
}

// picks one item from an array.
export function pick(arr) {
  return arr[Math.floor(rand() * arr.length)]
}

export function features(obj) {
  const fx = getFx()
  if (fx && typeof fx.features === "function") fx.features(obj)
}

export function preview() {
  const fx = getFx()
  if (fx && typeof fx.preview === "function") fx.preview()
}
