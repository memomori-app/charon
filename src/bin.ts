#!/usr/bin/env node
import { text } from 'node:stream/consumers'
import { main } from './cli.ts'

process.exitCode = await main(process.argv.slice(2), {
  stdin: () => text(process.stdin),
  stdinIsTerminal: process.stdin.isTTY === true,
  stdout: (output) => process.stdout.write(output),
  stderr: (output) => process.stderr.write(output),
})
