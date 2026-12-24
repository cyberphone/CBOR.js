// Test of the Uint8Array hex/base64 polyfills in cbor.js (issue #4).
// Run with: node test/fallback.mjs
//
// The native helpers are removed before cbor.js is loaded, which simulates
// Node.js versions that do not provide them.

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

delete Uint8Array.fromHex;
delete Uint8Array.prototype.toHex;
delete Uint8Array.fromBase64;
delete Uint8Array.prototype.toBase64;

const { default: CBOR } = await import('../npm/mjs/index.mjs');

function assertTrue(text, bool) {
  if (!bool) throw Error("Assertion: " + text);
}

function checkException(exception, expected) {
  if (!exception.toString().includes(expected))
    throw Error(`Expected '${expected}', got '${exception.toString()}'`);
}

function checkCbor() {
  assertTrue("fromHex", typeof Uint8Array.fromHex == 'function');
  assertTrue("toHex", typeof Uint8Array.prototype.toHex == 'function');
  assertTrue("fromBase64", typeof Uint8Array.fromBase64 == 'function');
  assertTrue("toBase64", typeof Uint8Array.prototype.toBase64 == 'function');
  assertTrue("hexRoundTrip", Uint8Array.fromHex('0aFF').toHex() == '0aff');
  assertTrue("base64Url", new Uint8Array([1, 2, 3]).toBase64({alphabet: 'base64url', omitPadding: true}) == 'AQID');
  assertTrue("bytesToString", CBOR.Bytes(new Uint8Array([1, 2])).toString() == "h'0102'");
  assertTrue("hexParse", CBOR.fromDiagnostic("h'0aFF'").getBytes().join() == "10,255");
  assertTrue("base64Parse", CBOR.fromDiagnostic("b64'AQID'").getBytes().join() == "1,2,3");
  assertTrue("base64UrlParse", CBOR.fromDiagnostic("b64'----'").getBytes().join() == "251,239,190");
  assertTrue("escapeParse", CBOR.fromDiagnostic('"\\u0041"').getString() == 'A');
  assertTrue("floatNotation", CBOR.decode(new Uint8Array([0xfa, 0x7f, 0x80, 0x00, 0x01])).toString() == "float'7f800001'");
  try {
    CBOR.decode(new Uint8Array([0xff]));
    throw Error('Fail: unsupportedTag');
  } catch (e) {
    assertTrue("unsupportedTagException", e instanceof CBOR.Exception);
    checkException(e, "Unsupported tag: 0xff");
  }
  try {
    CBOR.decode(new Uint8Array([0xfa, 0x3f, 0x80, 0x00, 0x00]));
    throw Error('Fail: nonDeterministic');
  } catch (e) {
    checkException(e, "Non-deterministic encoding of floating-point value: fa3f800000");
  }
  try {
    CBOR.fromDiagnostic("h'0g'");
    throw Error('Fail: badHex');
  } catch (e) {
    checkException(e, "Error in line 1");
  }
  try {
    CBOR.fromDiagnostic("b64'8/T19vf4?fr7/P3+/w'");
    throw Error('Fail: badBase64');
  } catch (e) {
    checkException(e, "Error in line 1");
  }
}

checkCbor();

// The CommonJS build is generated from the same source, so check it too.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cjs = `
  delete Uint8Array.fromHex;
  delete Uint8Array.prototype.toHex;
  delete Uint8Array.fromBase64;
  delete Uint8Array.prototype.toBase64;
  const CBOR = require(${JSON.stringify(path.join(root, 'npm', 'cjs', 'index.cjs'))});
  for (const name of ['fromHex', 'fromBase64']) {
    if (typeof Uint8Array[name] !== 'function') throw Error('CJS ' + name + ' missing');
  }
  for (const name of ['toHex', 'toBase64']) {
    if (typeof Uint8Array.prototype[name] !== 'function') throw Error('CJS ' + name + ' missing');
  }
  if (CBOR.Bytes(new Uint8Array([1, 2])).toString() !== "h'0102'") throw Error('CJS bytesToString');
  if (CBOR.fromDiagnostic("h'0aFF'").getBytes().join() !== '10,255') throw Error('CJS hexParse');
  if (CBOR.fromDiagnostic("b64'----'").getBytes().join() !== '251,239,190') throw Error('CJS base64UrlParse');
`;
execFileSync(process.execPath, ['-e', cjs], { cwd: root, stdio: 'inherit' });

console.log('Test fallback.mjs was successful');
