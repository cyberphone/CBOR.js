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

{name:'base64.js',
file:String.raw`// Testing the B64U/B64 converters

function compareArrays(a, b) {
  let minIndex = Math.min(a.length, b.length);
  for (let i = 0; i < minIndex; i++) {
    let diff = a[i] - b[i];
  }
  return a.length - b.length;
}

let bin = new Uint8Array(256);
for (let i = 0; i < bin.length; i++) {
  bin[i] = i;
}
let b64U = bin.toBase64({alphabet: 'base64url', omitPadding: true});
// console.log(b64U);
// b64'' is "permissive" and takes Base64Url as well...
assertFalse("cmp1", compareArrays(bin, CBOR.fromDiagnostic("b64'" + b64U + "'").getBytes()));

// This is what "btoa" returns for bin:
let b64 = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissL\
S4vMDEyMzQ1Njc4OTo7PD0+P0BBQkNERUZHSElKS0xNTk9QUVJTVFVWV1hZWltcXV5fYGFiY\
2RlZmdoaWprbG1ub3BxcnN0dXZ3eHl6e3x9fn+AgYKDhIWGh4iJiouMjY6PkJGSk5SVlpeYm\
ZqbnJ2en6ChoqOkpaanqKmqq6ytrq+wsbKztLW2t7i5uru8vb6/wMHCw8TFxsfIycrLzM3Oz\
9DR0tPU1dbX2Nna29zd3t/g4eLj5OXm5+jp6uvs7e7v8PHy8/T19vf4+fr7/P3+/w==';

// b64'' is "permissive" and takes Base64 with padding as well...
assertFalse("cmp2", compareArrays(bin, CBOR.fromDiagnostic("b64'" + b64 + "'").getBytes()));

// Zero data is compliant
assertFalse("cmp3", compareArrays(CBOR.fromDiagnostic("b64''").getBytes(), new Uint8Array()));

['8/T19vf4+fr7/P3+/w=', '8/T19vf4?fr7/P3+/w'].forEach(value => {
  try {
    CBOR.fromDiagnostic("b64'" + value + "'");
    fail("Shouldn't");
  } catch(e) {
    checkException(e, 'Error in line 1');
  }
});

success();
`}
,
{name:'check-for-unread.js',
file:String.raw`// Testing unread elements operations

function oneTurn(statement, access, message) {
    // console.log(":" + statement);
    let shouldFail = message !== undefined;
    let error = "";
    let res = eval(statement);
    try {
        res.checkForUnread();
        assertTrue(statement, !access && !shouldFail);
    } catch (e) {
        error = e.toString();
        // console.log(statement + " " + error);
        assertTrue(statement, access || shouldFail);
        checkException(e, "never read");
    }
    if (access) {
        try {
            eval("res." + access);
            res.checkForUnread();
            assertFalse(statement, shouldFail);
        } catch (e) {
            error = e.toString();
            // console.log(statement + " " + error);
            assertTrue(statement, shouldFail);
            checkException(e, "never read");
        }
    }
    if (shouldFail && !error.includes(message)) {
        fail("not" + message + error);
    }
}

const MAP_KEY_1 = CBOR.Int(1);
const MAP_KEY_2 = CBOR.Int(2);

oneTurn("CBOR.Array()", null);
oneTurn("CBOR.Map()", null);
oneTurn("CBOR.Tag(45, CBOR.Map())", "get()");

oneTurn("CBOR.Tag(45, CBOR.Map().set(MAP_KEY_1, CBOR.Int(6)))", "get().get(MAP_KEY_1)",
    "Map key 1 with argument Int with value=6 was never read");

oneTurn("CBOR.Tag(45, CBOR.Map().set(MAP_KEY_1, CBOR.Int(6)))", "get().get(MAP_KEY_1).getInt64()");
oneTurn("CBOR.Array().add(CBOR.Tag(45, CBOR.Map()))", "get(0)",
    "Tag object 45 of type Map with value={} was never read");

oneTurn("CBOR.Array().add(CBOR.Tag(45, CBOR.Map()))", "get(0).get()");

oneTurn("CBOR.Array().add(CBOR.Tag(45, CBOR.Int(6)))", "get(0).get()",
    "Tag object 45 of type Int with value=6 was never read");

oneTurn("CBOR.Array().add(CBOR.Tag(45, CBOR.Int(6)))", "get(0).get().getInt64()");

oneTurn("CBOR.Array().add(CBOR.String('Hi!'))", "get(0)",
    "Array element of type String with value=\"Hi!\" was never read");

oneTurn("CBOR.Array().add(CBOR.Int(6))", "get(0).getInt64()");

oneTurn("CBOR.Map().set(MAP_KEY_1, CBOR.Array())", null,
    "Map key 1 with argument Array with value=[] was never read");

oneTurn("CBOR.Map().set(MAP_KEY_1, CBOR.Array())", "get(MAP_KEY_1)");

oneTurn("CBOR.Tag(45, CBOR.Map().set(MAP_KEY_1, CBOR.Int(6)))", "get().get(MAP_KEY_1).getInt64()");

oneTurn("CBOR.Array().add(CBOR.Array())", "get(0)");

oneTurn("CBOR.Array().add(CBOR.Array())", null,
    "Array element of type Array with value=[] was never read");

oneTurn("CBOR.Array().add(CBOR.Array())", "scan()");

oneTurn("CBOR.Int(6)", "getInt64()");

oneTurn("CBOR.Simple(8)", "getSimple()");

// Date time specials
oneTurn("CBOR.Tag(0, CBOR.String(\"2025-02-20T14:09:08Z\"))",
        "get()",
        "Tag object 0 of type String with value=\"2025-02-20T14:09:08Z\" was never read");

oneTurn("CBOR.Tag(0, CBOR.String(\"2025-02-20T14:09:08Z\"))",
        "getDateTime()");

// COTX
oneTurn("CBOR.Tag(1010, CBOR.Array().add(CBOR.String(\"uri\")).add(CBOR.Map()))", "get()",
        "Array element of type Map with value={} was never read");

let res = CBOR.Tag(1010, CBOR.Array().add(CBOR.String("uri")).add(CBOR.Boolean(true)));
assertTrue("String problems", res.cotxId == "uri");
assertTrue("Object problems", res.cotxObject.getBoolean() == true);
res.checkForUnread();

res = CBOR.Tag(1010, CBOR.Array().add(CBOR.String("uri")).add(CBOR.Map()));
assertTrue("String problems", res.cotxId == "uri");
assertTrue("Map problems", res.cotxObject.toDiagnostic(false) == "{}");
res.checkForUnread();

oneTurn("CBOR.Array().add(CBOR.Array())", "scan()");

// a slightly more elaborate example
res = CBOR.Map().set(MAP_KEY_2, CBOR.Array()).set(MAP_KEY_1, CBOR.String("Hi!"));
res.get(MAP_KEY_2).add(CBOR.Int(700));
assertTrue("integer problems", res.get(MAP_KEY_2).get(0).getInt64() == 700);
assertTrue("String problems", res.get(MAP_KEY_1).getString() == "Hi!");
res.checkForUnread(); // all is 

const MAP_KEY_3 = CBOR.Array().add(CBOR.Int(5)).add(CBOR.Map())
oneTurn("CBOR.Map().set(MAP_KEY_3, CBOR.String('Hi!'))", null,
    "Map key [5,{}] with argument String with value=\"Hi!\" was never read")

oneTurn("CBOR.Map().set(MAP_KEY_3, CBOR.String('Hi!'))", "get(MAP_KEY_3).getString()")


success();
`}
,
{name:'clone.js',
file:String.raw`// Testing the "clone()" and "equals() methods

let object = CBOR.Map()
                 .set(CBOR.Int(2), CBOR.Array()
                                       .add(CBOR.Boolean(false)));
assertTrue("clone+equals", object.equals(object.clone()));
let copy = object.clone().set(CBOR.Int(1), CBOR.String("Hi"));
assertFalse("copy+equals+clone", copy.equals(object));

success();
`}
,
{name:'cotx.js',
file:String.raw`// Testing the COTX identifier

function oneTurn(hex, dn, ok) {
  try {
    let object = CBOR.decode(Uint8Array.fromHex(hex));
    assertTrue("Should not execute", ok);
    if (object.toString() != dn.toString() || !object.equals(CBOR.decode(object.encode()))) {
      throw Error("non match:" + dn + " " + object.toString());
    }
  } catch (e) {
    if (ok) console.log(e.toString());
    assertFalse("Must succeed", ok);
  }
}

oneTurn('d903f2623737', '1010("77")', false);
oneTurn('d903f281623737', '1010(["77"])', false);
oneTurn('d903f28206623737', '1010([6, "77"])', false);
oneTurn('d903f28262373707', '1010(["77", 7])', true);

const t = CBOR.Tag(1010, CBOR.Array().add(CBOR.String("uri")).add(CBOR.Array().add(CBOR.Map())));
assertTrue("Object", t.cotxObject.get(0).toString() == "{}");
t.checkForUnread();
assertTrue("objectId", t.cotxId == "uri");  // cotxId is excluded from the checkForUnread() test.
assertTrue("COTX", t.equals(
  CBOR.Tag.createCotxTag("uri", CBOR.Array().add(CBOR.Map()))));

success();
`}
,
{name:'diagnostic.js',
file:String.raw`// Testing "diagnostic notation"

function oneTurn(cborText, ok, compareWithOrNull) {
  try {
    let compareText = compareWithOrNull ? compareWithOrNull : cborText;
    let result = CBOR.fromDiagnostic(cborText);
    assertTrue("Should not", ok);
    let sequence = CBOR.fromDiagnosticSeq(cborText);
    if (result.toString() != compareText) {
      throw Error("input:\n" + cborText + "\nresult:\n" + result);
    }
    assertTrue("seq", sequence.length == 1);
    if (sequence[0].toString() != compareText) {
      throw Error("input:\n" + cborText + "\nresult:\n" + result);
    }
  } catch (error) {
    assertFalse("Err: " + error, ok);
  }
}

function oneBinaryTurn(diag, hex) {
  assertTrue("bin", CBOR.fromDiagnostic(diag).encode().toHex() == hex);
}

oneTurn("2", true, null);
oneTurn("2.0", true, null);
oneTurn("123456789012345678901234567890", true, null);
oneTurn("Infinity", true, null);
oneTurn("-Infinity", true, null);
oneTurn("NaN", true, null);
oneTurn("0.0", true, null);
oneTurn("-0.0", true, null);
oneTurn('{\n  4: "hi"\n}', true, null);
oneTurn('[4, true, false, null]', true, null);
oneTurn('"next\nline\r\\\ncont\r\nk"', true, '"next\\nline\\ncont\\nk"');
oneTurn('{1:<<  5   ,   7   >>}', true, "{\n  1: h'0507'\n}");
oneTurn('<<[3.0]>>', true, "h'81f94200'");
oneTurn('0b100_000000001', true, "2049");
oneTurn('4.0e+500', false, null);
oneTurn('4.0e+5', true, "400000.0");
oneTurn('"missing', false, null);
oneTurn('simple(21)', true, 'true');
oneTurn('simple(59)', true, 'simple(59)');
oneBinaryTurn('"\\ud800\\udd51"', "64f0908591");
oneBinaryTurn("'\\u20ac'", "43e282ac");
oneBinaryTurn('"\\"\\\\\\b\\f\\n\\r\\t"', "67225c080c0a0d09");

let cborObject = CBOR.decode(Uint8Array.fromHex('a20169746578740a6e6578740284fa3380000147a10564646\
17461a1f5f4c074323032332d30362d30325430373a35333a31395a'));

let cborText = '{\n' +
'  1: "text\\nnext",\n' +
'  2: [\n' +
'    5.960465188081798e-8,\n' +
'    h\'a1056464617461\',\n' +
'    {\n' +
'      true: false\n' +
'    },\n' +
'    0("2023-06-02T07:53:19Z")\n' +
'  ]\n' +
'}';

assertTrue("pretty", cborObject.toDiagnostic(true) == cborText);
assertTrue("oneline", cborObject.toDiagnostic(false) == 
                   cborText.replaceAll('\n', '').replaceAll(' ',''));
assertTrue("parse", CBOR.fromDiagnostic(cborText).equals(cborObject));
let sequence = CBOR.fromDiagnosticSeq('45,{4:7}');
assertTrue("seq2", sequence.length == 2);
assertTrue("seq3", sequence[0].getInt32() == 45);
assertTrue("seq4", sequence[1].equals(CBOR.Map().set(CBOR.Int(4),CBOR.Int(7))));

try {
  CBOR.fromDiagnostic("float'000000'");
  fail("bugf");
} catch (e) {
  checkException(e, 'Argument must be a 16, 32, or 64-bit floating');
}

success();
`}
,
{name:'float.js',
file:String.raw`// Test program for floating-point "edge cases"

function toBigInt(byteArray) {
  let value = 0n;
  byteArray.forEach(byte => {
    value <<= 8n;
    value += BigInt(byte);
  });
  return value;
}

function fromBigInt(bigint) {
  let array = [];
  do {
    array.push(Number(bigint & 0xffn));
  } while (bigint >>= 8n);
  return new Uint8Array(array.reverse());
}

function addArrays(a, b) {
  let result = new Uint8Array(a.length + b.length);
  result.set(a);
  result.set(b, a.length);
  return result;
}

function overflow(decodedValue, length) {
  let test = 'decodedValue.getFloat' + length + '()';
  try {
    eval(test);
    assertTrue("Should fail", false);
  } catch (e) {
    checkException(e, 'Value out of range for "Float');
  }  
}

function shouldpass(decodedValue, value, length, valueText) {
  assertTrue("p1", decodedValue.toString() == valueText);
  let test = 'decodedValue.getFloat' + length + '()';
  let float = eval(test);
  assertTrue("p2", float == value);
  if (length == "64") {
    test = 'decodedValue.getExtendedFloat' + length + '()';
    float = eval(test);
    assertTrue("p3", float == value);
  }
}

function oneTurn(valueText, expected) {
  let value = Number(valueText);
  if (Number.isFinite(value)) {
    try {
      CBOR.NonFinite(value);
      fail("f1");
    } catch (e) {
      checkException(e, "bigint");
    }
    let cbor = CBOR.Float(value).encode();
    assertTrue("f3", cbor.toHex() == expected);
    let decodedValue = CBOR.decode(cbor);
    switch (cbor.length) {
      case 3:
        shouldpass(decodedValue, value, "16", valueText);
        shouldpass(decodedValue, value, "32", valueText);
        shouldpass(decodedValue, value, "64", valueText);
        break;

      case 5:
        shouldpass(decodedValue, value, "32", valueText);
        shouldpass(decodedValue, value, "64", valueText);
        overflow(decodedValue, "16");
        break;

      case 9:
        shouldpass(decodedValue, value, "64", valueText);
        overflow(decodedValue, "16");
        overflow(decodedValue, "32");
        break;

      default:
        fail("No such length");
    }
  } else {
    try {
      CBOR.Float(value);
      fail('Should not execute');
    } catch (e) {
        checkException(e, "Not permitted: 'NaN/Infinity'");
    }
    let decodedValue = CBOR.Float.createExtendedFloat(value);
    assertTrue("nf2", decodedValue.getExtendedFloat64().toString() == value.toString());
    assertTrue("nf3", decodedValue.toString() == value.toString());
    let cbor = decodedValue.encode();
    assertTrue("nf4", cbor.toHex() == expected);
    assertTrue("nf5", CBOR.decode(cbor).equals(decodedValue));
    let buf = new Uint8Array(8);
    new DataView(buf.buffer, 0, 8).setFloat64(0, value, false);
    assertTrue("nf6", decodedValue.getNonFinite64() == toBigInt(buf));
  }
  assertTrue("d10", CBOR.Float.createExtendedFloat(value).encode().toHex() == expected);
}

const inNanWithPayload = new Uint8Array([0x7f, 0xf8, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00]);

let value = new DataView(inNanWithPayload.buffer, 0, 8).getFloat64(0, false);
    
let outNanWithPayload = new Uint8Array(8);
new DataView(outNanWithPayload.buffer, 0, 8).setFloat64(0, value, false);

let supportNanWithPayloads = true;
for (let q = 0; q < 8; q++) {
  if (inNanWithPayload[q] != outNanWithPayload[q]) {
  //  console.log(outNanWithPayload.toString());
    console.log('This implementation does not support NaN with payloads');
    supportNanWithPayloads = false;
    break;
  }
}

function payloadOneTurn(payload, hex, dn) {
  dn = dn == null ? "float'" + hex.substring(2) + "'" : dn;
  let cbor = CBOR.NonFinite.createPayload(payload).encode();
  let object = CBOR.decode(cbor);
  assertTrue("plo1", object instanceof CBOR.NonFinite);
  let nonFinite = object;
  assertTrue("plo2", nonFinite.getPayload() == payload);
  assertTrue("plo3", cbor.toHex() == hex);
  assertTrue("plo4", nonFinite.toString() == dn);
  assertTrue("plo5", nonFinite.getNonFinite() == toBigInt(Uint8Array.fromHex(hex.substring(2), 16)));
  assertFalse("plo6", nonFinite.getSign() ^ (hex.substring(2,3) == "f"));
  let signedHex = hex.substring(0, 2) + "f" + hex.substring(3);
  nonFinite.setSign(true);
  assertTrue("plo7", nonFinite.getSign());
  assertTrue("plo8", nonFinite.encode().toHex() == signedHex);
  nonFinite = CBOR.NonFinite.createPayload(payload).setSign(false);
  assertTrue("plo9", nonFinite.encode().toHex() == hex.substring(0, 2) + "7" + hex.substring(3));
}

function oneNonFiniteTurn(value, binexpect, textexpect) {
  let nonfinite = CBOR.NonFinite(value);
  let text = nonfinite.toString();
  let returnValue = nonfinite.getNonFinite();
  let returnValue64 = nonfinite.getNonFinite64();
  let textdecode = CBOR.fromDiagnostic(textexpect);
  let cbor = nonfinite.encode();
  let refcbor = Uint8Array.fromHex(binexpect);
  let hexbin = cbor.toHex();
  assertTrue("eq1", text == textexpect);
  assertTrue("eq2", hexbin == binexpect);
  assertTrue("eq3", returnValue == CBOR.decode(cbor).getNonFinite());
  assertTrue("eq4", returnValue == textdecode.getNonFinite());
  assertTrue("eq5", fromBigInt(returnValue).length == nonfinite.length);
  assertTrue("eq7", fromBigInt(returnValue64).length == 8);
  assertTrue("eq8", nonfinite.equals(CBOR.decode(cbor)));
  let rawcbor = fromBigInt(value);
  rawcbor = addArrays(new Uint8Array([0xf9 + (rawcbor.length >> 2)]), rawcbor);
  if (rawcbor.length > refcbor.length) {
    try {
      CBOR.decode(rawcbor);
      fail("d1");
    } catch(e) {
      checkException(e, "Non-deterministic");
    }
  } else {
    CBOR.decode(rawcbor);
  }
  assertTrue("d3", CBOR.initDecoder(rawcbor, CBOR.LENIENT_NUMBER_DECODING)
    .decodeWithOptions().equals(nonfinite));
  let object = CBOR.decode(refcbor);
  if (textexpect.includes("NaN") || textexpect.includes("Infinity")) {
    assertTrue("d4", object.getExtendedFloat64().toString() == textexpect);
    assertTrue("d5", object.isSimple());
    assertTrue("d6", textexpect.includes("Infinity") ^ object.isNaN());
  } else {
    try {
      object.getExtendedFloat64();
      fail("d7");
    } catch (e) {
      checkException(e, "7e00");
    }
    assertFalse("d9", object.isSimple());
  }
}

oneTurn("0.0",                      "f90000");
oneTurn("-0.0",                     "f98000");
oneTurn("NaN",                      "f97e00");
oneTurn("Infinity",                 "f97c00");
oneTurn("-Infinity",                "f9fc00");
oneTurn("0.0000610649585723877",    "fa38801000");
oneTurn("10.559998512268066",       "fa4128f5c1");
oneTurn("65472.0",                  "f97bfe");
oneTurn("65472.00390625",           "fa477fc001");
oneTurn("65503.0",                  "fa477fdf00");
oneTurn("65504.0",                  "f97bff");
oneTurn("65504.00000000001",        "fb40effc0000000001");
oneTurn("65504.00390625",           "fa477fe001");
oneTurn("65504.5",                  "fa477fe080");
oneTurn("65505.0",                  "fa477fe100");
oneTurn("131008.0",                 "fa47ffe000");
oneTurn("-5.960464477539062e-8",    "fbbe6fffffffffffff");
oneTurn("-5.960464477539063e-8",    "f98001");
oneTurn("-5.960464477539064e-8",    "fbbe70000000000001");
oneTurn("-5.960465188081798e-8",    "fab3800001");
oneTurn("-5.963374860584736e-8",    "fab3801000");
oneTurn("-5.966285243630409e-8",    "fab3802000");
oneTurn("-8.940696716308594e-8",    "fab3c00000");
oneTurn("-0.00006097555160522461",  "f983ff");
oneTurn("-0.000060975551605224616", "fbbf0ff80000000001");
oneTurn("-0.000060975555243203416", "fab87fc001");
oneTurn("0.00006103515625",         "f90400");
oneTurn("0.00006103515625005551",   "fb3f10000000001000");
oneTurn("1.4012984643248169e-45",   "fb369fffffffffffff");
oneTurn("1.401298464324817e-45",    "fa00000001");
oneTurn("1.4012984643248174e-45",   "fb36a0000000000001");
oneTurn("1.4012986313726115e-45",   "fb36a0000020000000");
oneTurn("1.1754942106924411e-38",   "fa007fffff");
oneTurn("3.4028234663852886e+38",   "fa7f7fffff");
oneTurn("3.402823466385289e+38",    "fb47efffffe0000001");
oneTurn("0.00006109476089477539",   "f90401");
oneTurn("7.52316384526264e-37",     "fa03800000");
oneTurn("1.1754943508222875e-38",   "fa00800000");
oneTurn("5.0e-324",                 "fb0000000000000001");
oneTurn("-1.7976931348623157e+308", "fbffefffffffffffff");

oneNonFiniteTurn(0x7e00n,             "f97e00",             "NaN");
oneNonFiniteTurn(0x7c01n,             "f97c01",             "float'7c01'");
oneNonFiniteTurn(0xfc01n,             "f9fc01",             "float'fc01'");
oneNonFiniteTurn(0x7fffn,             "f97fff",             "float'7fff'");
oneNonFiniteTurn(0xfe00n,             "f9fe00",             "float'fe00'");
oneNonFiniteTurn(0x7c00n,             "f97c00",             "Infinity");
oneNonFiniteTurn(0xfc00n,             "f9fc00",             "-Infinity");

oneNonFiniteTurn(0x7fc00000n,         "f97e00",             "NaN");
oneNonFiniteTurn(0x7f800001n,         "fa7f800001",         "float'7f800001'");
oneNonFiniteTurn(0xff800001n,         "faff800001",         "float'ff800001'");
oneNonFiniteTurn(0x7fffffffn,         "fa7fffffff",         "float'7fffffff'");
oneNonFiniteTurn(0xffc00000n,         "f9fe00",             "float'fe00'");
oneNonFiniteTurn(0x7f800000n,         "f97c00",             "Infinity");
oneNonFiniteTurn(0xff800000n,         "f9fc00",             "-Infinity");

oneNonFiniteTurn(0x7ff8000000000000n, "f97e00", "NaN");
oneNonFiniteTurn(0x7ff0000000000001n, "fb7ff0000000000001", "float'7ff0000000000001'");
oneNonFiniteTurn(0xfff0000000000001n, "fbfff0000000000001", "float'fff0000000000001'");
oneNonFiniteTurn(0x7fffffffffffffffn, "fb7fffffffffffffff", "float'7fffffffffffffff'");
oneNonFiniteTurn(0x7ff0000020000000n, "fa7f800001",         "float'7f800001'");
oneNonFiniteTurn(0xfff0000020000000n, "faff800001",         "float'ff800001'");
oneNonFiniteTurn(0xfff8000000000000n, "f9fe00",             "float'fe00'");
oneNonFiniteTurn(0x7ff0040000000000n, "f97c01",             "float'7c01'");
oneNonFiniteTurn(0x7ff0000000000000n, "f97c00",             "Infinity");
oneNonFiniteTurn(0xfff0000000000000n, "f9fc00",             "-Infinity");

// Very special, some platforms natively support NaN with payloads, but we don't care
// "signaling" NaN
try {
  let nanWithPayload = new Uint8Array([0x7f, 0xf0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01]);
  CBOR.Float.createExtendedFloat(new DataView(nanWithPayload.buffer, 0, 8).getFloat64(0, false));
  assertFalse("must not", supportNanWithPayloads);
} catch (e) {
  checkException(e, "payloads");
}
let nonFinite = CBOR.Float.createExtendedFloat(Number.NaN);
assertTrue("conv", nonFinite instanceof CBOR.NonFinite);
assertTrue("truncated", nonFinite.getNonFinite64() == 0x7ff8000000000000n);  // Returns "quiet" NaN
assertTrue("cbor", nonFinite.encode().toHex() == "f97e00");              // Encoded as it should
assertTrue("combined", Number.isNaN(nonFinite.getExtendedFloat64()));        // Returns "Number"
assertTrue("nan", nonFinite.isNaN());                                        // Indeed it is

payloadOneTurn(0n,               "f97c00",              "Infinity");
payloadOneTurn(1n,               "f97e00",                   "NaN");
payloadOneTurn(2n,               "f97d00",                    null);
payloadOneTurn((1n << 10n) - 1n, "f97fff",                    null);
payloadOneTurn(1n << 10n,        "fa7f801000",                null);
payloadOneTurn((1n << 23n) - 1n, "fa7fffffff",                null);
payloadOneTurn(1n << 23n,        "fb7ff0000010000000",        null);
payloadOneTurn((1n << 52n) - 1n, "fb7fffffffffffffff",        null);
payloadOneTurn(1n << 52n,        "f9fc00",             "-Infinity");
payloadOneTurn((1n << 52n) + 1n, "f9fe00",                    null);

[-1n, 1n << 53n].forEach(payload => { 
  try {
    CBOR.NonFinite.createPayload(payload).encode();
    fail("pl8");
  } catch(e) {
    checkException(e, "Payload out of range");
  }
});

function reducedOneTurn(length, value, result, exact) {
  let ok = length != null;
  if (!ok) length = 2
  try {
    let reduced = length == 2 ? CBOR.Float.createFloat16(value, exact) : CBOR.Float.createFloat32(value, exact);
    assertTrue("Should not", ok);
    assertTrue("Compare", exact == (reduced.getFloat64() == value));
    assertTrue("len", reduced.length <= length);
    assertTrue("equi", CBOR.decode(reduced.encode()).equals(reduced));
  } catch (e) {
    assertFalse("should" + e.toString(), ok)
    checkException(e, Number,isFinite(value) ? "out of range for" : "NaN/");
  }
}

reducedOneTurn(null, Number.NaN,             0,                      false);
reducedOneTurn(2,    60000,                  60000,                  true);
reducedOneTurn(2,    5.960464477539063e-8,   5.960464477539063e-8,   true);
reducedOneTurn(2,    3.0e-8,                 5.960464477539063e-8,   false);
reducedOneTurn(2,    2.0e-8,                 0,                      false);
reducedOneTurn(2,    65504.0,                65504.0,                true);
reducedOneTurn(2,    65519.99,               65504.0,                false);
reducedOneTurn(2,    -2.0e-9,                -0.0,                   false);
reducedOneTurn(4,    65520,                  65520.0,                true);
reducedOneTurn(2,    10,                     10,                     true);
reducedOneTurn(2,    10.003906,              10,                     false);
reducedOneTurn(2,    10.003907,              10.0078125,             false);
reducedOneTurn(2,    6.097555160522461e-5,   6.097555160522461e-5,   true);
reducedOneTurn(2,    6.097e-5,               6.097555160522461e-5,   false);
reducedOneTurn(2,    6.09e-5,                6.091594696044922e-5,   false);
reducedOneTurn(2,    2.5,                    2.5,                    true);
reducedOneTurn(4,    2.0e-8,                 1.999999987845058e-8,   false);
reducedOneTurn(4,    1.401298464324817e-45,  1.401298464324817e-45,  true);
reducedOneTurn(4,    3.4028234663852886e+38, 3.4028234663852886e+38, true);
reducedOneTurn(4,    3.4028235e+38,          3.4028234663852886e+38, false);
reducedOneTurn(null, 3.40282358e+38,         3.4028234663852886e+38, false);

try {
  CBOR.Int(6).getFloat64();
  fail("should not");
} catch(e) {
  checkException(e, "Expected CBOR.Float, got CBOR.Int");
}

success();
`}
,
{name:'hex.js',
file:String.raw`// Test of "hex" utility methods

function compareArrays(a, b) {
  let minIndex = Math.min(a.length, b.length);
  for (let i = 0; i < minIndex; i++) {
    let diff = a[i] - b[i];
    if (diff != 0) {
      return diff;
    }
  }
  return a.length - b.length;
}

const hex = '0123456789abcdefABCDEF';

let bin = Uint8Array.fromHex(hex);
let cnv = bin.toHex();
assertFalse("hex", compareArrays(bin, Uint8Array.fromHex(cnv)));
let ref = new Uint8Array([0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef, 0xab, 0xcd, 0xef]);
assertFalse("bin", compareArrays(bin, ref));
try {
  Uint8Array.fromHex("AAA");
  throw Error("should not");
} catch (e) {
  checkException(e, "SyntaxError");
}

try {
  Uint8Array.fromHex("Ag");
  throw Error("should not");
} catch (e) {
  checkException(e, "SyntaxError");
}
// Zero hex is accepted as well...
assertFalse("zero", compareArrays(Uint8Array.fromHex(''), new Uint8Array()));
success();
`}
,
{name:'integer.js',
file:String.raw`// Test program for integer "edge cases"

function oneTurn(value, expected) {
  let text = value.toString();
  while (text.length < 25) {
    text += ' ';
  }
  let cbor = CBOR.Int(value).encode();
  let got = cbor.toHex();
  if (got != expected) {
    got = '***=' + got;
  } else {
    got = '';
  }
  assertTrue("Failed decoding: " + value, CBOR.decode(cbor).getBigInt() == value);
  while (expected.length < 20) {
    expected += ' ';
  }
  if (got.length) {
    fail(text + expected + got);
  }
}
// -0 is treated as 0 for integers
assertTrue("minus-0", CBOR.Int(-0).encode().toHex() == "00");
oneTurn(0n, '00');
oneTurn(-1n, '20');
oneTurn(255n, '18ff');
oneTurn(256n, '190100');
oneTurn(-256n, '38ff');
oneTurn(-257n, '390100');
oneTurn(1099511627775n, '1b000000ffffffffff');
oneTurn(18446744073709551615n, '1bffffffffffffffff');
oneTurn(18446744073709551616n, 'c249010000000000000000');
oneTurn(-18446744073709551616n, '3bffffffffffffffff');
oneTurn(-18446744073709551617n, 'c349010000000000000000');

try {
  CBOR.Int(1.1);
  fail("Should not");
} catch (e) {
  checkException(e, "Invalid integer: 1.1");
}
try {
  CBOR.Int(Number.MAX_SAFE_INTEGER + 1);
  fail("Should not");
} catch (e) {
  checkException(e, "Invalid integer: " + (Number.MAX_SAFE_INTEGER + 1));
}
try {
  CBOR.Int("10");
  fail("Should not");
} catch (e) {
  checkException(e, "Argument is not a 'number'");
}
try {
  CBOR.Int(1, 7);
  fail("Should not");
} catch (e) {
  checkException(e, "CBOR.Int expects 1 argument(s)");
}

success();
`}
,
{name:'int-ranges.js',
file:String.raw`// Testing range-constrained integers

function goodRun(type, value) {
  let bigFlag = type.indexOf("64") > 0 || type.indexOf("128") > 0;
  let wrapper = CBOR.decode(CBOR.Int(value).encode());
  let test = 'assertTrue("good", wrapper.get' + type + '() == ' + (bigFlag ? value + 'n' : Number(value)) + ')';
  eval(test);
  test = 'CBOR.Int.create' + type + '(' + value + 'n)';
  eval(test);
  if (value == 10n) {
    test = 'CBOR.Int.create' + type + '(Number(' + value +'))';
    eval(test);
  }
}

function badRun(type, value) {
  let wrapper = CBOR.decode(CBOR.Int(value).encode());
  let test = 'wrapper.get' + type + '()';
  try {
    eval(test);
    fail("Should fail");
  } catch (e) {
    checkException(e, 'Value out of range for ');
  }
  test = 'CBOR.Int.create' + type + '(' + value + 'n)';
  try {
    eval(test);
    fail("Should fail");
  } catch (e) {
    checkException(e, 'Value out of range for ');
  }
}

function innerTurn(type, signed, size) {
  let min = signed ? -(1n << BigInt(size) - 1n) : 0n;
  let max = signed ? (1n << BigInt(size) - 1n) - 1n : (1n << BigInt(size)) - 1n;
  if (size == 53) {
    max = BigInt(Number.MAX_SAFE_INTEGER);
    min = -max;
  }
  goodRun(type, min);
  goodRun(type, max);
  goodRun(type, 10n);
  badRun(type, max + 1n);
  badRun(type, min - 1n);
}

function oneTurn(size) {
  innerTurn("Int" + size, true, size);
  if (size != 53) {
    innerTurn("Uint" + size, false, size);
  }
}

oneTurn(8);
oneTurn(16);
oneTurn(32);
oneTurn(53);
oneTurn(64);
oneTurn(128);

success();
`}
,
{name:'maps.js',
file:String.raw`// Testing map operations

let map = CBOR.Map()
              .set(CBOR.Int(3), CBOR.String("three"))
              .set(CBOR.Int(4), CBOR.String("four"));
assertTrue("size-0", map.length == 2);
let keys = map.getKeys();
assertTrue("size-1", keys.length == 2);
assertTrue("get-0", map.get(keys[0]).getString() == "three");
assertTrue("get-1", map.get(keys[1]).getString() == "four");

assertTrue("rem-0", map.remove(CBOR.Int(4)).getString() == "four");
assertTrue("size-2", map.length == 1);
assertTrue("avail-0", map.containsKey(CBOR.Int(3)));
assertFalse("avail-1", map.containsKey(CBOR.Int(4)));
assertTrue("cond-0", map.getConditionally(CBOR.Int(3), CBOR.String("k3")).getString() == "three");
assertTrue("cond-1", map.getConditionally(CBOR.Int(4), CBOR.String("k4")).getString() == "k4");
map = map.merge(
    CBOR.Map().set(CBOR.Int(1), CBOR.String("hi")).set(CBOR.Int(5), CBOR.String("yeah")));
assertTrue("size-3", map.length == 3);
assertTrue("merge-0", map.get(CBOR.Int(1)).getString() == "hi");
assertTrue("upd-0", map.update(CBOR.Int(1), CBOR.Int(-8n), true).getString() == "hi");
assertTrue("upd-1", map.get(CBOR.Int(1)).getBigInt() == -8n);
assertTrue("upd-2", map.update(CBOR.Int(10), CBOR.Int(-8n), false) == null);
assertTrue("upd-3", map.get(CBOR.Int(10)).getBigInt() == -8n);

function badKey(js) {
  try {
    eval(js);
    fail("Must fail!");
  } catch (e) {
    checkException(e, 'Map key');
  }
}

let immutableKey1 = CBOR.Array();
let immutableKey2 = CBOR.Array();
CBOR.Map().set(immutableKey1, CBOR.Int(4));
badKey("immutableKey1.add(CBOR.Int(6))");
let mutableValue = CBOR.Array();
CBOR.Map().set(CBOR.Int(5), mutableValue);
mutableValue.add(CBOR.Map());
CBOR.Map().set(CBOR.Array().add(immutableKey2), CBOR.Int(5));
badKey("immutableKey2.add(CBOR.Int(6))");

success();
`}
,
{name:'arrays.js',
file:String.raw`// Testing array operations

let array = CBOR.Array()
              .add(CBOR.String("three"))
              .add(CBOR.String("four"));
assertTrue("size-0", array.length == 2);
assertTrue("get-0", array.get(0).getString() == "three");
assertTrue("get-1", array.get(1).getString() == "four");
let arrayElements = array.toArray();
assertTrue("size-1", arrayElements.length == 2);
assertTrue("arr-0", arrayElements[0].getString() == "three");
assertTrue("arr-1", arrayElements[1].getString() == "four");
assertTrue("upd-1", array.update(1, CBOR.Int(1)).getString() == "four");
assertTrue("upd-2", array.get(1).getInt8() == 1);
assertTrue("size-1", array.length == 2);
assertTrue("upd-3", array.get(0).getString() == "three");
assertTrue("upd-4", array.insert(array.length, CBOR.Int(-8)) == array);
assertTrue("upd-5", array.get(array.length - 1).equals(CBOR.Int(-8)));
assertTrue("upd-4", array.insert(0, CBOR.Int(-9)) == array);
assertTrue("upd-5", array.get(0).equals(CBOR.Int(-9)));
let l = array.length;
assertTrue("upd-6", array.remove(0).equals(CBOR.Int(-9)));
assertTrue("upd-7", l == array.length + 1);
assertTrue("upd-8", array.get(0).getString() == "three");
assertTrue("upd-9", array.toDiagnostic(false) == '["three",1,-8]');

function aBadOne(expression) {
  try {
    eval("array." + expression);
    fail("Should not pass");
  } catch (Error) {
  }
}

aBadOne("get('string')")
aBadOne("get(array.length)");
aBadOne("get(-1)");
aBadOne("insert(array.length + 1, CBOR.Int(6))");
aBadOne("insert(array.length)");
aBadOne("remove(array.length)");
aBadOne("remove(array.length - 1, 'hi')");
aBadOne("get(0, 6)");

success();
`}
,
{name:'miscellaneous.js',
file:String.raw`// miscellaneous tests

function compareArrays(a, b) {
  let minIndex = Math.min(a.length, b.length);
  for (let i = 0; i < minIndex; i++) {
    let diff = a[i] - b[i];
    if (diff != 0) {
      return diff;
    }
  }
  return a.length - b.length;
}

let bin = new Uint8Array([0xa5, 0x01, 0xd9, 0x01, 0xf4, 0x81, 0x18, 0x2d, 0x02, 0xf9, 0x80, 0x10,
                          0x04, 0x64, 0x53, 0x75, 0x72, 0x65, 0x05, 0xa2, 0x08, 0x69, 0x59, 0x65,
                          0x0a, 0x01, 0x61, 0x68, 0xe2, 0x82, 0xac, 0x09, 0x85, 0x66, 0x42, 0x79,
                          0x74, 0x65, 0x73, 0x21, 0x45, 0x01, 0x02, 0x03, 0x04, 0x05, 0xf5, 0xf4,
                          0xf6, 0x06, 0xc2, 0x4b, 0x66, 0x1e, 0xfd, 0xf2, 0xe3, 0xb1, 0x9f, 0x7c, 
                          0x04, 0x5f, 0x15]);

let cbor = CBOR.Map()
               .set(CBOR.Int(5),
                    CBOR.Map()
                        .set(CBOR.Int(8), CBOR.String("Ye\n\u0001ah€"))
                        .set(CBOR.Int(9),
                             CBOR.Array()
                                 .add(CBOR.String("Bytes!"))
                                 .add(CBOR.Bytes(new Uint8Array([1,2,3,4,5])))
                                 .add(CBOR.Boolean(true))
                                 .add(CBOR.Boolean(false))
                                 .add(CBOR.Null())))
               .set(CBOR.Int(4), CBOR.String("Sure"))
               .set(CBOR.Int(2), CBOR.Float(-9.5367431640625e-7))
               .set(CBOR.Int(6), CBOR.Int(123456789123456789123456789n))
               .set(CBOR.Int(1), CBOR.Tag(500n, CBOR.Array().add(CBOR.Int(45)))).encode();
assertFalse("cmp1", compareArrays(bin, cbor));
let array = CBOR.decode(cbor).get(CBOR.Int(5)).get(CBOR.Int(9));
assertTrue("bool1", array.get(2).getBoolean());
assertFalse("bool1", array.get(3).getBoolean());
assertFalse("null1", array.get(3).isNull());
assertTrue("null2", array.get(4).isNull());
assertFalse("cmp2", compareArrays(CBOR.fromDiagnostic(CBOR.decode(cbor).toString()).encode(), bin));

assertTrue("version", CBOR.version == "1.0.24");

success();
`}
,
{name:'nondeterministic.js',
file:String.raw`// Testing "deterministic" code checks

function oneTurn(hex, dn) {
  try {
    CBOR.decode(Uint8Array.fromHex(hex));
    fail("Should not fail on: " + dn);
  } catch (e) {
    checkException(e, "Non-d");
  }
  let object = CBOR.initDecoder(Uint8Array.fromHex(hex), 
      dn.includes("{") ? CBOR.LENIENT_MAP_DECODING : CBOR.LENIENT_NUMBER_DECODING).decodeWithOptions();
  if (object.toString() != dn || !object.equals(CBOR.decode(object.encode()))) {
    fail("non match:" + dn);
  }
}

oneTurn('1900ff', '255');
oneTurn('1817', '23');
oneTurn('A2026374776F01636F6E65', '{\n  1: "one",\n  2: "two"\n}');
oneTurn('FB7FF8000000000000', 'NaN');
oneTurn('FA7FC00000', 'NaN');
oneTurn('FB3ff0000000000000', '1.0');
oneTurn('c2480100000000000000', '72057594037927936');
oneTurn('c24900ffffffffffffffff', '18446744073709551615');
oneTurn('c240', '0');

// This one is actually deterministic...
try {
  oneTurn('fa7f7fffff', '3.4028234663852886e+38');
} catch (e) {
  checkException(e, 'Should not');
}

success();
`}
,
{name:'js-int53-limits.js',
file:String.raw`// Number overflow tests.

const TOO_BIG = Number.MAX_SAFE_INTEGER + 1;
const IN_RANGE =  Number.MAX_SAFE_INTEGER;

try {
  CBOR.Int(TOO_BIG);
  fail('Should not');
} catch (e) {
  checkException(e, 'Invalid integer');
}
let cbor = CBOR.Int(BigInt(TOO_BIG)).encode();
try {
  CBOR.decode(cbor).getInt53();
  fail('Should not');
} catch (e) {
  checkException(e, 'Value out of range');
}
assertTrue("big", BigInt(TOO_BIG) == CBOR.decode(cbor).getBigInt());

cbor = CBOR.Int(IN_RANGE).encode();
assertTrue("R0", CBOR.decode(cbor).getInt53() == IN_RANGE);
cbor = CBOR.Int(-IN_RANGE).encode();
assertTrue("R0", CBOR.decode(cbor).getInt53() == -IN_RANGE);

success();
`}
,
{name:'sequence.js',
file:String.raw`// Testing the "sequence" option

function compareArrays(a, b) {
  let minIndex = Math.min(a.length, b.length);
  for (let i = 0; i < minIndex; i++) {
    let diff = a[i] - b[i];
  }
  return a.length - b.length;
}

function addArrays(a, b) {
  let result = new Uint8Array(a.length + b.length);
  result.set(a);
  result.set(b, a.length);
  return result;
}

let cbor = new Uint8Array([0x05, 0xa1, 0x05, 0x42, 0x6a, 0x6a])
try {
  CBOR.decode(cbor);
  throw Error("Should not");
} catch (e) {
  checkException(e, 'Unexpected');
}
let decoder = CBOR.initDecoder(cbor, CBOR.SEQUENCE_MODE);
let total = new Uint8Array();
let object;
while (object = decoder.decodeWithOptions()) {
  total = addArrays(total, object.encode());
}
assertFalse("Comp", compareArrays(total, cbor));
assertTrue("Comp2", total.length == decoder.getByteCount());
decoder = CBOR.initDecoder(new Uint8Array(), CBOR.SEQUENCE_MODE);
assertFalse("Comp3", decoder.decodeWithOptions());
assertTrue("Comp4", decoder.getByteCount() == 0);
let arraySequence = CBOR.Array();
decoder = CBOR.initDecoder(cbor, CBOR.SEQUENCE_MODE);
while (object = decoder.decodeWithOptions()) {
  arraySequence.add(object);
}
assertFalse("Comp5", compareArrays(arraySequence.encodeAsSequence(), cbor));

success();
`}
,
{name:'tags.js',
file:String.raw`// Testing "tag"

let object = CBOR.Array().add(CBOR.String("https://example.com/myobject")).add(CBOR.Int(6));
let cbor = CBOR.Tag(CBOR.Tag.TAG_COTX, object).encode();
let tag = CBOR.decode(cbor);
assertTrue("t3", tag.getTagNumber()== CBOR.Tag.TAG_COTX);
assertTrue("t3.1", object.equals(tag.get()));
assertTrue("t3.2", tag.cotxId == "https://example.com/myobject");
assertTrue("t3.3", tag.cotxObject.equals(CBOR.Int(6)));
cbor = CBOR.Tag(0xf0123456789abcden, object).encode();
assertTrue("t14", CBOR.decode(cbor).getTagNumber()== 0xf0123456789abcden);
assertTrue("t5", cbor.toHex() == 
    "dbf0123456789abcde82781c68747470733a2f2f6578616d706c652e636f6d2f6d796f626a65637406");
let tagClone = tag.clone();
assertTrue("t6", tagClone.equals(tag));
tagClone.get().update(1, CBOR.String("hi"));
assertTrue("t7", tagClone.cotxObject.equals(CBOR.String("hi")));
assertFalse("t8", tagClone.equals(tag));

[-1n, 0x10000000000000000n].forEach(tagNumber => { 
  try {
    CBOR.Tag(tagNumber, CBOR.String("any"));
    fail("Should not");
  } catch (e) {
    checkException(e, "out of range");
  }
});

[2n, 3n, 2, 3].forEach(tagNumber => { 
  try {
    CBOR.Tag(tagNumber, CBOR.String("any"));
    fail("Should not");
  } catch (e) {
    checkException(e, "'bigint'");
  }
});

[0n, 1n].forEach(tagNumber => { 
  try {
    CBOR.Tag(tagNumber, CBOR.Boolean(true));
    fail("Should not");
  } catch (e) {
     checkException(e, "got CBOR.Boolean");
  }
});

success();
`}
,
{name:'simple.js',
file:String.raw`// Testing "simple"

[-1, 256, 24, 31].forEach(value => { 
  try {
    CBOR.Simple(value);
    fail("Should not");
  } catch (e) {
    checkException(e,"out of range");
  }
});

function oneTurn(value, hex) {
  let s = CBOR.Simple(value);
  let s2 = CBOR.decode(s.encode());
  assertTrue("v", s.getSimple() == value);
  assertTrue("v2", s2.getSimple() == value);
  assertTrue("b", s2.encode().toHex() == hex);
}

oneTurn(0, "e0");
oneTurn(23, "f7");
oneTurn(32, "f820");
oneTurn(255, "f8ff");

success();
`}
,
{name:'dates.js',
file:String.raw`// Testing instant methods

function oneGetDateTime(epoch, isoString) {
  assertTrue("date1", CBOR.String(isoString).getDateTime().getTime() == epoch);
  let cbor = CBOR.decode(CBOR.String(isoString).encode());
  assertTrue("date2", cbor.getDateTime().getTime() == epoch);
  assertTrue("date3", CBOR.Tag(0n, CBOR.String(isoString)).getDateTime().getTime() == epoch);
  let timestamp = CBOR.String(isoString).getDateTime();
  assertTrue("date4", timestamp.getTime() ==
    CBOR.createDateTime(timestamp, isoString.includes("."), 
      isoString.includes("Z")).getDateTime().getTime())
}

function badDate(hexBor, err) {
  try {
    CBOR.decode(Uint8Array.fromHex(hexBor));
    fail("must not");
  } catch (e) {
    checkException(e, err);
  }
}

function truncateDateTime(iso, millis, seconds) {
  let dateTime = CBOR.String(iso).getDateTime();
  assertTrue("trdt1", dateTime.getTime() == millis);
  assertTrue("trdt2", CBOR.createDateTime(dateTime, true, false).getDateTime().getTime() == millis);
  assertTrue("trdt3", CBOR.createDateTime(dateTime, false, false).getDateTime().getTime() == seconds * 1000);
}

function truncateEpochTime(float, millis, seconds) {
  let epoch = CBOR.Float(float).getEpochTime();
  assertTrue("tr1", epoch.getTime() == millis);
  assertTrue("tr2", CBOR.createEpochTime(epoch, true).getEpochTime().getTime() == millis);
  assertTrue("tr3", CBOR.createEpochTime(epoch, false).getEpochTime().getTime() == seconds * 1000);
}

function oneGetEpochTime(hexBor, epoch, err) {
  let time = Math.floor((epoch * 1000) + 0.5);
  let instant = CBOR.decode(Uint8Array.fromHex(hexBor)).getEpochTime();
  // console.log("v=" + CBOR.decode(Uint8Array.fromHex(hexBor)) + " getTime=" + instant.getTime() + " time=" + time);
  assertTrue("epoch1", instant.getTime() == time);
  let cborObject = CBOR.createEpochTime(instant, time % 1000);
  // console.log("E=" + cborObject.toString());
  // console.log("1=" + cborObject.getEpochTime().getTime() + " 2=" + time);
  assertTrue("epoch2", cborObject.getEpochTime().getTime() == time);
  if (time % 1000 > 500) {
    let p1 = Math.floor(epoch + 1.0) * 1000;
    cborObject = CBOR.createEpochTime(instant, false);
    // console.log("r1=" + cborObject.getEpochTime().getTime() + " r2=" + p1);
    assertTrue("epoch3", cborObject.getEpochTime().getTime() == p1);
  }
  instant = CBOR.decode(Uint8Array.fromHex(hexBor));
  try {
    instant.checkForUnread();
    fail("must not");
  } catch (e) {
    checkException(e, err);
  }
  instant.getEpochTime();
  instant.checkForUnread();
}

oneGetDateTime(1740060548000, "2025-02-20T14:09:08+00:00");
oneGetDateTime(1740060548000, "2025-02-20T14:09:08Z");
oneGetDateTime(1740060548000, "2025-02-20T15:09:08+01:00");
oneGetDateTime(1740060548000, "2025-02-20T15:39:08+01:30");
oneGetDateTime(1740060548000, "2025-02-20T12:09:08-02:00");
oneGetDateTime(1740060548000, "2025-02-20T11:39:08-02:30");
oneGetDateTime(1740060548123, "2025-02-20T11:39:08.123-02:30");
oneGetDateTime(1740060548930, "2025-02-20T14:09:08.930Z");
// Date change!
oneGetDateTime(1771200348000, "2026-02-15T23:05:48-01:00");
oneGetDateTime(1771200348000, "2026-02-16T01:05:48+01:00");
oneGetDateTime(1771200348000, "2026-02-16T00:05:48Z");
// Next: Truncates!
oneGetDateTime(1740060548930, "2025-02-20T14:09:08.9305Z");
// Limits
oneGetDateTime(0,             "1970-01-01T00:00:00Z");
oneGetDateTime(253402300799000, "9999-12-31T23:59:59Z");

badDate("c001", "got CBOR.Int");
badDate("c06135", "Invalid ISO date string: 5");
badDate("c16135", "got CBOR.String");

oneGetEpochTime("1A67B73784", 1740060548, "Int with value=1740060548 was never read");
oneGetEpochTime("FB41D9EDCDE113645A", 1740060548.303, "Float with value=1740060548.303 was never read");
oneGetEpochTime("c1FB41D9EDCDE113645A", 1740060548.303, "Tag object 1 of type Float with value=1740060548.303 was never read");
oneGetEpochTime("c11b0000003afff4417f", 253402300799, "Tag object 1 of type Int with value=253402300799 was never read");
oneGetEpochTime("00", 0, "Int with value=0 was never read");

function oneMillis(time, iso) {
  let instant = new Date();
  instant.setTime(time);
  assertTrue("cdt1=", CBOR.createDateTime(instant, true, true).getString() == iso);
  let created = CBOR.createDateTime(instant, true, false);
  assertTrue("cdt2=", created.getDateTime().getTime() == time);
  assertTrue("cdt3=", created.getString().length == iso.length + 5);
  created = CBOR.createEpochTime(instant, true);
  assertTrue("cet1=", created.getEpochTime().getTime() == time);
  assertTrue("cet2=", created instanceof CBOR.Float == iso.includes("."));
}

oneMillis(1752189147000, "2025-07-10T23:12:27Z");
oneMillis(1752189147123, "2025-07-10T23:12:27.123Z");
oneMillis(1752189147120, "2025-07-10T23:12:27.12Z");
oneMillis(1752189147100, "2025-07-10T23:12:27.1Z");

truncateEpochTime(1740060548.000, 1740060548000, 1740060548);
truncateEpochTime(0.0, 0, 0);
truncateEpochTime(1740060548.0004, 1740060548000, 1740060548);
truncateEpochTime(1740060548.0005, 1740060548001, 1740060548);

truncateDateTime("2025-07-10T23:12:27Z", 1752189147000, 1752189147);
truncateDateTime("2025-07-10T23:12:27.1Z", 1752189147100, 1752189147);
truncateDateTime("2025-07-10T23:12:27.12Z", 1752189147120, 1752189147);
truncateDateTime("2025-07-10T23:12:27.123Z", 1752189147123, 1752189147);
truncateDateTime("2025-07-10T23:12:27.1233Z", 1752189147123, 1752189147);
truncateDateTime("2025-07-10T23:12:27.1235Z", 1752189147123, 1752189147);
truncateDateTime("2025-07-10T23:12:27.523Z", 1752189147523, 1752189148);


try {
  // Z or -+local offset needed.
  CBOR.Tag(0n, CBOR.String("2023-06-22T00:01:43"));
  throw Error("Should not");
} catch (e) {
  checkException(e, "ISO");
}

try {
  // Beyond nano-seconds
  CBOR.Tag(0n, CBOR.String("2023-06-22T00:01:43.6666666666Z"));
  throw Error("Should not");
} catch (e) {
  checkException(e, "ISO");
}

try {
  // 24 hour is incorrect.
  CBOR.Tag(0n, CBOR.String("2023-06-22T24:01:43Z"));
  throw Error("Should not");
} catch (e) {
  checkException(e, "ISO");
}

[-1, 253402300800].forEach(epoch => { 
  try {
    // Out of range for Date().
    CBOR.Tag(1n, CBOR.Int(epoch));
    throw Error("Should not");
  } catch (e) {
    checkException(e, "Epoch out of");
  }
  try {
    // Out of range for Date().
    let instant = new Date();
    instant.setTime(epoch * 1000);
    CBOR.createEpochTime(instant, true);
    throw Error("Should not");
  } catch (e) {
    checkException(e, "Epoch out of");
  }
});

let now = new Date();
/*
console.log("Now=" + now.getTime() + " iso=" + now.toISOString() + 
            " offset=" + now.getTimezoneOffset() + " str=" + now.toString());
*/

function oneCreateDateTime(dateOrTime, utc, millis, bad) {
  let instant = new Date();
  let time = typeof dateOrTime == 'number' ? Math.round(dateOrTime) : dateOrTime.getTime();
  instant.setTime(time);
  if (bad) {
    try {
      CBOR.createDateTime(instant, millis, utc);
      throw Error("Should not");
    } catch (e) {
      checkException(e, "Date object out of range");
    }
  } else {
    let dateTime = CBOR.createDateTime(instant, millis, utc);
    if (millis || !(time % 1000)) {
      assertTrue("cdt1" + dateTime, dateTime.getDateTime().getTime() == time);
    } else if (!millis && time % 1000) {
      assertFalse("cdt2" + dateTime, dateTime.getDateTime().getTime() == time);
    }
  }
}

oneCreateDateTime(now, true, false);
oneCreateDateTime(now, true, true);
oneCreateDateTime(now, false, false);
oneCreateDateTime(now, false, true);

oneCreateDateTime(1740060548000, true, false);
oneCreateDateTime(1740060548000, true, true);
oneCreateDateTime(1740060548501, true, false);
oneCreateDateTime(1740060548501, true, true);
oneCreateDateTime(1740060548000.3, true, true);
oneCreateDateTime(1740060548000.5, true, true);
oneCreateDateTime(0,               true, true);
oneCreateDateTime(-1,              true, true, true);
oneCreateDateTime(253402300799000, true, true);
oneCreateDateTime(253402300799001, true, true, true);

success();`}
,
{name:'dynamic.js',
file:String.raw`// dynamic tests

assertTrue("dyn", CBOR.Map().setDynamic(wr => 
    wr.set(CBOR.Int(1), CBOR.Boolean(true))).get(CBOR.Int(1)).getBoolean());

let option = "on";
assertTrue("dyn", CBOR.Map().setDynamic(wr => {
    if (option) {
        wr.set(CBOR.Int(1), CBOR.String(option));
    }
    return wr;
}).get(CBOR.Int(1)).getString() == option);

function lambda(wr) {
    wr.set(CBOR.Int(1), CBOR.Boolean(true));
    return wr;
}
assertTrue("dyn", CBOR.Map().setDynamic(lambda).get(CBOR.Int(1)).getBoolean());

success();
`}
,
{name:'exceptions.js',
file:String.raw`// Testing exceptions

try {
    CBOR.decode(new Uint8Array([0xff]));
    fail("Should not")
} catch (e) {
    if (e instanceof CBOR.Exception) {
        checkException(e, "Unsupported tag: 0xff");
    } else fail("Unexpected exception");
}

success();`}
,
{name:'utf8.js',
file:String.raw`// Test of "utf8" converters

function compareArrays(a, b) {
  let minIndex = Math.min(a.length, b.length);
  for (let i = 0; i < minIndex; i++) {
    let diff = a[i] - b[i];
  }
  return a.length - b.length;
}

function utf8EncoderTest(string, ok) {
  try {
    CBOR.String(string).encode();
    assertTrue("enc", ok);
  } catch (error) {
    assertFalse("No good", ok);
  }
}

function utf8DecoderTest(hex, ok) {
  let cbor = Uint8Array.fromHex(hex);
  let roundTrip;
  try {
    roundTrip = CBOR.decode(cbor).encode();
  } catch (error) {
    assertFalse("No good", ok);
    return;
  }
  assertTrue("OK", ok);
  assertFalse("Conv", compareArrays(cbor, roundTrip));
}

utf8DecoderTest("62c328", false);
utf8DecoderTest("64f0288cbc", false);
utf8DecoderTest("64f0908cbc", true);
utf8EncoderTest("Hi", true)
utf8EncoderTest("\uD83D", false);
utf8EncoderTest("\uD83D\uDE2D", true);

success();
`}
,
{name:'nesting.js',
file:String.raw`// Testing nesting checking

function nest(setMax, level, ok) {
  let cborArray = CBOR.Array();
  let lastArray = cborArray;
  while (--level > 0) {
    lastArray.add(lastArray = CBOR.Array());
  }
  try {
    let cborDecoder = CBOR.initDecoder(cborArray.encode(), 0);
    if (setMax) {
      cborDecoder.setMaxNestingLevel(setMax);
    }
    cborDecoder.decodeWithOptions();
    assertTrue("mustnot", ok);
  } catch (error) {
//    console.log(error.toString());
    assertFalse("bad", ok);
  }
}

nest(null, 100, true);
nest(null, 101, false);
nest(2, 2, true);
nest(2, 3, false);

success();
`}
,
{name:'xyz-encoder.js',
file:String.raw`// Simple "encoder" API

class XYZEncoder {

  static COUNTER     = CBOR.Int(1);
  static TEMPERATURE = CBOR.Int(2);
  static GREETING    = CBOR.Int(3);

  #map;

  constructor() {
    this.#map = CBOR.Map();
  }

  setCounter = function(intVal) {
    this.#map.set(XYZEncoder.COUNTER, CBOR.Int.createUint8(intVal));
    return this;
  }

  setTemperature = function(floatVal) {
    this.#map.set(XYZEncoder.TEMPERATURE, CBOR.Float(floatVal));
    return this;
  }

  setGreeting = function(stringVal) {
    this.#map.set(XYZEncoder.GREETING, CBOR.String(stringVal));
    return this;
  }

  build = function() {
    assertTrue("incomplete", this.#map.length == 3);
    return this.#map.encode();
  }
}

// Using the "builder" pattern:
let cbor = new XYZEncoder()
    .setCounter(2)
    .setGreeting('Hi!')
    .setTemperature(53.0001)
    .build();

assertTrue("bad code", cbor.toHex() == 'a3010202fb404a800346dc5d640363486921');

success();
`}
,
{name:'xyz-decoder.js',
file:String.raw`// Simple "decoder" API

class XYZDecoder {

  static COUNTER     = CBOR.Int(1);
  static TEMPERATURE = CBOR.Int(2);
  static GREETING    = CBOR.Int(3);

  #counter;
  #temperature;
  #greeting;

  constructor(cbor) {
    // There MUST be exactly three key/value pairs.
    // CBOR data items are type-checked as well.
    let map = CBOR.decode(cbor);
    // If the top-level object is not a CBOR map, the next
    // JavaScript line will throw an exception because there is
    // only one get-method that has a CBOR wrapper as input parameter.
    this.#counter = map.get(XYZDecoder.COUNTER).getUint8();
    this.#temperature = map.get(XYZDecoder.TEMPERATURE).getFloat64();
    this.#greeting = map.get(XYZDecoder.GREETING).getString();
    // We got more than we asked for?
    map.checkForUnread();
  }

  get counter() {
    return this.#counter;
  }

  get temperature() {
    return this.#temperature;
  }

  get greeting() {
    return this.#greeting;
  }

}

let cbor = Uint8Array.fromHex('a3010202fb404a800346dc5d640363486921');

let xyz = new XYZDecoder(cbor);

assertTrue("counter", xyz.counter == 2);
assertTrue("temperature", xyz.temperature == 53.0001);
assertTrue("greeting", xyz.greeting == 'Hi!');

success();
`}
,
{name:'fallback.js',
file:String.raw`// Test of the Uint8Array fallbacks used when hex/base64 helpers are missing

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
`}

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
