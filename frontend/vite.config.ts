import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'fs'

// Read package.json safely without triggering TypeScript JSON module errors
const packageJson = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(), 
    tailwindcss(),
    {
      name: 'generate-version-json',
      writeBundle() {
        // This runs at the end of `npm run build` and places a version.json inside your `dist` folder
        fs.writeFileSync('./dist/version.json', JSON.stringify({ version: packageJson.version }));
      }
    }
  ],
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version)
  }
})
