import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function loadEnvFallback() {
  const envPath = join(process.cwd(), '.env')
  const result = {
    url: process.env.VITE_SUPABASE_URL || '',
    key: process.env.VITE_SUPABASE_ANON_KEY || '',
    base: process.env.VITE_BASE_PATH || '/medicalresv/',
  }

  if ((!result.url || !result.key) && existsSync(envPath)) {
    const raw = readFileSync(envPath, 'utf-8')
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq === -1) continue
      const k = trimmed.slice(0, eq).trim()
      const v = trimmed.slice(eq + 1).trim()
      if (k === 'VITE_SUPABASE_URL' && !result.url) result.url = v
      if (k === 'VITE_SUPABASE_ANON_KEY' && !result.key) result.key = v
    }
  }
  return result
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

async function fetchActiveHospitals(url, key) {
  if (!url || !key) return []
  try {
    const endpoint = `${url.replace(/\/$/, '')}/rest/v1/hospitals?select=slug,name&is_active=eq.true`
    const res = await fetch(endpoint, {
      headers: {
        apikey: key,
      },
    })
    if (!res.ok) {
      console.warn(`[og-gen] Supabase returned HTTP ${res.status}; skipping remote hospital fetch.`)
      return []
    }
    const data = await res.json()
    return Array.isArray(data) ? data : []
  } catch (err) {
    console.warn('[og-gen] Could not fetch hospitals:', err.message)
    return []
  }
}

function versionOgImage(distDir, siteOrigin) {
  const ogSrcPath = join(distDir, 'og-image.png')
  if (!existsSync(ogSrcPath)) {
    console.warn('[og-gen] dist/og-image.png not found, keeping default OG image URL.')
    return null
  }
  const hash = createHash('sha256').update(readFileSync(ogSrcPath)).digest('hex').slice(0, 8)
  const versionedFilename = `og-image-${hash}.png`
  copyFileSync(ogSrcPath, join(distDir, versionedFilename))
  const versionedUrl = `${siteOrigin}/${versionedFilename}`
  console.log(`[og-gen] Versioned OG image: ${versionedFilename}`)
  return versionedUrl
}

async function main() {
  const distDir = join(process.cwd(), 'dist')
  const baseHtmlPath = join(distDir, 'index.html')
  if (!existsSync(baseHtmlPath)) {
    console.warn('[og-gen] dist/index.html not found, skipping.')
    return
  }

  const siteOrigin = 'https://phillip-lee-80.github.io/medicalresv'
  let template = readFileSync(baseHtmlPath, 'utf-8')
  const versionedOgUrl = versionOgImage(distDir, siteOrigin)
  if (versionedOgUrl) {
    template = template
      .replace(
        /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:image" content="${versionedOgUrl}" />`,
      )
      .replace(
        /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:image" content="${versionedOgUrl}" />`,
      )
    writeFileSync(baseHtmlPath, template, 'utf-8')
  }

  const { url, key } = loadEnvFallback()
  const hospitals = await fetchActiveHospitals(url, key)
  if (hospitals.length === 0) {
    console.log('[og-gen] No hospitals fetched; keeping default OG tags only.')
    return
  }

  for (const h of hospitals) {
    const slug = String(h.slug || '').trim().toLowerCase()
    const name = String(h.name || '').trim()
    if (!slug || !name) continue

    const safeName = escapeHtml(name)
    const fullTitle = `${safeName} | 슈퍼셀 병원 예약 관리 시스템`
    const ogTitle = `${safeName} - 방문예약 관리`
    const ogDesc = `${safeName} 방문예약 보드 · 원무과 확정/시술 체크 · 고객 이력 관리`
    const hospitalUrl = `${siteOrigin}/${slug}/`

    let html = template
      .replace(/<title>.*?<\/title>/i, `<title>${fullTitle}</title>`)
      .replace(
        /<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="apple-mobile-web-app-title" content="${safeName}" />`,
      )
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:title" content="${ogTitle}" />`,
      )
      .replace(
        /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:url" content="${hospitalUrl}" />`,
      )
      .replace(
        /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:title" content="${ogTitle}" />`,
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:description" content="${ogDesc}" />`,
      )
      .replace(
        /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:description" content="${ogDesc}" />`,
      )

    for (const subPath of [slug, join(slug, 'login')]) {
      const targetDir = join(distDir, subPath)
      mkdirSync(targetDir, { recursive: true })
      writeFileSync(join(targetDir, 'index.html'), html, 'utf-8')
    }

    console.log(`[og-gen] Generated static OG HTML for /${slug}/ (${name})`)
  }
}

main()
