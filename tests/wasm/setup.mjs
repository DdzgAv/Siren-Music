export async function setup(samples) {
  const fs = await navigator.storage.getDirectory()
  const files = samples.map(
    ({ data, ext }) => new File([Uint8Array.fromBase64(data)], 'sample.' + ext),
  )
  const root = await fs.getDirectoryHandle('library', { create: true })
  for (let i = 0; i < 10; i++) {
    const dir = await root.getDirectoryHandle('group' + i, { create: true })
    for (let j = 0; j < 100; j += 10) {
      await Promise.all(
        Array.from({ length: 10 }, async (_, k) => {
          const index = i * 100 + j + k
          const n = index % 6
          const handle = await dir.getFileHandle(index + '.' + samples[n].ext, { create: true })
          const stream = await handle.createWritable()
          await stream.write(files[n])
          await stream.close()
        }),
      )
    }
  }
  globalThis.fixture = root
  globalThis.memoryFiles = Array.from({ length: 1000 }, (_, index) => {
    const n = index % 6
    return new File([files[n]], index + '.' + samples[n].ext)
  })
  return files.map((file) => file.size)
}
