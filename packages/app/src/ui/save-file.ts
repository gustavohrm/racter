/** Long enough for any browser to have started saving, after which the memory the file takes is given back. */
const RELEASE_AFTER_MS = 60_000;

/** Has the browser save a file, as it does any download. */
export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, RELEASE_AFTER_MS);
}
