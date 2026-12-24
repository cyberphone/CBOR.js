// Testing CBOR.js API
import CBOR from '../npm/mjs/index.mjs';

let failures = 0;
let test = 0;
let name = '';

function assertTrue(text, bool) {
  if (!bool) throw Error("Assertion: " + text);
}

function assertFalse(text, bool) {
  if (bool) throw Error("Assertion: " + text);
}

function fail(text) {
  throw Error("Fail: " + text);
}

function checkException(exception, expected, check_only) {
  if (exception.toString().includes(expected)) 
    return true
  if (!check_only)
    throw Error(`Expected '${expected}', got '${exception.toString()}'`)
  return false
}

function success() {
  console.log('Test ' + name + ' was successful');
}

// Fallbacks for Node.js versions without the Uint8Array hex/base64 helpers.
if (typeof Uint8Array.fromHex !== 'function') {
  const hexDigits = '0123456789abcdef';
  const hexValue = c => c >= 0x30 && c <= 0x39 ? c - 0x30 :
                        c >= 0x61 && c <= 0x66 ? c - 0x57 :
                        c >= 0x41 && c <= 0x46 ? c - 0x37 : -1;
  Uint8Array.fromHex = function(hex) {
    if (hex.length & 1) throw new SyntaxError('Invalid hex string');
    let bytes = new Uint8Array(hex.length >> 1);
    for (let i = 0; i < hex.length; i += 2) {
      let high = hexValue(hex.charCodeAt(i));
      let low = hexValue(hex.charCodeAt(i + 1));
      if (high < 0 || low < 0) throw new SyntaxError('Invalid hex string');
      bytes[i >> 1] = (high << 4) + low;
    }
    return bytes;
  };
  Uint8Array.prototype.toHex = function() {
    let hex = '';
    for (let i = 0; i < this.length; i++) {
      hex += hexDigits[this[i] >> 4] + hexDigits[this[i] & 0x0f];
    }
    return hex;
  };
}
if (typeof Uint8Array.fromBase64 !== 'function') {
  Uint8Array.fromBase64 = function(base64) {
    let padded = base64;
    if (!padded.includes('=')) {
      padded += '===='.substring(0, (4 - (padded.length % 4)) % 4);
    }
    let binary = atob(padded);
    let bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  };
  Uint8Array.prototype.toBase64 = function(options) {
    let binary = '';
    for (let i = 0; i < this.length; i++) {
      binary += String.fromCharCode(this[i]);
    }
    let base64 = btoa(binary);
    if (options && options.alphabet === 'base64url') {
      base64 = base64.replace(/\+/g, '-').replace(/\//g, '_');
    }
    if (options && options.omitPadding) {
      base64 = base64.replace(/=+$/, '');
    }
    return base64;
  };
}
let TESTS=[

];

function runTest() {
  test = 0;
  failures = 0;
  for (let test = 0; test < TESTS.length; test++) {
    name = TESTS[test].name;
    try {
      eval(TESTS[test].file);
    } catch (error) {
      failures++;
      console.log(name + " FAILED: " + error);
    }
  }
  if (failures) {
    console.log('There were ' + failures + ' errors');
  } else {
    console.log('PASSED');
  }
}

runTest();
