/**
 * Copying identifiers out of the page. The async clipboard is the normal path;
 * the hidden-textarea fallback covers contexts that deny it (insecure origins,
 * older webviews), so the UI can still hand the id over.
 *
 * Returns whether the text landed: callers report the failure instead of
 * pretending the copy happened.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyWithSelection(text);
  }
}

function copyWithSelection(text: string): boolean {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}
