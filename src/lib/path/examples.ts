/**
 * Built-in examples. Each one deliberately exercises a different part of the grammar,
 * so loading them is also a quick manual test of the parser.
 */
export interface Example {
  id: string;
  name: string;
  description: string;
  d: string;
}

export const EXAMPLES: readonly Example[] = [
  {
    id: "heart",
    name: "Heart",
    description: "Cubic curves written with relative c and s shorthand",
    d: "M400 180 c-30-62-150-64-150 40 s110 150 150 200 c40-50 150-108 150-200 s-120-102-150-40 z",
  },
  {
    id: "wave",
    name: "Wave",
    description: "One quadratic, then smooth T segments that mirror its control",
    d: "M80 300 Q160 160 240 300 T400 300 T560 300 T720 300",
  },
  {
    id: "bubble",
    name: "Speech bubble",
    description: "H/V lines and rounded corners drawn with elliptical arcs",
    d: "M240 140 H560 a40 40 0 0 1 40 40 V380 a40 40 0 0 1 -40 40 H380 l-80 60 v-60 H240 a40 40 0 0 1 -40 -40 V180 a40 40 0 0 1 40 -40 Z",
  },
];

export const DEFAULT_PATH = EXAMPLES[0].d;
