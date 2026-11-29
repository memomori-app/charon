# Charon

Render Markdown as HTML in Node, a worker or the browser, and build docs sites
from a folder of Markdown.

[![npm](https://img.shields.io/npm/v/@memomori-app/charon)](https://www.npmjs.com/package/@memomori-app/charon)
[![license](https://img.shields.io/npm/l/@memomori-app/charon)](LICENSE)

```sh
npm install @memomori-app/charon
```

```ts
import { renderToHtml } from '@memomori-app/charon'

const html = await renderToHtml('# Hello\n\nSome **bold** text.')
```

```sh
charon build docs -o site
```

**Read the docs at [charon.memomori.app](https://charon.memomori.app).**

## Develop

```sh
pnpm install
pnpm build    # once, before you build a site from this repo
pnpm verify
```

The docs live in [`docs/`](docs).

## License

[MIT](LICENSE). See [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES) for the bundled
Tailwind CSS and JetBrains Mono files.
