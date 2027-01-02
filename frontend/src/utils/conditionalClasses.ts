export function conditionalClasses(base: string, variants: Record<string, boolean>) {
  return [base, ...Object.keys(variants).filter((name) => variants[name])].join(" ");
}
