// Build frontend untuk Vercel (aprninebordirsistem.vercel.app) tanpa build di server Vercel.
//
// Vercel CLI baru mendeteksi folder backend/ sebagai "service" Express sehingga deploy
// biasa dari root jadi rancu. Script ini membuat Build Output API v3 di .vercel/output
// (hanya file statis hasil vite build), lalu di-upload apa adanya dengan:
//   npx vercel deploy --prebuilt --prod
import { execSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'

const OUT = '.vercel/output'

// VERCEL=1 -> vite.config.js memakai base '/' (bukan '/aprnine-workorder/' untuk GitHub Pages)
execSync('npx vite build', { stdio: 'inherit', env: { ...process.env, VERCEL: '1' } })

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
cpSync('dist', `${OUT}/static`, { recursive: true })
writeFileSync(`${OUT}/config.json`, JSON.stringify({ version: 3 }, null, 2))
writeFileSync(`${OUT}/builds.json`, JSON.stringify({ target: 'production', argv: [], builds: [] }, null, 2))

console.log(`\nSiap deploy: ${OUT}/static. Jalankan: npx vercel deploy --prebuilt --prod`)
