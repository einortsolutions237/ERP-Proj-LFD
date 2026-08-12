const FORMULA_TRIGGERS = ['=', '+', '-', '@', '\t', '\r']

export function toCsv(headers: string[], rows: (string | number)[][]): string {
  const escape = (value: string | number) => {
    // M-4: neutralise formula injection for STRING cells only. Numbers are
    // never attacker-controlled here and a negative number must stay numeric.
    let str = String(value)
    if (typeof value === 'string' && str.length > 0 && FORMULA_TRIGGERS.includes(str[0])) {
      str = `'${str}`
    }
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
  }
  return [headers, ...rows].map((row) => row.map(escape).join(',')).join('\n')
}
