/** In the order they are looked for: almost all of them also say that they are Chrome or Safari. */
const BROWSERS: [name: string, sign: RegExp][] = [
  ['Edge', /\bEdg(?:e|A|iOS)?\//], ['Opera', /\bOPR\//], ['Samsung Internet', /\bSamsungBrowser\//], ['Firefox', /\b(?:Firefox|FxiOS)\//], ['Chrome', /\b(?:Chrome|CriOS)\//], ['Safari', /\bSafari\//]
]
const SYSTEMS: [name: string, sign: RegExp][] = [['iPhone', /\biPhone\b/], ['iPad', /\biPad\b/], ['Android', /\bAndroid\b/], ['Windows', /\bWindows\b/], ['Mac', /\bMacintosh\b/], ['ChromeOS', /\bCrOS\b/], ['Linux', /\bLinux\b/]]

/** From what the browser says of itself, as in "Chrome no Windows". Anybody can say anything, so only what is known here comes out. */
export function browserOf(agent = '') {
  const find = (among: [string, RegExp][]) => among.find(([, sign]) => sign.test(agent))?.[0]
  const browser = find(BROWSERS), system = find(SYSTEMS)
  return browser && system ? `${browser} no ${system}` : browser ?? system ?? 'Outro programa'
}
