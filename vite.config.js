import {defineConfig} from 'vite';
// Bind on all interfaces so the iOS WebView can reach the dev server over the
// same Wi‑Fi network as the Mac (127.0.0.1 would point back to the iPhone).
export default defineConfig({server:{host:'0.0.0.0',allowedHosts:true,port:5173,strictPort:true,proxy:{'/api':'http://127.0.0.1:8080'}}});
