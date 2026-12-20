/// <reference types="vitest/config" />
import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({mode}) => ({
    base: mode === 'production' ? '/flow-sketch/' : '/',
    plugins: [react()],
    test: {
        environment: 'jsdom',
        include: ['src/**/*.test.ts'],
    },
}))
