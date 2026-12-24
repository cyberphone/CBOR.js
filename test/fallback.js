// Test of the Uint8Array fallbacks used when hex/base64 helpers are missing
import CBOR from '../npm/mjs/index.mjs';
import { assertTrue, success, fail, checkException } from './assertions.js';

// Simulate Node.js versions without the Uint8Array helpers (issue #4).
let nativeFromHex = Uint8Array.fromHex;
let nativeToHex = Uint8Array.prototype.toHex;
let nativeFromBase64 = Uint8Array.fromBase64;
let nativeToBase64 = Uint8Array.prototype.toBase64;

function withoutHelpers(run) {
  Uint8Array.fromHex = undefined;
  Uint8Array.prototype.toHex = undefined;
  Uint8Array.fromBase64 = undefined;
  Uint8Array.prototype.toBase64 = undefined;
  try {
    run();
  } finally {
    Uint8Array.fromHex = nativeFromHex;
    Uint8Array.prototype.toHex = nativeToHex;
    Uint8Array.fromBase64 = nativeFromBase64;
    Uint8Array.prototype.toBase64 = nativeToBase64;
  }
}

withoutHelpers(() => {
  assertTrue("bytesToString", CBOR.Bytes(new Uint8Array([1, 2])).toString() == "h'0102'");
  assertTrue("hexParse", CBOR.fromDiagnostic("h'0aFF'").getBytes().join() == "10,255");
  assertTrue("base64Parse", CBOR.fromDiagnostic("b64'AQID'").getBytes().join() == "1,2,3");
  assertTrue("base64UrlParse", CBOR.fromDiagnostic("b64'----'").getBytes().join() == "251,239,190");
  assertTrue("escapeParse", CBOR.fromDiagnostic('"\\u0041"').getString() == 'A');
  assertTrue("floatNotation", CBOR.decode(new Uint8Array([0xfa, 0x7f, 0x80, 0x00, 0x01])).toString() == "float'7f800001'");
  try {
    CBOR.decode(new Uint8Array([0xff]));
    fail("unsupportedTag");
  } catch (e) {
    assertTrue("unsupportedTagException", e instanceof CBOR.Exception);
    checkException(e, "Unsupported tag: 0xff");
  }
  try {
    CBOR.decode(new Uint8Array([0xfa, 0x3f, 0x80, 0x00, 0x00]));
    fail("nonDeterministic");
  } catch (e) {
    checkException(e, "Non-deterministic encoding of floating-point value: fa3f800000");
  }
  try {
    CBOR.fromDiagnostic("h'0g'");
    fail("badHex");
  } catch (e) {
    checkException(e, "Error in line 1");
  }
  try {
    CBOR.fromDiagnostic("b64'8/T19vf4?fr7/P3+/w'");
    fail("badBase64");
  } catch (e) {
    checkException(e, "Error in line 1");
  }
});

if (nativeFromHex) {
  assertTrue("restored", CBOR.Bytes(new Uint8Array([1, 2])).toString() == "h'0102'");
  assertTrue("restoredFromHex", Uint8Array.fromHex === nativeFromHex);
  assertTrue("restoredToHex", Uint8Array.prototype.toHex === nativeToHex);
  assertTrue("restoredFromBase64", Uint8Array.fromBase64 === nativeFromBase64);
  assertTrue("restoredToBase64", Uint8Array.prototype.toBase64 === nativeToBase64);
}

success();
