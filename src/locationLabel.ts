/** Simplify Latin transliteration marks without changing native-script names. */
export function locationLabel(name: string): string {
  return name.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC');
}
