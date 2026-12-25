import { unzipSync } from 'fflate'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { languages } from '../languages.js'

const maxChars = 500_000
const maxLesson = 2_000
const mib = 1024 * 1024
const protectedBook = 'Encrypted or copy-protected books are unsupported.'

function checkSize(length) {
  if (length > maxChars) throw new Error('Books must contain at most 500,000 characters.')
}

function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('Could not read this file as UTF-8.')
  }
}

function splitPoint(text) {
  if (text.length <= maxLesson) return text.length
  const head = text.slice(0, maxLesson)
  for (const boundary of [/\n\n/g, /\n|[।॥.!?]\s/g, /\s/g]) {
    let end = 0
    for (const match of head.matchAll(boundary)) end = match.index + match[0].length
    if (end >= maxLesson / 2) return end
  }
  const segments = new Intl.Segmenter().segment(text.slice(0, maxLesson + 2))
  const start = segments.containing(maxLesson).index
  if (!start) throw new Error('This file contains an unusually long character sequence.')
  return start
}

function plainText(bytes, markdown, add) {
  const text = decode(bytes)
  checkSize(text.length)
  if (text.includes('\0')) throw new Error('Please choose a UTF-8 text file.')
  let title = ''
  let lines = []
  let fence = ''
  for (const line of text.split(/\r\n?|\n/)) {
    const marker = markdown && line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (fence || marker) {
      if (!fence) fence = marker[1]
      else if (marker?.[1].startsWith(fence) && !marker[2].trim()) fence = ''
      lines.push(line)
      continue
    }
    const heading = markdown && line.match(/^ {0,3}#{1,6}[ \t]+(.+)/)
    if (heading) {
      add(lines.join('\n'), title)
      title = heading[1].replace(/[ \t]+#+[ \t]*$/, '').trim()
      lines = [title]
    } else lines.push(line)
  }
  add(lines.join('\n'), title)
}

function xml(bytes) {
  if (!bytes) throw new Error('Missing EPUB content.')
  const source = decode(bytes)
  if (/<!ENTITY/i.test(source)) throw new Error('Custom XML entities are unsupported.')
  const doc = new DOMParser().parseFromString(source.replaceAll('&nbsp;', '&#160;'), 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Invalid EPUB markup.')
  return doc
}

function chapterText(body) {
  const parts = []
  const chunks = []
  function flush(pre) {
    const text = parts.join('')
    chunks.push(pre ? text : text.replace(/ +/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n'))
    parts.length = 0
  }
  function visit(node, depth, pre = false) {
    if (depth > 128) throw new Error('EPUB markup is too deeply nested.')
    if (node.nodeType === 3 || node.nodeType === 4) {
      parts.push(pre ? node.data : node.data.replace(/\s+/g, ' '))
      return
    }
    if (node.nodeType !== 1 || /^(script|style|svg|noscript|template)$/.test(node.localName) || node.hasAttribute('hidden')) return
    const block = /^(p|div|section|article|h[1-6]|li|blockquote|tr|br|hr|pre)$/.test(node.localName)
    if (block) parts.push('\n')
    const startPre = !pre && node.localName === 'pre'
    if (startPre) flush(false)
    for (const child of node.childNodes) visit(child, depth + 1, pre || startPre)
    if (startPre) flush(true)
    if (block && node.localName !== 'br') parts.push('\n')
    if (/^(td|th)$/.test(node.localName)) parts.push(' ')
  }
  visit(body, 0)
  flush(false)
  return chunks.join('').trim()
}

function epub(bytes, book, add) {
  let expanded = 0
  function unpack(paths) {
    let count = 0
    const files = unzipSync(bytes, {
      filter({ name, originalSize }) {
        if (++count > 5000 || name.length > 1024) throw new Error('EPUB archive is too complex.')
        if (name === 'META-INF/encryption.xml') throw new Error(protectedBook)
        if (!paths.has(name)) return false
        expanded += originalSize
        if (originalSize > 4 * mib || expanded > 16 * mib) throw new Error('Expanded EPUB is too large.')
        return true
      },
    })
    return files
  }
  const container = 'META-INF/container.xml'
  const root = xml(unpack(new Set([container]))[container]).querySelector('rootfile')?.getAttribute('full-path')
  if (!root) throw new Error('Missing EPUB package.')
  const pkg = xml(unpack(new Set([root]))[root])
  book.title = pkg.getElementsByTagNameNS('*', 'title')[0]?.textContent.trim() || book.title
  book.subtitle = pkg.getElementsByTagNameNS('*', 'creator')[0]?.textContent.trim() || book.subtitle
  const manifest = new Map()
  for (const item of pkg.querySelectorAll('manifest > item')) {
    manifest.set(item.getAttribute('id'), item.getAttribute('href'))
  }
  const spine = Array.from(pkg.querySelectorAll('spine > itemref'), item => {
    const href = manifest.get(item.getAttribute('idref'))
    if (!href || href.length > 1024) throw new Error('Invalid EPUB chapter reference.')
    const url = new URL(href, new URL(root, 'https://epub.invalid/'))
    if (url.origin !== 'https://epub.invalid') throw new Error('External EPUB chapters are unsupported.')
    return decodeURIComponent(url.pathname.slice(1))
  })
  if (spine.length > 2000) throw new Error('Too many EPUB chapters.')
  const chapters = unpack(new Set(spine))
  const seen = new Set()
  for (const [index, path] of spine.entries()) {
    if (seen.has(path)) continue
    seen.add(path)
    const doc = xml(chapters[path])
    const body = doc.querySelector('body')
    if (!body) continue
    const heading = body.querySelector('h1,h2,h3') || doc.querySelector('title')
    add(chapterText(body), heading?.textContent.trim(), `Chapter ${index + 1}`)
  }
}

async function pdf(data, book, add) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false })
  try {
    const doc = await task.promise
    if (doc.numPages > 2000) throw new Error('PDFs must have at most 2,000 pages.')
    const permissions = await doc.getPermissions()
    if (permissions && !permissions.includes(pdfjs.PermissionFlag.COPY)) throw new Error(protectedBook)
    const { info } = await doc.getMetadata()
    book.title = info.Title?.trim() || book.title
    book.subtitle = info.Author?.trim() || book.subtitle
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const reader = page.streamTextContent().getReader()
      let text = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        for (const item of value.items) {
          if (typeof item.str !== 'string') continue
          text += item.str + (item.hasEOL ? '\n' : '')
          checkSize(text.length)
        }
      }
      page.cleanup()
      add(text, '', `Page ${n}`)
    }
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error(protectedBook)
    throw error
  } finally {
    await task.destroy()
  }
}

export async function extract(file, lang) {
  if (typeof lang !== 'string' || !Object.hasOwn(languages, lang)) throw new Error('Unsupported language.')
  if (file.size > 10 * mib) throw new Error('Choose a file up to 10 MB.')
  const ext = file.name.match(/\.(txt|md|epub|pdf)$/i)?.[1].toLowerCase()
  if (!ext) throw new Error('Choose a TXT, MD, EPUB or PDF file.')
  const book = { title: file.name.slice(0, -ext.length - 1).trim() || 'Untitled', subtitle: ext.toUpperCase(), lessons: [] }
  let total = 0
  function add(text, heading, reference) {
    checkSize(total += text.length)
    text = text.trim()
    let part = 0
    while (text) {
      if (book.lessons.length >= 3000) throw new Error('Books must contain at most 3,000 lessons.')
      const end = splitPoint(text)
      const number = book.lessons.length + 1
      const title = heading?.slice(0, 100) || reference
      book.lessons.push({
        title: title ? (part ? `${title} · ${part + 1}` : title) : `Lesson ${number}`,
        reference: reference || `Section ${number}`,
        [lang]: text.slice(0, end).trim(),
      })
      part++
      text = text.slice(end).trimStart()
    }
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (ext === 'pdf') await pdf(bytes, book, add)
  else if (ext === 'epub') epub(bytes, book, add)
  else plainText(bytes, ext === 'md', add)
  if (!book.lessons.length) throw new Error('No readable text found. Scanned books require OCR.')
  return book
}
