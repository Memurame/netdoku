import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import storageModule from '../electron/storage.cjs';

const { createStorage, resolvePath } = storageModule;
const setup = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'netdoku-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const open = () => createStorage({ configPath: path.join(dir, 'config', 'config.json'), defaultPath: path.join(dir, 'standard.json') });
  return { dir, open, s: open() };
};
const data = (note) => ({ format: 'netdoku', version: 1, vlans: [], devices: [], ips: [], note });
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const mode = (f) => fs.statSync(f).mode & 0o777;

test('Erster Start, speichern, Neustart, Tagessicherung', (t) => {
  const { dir, open, s } = setup(t);
  assert.equal(s.load().data, null);
  assert.throws(() => s.save(data('x')));
  const file = path.join(dir, 'neu', 'netz.json');
  s.setLocation('create', file);
  assert.equal(mode(file), 0o600);
  s.load();
  s.save(data('eins'));
  s.save(data('zwei'));
  assert.equal(open().load().data.note, 'zwei');
  const backups = fs.readdirSync(path.join(dir, 'neu', 'backups'));
  assert.equal(backups.length, 1);
  assert.match(backups[0], /^netz-\d{4}-\d\d-\d\d\.json$/);
  assert.equal(read(path.join(dir, 'neu', 'backups', backups[0])).note, undefined, 'Stand vor der ersten Änderung');
});

test('Speicherort wechseln', (t) => {
  const { dir, s } = setup(t);
  const [a, b, c] = ['a', 'b', 'c'].map((n) => path.join(dir, `${n}.json`));
  s.setLocation('create', a);
  s.load();
  s.save(data('eins'));
  s.setLocation('copy', b);
  assert.equal(s.load().data.note, 'eins');
  s.save(data('zwei'));
  assert.equal(read(a).note, 'eins', 'alte Datei bleibt');
  assert.throws(() => s.setLocation('copy', a), /bereits eine Datei/);
  assert.throws(() => s.setLocation('create', a), /bereits eine Datei/);
  assert.throws(() => s.setLocation('open', c), /nicht gefunden/);
  fs.writeFileSync(c, '{"a":1}');
  assert.throws(() => s.setLocation('open', c), /keine NetDoku-Datei/);
  fs.writeFileSync(c, '{kaputt');
  assert.throws(() => s.setLocation('open', c), /kein gültiges JSON/);
  assert.equal(s.dataPath(), b, 'Fehler ändern den Ort nicht');
  s.startWith(a);
  assert.equal(s.load().data.note, 'eins');
});

test('Fehlende oder fremd geänderte Datei wird nie überschrieben', (t) => {
  const { dir, open, s } = setup(t);
  const file = path.join(dir, 'a.json');
  s.setLocation('create', file);
  s.load();
  fs.writeFileSync(file, JSON.stringify(data('von aussen')));
  assert.throws(() => s.save(data('meins')), /ausserhalb/);
  assert.equal(read(file).note, 'von aussen');
  s.load();
  s.save(data('meins'));
  fs.renameSync(file, `${file}.weg`);
  assert.throws(() => s.save(data('x')), /nicht gefunden/);
  assert.match(open().load().error, /nicht gefunden/);
  assert.ok(!fs.existsSync(file));
});

test('Pfadangaben', (t) => {
  const { dir } = setup(t);
  assert.equal(resolvePath(dir), path.join(dir, 'netdoku.json'));
  assert.equal(resolvePath('~/x'), path.join(os.homedir(), 'x.json'));
  assert.equal(resolvePath('netz.json', dir), path.join(dir, 'netz.json'));
});

test('Vor dem Wechsel des Dateiformats bleibt der alte Stand erhalten', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-'));
  const file = path.join(dir, 'n.json');
  const old = JSON.stringify({ ...data('alt'), version: 1 });
  fs.writeFileSync(file, old);
  const s = createStorage({ configPath: path.join(dir, 'c.json'), defaultPath: file });
  s.setLocation('open', file);
  s.load();
  for (const note of ['a', 'b']) s.save({ ...data(note), version: 2 });
  const kept = fs.readdirSync(path.join(dir, 'backups')).filter((n) => n.includes('format1'));
  assert.equal(kept.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, 'backups', kept[0]), 'utf8'), old);
  fs.rmSync(dir, { recursive: true });
});
