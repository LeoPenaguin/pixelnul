import { expect, test } from 'vitest'
import { TemplateTool } from './templateTool.svelte'

test('refuses a change while there is no template', () => {
  const tool = new TemplateTool({
    half: () => ({ x: 320, y: 180 }),
    colors: () => ['#FFFFFF'],
    center: () => ({ x: 0, y: 0 }),
    announce: () => undefined,
    reveal: () => undefined,
  })
  expect(() => {
    tool.change({ x: 1 })
  }).toThrow('no template')
})
