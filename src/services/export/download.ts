/** Baixa um arquivo gerado no navegador. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Vários arquivos em sequência (imagens por página), com pequeno intervalo para o navegador aceitar todos. */
export async function saveBlobs(files: { blob: Blob; name: string }[]) {
  for (const f of files) {
    saveBlob(f.blob, f.name)
    await new Promise((r) => window.setTimeout(r, 350))
  }
}

/** Imprime o PDF gerado (o mesmo arquivo da pré-visualização) por um iframe oculto. */
export function printBlob(blob: Blob): Promise<void> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    frame.src = url
    frame.onload = () => {
      window.setTimeout(() => {
        try {
          frame.contentWindow?.focus()
          frame.contentWindow?.print()
        } finally {
          window.setTimeout(() => {
            frame.remove()
            URL.revokeObjectURL(url)
            resolve()
          }, 60_000)
        }
      }, 300)
    }
    document.body.appendChild(frame)
    // devolve o controle logo: a impressão é do navegador
    window.setTimeout(resolve, 500)
  })
}
