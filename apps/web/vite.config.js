export default { server: { proxy: { '/api': { target: 'http://127.0.0.1:3001', rewrite: (p) => p.replace(/^\/api/, '') } } } };
