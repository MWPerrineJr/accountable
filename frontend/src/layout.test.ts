import { describe, expect, test } from 'vitest'

// Where code may live ("How the code is laid out" in docs/spec.md), so it can't slip unnoticed.
// Each business area has its own folder with its own api.ts. What any area needs is outside
// those folders, and never imports an area. The tests are held to this too.

/** It puts the app together, so it knows every area. */
const MAY_IMPORT_AREAS = ['App.tsx']

/** Each file's text, by its path from src. */
type Files = Record<string, string>

const SOURCE: Files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(['./**/*.{ts,tsx}', '!./layout.test.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).map(([path, text]) => [path.replace('./', ''), text]),
)

/** Found by their api.ts, so a later area is held to the rules too. */
function findAreas(files: Files): string[] {
  return Object.keys(files).flatMap((file) => /^([^/]+)\/api\.ts$/.exec(file)?.[1] ?? [])
}

/** The paths from src that a file imports, whether it wrote them as '@/…' or './…'. */
function importedPaths(file: string, text: string): string[] {
  const specifiers = [...text.matchAll(/\b(?:from|import|mock)\s*\(?\s*['"]([^'"]+)['"]/g)]
  return specifiers.flatMap(([, specifier]) => {
    if (specifier.startsWith('@/')) return specifier.slice(2)
    if (specifier.startsWith('.')) return new URL(specifier, `file:///${file}`).pathname.slice(1)
    return []
  })
}

/** Each import of an area by a file that's outside it and doesn't put the app together. */
function wrongImports(files: Files): string[] {
  const areas = findAreas(files)
  return Object.entries(files)
    .filter(([file]) => !MAY_IMPORT_AREAS.includes(file))
    .flatMap(([file, text]) => {
      const imported = new Set(importedPaths(file, text).map((path) => path.split('/')[0]))
      const others = areas.filter((area) => imported.has(area) && file.split('/')[0] !== area)
      return others.map((area) => `${file} imports ${area}`)
    })
}

test('only App.tsx imports an area', () => {
  expect(findAreas(SOURCE)).toEqual(['crm'])
  expect(wrongImports(SOURCE)).toEqual([])
  // The check is looking in the right place.
  expect(importedPaths('App.tsx', SOURCE['App.tsx'])).toContain('crm/pages/Dashboard')
})

describe('a wrong import is found', () => {
  const right: Files = {
    'api.ts': '',
    'crm/api.ts': "import { request } from '@/api'",
    'products/api.ts': "import { request } from '../api'",
  }

  test.each([
    ['lib/live.ts', "import { crmApi } from '@/crm/api'"],
    ['lib/live.ts', "import { crmApi } from '../crm/api'"],
    ['lib/live.ts', "import {\n  crmApi,\n  type Deal,\n} from '@/crm/api'"],
    ['lib/live.ts', "export * from '@/crm/api'"],
    ['lib/live.ts', "import '@/crm/api'"],
    ['lib/live.ts', "const crm = await import('@/crm/api')"],
    ['lib/live.test.ts', "vi.mock('@/crm/api')"],
    ['products/Products.tsx', "import { StageBadge } from '@/crm/components/Badges'"],
    ['products/Products.tsx', "import { StageBadge } from '../crm/components/Badges'"],
  ])('%s: %s', (file, text) => {
    expect(wrongImports(right)).toEqual([])
    expect(wrongImports({ ...right, [file]: text })).toEqual([`${file} imports crm`])
  })
})
