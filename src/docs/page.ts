import { ParseError, Template, TemplateError } from '@memomori-app/obol'
import { CharonError } from '../errors.ts'
import { escapeHtml } from '../escape-html.ts'
import type { Heading } from '../heading-links.ts'
import { searchLabels, themeLabels, type Labels } from './labels.ts'
import { fileRouteOf, routeOf, type Site } from './site.ts'

function labelOf(site: Site, slug: string): string {
  const page = site.pages.get(slug)!
  return page.nav ?? page.title
}

export function searchRouteOf(base: string): string {
  return fileRouteOf(base, 'search-index.json')
}

const icon = (name: string, body: string) =>
  `<svg data-charon-docs-theme-icon="${name}" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`

const THEME_ICONS = [
  icon(
    'system',
    '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  ),
  icon(
    'light',
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  ),
  icon('dark', '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'),
].join('')

export function navHtml(site: Site, current: string, labels: Labels): string {
  const groups = site.sections
    .map(({ title, pages }) =>
      [
        '<div class="charon-docs-nav-group">',
        title ? `<p class="charon-docs-label">${escapeHtml(title)}</p>` : '',
        '<ul>',
        ...pages.map(
          (slug) =>
            `<li><a href="${routeOf(site.base, slug)}"${slug === current ? ' aria-current="page"' : ''}>${escapeHtml(labelOf(site, slug))}</a></li>`,
        ),
        '</ul>',
        '</div>',
      ].join(''),
    )
    .join('')
  const search = `<button type="button" data-charon-docs-search="${searchRouteOf(site.base)}" data-charon-docs-labels="${escapeHtml(JSON.stringify(searchLabels(labels)))}" class="charon-docs-search-button"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg><span>${escapeHtml(labels.search)}</span><kbd>⌘K</kbd></button>`
  const theme = `<button type="button" data-charon-docs-theme="${escapeHtml(JSON.stringify(themeLabels(labels)))}" aria-label="${escapeHtml(labels.themeSystem)}" title="${escapeHtml(labels.themeSystem)}" class="charon-docs-theme-button">${THEME_ICONS}</button>`
  const tools = `<div class="charon-docs-tools">${search}${theme}</div>`
  const docs = escapeHtml(labels.docs)
  return [
    '<div class="charon-docs-phone">',
    tools,
    '<details class="charon-docs-menu">',
    `<summary>${escapeHtml(labels.menu)}</summary>`,
    `<nav aria-label="${docs}">${groups}</nav>`,
    '</details>',
    '</div>',
    `<div class="charon-docs-nav">${search}<nav aria-label="${docs}" class="charon-docs-nav-pages">${groups}</nav><div class="charon-docs-nav-footer">${theme}</div></div>`,
  ].join('')
}

export function stepsHtml(site: Site, current: string, labels: Labels): string {
  const at = site.order.indexOf(current)
  if (at < 0) return ''
  const step = (slug: string | undefined, label: string, name: string) =>
    slug === undefined
      ? '<span></span>'
      : `<a href="${routeOf(site.base, slug)}" data-charon-docs-step="${name}" class="charon-docs-step"><span class="charon-docs-label">${escapeHtml(label)}</span><span class="charon-docs-step-title">${escapeHtml(labelOf(site, slug))}</span></a>`
  return [
    `<nav aria-label="${escapeHtml(labels.moreDocs)}" class="charon-docs-steps">`,
    step(site.order[at - 1], labels.previous, 'previous'),
    step(site.order[at + 1], labels.next, 'next'),
    '</nav>',
  ].join('')
}

export function contentsHtml(
  headings: Heading[],
  labels: Labels,
  minHeadings = 3,
): {
  inline: string
  aside: string
} {
  const tops = headings.filter((heading) => heading.level === 2)
  if (tops.length < minHeadings)
    return {
      inline: '',
      aside: '<div class="charon-docs-contents-empty"></div>',
    }
  const link = ({ id, text }: Heading) => `<a href="#${id}">${text}</a>`
  const spy = ({ id, text }: Heading) =>
    `<a href="#${id}" data-charon-docs-spy>${text}</a>`
  const nested = headings.some((heading) => heading.level === 3)
  const groups = tops.map((top) => {
    const from = headings.indexOf(top)
    const next = headings.findIndex((h, i) => i > from && h.level === 2)
    return { top, subs: headings.slice(from + 1, next < 0 ? undefined : next) }
  })
  const label = escapeHtml(labels.onThisPage)
  const title = `<p class="charon-docs-label">${label}</p>`
  const items = groups.map(({ top, subs }) =>
    nested
      ? `<li><span>${link(top)}</span><ul>${subs.map((sub) => `<li>${link(sub)}</li>`).join('')}</ul></li>`
      : `<li>${link(top)}</li>`,
  )
  const stacked = groups.map(
    ({ top, subs }) =>
      `<li>${spy(top)}${subs.length ? `<ul>${subs.map((sub) => `<li>${spy(sub)}</li>`).join('')}</ul>` : ''}</li>`,
  )
  return {
    inline: [
      `<nav aria-label="${label}" class="not-prose charon-docs-contents charon-docs-contents-inline${nested ? ' charon-docs-contents-nested' : ''}">`,
      title,
      `<ul>${items.join('')}</ul>`,
      '</nav>',
    ].join(''),
    aside: [
      `<nav aria-label="${label}" class="charon-docs-contents charon-docs-contents-aside">`,
      title,
      `<ul>${stacked.join('')}</ul>`,
      '</nav>',
    ].join(''),
  }
}

const dateFormats = new Map<string, Intl.DateTimeFormat>()

function dateFormat(lang: string): Intl.DateTimeFormat {
  let format = dateFormats.get(lang)
  if (!format) {
    format = new Intl.DateTimeFormat(lang, {
      dateStyle: 'long',
      timeZone: 'UTC',
    })
    dateFormats.set(lang, format)
  }
  return format
}

export function updatedHtml(
  updated: string | undefined,
  labels: Labels,
  lang: string,
): string {
  if (!updated) return ''
  const shown = dateFormat(lang).format(new Date(`${updated}T00:00:00Z`))
  return `<p class="charon-docs-updated">${escapeHtml(labels.lastUpdated)} <time datetime="${updated}">${shown}</time></p>`
}

const MARKDOWN_ICON =
  '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M22.27 19.385H1.73A1.73 1.73 0 0 1 0 17.655V6.345a1.73 1.73 0 0 1 1.73-1.73h20.54A1.73 1.73 0 0 1 24 6.345v11.308a1.73 1.73 0 0 1-1.73 1.731zM5.769 15.923v-4.5l2.308 2.885 2.307-2.885v4.5h2.308V8.078h-2.308l-2.307 2.885-2.308-2.885H3.46v7.847zM21.232 12h-2.309V8.077h-2.307V12h-2.308l3.461 4.039z"/></svg>'

export function markdownLinkHtml(href: string, labels: Labels): string {
  return `<a href="${escapeHtml(href)}" class="charon-docs-markdown not-prose" target="_blank" rel="noopener">${MARKDOWN_ICON}${escapeHtml(labels.viewMarkdown)}</a>`
}

export function pageTemplate(
  text: string,
  name: string,
  placeholders: readonly string[],
): Template {
  try {
    return new Template(name).option('missingkey=error').parse(text)
  } catch (error) {
    if (!(error instanceof TemplateError)) throw error
    const bare =
      error instanceof ParseError ? error.undefinedFunction : undefined
    const hint =
      bare !== undefined && placeholders.includes(bare)
        ? `; write {{.${bare}}}: a placeholder starts with a dot`
        : ''
    throw new CharonError(error.message + hint, { cause: error })
  }
}

export function fillTemplate(
  template: Template,
  values: Record<string, string>,
): string {
  try {
    return template.execute(values)
  } catch (error) {
    if (!(error instanceof TemplateError)) throw error
    const known = Object.keys(values)
      .map((name) => `{{.${name}}}`)
      .join(', ')
    throw new CharonError(`${error.message}; the template can use ${known}`, {
      cause: error,
    })
  }
}
