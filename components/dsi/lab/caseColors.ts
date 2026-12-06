/** The case colours the lab offers (hex is both the model's shell and the swatch; classic handheld shades; no brand names). Plain data, so the lab page need not load three. */
export const CASES = [
  { key: 'black', label: 'black', hex: '#1b1c20', mark: '#ffffff' },
  { key: 'white', label: 'white', hex: '#ecebe6', mark: '#3a3a3a' },
  { key: 'blue', label: 'blue', hex: '#1f55c4', mark: '#f4f4f4' },
  { key: 'pink', label: 'pink', hex: '#e0629c', mark: '#f4f4f4' },
  { key: 'red', label: 'red', hex: '#c42a2a', mark: '#f4f4f4' },
] as const
export type CaseKey = (typeof CASES)[number]['key']
export const CASE_STORE = 'dsi-lab-case'
