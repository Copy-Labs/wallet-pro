// Browser replacement for math-intrinsics isNaN (only applied when missing).

type MathWithIsNaN = typeof Math & { isNaN?: (value: number) => boolean }

const math = Math as MathWithIsNaN

if (typeof math.isNaN === "undefined") {
  math.isNaN = function (value: number): boolean {
    return value !== value // NaN is the only value not equal to itself
  }
}

export {} // Make it a module
