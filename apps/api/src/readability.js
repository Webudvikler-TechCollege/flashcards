// LIX = words per sentence + percentage of words longer than six letters.
// Danish letters count as letters. Hyphenated words count as one word;
// punctuation within names such as Node.js does not end a sentence.
export function measureLix(text) {
  const words = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []
  const sentences = text.split(/[.!?]+(?:\s+|$)/u).filter(part => part.trim()).length
  if (!words.length || !sentences) throw new Error('LIX requires non-empty prose')
  const longWords = words.filter(word => (word.match(/\p{L}/gu) ?? []).length > 6).length
  const score = words.length / sentences + 100 * longWords / words.length
  return { words: words.length, sentences, longWords, score, rounded: Math.round(score) }
}
