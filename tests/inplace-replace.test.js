const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');

const entry = path.join(__dirname, '..', 'datastore-copier', 'src', 'datastore-utils.ts');
const build = buildSync({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    tsconfig: path.join(__dirname, '..', 'tsconfig.json'),
    write: false
});
const compiled = new Module(entry, module);
compiled.filename = entry;
compiled.paths = module.paths;
compiled._compile(build.outputFiles[0].text, entry);
const { replaceDatastoreRules, buildChunkedDatastoreFilterSets } = compiled.exports;

test('In-place substring replace updates matching nested strings and reports 0 for non-matching', () => {
    const matchingProps = {
        query: { stringValue: 'SELECT * FROM `old-proj.ds.tbl`' },
        nested: { entityValue: { properties: { note: { stringValue: 'uses old-proj' } } } }
    };
    const nonMatchingProps = {
        query: { stringValue: 'SELECT * FROM `other-proj.ds.tbl`' }
    };

    const count1 = replaceDatastoreRules(matchingProps, [{ field: '*', target: 'old-proj', replacement: 'new-proj' }]);
    const count2 = replaceDatastoreRules(nonMatchingProps, [{ field: '*', target: 'old-proj', replacement: 'new-proj' }]);

    assert.equal(count1, 2);
    assert.equal(matchingProps.query.stringValue, 'SELECT * FROM `new-proj.ds.tbl`');
    assert.equal(matchingProps.nested.entityValue.properties.note.stringValue, 'uses new-proj');
    assert.equal(count2, 0);
});

test('In-place replace subtab and chunked ID selection are wired in index.html and app.ts', () => {
    const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'datastore-copier', 'index.html'), 'utf8');
    const appSrc = fs.readFileSync(path.join(__dirname, '..', 'datastore-copier', 'src', 'app.ts'), 'utf8');

    assert.match(htmlSrc, /id="tab-ds-sub-replace"/);
    assert.match(htmlSrc, /id="ds-subview-replace"/);
    assert.match(htmlSrc, /id="ds-replace-project"/);
    assert.match(htmlSrc, /id="ds-replace-kind"/);
    assert.match(appSrc, /scanInPlaceReplace:/);
    assert.match(appSrc, /applyInPlaceReplace:/);

    const ids = Array.from({ length: 45 }, (_, i) => String(1000 + i)).join('\n');
    const sets = buildChunkedDatastoreFilterSets([{ prop: '__key__', op: 'IN', type: 'auto', val: ids }], 'Questions', 'single-proj');
    assert.equal(sets.length, 2);
});
