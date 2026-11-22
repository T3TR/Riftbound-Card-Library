// Every component's template compiles without warnings: catches invalid HTML nesting (a <tr>
// straight under <table>, a <div> inside a <p>, a <button> inside a <button>, ...) that Vite
// only reports when the page is opened in dev.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compileTemplate, parse } from 'vue/compiler-sfc';

const root = path.dirname(fileURLToPath(import.meta.url));
const vueFiles = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? vueFiles(p) : f.endsWith('.vue') ? [p] : [];
  });

describe('component templates', () => {
  const files = vueFiles(root);
  it('finds the components', () => expect(files.length).toBeGreaterThan(20));
  for (const file of files) {
    it(`${path.relative(root, file)} compiles without warnings`, () => {
      const { descriptor, errors } = parse(readFileSync(file, 'utf8'), { filename: file });
      expect(errors).toEqual([]);
      if (!descriptor.template) return;
      // compileTemplate returns the compiler's warnings (what Vite prints) as `tips`
      const out = compileTemplate({ source: descriptor.template.content, filename: file, id: 'x' });
      expect(out.errors.map(String)).toEqual([]);
      expect(out.tips).toEqual([]);
    });
  }
});
