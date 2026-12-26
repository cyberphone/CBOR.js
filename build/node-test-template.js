// Testing CBOR.js API
import CBOR from '../npm/mjs/index.mjs';

// Many tests use the "Uint8Array" hex/base64 methods which Node.js versions before 25 lack.
// CBOR.js is loaded before this code is executed and uses its own private fallbacks.
if (!Uint8Array.fromHex) {
  Uint8Array.fromHex = function(hex) {
    if (hex.length % 2 || /[^0-9a-fA-F]/.test(hex)) throw new SyntaxError("Bad hex");
    return new Uint8Array(Buffer.from(hex, 'hex'));
  };
  Uint8Array.prototype.toHex = function() {
    return Buffer.from(this).toString('hex');
  };
  // Only used for creating base64url without padding.
  Uint8Array.prototype.toBase64 = function() {
    return Buffer.from(this).toString('base64url');
  };
}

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
