import { defineConfig } from 'vite'

export default defineConfig({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    // The Python build packages the existing site, data adapter and API.
    outDir: '../dist/tools/qihao',
    emptyOutDir: false,
    rolldownOptions: {
      output: { minify: true },
      onwarn(warning, warn) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.id?.includes('lucide-react')) return
        warn(warning)
      },
    },
    lib: {
      entry: 'ui/workbench.tsx',
      formats: ['es'],
      fileName: () => 'ui.js',
      cssFileName: 'ui',
    },
  },
})
