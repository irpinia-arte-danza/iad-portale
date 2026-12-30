// Uno Storage in memoria per i test, al posto di createAdminClient(): i
// moduli storage-*.ts girano veri. `refuse` fa rispondere errore a
// un'operazione, come lo Storage quando è giù; `log` tiene l'ordine.
type Refusable = "upload" | "remove" | "sign"

export class FakeStorage {
  files = new Map<string, string>()
  refuse = new Set<Refusable>()
  log: string[] = []

  reset() {
    this.files.clear()
    this.refuse.clear()
    this.log = []
  }

  client() {
    const failed = { data: null, error: { message: "storage down" } }
    return {
      storage: {
        listBuckets: async () => ({ data: [], error: null }),
        createBucket: async () => ({ data: null, error: null }),
        from: (bucket: string) => ({
          upload: async (path: string, body: Buffer, options?: { upsert?: boolean }) => {
            if (this.refuse.has("upload")) return failed
            const key = `${bucket}/${path}`
            if (this.files.has(key) && !options?.upsert) {
              return { data: null, error: { message: "The resource already exists" } }
            }
            this.files.set(key, body.toString())
            this.log.push("upload")
            return { data: { path }, error: null }
          },
          // Come Supabase: torna solo i file che c'erano davvero
          remove: async (paths: string[]) => {
            if (this.refuse.has("remove")) return failed
            this.log.push("remove")
            const gone = paths.filter((p) => this.files.delete(`${bucket}/${p}`))
            return { data: gone.map((name) => ({ name })), error: null }
          },
          createSignedUrl: async (path: string, seconds: number) => {
            if (this.refuse.has("sign") || !this.files.has(`${bucket}/${path}`)) return failed
            return {
              data: { signedUrl: `https://storage.test/${bucket}/${path}?s=${seconds}` },
              error: null,
            }
          },
          getPublicUrl: (path: string) => ({
            data: { publicUrl: `https://storage.test/object/public/${bucket}/${path}` },
          }),
        }),
      },
    }
  }
}
