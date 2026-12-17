const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');

const root = path.dirname(require.resolve('../package.json'));
const file = 'src/components/FoldTransition.js';
const code = babel.transformSync(fs.readFileSync(path.join(root, file), 'utf8'), {
  filename: file,
  babelrc: false,
  configFile: false,
  plugins: ['@babel/plugin-transform-react-jsx', '@babel/plugin-transform-modules-commonjs'],
}).code;

const mod = { exports: {} };
vm.runInNewContext(code, {
  module: mod,
  exports: mod.exports,
  require: (name) => {
    if (name === 'react') return { useEffect() {}, useRef: (v) => ({ current: v }), useState: (v) => [v, () => {}] };
    if (name === 'react-native') return { Platform: { OS: 'ios' }, StyleSheet: { create: (s) => s, absoluteFill: {} } };
    if (name === '../theme/colors') return { primary: '#d51e1e' };
    throw new Error(`Unexpected import: ${name}`);
  },
});
const { getFoldState, getFoldTransition } = mod.exports;

let passed = 0;
const test = (name, fn) => {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
};

test('fold state for iPhone Duo, phones and tablets', () => {
  assert.equal(getFoldState(466, 678), 'folded'); // iPhone Duo outer display
  assert.equal(getFoldState(951, 669), 'open'); // iPhone Duo inner display
  assert.equal(getFoldState(402, 874), 'folded'); // iPhone 16 Pro
  assert.equal(getFoldState(874, 402), 'folded'); // iPhone 16 Pro rotated
  assert.equal(getFoldState(1032, 1376), 'open'); // iPad Pro 13"
  assert.equal(getFoldState(undefined, undefined), 'folded');
});

test('animation only when the device opens or closes', () => {
  assert.equal(getFoldTransition('folded', 'open'), 'unfold');
  assert.equal(getFoldTransition('open', 'folded'), 'fold');
  assert.equal(getFoldTransition('open', 'open'), null);
  assert.equal(getFoldTransition('folded', 'folded'), null);
  assert.equal(getFoldTransition(null, 'open'), null);
});

console.log(`\n${passed} passed, 0 failed`);
