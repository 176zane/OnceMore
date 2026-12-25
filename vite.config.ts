import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// 图片和脚本都内联到唯一入口，解压后双击即可试玩，避免 file:// 跨域加载。
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2020' },
})
