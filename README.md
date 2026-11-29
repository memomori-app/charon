# @memomori-app/charon

Charon renders Markdown as an HTML string in Node, a worker or the browser. It
needs no DOM. It also builds docs sites from a folder of Markdown.

Docs: https://charon.memomori.app.

```sh
npm install @memomori-app/charon
```

```ts
import { renderToHtml } from '@memomori-app/charon'

const html = await renderToHtml('# Hello\n\nSome **bold** text.')
```

Import `@memomori-app/charon/styles.css` and wrap the HTML in
`<article class="charon">` to style it. The parser keeps raw HTML, so sanitize
the output before you show text from users.

```sh
charon build docs -o site
```

That turns every `.md` file under `docs/` into a page with a sidebar, search,
anchor links and a Markdown copy.

## Develop

The docs live in `docs/`, and `charon build` builds them.

`pnpm run build` compiles `src` to `dist` with `tsc`, and bundles the docs
script into `dist/docs.js` for `charon build`. Run it once before you build a
site from this repo. Inside the repo, the exports and the bin point at the
TypeScript source, which Node and Vite load as is. `publishConfig` swaps them
for `dist` when you pack the package.

## License

MIT. `typography.css` and `reset.css` come from Tailwind CSS, and the shipped
JetBrains Mono is under the SIL Open Font License 1.1. See
`THIRD-PARTY-NOTICES`.
