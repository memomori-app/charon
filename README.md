# Charon

The Markdown renderer behind [MemoMori](https://memomori.app). To build a docs
site from a folder of Markdown, use [Elysium](https://github.com/memomori-app/elysium).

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
charon notes.md --page -o notes.html
```

**Read the docs at [charon.zerousers.com](https://charon.zerousers.com).**

## Develop

```sh
pnpm install
pnpm build    # before building Elysium against this checkout
pnpm verify
```

The docs live in [`docs/`](docs).

## Contributions

This repository does not accept contributions. Please
[open an issue](https://github.com/memomori-app/charon/issues) instead of a pull request.

It is a copy: the source lives in MemoMori's own repository.

## License

[MIT](LICENSE). See [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES) for the bundled
Tailwind CSS files.
