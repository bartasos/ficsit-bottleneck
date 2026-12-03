/** Puts text on the clipboard; false when there is no clipboard access and the user got it in a prompt to copy by hand. */
export async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    prompt(`Copy the ${what}:`, text)
    return false
  }
}
