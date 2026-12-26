import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFrontmatter, parseJsonc, parseToml, asList, firstParagraph } from '../core/parsers';

test('parseFrontmatter reads scalars, inline lists, block lists and booleans', () => {
  const { data, body } = parseFrontmatter('---\nname: "x"\ntools: [a, "b"]\nskills:\n  - one\n  - two\nflag: true\ndescription: >\n  long\n  text\n---\nHello\n');
  assert.equal(data.name, 'x');
  assert.deepEqual(data.tools, ['a', 'b']);
  assert.deepEqual(data.skills, ['one', 'two']);
  assert.equal(data.flag, true);
  assert.equal(data.description, 'long text');
  assert.equal(body.trim(), 'Hello');
});

test('parseFrontmatter returns the whole text when there is no frontmatter', () => {
  assert.deepEqual(parseFrontmatter('# Title\n').data, {});
});

test('asList accepts comma separated strings', () => {
  assert.deepEqual(asList('Read, Grep'), ['Read', 'Grep']);
});

test('firstParagraph skips headings', () => {
  assert.equal(firstParagraph('# Title\n\nFirst line\nsecond line\n\nOther'), 'First line second line');
});

test('parseJsonc tolerates comments and trailing commas but keeps urls in strings', () => {
  const value = parseJsonc('// c\n{ "a": "http://x//y", /* b */ "b": [1,], }') as Record<string, unknown>;
  assert.equal(value.a, 'http://x//y');
  assert.deepEqual(value.b, [1]);
});

test('parseToml reads tables and values', () => {
  const tables = parseToml('name = "top"\n[mcp_servers.docs]\ncommand = "x"\nargs = ["a", "b"]\n[mcp_servers."my srv"]\nurl = "https://e.com"\n');
  assert.equal(tables[''].name, 'top');
  assert.deepEqual(tables['mcp_servers.docs'].args, ['a', 'b']);
  assert.equal(tables['mcp_servers.my srv'].url, 'https://e.com');
});
