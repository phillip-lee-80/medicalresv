function setMetaContent(selector: string, content: string) {
  const el = document.querySelector(selector)
  if (el) {
    el.setAttribute('content', content)
  }
}

export function updateDocumentMeta(options: {
  title: string
  ogTitle?: string
  description?: string
  appTitle?: string
}) {
  document.title = options.title
  if (options.ogTitle) {
    setMetaContent('meta[property="og:title"]', options.ogTitle)
    setMetaContent('meta[name="twitter:title"]', options.ogTitle)
  }
  if (options.description) {
    setMetaContent('meta[name="description"]', options.description)
    setMetaContent('meta[property="og:description"]', options.description)
    setMetaContent('meta[name="twitter:description"]', options.description)
  }
  if (options.appTitle) {
    setMetaContent('meta[name="apple-mobile-web-app-title"]', options.appTitle)
  }
}
