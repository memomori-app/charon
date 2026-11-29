import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: 'src/docs/client-entry.ts',
      formats: ['es'],
      fileName: () => 'docs.js',
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
