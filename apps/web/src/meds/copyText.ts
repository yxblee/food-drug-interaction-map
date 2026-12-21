export const copyText = (text: string, setNotice: (notice: string) => void) =>
  void navigator.clipboard.writeText(text).then(
    () => setNotice('Copied to clipboard'),
    () => setNotice("Couldn't copy. Try Print instead"),
  )
