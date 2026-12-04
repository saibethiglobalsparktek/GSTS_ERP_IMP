import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const frontendDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(frontendDirectory, '..');

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, projectRoot, '');

    return {
        envDir: projectRoot,
        plugins: [react()],
        server: {
            proxy: {
                '/api': {
                    target: `http://127.0.0.1:${env.API_PORT || 4000}`,
                    changeOrigin: true,
                },
            },
        },
    };
});
