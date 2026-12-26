//////////////////////////////////////////////////////////////////
//                                                              //
//                JavaScript API for CBOR::Core                 //
//                                                              //
// Author: Anders Rundgren (anders.rundgren.net@gmail.com)      //
// Repository: https://github.com/cyberphone/CBOR.js#main       //
//                                                              //
// Note: this is a "Reference Implementation", not optimized    //
// for maximum performance.  It is assumed that a productified  //
// version of CBOR.js would be rewritten in C/C++ or Rust.      //
//////////////////////////////////////////////////////////////////

'use strict';

if (typeof Uint8Array.fromHex !== 'function') {
  throw Error("JS runtime lacks 'Uint8Array.fromHex()' support");
}

// Single global static object.
class CBOR {

  static get version() {
    return "1.0.24";
  }

  static #MT_UNSIGNED      = 0x00;
  static #MT_NEGATIVE      = 0x20;
  static #MT_BYTES         = 0x40;
  static #MT_STRING        = 0x60;
  static #MT_ARRAY         = 0x80;
  static #MT_MAP           = 0xa0;
  static #MT_TAG           = 0xc0;
  static #MT_SIMPLE        = 0xe0;

  static #TAG_BIG_UNSIGNED = 0xc2;
  static #TAG_BIG_NEGATIVE = 0xc3;

  static #SIMPLE_FALSE     = 0xf4;
  static #SIMPLE_TRUE      = 0xf5;
  static #SIMPLE_NULL      = 0xf6;
  static #SIMPLE_FLOAT16   = 0xf9;
  static #SIMPLE_FLOAT32   = 0xfa;
  static #SIMPLE_FLOAT64   = 0xfb;

  // Node.js versions before 25 (including 24 LTS), and older browsers, lack these methods.
  // If so, the private fallbacks in "Internal Support Methods" are used.
  static #NATIVE_HEX_AND_B64 = typeof Uint8Array.prototype.toHex == 'function' &&
                               typeof Uint8Array.fromHex == 'function' &&
                               typeof Uint8Array.fromBase64 == 'function';

  // Super class for all CBOR wrappers.
  static #CborObject = class {

    _readFlag;
    _immutableFlag;

    constructor() {
      this._readFlag = false;
      this._immutableFlag = false;
    }

    getBigInt() {
      return this.#checkTypeAndGetValue(CBOR.Int);
    }

    #rangeBigInt(limit) {
      let value = this.getBigInt();
      CBOR.#rangeCheck(value, limit);
      return value;
    }

    #rangeNumber(limit) {
      return Number(this.#rangeBigInt(limit));
    } 

    getInt8() {
      return this.#rangeNumber(-0x80n);
    }

    getUint8() {
      return this.#rangeNumber(0xffn);
    }

    getInt16() {
      return this.#rangeNumber(-0x8000n);
    }

    getUint16() {
      return this.#rangeNumber(0xffffn);
    }

    getInt32() {
      return this.#rangeNumber(-0x80000000n);
    }

    getUint32() {
      return this.#rangeNumber(0xffffffffn);
    }

    getInt53() {
      return this.#rangeNumber(0n);
    }

    getInt64() {
      return this.#rangeBigInt(-0x8000000000000000n);
    }

    getUint64() {
      return this.#rangeBigInt(0xffffffffffffffffn);
    }

    getInt128() {
      return this.#rangeBigInt(-0x80000000000000000000000000000000n);
    }

    getUint128() {
      return this.#rangeBigInt(0xffffffffffffffffffffffffffffffffn);
    }

    getString() {
      return this.#checkTypeAndGetValue(CBOR.String);
    }

    getDateTime() {
      let iso = this.getString();
      // Fails on https://www.rfc-editor.org/rfc/rfc3339.html#section-5.8
      // Leap second 1990-12-31T15:59:60-08:00
      // Truncates sub-milliseconds as well.
      if (iso.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d{1,9})?((\-|\+)\d{2}:\d{2}|Z)$/m)) {
        let dateTime = new Date(iso);
        let time = dateTime.getTime();
        if (Number.isFinite(time)) {
          CBOR.#dateCheck(time, dateTime);
          return dateTime;
        }
      }
      CBOR.#error(`Invalid ISO date string: ${iso}`);
    }

    getEpochTime() {
      let epochMillis =
        CBOR.#epochCheck((this instanceof CBOR.Int ? this.getInt53() : this.getFloat64()) * 1000);
      let epochTime = new Date();
      epochTime.setTime(Math.floor(epochMillis + 0.5));
      return epochTime;
    }

    getBytes() {
      return this.#checkTypeAndGetValue(CBOR.Bytes);
    }

    #rangeFloat(max) {
      let value = this.getFloat64();
      if (this.length > max) {
        CBOR.#rangeError('Float' + (max * 8), this.toString());
      }
      return value;
    }

    getFloat16() {
      return this.#rangeFloat(2);
    }

    getFloat32() {
      return this.#rangeFloat(4);
    }

    getFloat64() {
      return this.#checkTypeAndGetValue(CBOR.Float);
    }

    getNonFinite64() {
      return this.#checkTypeAndGetValue(CBOR.NonFinite);
    }

    getExtendedFloat64() {
      if (this instanceof CBOR.NonFinite) {
        switch (this.getNonFinite()) {
          case 0x7e00n:
            return Number.NaN;
          case 0x7c00n:
            return Number.POSITIVE_INFINITY;
          case 0xfc00n:
            return Number.NEGATIVE_INFINITY;
          default:
            CBOR.#error('getExtendedFloat64() only supports "simple" NaN (7e00)');
        }
      }
      return this.getFloat64();
    }

    getBoolean() {
      return this.#checkTypeAndGetValue(CBOR.Boolean);
    }

    isNull() {
      if (this instanceof CBOR.Null) {
        this._readFlag = true;
        return true;
      }
      return false;
    }

    getSimple() {
      return this.#checkTypeAndGetValue(CBOR.Simple);
    }

    equals(object) {
      if (object instanceof CBOR.#CborObject) {
        return CBOR.#compareArrays(this.encode(), object.encode()) == 0;
      }
      return false;
    }

    clone() {
      return CBOR.decode(this.encode());
    }

    get() {
      CBOR.#error(`get() not available in: CBOR.${this.constructor.name}`); 
    }

    toDiagnostic(prettyPrint) {
      let cborPrinter = new CBOR.#CborPrinter(CBOR.#boolCheck(prettyPrint));
      this.internalToString(cborPrinter);
      return cborPrinter.buffer;
    }

    toString() {
      return this.toDiagnostic(true);
    }

    _immutableTest() {
      if (this._immutableFlag) {
        CBOR.#error('Map keys are immutable'); 
      }
    }

    _markAsRead(object) {
      if (!object._isPrimitive()) object._readFlag = true
      return object;
    }

    _isPrimitive() {
      return true;  // Overridden by Array, Map, and Tag
    }

    #traverse = function(holderObject, mapKey, check) {
      switch (this.constructor.name) {
        case "Map":
          this._entries.forEach(entry => {
            entry.object.#traverse(this, entry.key, check);
          });
          break;
        
        case "Array":
          this._objects.forEach(object => {
            object.#traverse(this, null, check);
          });
          break;
        
        case "Tag":
          this._object.#traverse(this, null, check);
          break;
      }
      if (check) {
        if (!this._readFlag) {
          let problemItem = this.constructor.name + 
            ` with value=${this.toDiagnostic(false)} was never read`;
          let holder;
          if (holderObject) {
            if (holderObject instanceof CBOR.Array) {
                holder = "Array element of type ";
            } else if (holderObject instanceof CBOR.Tag) {
                holder = `Tag object ${holderObject._tagNumber} of type `;
            } else {
                holder = `Map key ${mapKey.toDiagnostic(false)} with argument `;
            }
          } else holder = "";
          CBOR.#error(holder + problemItem);
        }  
      } else {
        this._readFlag = true;
      }
    }

    scan() {
      this.#traverse(null, null, false);
      return this;
    }

    checkForUnread() {
    // Top-level Array, Map, and Tag container object marked as read.
      this._markAsRead(this);
      this.#traverse(null, null, true);
      return this;
    }

    get length() {
      return this._getLength();
    }

    // Overridden.
    _getLength() {
      CBOR.#error(`CBOR.${this.constructor.name} does not have a 'length' property`);
    }
 
    #checkTypeAndGetValue(className) {
      if (!(this instanceof className)) {
        CBOR.#error(`Expected CBOR.${className.name}, got CBOR.${this.constructor.name}`);
      }
      this._readFlag = true;
      return this._get();
    }
  }

  static Exception = class extends Error {
    constructor(message) {
      super(message);
    }
  }

  static #error(message) {
    if (message.length > 100) {
      message = message.substring(0, 100) + ' ...';
    }
    throw new CBOR.Exception(message);
  }

  static #ESCAPE_CHARACTERS = [
  //  0    1    2    3    4    5    6    7    8    9    A    B    C    D    E    F
      1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 , 'b', 't', 'n',  1 , 'f', 'r',  1 ,  1 ,
      1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,  1 ,
      0 ,  0 , '"',  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,
      0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,
      0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,
      0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 ,  0 , '\\'];

  constructor() {
    CBOR.#error("CBOR cannot be instantiated");
  }

  ///////////////////////////
  //       CBOR.Int        //
  ///////////////////////////
  static Int = class extends CBOR.#CborObject {

    #value;

    constructor(value) {
      super();
      this.#value = CBOR.#unifiedInt(value);
    }
    
    encode() {
      return CBOR.#addToHex(CBOR.#encodeIntegerOrTag(CBOR.#MT_UNSIGNED, this.#value));
    }

    internalToString(cborPrinter) {
      cborPrinter.append(this.#value.toString());
    }

    _get() {
      return this.#value;
    }

    static createInt8(value) {
      return CBOR.#createInt(value, -0x80n);
    }

    static createUint8(value) {
      return CBOR.#createInt(value, 0xffn);
    }

    static createInt16(value) {
      return CBOR.#createInt(value, -0x8000n);
    }

    static createUint16(value) {
      return CBOR.#createInt(value, 0xffffn);
    }

    static createInt32(value) {
      return CBOR.#createInt(value, -0x80000000n);
    }

    static createUint32(value) {
      return CBOR.#createInt(value, 0xffffffffn);
    }

    static createInt53(value) {
      return CBOR.#createInt(value, 0n);
    }

    static createInt64(value) {
      return CBOR.#createInt(value, -0x8000000000000000n);
    }

    static createUint64(value) {
      return CBOR.#createInt(value, 0xffffffffffffffffn);
    }
      
    static createInt128(value) {
      return CBOR.#createInt(value, -0x80000000000000000000000000000000n);
    }

    static createUint128(value) {
      return CBOR.#createInt(value, 0xffffffffffffffffffffffffffffffffn);
    }
  }

  ///////////////////////////
  //      CBOR.Float       //
  ///////////////////////////
  static Float = class extends CBOR.#CborObject {

    #value;
    #encoded;

    constructor(value) {
      super();
      this.#value = CBOR.#typeCheck(value, 'number');
      // Begin catching the forbidden use-case.
      if (!Number.isFinite(value)) {
        CBOR.#error("Not permitted: 'NaN/Infinity'");    
      }
      // Get the full F64 binary.
      const f64b = new Uint8Array(8);
      new DataView(f64b.buffer, 0, 8).setFloat64(0, value, false);
      if (value == 0) { // True for -0.0 as well! 
        this.#encoded = f64b.slice(0, 2);
      } else {
        // It is apparently a regular (non-zero) number.
        let f32exp;
        let f32signif;
        while (true) {  // "goto" surely beats quirky loop/break/return/flag constructs...
          // The following code depends on that Math.fround works as expected.
          if (value == Math.fround(value)) {
            // Nothing was lost during the conversion, F32 or F16 is on the menu.
            f32exp = ((f64b[0] & 0x7f) << 4) + (f64b[1] >> 4) - 0x380;
            f32signif = ((f64b[1] & 0x0f) << 19) + (f64b[2] << 11) + (f64b[3] << 3) + (f64b[4] >> 5);
            // Very small F32 numbers may require subnormal representation.
            if (f32exp <= 0) {
              // The implicit "1" becomes explicit using subnormal representation.
              f32signif += 0x800000;
              // Denormalize by shifting right 1-23 positions.
              f32signif >>= (1 - f32exp);
              f32exp = 0;
              // Subnormal F32 cannot be represented by F16, stick to F32.
              break;
            }
            // If F16 would lose precision, stick to F32.
            if (f32signif & 0x1fff) {
              break;
            }
            // Setup for F16.
            let f16exp = f32exp - 0x70;
            // Too small or too big for F16, or running into F16 NaN/Infinity space.
            if (f16exp <= -10 || f16exp > 30) {
              break;
            }
            let f16signif = f32signif >> 13;
            // Finally, check if we need to denormalize F16.
            if (f16exp <= 0) {
              if (f16signif & (1 << (1 - f16exp)) - 1) {
                // Losing bits is not an option, stick to F32.
                break;
              }
              // The implicit "1" becomes explicit using subnormal representation.
              f16signif += 0x400;
              // Put significand in position.
              f16signif >>= (1 - f16exp);
              // Valid and denormalized F16 have exponent = 0.
              f16exp = 0;
            }
            // A rarity, 16 bits turned out being sufficient for representing value.
            this.#encoded = CBOR.#int16ToByteArray( 
                // Put sign bit in position.
                ((f64b[0] & 0x80) << 8) +
                // Exponent.  Put it in front of significand.
                (f16exp << 10) +
                // Significand.
                f16signif);
          } else {
            // Converting value to F32 returned a truncated result.
            // Full 64-bit representation is required.
            this.#encoded = f64b;
          }
          // Common F16 and F64 return point.
          return;
        }
        // Broken loop: 32 bits are apparently needed for maintaining magnitude and precision.
        let f32bin = 
            // Put sign bit in position. Why not << 24?  JS shift doesn't work above 2^31...
            ((f64b[0] & 0x80) * 0x1000000) +
            // Exponent.  Put it in front of significand (<< 23).
            (f32exp * 0x800000) +
            // Significand.
            f32signif;
            this.#encoded = CBOR.#addArrays(CBOR.#int16ToByteArray(f32bin / 0x10000), 
                                            CBOR.#int16ToByteArray(f32bin % 0x10000));
      }
    }
    
    encode() {
      return CBOR.#addToHex(
        CBOR.#addArrays(new Uint8Array([(this.#encoded.length >> 2) + CBOR.#SIMPLE_FLOAT16]),
                        this.#encoded));
    }

    internalToString(cborPrinter) {
      let floatString = Object.is(this.#value,-0) ? '-0.0' : this.#value.toString();
      // Diagnostic Notation support.
      if (floatString.indexOf('.') < 0) {
        let matches = floatString.match(/\-?\d+/g);
        if (matches) {
          floatString = matches[0] + '.0' + floatString.substring(matches[0].length);
        }
      }
      cborPrinter.append(floatString);
    }

    _compare(decoded) {
      return CBOR.#compareArrays(this.#encoded, decoded);
    }

    _getLength() {
      return this.#encoded.length;
    }

    _get() {
      return this.#value;
    }

    static createExtendedFloat(value) {
      if (Number.isFinite(CBOR.#typeCheck(value, 'number'))) {
        return CBOR.Float(value);
      }
      let f64b = new Uint8Array(8);
      new DataView(f64b.buffer, 0, 8).setFloat64(0, value, false);
      let nf = CBOR.NonFinite(CBOR.#toBigInt(f64b));
      if (!nf.isSimple()) {
        CBOR.#error("createExtendedFloat() does not support NaN with payloads");
      }
      return nf;
    }

    static createFloat32(value, exact) {
      return CBOR.#returnConverted(false, value, exact);
    }

    static createFloat16(value, exact) {
      return CBOR.#returnConverted(true, value, exact);
    }
  }

  ///////////////////////////
  //     CBOR.String       //
  ///////////////////////////
  static String = class extends CBOR.#CborObject {

    #textString;

    constructor(textString) {
      super();
      this.#textString = CBOR.#typeCheck(textString, 'string');
    }
    
    encode() {
      let utf8 = new TextEncoder().encode(this.#textString);
      return CBOR.#addToHex(
        CBOR.#addArrays(CBOR.#encodeTagAndN(CBOR.#MT_STRING, utf8.length), utf8));
    }

    internalToString(cborPrinter) {
      cborPrinter.append('"');
      for (let q = 0; q < this.#textString.length; q++) {
        let c = this.#textString.charCodeAt(q);
        if (c <= 0x5c) {
          let escapedCharacter;
          if (escapedCharacter = CBOR.#ESCAPE_CHARACTERS[c]) {
            cborPrinter.append('\\');
            if (escapedCharacter == 1) {
              cborPrinter.append('u00').append(CBOR.#twoHex(c));
            } else {
              cborPrinter.append(escapedCharacter);
            }
            continue;
          }
        }
        cborPrinter.append(String.fromCharCode(c));
      }
      cborPrinter.append('"');
    }

    _get() {
      return this.#textString;
    }
  }

  ///////////////////////////
  //      CBOR.Bytes       //
  ///////////////////////////
  static Bytes = class extends CBOR.#CborObject {

    #byteString;

    constructor(byteString) {
      super();
      this.#byteString = CBOR.#bytesCheck(byteString);
    }
    
    encode() {
      return CBOR.#addToHex(
        CBOR.#addArrays(CBOR.#encodeTagAndN(CBOR.#MT_BYTES, this.#byteString.length), 
                        this.#byteString));
    }

    internalToString(cborPrinter) {
      cborPrinter.append(`h'${CBOR.#toHex(this.#byteString)}'`);
    }

    _get() {
      return this.#byteString;
    }
  }

  ///////////////////////////
  //     CBOR.Boolean      //
  ///////////////////////////
  static Boolean = class extends CBOR.#CborObject {

    #value;

    constructor(value) {
      super();
      this.#value = CBOR.#boolCheck(value);
    }
    
    encode() {
      return CBOR.#addToHex(
        new Uint8Array([this.#value ? CBOR.#SIMPLE_TRUE : CBOR.#SIMPLE_FALSE]));
    }

    internalToString(cborPrinter) {
      cborPrinter.append(this.#value.toString());
    }

    _get() {
      return this.#value;
    }
  }

  ///////////////////////////
  //      CBOR.Null        //
  ///////////////////////////
  static Null = class extends CBOR.#CborObject {
    
    encode() {
      return CBOR.#addToHex(new Uint8Array([CBOR.#SIMPLE_NULL]));
    }

    internalToString(cborPrinter) {
      cborPrinter.append('null');
    }
  }

  ///////////////////////////
  //      CBOR.Array       //
  ///////////////////////////
  static Array = class extends CBOR.#CborObject {

    _objects = [];

    add(object) {
      CBOR.#checkArgs(arguments, 1);
      this._immutableTest();
      this._objects.push(CBOR.#cborArgumentCheck(object));
      return this;
    }

    #getIndex(index, offset) {
      index = CBOR.#intCheck(index);
      if (index < 0 || index >= this._objects.length + offset) {
        CBOR.#error(`Array index out of range: ${index}`);
      }
      return index;
    }

    get(index) {
      CBOR.#checkArgs(arguments, 1);
      return this._markAsRead(this._objects[this.#getIndex(index, 0)]);
    }

    insert(index, object) {
      CBOR.#checkArgs(arguments, 2);
      this._immutableTest();
      this._objects.splice(this.#getIndex(index, 1), 0, CBOR.#cborArgumentCheck(object));
      return this;
    }

    update(index, object) {
      CBOR.#checkArgs(arguments, 2);
      this._immutableTest();
      return this._objects.splice(this.#getIndex(index, 0), 1, CBOR.#cborArgumentCheck(object))[0];
    }

    remove(index) {
      CBOR.#checkArgs(arguments, 1);
      this._immutableTest();
      return this._objects.splice(this.#getIndex(index, 0), 1)[0]; 
    }

    toArray() {
      let array = [];
      this._objects.forEach(object => array.push(object));
      return array;
    }

    #encodeBody(header) {
      this._objects.forEach(object => {
        header = CBOR.#addArrays(header, object.encode());
      });
      return CBOR.#addToHex(header);
    }

    encodeAsSequence() {
      return this.#encodeBody(new Uint8Array());
    }

    encode() {
      return this.#encodeBody(CBOR.#encodeTagAndN(CBOR.#MT_ARRAY, this._objects.length));
    }

    internalToString(cborPrinter) {
      if (cborPrinter.arrayFolding(this)) {
        cborPrinter.beginList('[');
        let notFirst = false;
        this._objects.forEach(object => {
          if (notFirst) {
            cborPrinter.append(',');
          }
          notFirst = true;
          cborPrinter.newlineAndIndent();
          object.internalToString(cborPrinter);
        });
        cborPrinter.endList(notFirst, ']');
      } else {
        cborPrinter.append('[');
        let notFirst = false;
        this._objects.forEach(object => {
          if (notFirst) {
            cborPrinter.append(',').space();
          }
          notFirst = true;
          object.internalToString(cborPrinter);
        });
        cborPrinter.append(']');
      }
    }

    _getLength() {
      return this._objects.length;
    }

    _isPrimitive() {
      return false;
    }
  }

  ///////////////////////////
  //       CBOR.Map        //
  ///////////////////////////
  static Map = class extends CBOR.#CborObject {

    _entries = [];
    #preSortedKeys = false;
    #lastLookup = 0;

    set(key, object) {
      CBOR.#checkArgs(arguments, 2);
      this._immutableTest();
      let newEntry = new CBOR.#Entry(key, object);
      this.#makeImmutable(key);
      let insertIndex = this._entries.length;
      if (insertIndex) {
        let endIndex = insertIndex - 1;
        if (this.#preSortedKeys) {
          // Normal case for deterministic decoding.
          if (this._entries[endIndex].compareAndTest(newEntry)) {
            CBOR.#error(`Non-deterministic order for key: ${key}`);
          }
        } else {
          // Programmatically created key or the result of unconstrained decoding.
          // Then we need to test and sort (always produce deterministic CBOR).
          // The algorithm is based on binary sort and insertion.
          insertIndex = 0;
          let startIndex = 0;
          while (startIndex <= endIndex) {
            let midIndex = (endIndex + startIndex) >> 1;
            if (newEntry.compareAndTest(this._entries[midIndex])) {
              // New key is bigger than the looked up entry.
              // Preliminary assumption: this is the one, but continue.
              insertIndex = startIndex = midIndex + 1;
            } else {
              // New key is smaller, search lower parts of the array.
              endIndex = midIndex - 1;
            }
          }
        }
      }
      // If insertIndex == this._entries.length, the key will be appended.
      // If insertIndex == 0, the key will be first in the list.
      this._entries.splice(insertIndex, 0, newEntry);
      return this;
    }

    setDynamic(dynamic) {
      return dynamic(this);
    }

    #lookup(key, mustExist) {
      let encodedKey = CBOR.#cborArgumentCheck(key).encode();
      let startIndex = 0;
      let endIndex = this._entries.length - 1;
      while (startIndex <= endIndex) {
        let midIndex = (endIndex + startIndex) >> 1;
        let entry = this._entries[midIndex];
        let diff = entry.compare(encodedKey);
        if (diff == 0) {
          this.#lastLookup = midIndex;
          return entry;
        }
        if (diff < 0) {
          startIndex = midIndex + 1;
        } else {
          endIndex = midIndex - 1;
        }
      }
      if (mustExist) {
        CBOR.#error(`Missing key: ${key}`);
      }
      return null;
    }

    update(key, object, existing) {
      CBOR.#checkArgs(arguments, 3);
      this._immutableTest();
      let entry = this.#lookup(key, existing);
      let previous;
      if (entry) {
        previous = entry.object;
        entry.object = CBOR.#cborArgumentCheck(object);
      } else {
        previous = null;
        this.set(key, object);
      }
      return previous;
    }

    merge(map) {
      CBOR.#checkArgs(arguments, 1);
      this._immutableTest();
      if (!(map instanceof CBOR.Map)) {
        CBOR.#error("Argument must be of type CBOR.Map");
      }
      map._entries.forEach(entry => {
        this.set(entry.key, entry.object);
      });
      return this;
    }

    get(key) {
      CBOR.#checkArgs(arguments, 1);
      return this._markAsRead(this.#lookup(key, true).object);
    }

    getConditionally(key, defaultObject) {
      CBOR.#checkArgs(arguments, 2);
      let entry = this.#lookup(key, false);
      // Note: defaultObject may be 'null'
      if (defaultObject) CBOR.#cborArgumentCheck(defaultObject);
      if (entry) {
        return this._markAsRead(entry.object);
      }
      return defaultObject;
    }

    getKeys() {
      let keys = [];
      this._entries.forEach(entry => {
        keys.push(entry.key);
      });
      return keys;
    }

    remove(key) {
      CBOR.#checkArgs(arguments, 1);
      this._immutableTest();
      let targetEntry = this.#lookup(key, true);
      this._entries.splice(this.#lastLookup, 1);
      return targetEntry.object;
    }

    _getLength() {
      return this._entries.length;
    }

    containsKey(key) {
      CBOR.#checkArgs(arguments, 1);
      return this.#lookup(key, false) != null;
    }

    encode() {
      let encoded = CBOR.#encodeTagAndN(CBOR.#MT_MAP, this._entries.length);
      this._entries.forEach(entry => {
        encoded = CBOR.#addArrays(encoded, 
                                  CBOR.#addArrays(entry.encodedKey, entry.object.encode()));
      });
      return CBOR.#addToHex(encoded);
    }

    internalToString(cborPrinter) {
      let notFirst = false;
      cborPrinter.beginList('{');
      this._entries.forEach(entry => {
        if (notFirst) {
          cborPrinter.append(',');
        }
        notFirst = true;
        cborPrinter.newlineAndIndent();
        entry.key.internalToString(cborPrinter);
        cborPrinter.append(':').space();
        entry.object.internalToString(cborPrinter);
      });
      cborPrinter.endList(notFirst, '}');
    }

    setSortingMode(preSortedKeys) {
      CBOR.#checkArgs(arguments, 1);
      this.#preSortedKeys = preSortedKeys;
      return this;
    }

    _isPrimitive() {
      return false;
    }

    #makeImmutable(object) {
      object._immutableFlag = true;
      if (object instanceof CBOR.Map) {
        object.getKeys().forEach(key => {
          this.#makeImmutable(object.get(key));
        });
      } else if (object instanceof CBOR.Array) {
        object.toArray().forEach(value => {
          this.#makeImmutable(value);
        });
      }
    }
  }

  static #Entry = class {

    constructor(key, object) {
      this.key = CBOR.#cborArgumentCheck(key);
      this.encodedKey = key.encode(); // Right, keys are immutable.
      this.object = CBOR.#cborArgumentCheck(object);
    }

    compare(encodedKey) {
      return CBOR.#compareArrays(this.encodedKey, encodedKey);
    }

    compareAndTest(entry) {
      let diff = this.compare(entry.encodedKey);
      if (diff == 0) {
        CBOR.#error(`Duplicate key: ${this.key}`);
      }
      return diff > 0;
    }
  }

  ///////////////////////////
  //       CBOR.Tag        //
  ///////////////////////////
  static Tag = class extends CBOR.#CborObject {

    static TAG_DATE_TIME  = 0n;
    static TAG_EPOCH_TIME = 1n;
    static TAG_COTX       = 1010n;
  
    static __TAG_BIG_POS  = 2n;
    static __TAG_BIG_NEG  = 3n;

    static __ERR_COTX     = "Invalid COTX object: ";
    static __ERR_DATE     = "Invalid ISO date/time object: ";
    static __ERR_EPOCH    = "Invalid Epoch time object: ";

    _tagNumber;
    _object;

    #dateTime;
    #epochTime;

    #cotxId;
    #cotxArgument;

    constructor(tagNumber, object) {
      super();
      this._tagNumber = CBOR.#unifiedInt(tagNumber);
      this._object = CBOR.#cborArgumentCheck(object);
      if (tagNumber < 0n || tagNumber >= 0x10000000000000000n) {
        CBOR.#error(`Tag number is out of range: ${tagNumber}`);
      }
      switch (this._tagNumber) {
        case CBOR.Tag.__TAG_BIG_POS:
        case CBOR.Tag.__TAG_BIG_NEG:
          CBOR.#error("Tag number reserved for 'bigint'");
        case CBOR.Tag.TAG_DATE_TIME:
          this.#dateTime = object.getDateTime();
          // We have mot read it...really.
          object._readFlag = false;
          break;
        case CBOR.Tag.TAG_EPOCH_TIME:
          this.#epochTime = object.getEpochTime();
          // We have mot read it...really.
          object._readFlag = false;
          break;
        case CBOR.Tag.TAG_COTX:
          if (object instanceof CBOR.Array && object.length == 2) {
            let array = object._objects
            if (array[0] instanceof CBOR.String) {
              // Note: _readFlag is by default set to true for the id.
              this.#cotxId = array[0].getString();
              // Note: the argument remains untouched.
              this.#cotxArgument = array;
              return;
            }
          }
          this.#errorInObject(CBOR.Tag.__ERR_COTX);
      }
    }

    getDateTime() {
      if (!this.#dateTime) {
        this.#errorInObject(CBOR.Tag.__ERR_DATE);
      }
      this._object.scan();
      return this.#dateTime;
    }

    getEpochTime() {
      if (!this.#epochTime) {
        this.#errorInObject(CBOR.Tag.__ERR_EPOCH);
      }
      this._object.scan();
      return this.#epochTime;
    }

    #errorInObject(message) {
      CBOR.#error(message + this.toDiagnostic(false));
    }

    encode() {
      return CBOR.#addToHex(
        CBOR.#addArrays(CBOR.#encodeIntegerOrTag(CBOR.#MT_TAG, this._tagNumber),
                        this._object.encode()));
    }

    internalToString(cborPrinter) {
      cborPrinter.append(this._tagNumber.toString()).append('(');
      if (this.#cotxArgument == null) {
        this._object.internalToString(cborPrinter);
      } else {
        cborPrinter.append('[');
        this._object.get(0).internalToString(cborPrinter);
        cborPrinter.append(',').space();
        this._object.get(1).internalToString(cborPrinter);
        cborPrinter.append(']');
      }
      cborPrinter.append(')');
    }

    getTagNumber() {
      return this._tagNumber;
    }
    
    get() {
      CBOR.#checkArgs(arguments, 0);
      return this._markAsRead(this._object);
    }

    _checkCotx() {
      if (!this.#cotxArgument) {
        this.#errorInObject(CBOR.Tag.__ERR_COTX);
      }
      this.get();
    }

    get cotxId() {
      this._checkCotx();
      return this.#cotxId;
    }

    get cotxObject() {
      this._checkCotx();
      return this._markAsRead(this.#cotxArgument[1]);
    }

    _isPrimitive() {
      return false;
    }

    static createCotxTag(id, object) {
      return CBOR.Tag(CBOR.Tag.TAG_COTX, 
        CBOR.Array().add(CBOR.String(id)).add(object));
    }
  }

  ///////////////////////////
  //      CBOR.Simple      //
  ///////////////////////////
  static Simple = class extends CBOR.#CborObject {

    #value;

    constructor(value) {
      super();
      this.#value = CBOR.#intCheck(value);
      if (value < 0 || value > 255 || (value > 23 && value < 32)) {
        CBOR.#error(`Simple value out of range: ${value}`);
      }
    }

    encode() {
      return CBOR.#addToHex(CBOR.#encodeTagAndN(CBOR.#MT_SIMPLE, this.#value));
    }

    internalToString(cborPrinter) {
      cborPrinter.append(`simple(${this.#value.toString()})`);
    }

    _get() {
      return this.#value;
    }
  }

  ///////////////////////////
  //    CBOR.NonFinite     //
  ///////////////////////////
  static NonFinite = class extends CBOR.#CborObject {

    #value;
    #original;
    #ieee754;

    constructor(value) {
      super();
      this.#original = CBOR.#typeCheck(value, 'bigint');
      this.#createDetEnc(value);
    }

    #createDetEnc(value) {
      badValue:
        while (true) {
          this.#ieee754 = CBOR.#fromBigInt(value);
          let exponent;
          switch (this.#ieee754.length) {
            case 2:
              exponent = 0x7c00n;
              break;
            case 4:
              exponent = 0x7f800000n;
              break;
            case 8:
              exponent = 0x7ff0000000000000n;
              break;
            default:
              break badValue;
          }
          let sign = this.#ieee754[0] > 0x7f;
          if ((value & exponent) != exponent) break badValue;
          switch (this.#ieee754.length) {
            case 4:
              if (value & ((1n << 13n) - 1n)) break;
              value >>= 13n;
              value &= 0x7fffn;
              if (sign) {
                value |= 0x8000n;
              }
              continue;
            case 8:
              if (value & ((1n << 29n) - 1n)) break;
              value >>= 29n;
              value &= 0x7fffffffn;
              if (sign) {
                value |= 0x80000000n;
              }
              continue;
          }
          this.#value = value;
          return;
        }
        CBOR.#error(`Not a non-finite number: ${this.#original}`);
    }

    isSimple() {
      if (this.#ieee754.length == 2) {
        switch (this.#value) {
          case 0x7e00n:
          case 0x7c00n:
          case 0xfc00n:
            return true;
        }
      }
      return false;
    }

    setSign(sign) {
      let mask = 1n << BigInt((this.#ieee754.length * 8) - 1);
      this.#createDetEnc((this.#value & (mask - 1n)) | 
                         (CBOR.#boolCheck(sign) ? mask : 0n));
      return this;
    }

    isNaN() {
      let mask;
      switch (this.#ieee754.length) {
        case 2:
          mask = 0x3ffn;
          break;
        case 4:
          mask = 0x7fffffn;
          break;
        default:
          mask = 0xfffffffffffffn;
      }
      return (mask & this.#value) != 0n;
    }

    getSign() {
      return this.#ieee754[0] > 0x7f;
    }

    static createPayload(payload) {
      CBOR.#typeCheck(payload, 'bigint');
      if ((payload & 0x1fffffffffffffn) != payload) {
        CBOR.#error(`Payload out of range: ${payload}`);
      }
      let left64 = (payload & 0x10000000000000n) ? 0xfff0000000000000n : 0x7ff0000000000000n;
      return CBOR.NonFinite(left64 + CBOR.#reversePayload(payload & 0xfffffffffffffn));
    }

    getNonFinite() {
      this.scan();
      return this.#value;
    }

    #toNonFinite64(significandLength) {
      let nf64 = this.#value;
      nf64 &= (1n << significandLength) - 1n;
      nf64 = 0x7ff0000000000000n | (nf64 << (52n - significandLength));
      if (this.getSign()) {
        nf64 |= 0x8000000000000000n;
      }
      return nf64;       
    }

    getPayload() {
      return (this.getSign() ? 0x10000000000000n : 0n) +
             CBOR.#reversePayload(this.getNonFinite64() & 0xfffffffffffffn);
    }

    encode() {
      return CBOR.#addToHex(
        CBOR.#addArrays(new Uint8Array([0xf9 + (this.#ieee754.length >> 2)]), this.#ieee754));
    }

    internalToString(cborPrinter) {  
      if (this.isSimple()) {
        cborPrinter.append(this.isNaN() ? "NaN" : this.getSign() ? "-Infinity" : "Infinity");
      } else {
        cborPrinter.append("float'").append(CBOR.#toHex(this.#ieee754)).append("'");
      }
    }
  
    _getLength() {
      return this.#ieee754.length;
    }
  
    _get() {
      switch (this.#ieee754.length) {
        case 2:
          return this.#toNonFinite64(10n);
        case 4:
          return this.#toNonFinite64(23n);
      }
      return this.#value;
    }

    _getValue() {
      return this.#value;
    }
  }

  //////////////////////////////////////////////////
  // The Proxy concept enables checks for invalid //
  // invocation by "new" and number of arguments. //
  //////////////////////////////////////////////////
  static #Proxy = class {

    constructor(numberOfArguments) {
      this.numberOfArguments = numberOfArguments;
    }

    apply(target, thisArg, argumentsList) {
      if (argumentsList.length != this.numberOfArguments) {
        CBOR.#error(`CBOR.${target.name} expects ${this.numberOfArguments} argument(s)`);
      }
      return new target(...argumentsList);
    }

    construct(target, args) {
      CBOR.#error(`CBOR.${target.name} does not permit "new"`);
    }
  }

  static Int = new Proxy(CBOR.Int, new CBOR.#Proxy(1));
  static Float = new Proxy(CBOR.Float, new CBOR.#Proxy(1));
  static String = new Proxy(CBOR.String, new CBOR.#Proxy(1));
  static Bytes = new Proxy(CBOR.Bytes, new CBOR.#Proxy(1));
  static Boolean = new Proxy(CBOR.Boolean, new CBOR.#Proxy(1));
  static Null = new Proxy(CBOR.Null, new CBOR.#Proxy(0));
  static Array = new Proxy(CBOR.Array, new CBOR.#Proxy(0));
  static Map = new Proxy(CBOR.Map, new CBOR.#Proxy(0));
  static Tag = new Proxy(CBOR.Tag, new CBOR.#Proxy(2));
  static Simple = new Proxy(CBOR.Simple, new CBOR.#Proxy(1));
  static NonFinite = new Proxy(CBOR.NonFinite, new CBOR.#Proxy(1));

  ///////////////////////////
  //     Decoder Core      //
  ///////////////////////////
  static Decoder = class {

    constructor(cbor, options) {
      this.cbor = CBOR.#bytesCheck(cbor);
      this.maxLength = cbor.length;
      this.sequenceMode = options & CBOR.SEQUENCE_MODE;
      this.strictMaps = !(options & CBOR.LENIENT_MAP_DECODING);
      this.strictNumbers = !(options & CBOR.LENIENT_NUMBER_DECODING);
      this.maxNestingLevel = 100;

      this.byteCount = 0;
      this.nestingLevel = 0;
    }

    eofError() {
      CBOR.#error("Reading past end of buffer");
    }

    enterLevel() {
      if (++this.nestingLevel > this.maxNestingLevel) {
        CBOR.#error(`Structure nesting level exceeding: ${this.maxNestingLevel}`);
      }
    }

    setMaxNestingLevel(maxLevel) {
      this.maxNestingLevel = CBOR.#intCheck(maxLevel);
      return this;
    }

    readByte() {
      if (this.byteCount >= this.maxLength) {
        if (this.sequenceMode && this.atFirstByte) {
          return 0;
        }
        this.eofError();
      }
      this.atFirstByte = false;
      return this.cbor[this.byteCount++];
    }
        
    readBytes(length) {
      if (this.byteCount + length  > this.maxLength) {
        this.eofError();
      }
      let result = new Uint8Array(length);
      let q = -1; 
      while (++q < length) {
        result[q] = this.cbor[this.byteCount++];
      }
      return result;
    }

    unsupportedTag(tag) {
      CBOR.#error(`Unsupported tag: 0x${CBOR.#twoHex(tag)}`);
    }

    rangeLimitedBigInt(value) {
      if (value > 0xffffffffn) {
        CBOR.#error("Length limited to 0xffffffff");
      }
      return Number(value);
    }

    printFloatDetErr(decoded) {
      CBOR.#error("Non-deterministic encoding of floating-point value: " + 
        CBOR.#twoHex((decoded.length >> 2) + CBOR.#SIMPLE_FLOAT16) + CBOR.#toHex(decoded));
    } 

    returnFloat(decoded, f64) {
      let cborFloat = CBOR.Float(f64);
      if (this.strictNumbers && cborFloat._compare(decoded)) {
        this.printFloatDetErr(decoded);
      }
      return cborFloat;
    }

    returnNonFinite (decoded, value) {
      let nonFinite = CBOR.NonFinite(value);
      if (this.strictNumbers && nonFinite._getValue() != value) {
        this.printFloatDetErr(decoded);
      }
      return nonFinite;
    }

    // Interesting algorithm...
    // 1. Read the F16 byte string.
    // 2. Convert the F16 byte string to its F64 IEEE 754 equivalent (JavaScript Number).
    // 3. Create a CBOR.Float object using the F64 Number as input. This causes CBOR.Float to
    //    create an '#encoded' byte string holding the deterministic IEEE 754 representation.
    // 4. Optionally verify that '#encoded' is equal to the byte string read at step 1.
    // Maybe not the most performant solution, but hey, this is a "Reference Implementation" :)
    decodeF16() {
      let decoded = this.readBytes(2);
      let value = CBOR.#toBigInt(decoded);
      let exponent = Number(value & 0x7c00n);
      let significand = Number(value & 0x3ffn);
      // Is it a non-finite number?
      if (exponent == 0x7c00) {
        // Yes, deal with it separately.
        return this.returnNonFinite(decoded, value);
      }
      // It is a "regular" number.
      if (exponent) {
        // Normal representation, add the implicit "1.".
        significand += 0x400;
        // -1: Keep fractional point in line with subnormal numbers.
        significand *= (1 << ((exponent / 0x400) - 1));
      }
      // Divide with: 2 ^ (Exponent offset + Size of significand - 1).
      let f64 = significand / 0x1000000;
      return this.returnFloat(decoded, decoded[0] < 128 ? f64 : -f64);
    }

    decodeF32() {
      let decoded = this.readBytes(4);
      let value = CBOR.#toBigInt(decoded);
      // Is it a non-finite number?
      if ((value & 0x7f800000n) == 0x7f800000n) {
        // Yes, deal with it separately.
        return this.returnNonFinite(decoded, value);
      }
      // It is a "regular" number.
      return this.returnFloat(decoded, new DataView(decoded.buffer, 0, 4).getFloat32(0, false));
    }

    decodeF64() {
      let decoded = this.readBytes(8);
      let value = CBOR.#toBigInt(decoded);
      // Is it a non-finite number?
      if ((value & 0x7ff0000000000000n) == 0x7ff0000000000000n) {
        // Yes, deal with it separately.
        return this.returnNonFinite(decoded, value);
      }
      // It is a "regular" number.
      return this.returnFloat(decoded, new DataView(decoded.buffer, 0, 8).getFloat64(0, false));
    }

    getObject() {
      let tag = this.readByte();

      // Begin with CBOR types that are uniquely defined by the tag byte.
      switch (tag) {
        case CBOR.#TAG_BIG_NEGATIVE:
        case CBOR.#TAG_BIG_UNSIGNED:
          let byteArray = this.getObject().getBytes();
          if (this.strictNumbers && (byteArray.length <= 8 || !byteArray[0])) {
            CBOR.#error("Non-deterministic bigint encoding");
          }
          let value = CBOR.#toBigInt(byteArray);
          return CBOR.Int(tag == CBOR.#TAG_BIG_NEGATIVE ? ~value : value);

        case CBOR.#SIMPLE_FLOAT16:
           return this.decodeF16();

        case CBOR.#SIMPLE_FLOAT32:
           return this.decodeF32();

        case CBOR.#SIMPLE_FLOAT64:
           return this.decodeF64();

        case CBOR.#SIMPLE_NULL:
          return CBOR.Null();
 
        case CBOR.#SIMPLE_TRUE:
        case CBOR.#SIMPLE_FALSE:
          return CBOR.Boolean(tag == CBOR.#SIMPLE_TRUE);
      }
      // Then decode CBOR types that blend length of data in the tag byte.
      let n = tag & 0x1f;
      let bigN = BigInt(n);
      if (n > 27) {
        this.unsupportedTag(tag);
      }
      if (n > 23) {
        // For 1, 2, 4, and 8 byte N.
        let q = 1 << (n - 24);
        let mask = 0xffffffffn << BigInt(q * 4);
        bigN = 0n;
        while (--q >= 0) {
          bigN <<= 8n;
          bigN += BigInt(this.readByte());
        }
        // If the upper half (for 2, 4, 8 byte N) of N or a single byte
        // N is zero, a shorter variant should have been used.
        // In addition, N must be > 23. 
        if (this.strictNumbers && (bigN < 24n || !(mask & bigN))) {
          CBOR.#error(`Non-deterministic N encoding for tag: 0x${CBOR.#twoHex(tag)}`);
        }
      }
      // N successfully decoded, now switch on major type (upper three bits).
      switch (tag & 0xe0) {
        case CBOR.#MT_SIMPLE:
          return CBOR.Simple(this.rangeLimitedBigInt(bigN));

        case CBOR.#MT_TAG:
          this.enterLevel();
          let cborTag = CBOR.Tag(bigN, this.getObject());
          --this.nestingLevel;
          return cborTag;

        case CBOR.#MT_UNSIGNED:
          return CBOR.Int(bigN);

        case CBOR.#MT_NEGATIVE:
          return CBOR.Int(~bigN);
    
        case CBOR.#MT_BYTES:
          return CBOR.Bytes(CBOR.#addToHex(this.readBytes(this.rangeLimitedBigInt(bigN))));
    
        case CBOR.#MT_STRING:
          return CBOR.String(new TextDecoder('utf-8', {fatal: true}).decode(
                                     this.readBytes(this.rangeLimitedBigInt(bigN))));
    
        case CBOR.#MT_ARRAY:
          this.enterLevel();
          let cborArray = CBOR.Array();
          for (let q = this.rangeLimitedBigInt(bigN); --q >= 0;) {
            cborArray.add(this.getObject());
          }
          --this.nestingLevel;
          return cborArray;
    
        case CBOR.#MT_MAP:
          this.enterLevel();
          let cborMap = CBOR.Map().setSortingMode(this.strictMaps);
          for (let q = this.rangeLimitedBigInt(bigN); --q >= 0;) {
            cborMap.set(this.getObject(), this.getObject());
          }
          --this.nestingLevel;
          // Programmatically added elements sort automatically. 
          return cborMap.setSortingMode(false);
    
        default:
          this.unsupportedTag(tag);
      }
    }

    decodeWithOptions() {
      this.atFirstByte = true;
      let object = this.getObject();
      if (this.sequenceMode) {
        if (this.atFirstByte) {
          return null;
        }
      } else if (this.byteCount < this.maxLength) {
        CBOR.#error("Unexpected data encountered after CBOR object");
      }
      return object;
    }

    getByteCount() {
      return this.byteCount;
    }
  }

  static decode(cbor) {
    return CBOR.initDecoder(cbor, 0).decodeWithOptions();
  }

  static initDecoder(cbor, options) {
    return new CBOR.Decoder(cbor, options);
  }

  static get SEQUENCE_MODE() {
    return 0x1;
  }

  static get LENIENT_MAP_DECODING() {
    return 0x2;
  }

  static get LENIENT_NUMBER_DECODING() {
    return 0x4;
  }

  //================================//
  //   Diagnostic Notation Support  //
  //================================//
  static DiagnosticNotation = class {

    static ParserError = class extends Error {
      constructor(message) {
        super(message);
      }
    }

    cborText;
    index;
    sequence;
  
    constructor(cborText, sequenceMode) {
      this.cborText = CBOR.#typeCheck(cborText, 'string');
      this.sequenceMode = sequenceMode;
      this.index = 0;
    }
 
    parserError(error) {
      // Unsurprisingly, error handling turned out to be the most complex part...
      let start = this.index - 100;
      if (start < 0) {
        start = 0;
      }
      let linePos = 0;
      while (start < this.index - 1) {
        if (this.cborText[start++] == '\n') {
          linePos = start;
        }
      }
      let complete = '';
      if (this.index > 0 && this.cborText[this.index - 1] == '\n') {
        this.index--;
      }
      let endLine = this.index;
      while (endLine < this.cborText.length) {
        if (this.cborText[endLine] == '\n') {
          break;
        }
        endLine++;
      }
      for (let q = linePos; q < endLine; q++) {
        complete += this.cborText[q];
      }
      complete += '\n';
      for (let q = linePos; q < this.index; q++) {
        complete += '-';
      }
      let lineNumber = 1;
      for (let q = 0; q < this.index - 1; q++) {
        if (this.cborText[q] == '\n') {
          lineNumber++;
        }
      }
      throw new CBOR.DiagnosticNotation.ParserError(`\n${complete}` +
                `^\n\nError in line ${lineNumber}. ${error}`);
    }
 
    readSequenceToEOF() {
      try {
        let sequence = [];
        this.scanNonSignficantData();
        while (this.index < this.cborText.length) {
          if (sequence.length) {
            if (this.sequenceMode) {
              this.scanFor(",");
            } else {
              this.readChar();
              this.parserError("Unexpected data after token");
            }
          }
          sequence.push(this.getObject());
        }
        if (!sequence.length && !this.sequenceMode) {
          this.readChar();
        }
        return sequence;
      } catch (e) {
        if (e instanceof CBOR.DiagnosticNotation.ParserError) {
          CBOR.#error(e.toString());
        }
        // The exception apparently came from a deeper layer.
        // Make it a parser error and remove the original error name.
        this.parserError(e.toString().replace(/.*Error\: ?/g, ''));
      }
    }

    getObject() {
      this.scanNonSignficantData();
      let cborObject = this.getRawObject();
      this.scanNonSignficantData();
      return cborObject;
    }
  
    continueList(validStop) {
      if (this.nextChar() == ',') {
        this.readChar();
        return true;
      }
      let actual = this.readChar();
      if (actual != validStop) {
        this.parserError(
          `Expected: ',' or '${validStop}' actual: ${this.toReadableChar(actual)}`);
      }
      this.index--;
      return false;
    }
  
    getRawObject() {
      switch (this.readChar()) {
    
        case '<':
          this.scanFor("<");
          let sequence = new Uint8Array();
          this.scanNonSignficantData();
          while (this.readChar() != '>') {
            this.index--;
            do {
              sequence = CBOR.#addArrays(sequence, this.getObject().encode());
            } while (this.continueList('>'));
          }
          this.scanFor(">");
          return CBOR.Bytes(CBOR.#addToHex(sequence));
  
        case '[':
          let array = CBOR.Array();
          this.scanNonSignficantData();
          while (this.readChar() != ']') {
            this.index--;
            do {
              array.add(this.getObject());
            } while (this.continueList(']'));
          }
          return array;
   
        case '{':
          let map = CBOR.Map();
          this.scanNonSignficantData();
          while (this.readChar() != '}') {
            this.index--;
            do {
              let key = this.getObject();
              this.scanFor(":");
              map.set(key, this.getObject());
            } while (this.continueList('}'));
          }
          return map;
     
        case '\'':
          return this.getString(true);
        
        case '"':
          return this.getString(false);

        case 'h':
          return this.getBytes(false);

        case 'b':
          if (this.nextChar() == '3') {
            this.scanFor("32'");
            this.parserError("b32 not implemented");
          }
          this.scanFor("64");
          return this.getBytes(true);
        
        case 't':
          this.scanFor("rue");
          return CBOR.Boolean(true);
     
        case 'f':
          if (this.nextChar() == 'a') {
            this.scanFor("alse");
            return CBOR.Boolean(false);
          }
          this.scanFor('loat');
          let floatBytes = this.getBytes(false).getBytes();
          switch (floatBytes.length) {
            case 2:
            case 4:
            case 8:
              break;
            default:
              this.parserError("Argument must be a 16, 32, or 64-bit floating-point number");
          }
          return CBOR.initDecoder(
            CBOR.#addArrays(new Uint8Array([0xf9 + (floatBytes.length >> 2)]), floatBytes),
            CBOR.LENIENT_NUMBER_DECODING).decodeWithOptions();
     
        case 'n':
          this.scanFor("ull");
          return CBOR.Null();

        case 's':
            this.scanFor("imple(");
            return this.simpleType();

        case '-':
          if (this.readChar() == 'I') {
            this.scanFor("nfinity");
            return CBOR.NonFinite(0xfc00n);
          }
          return this.getNumberOrTag(true);

        case '0':
        case '1':
        case '2':
        case '3':
        case '4':
        case '5':
        case '6':
        case '7':
        case '8':
        case '9':
            return this.getNumberOrTag(false);

        case 'N':
          this.scanFor("aN");
          return CBOR.NonFinite(0x7e00n);

        case 'I':
          this.scanFor("nfinity");
          return CBOR.NonFinite(0x7c00n);
        
        default:
          this.index--;
          this.parserError(`Unexpected character: ${this.toReadableChar(this.readChar())}`);
      }
    }

    simpleType() {
      let token = '';
      while (true)  {
        switch (this.nextChar()) {
          case ')':
            break;

          case '+':
          case '-':
          case 'e':
          case '.':
            this.parserError("Syntax error");

          default:
            token += this.readChar();
            continue;
        }
        break;
      }
      this.readChar();
      // clone() converts a numerical Simple into Boolean etc. if applicable. 
      return CBOR.Simple(Number(token.trim())).clone();
    }

    getNumberOrTag(negative) {
      let token = '';
      this.index--;
      let prefix = null;
      if (this.readChar() == '0') {
        switch (this.nextChar()) {
          case 'b':
          case 'o':
          case 'x':
            prefix = '0' + this.readChar();
            break;
        }
      }
      if (prefix == null) {
        this.index--;
      }
      let floatingPoint = false;
      while (true)  {
        token += this.readChar();
        switch (this.nextChar()) {
          case '\u0000':
          case ' ':
          case '\n':
          case '\r':
          case '\t':
          case ',':
          case ':':
          case '>':
          case ']':
          case '}':
          case '/':
          case '#':
          case '(':
          case ')':
            break;
          
          case '.':
          case 'e':
            if (!prefix) {
              floatingPoint = true;
            }
            continue;
            
          case '_':
            if (!prefix) {
              this.parserError("'_' is only permitted for 0b, 0o, and 0x numbers");
            }
            this.readChar();

          default:
            continue;
        }
        break;
      }
      if (floatingPoint) {
        this.testForNonDecimal(prefix);
        let value = Number(token);
        // Implicit overflow is not permitted
        if (!Number.isFinite(value)) {
          this.parserError("Floating point value out of range");
        }
        return CBOR.Float(negative ? -value : value);
      }
      if (this.nextChar() == '(') {
        // Do not accept '-', 0xhhh, or leading zeros
        this.testForNonDecimal(prefix);
        if (negative || (token.length > 1 && token.charAt(0) == '0')) {
          this.parserError("Tag syntax error");
        }
        this.readChar();
        let tagNumber = BigInt(token);
        let cborTag = CBOR.Tag(tagNumber, this.getObject());
        this.scanFor(")");
        return cborTag;
      }
      let bigInt = BigInt((prefix == null ? '' : prefix) + token);
      return CBOR.Int(negative ? -bigInt : bigInt);
    }

    testForNonDecimal(nonDecimal) {
      if (nonDecimal) {
        this.parserError("0b, 0o, and 0x prefixes are only permited for integers");
      }
    }

    nextChar() {
      if (this.index == this.cborText.length) return String.fromCharCode(0);
      let c = this.readChar();
      this.index--;
      return c;
    }

    toReadableChar(c) {
      let charCode = c.charCodeAt(0); 
      return charCode < 0x20 ? `\\u00${CBOR.#twoHex(charCode)}` : `'${c}'`;
    }

    scanFor(expected) {
      [...expected].forEach(c => {
        let actual = this.readChar(); 
        if (c != actual) {
          this.parserError(`Expected: '${c}' actual: ${this.toReadableChar(actual)}`);
        }
      });
    }

    getString(byteString) {
      let s = '';
      while (true) {
        let c;
        switch (c = this.readChar()) {
          // Control character handling
          case '\r':
            if (this.nextChar() == '\n') {
              continue;
            }
            c = '\n';
            break;

          case '\n':
            break;

          case '\\':
            switch (c = this.readChar()) {
              case '\n':
                continue;

              case '\'':
              case '"':
              case '\\':
                break;
  
              case 'b':
                c = '\b';
                break;
  
              case 'f':
                c = '\f';
                break;
  
              case 'n':
                c = '\n';
                break;
  
              case 'r':
                c = '\r';
                break;
  
              case 't':
                c = '\t';
                break;
  
              case 'u':
                let u16 = 0;
                for (let i = 0; i < 4; i++) {
                  u16 = (u16 << 4) + CBOR.#fromHex("0" + this.readChar())[0];
                }
                c = String.fromCharCode(u16);
                break;
  
              default:
                this.parserError(`Invalid escape character: ${this.toReadableChar(c)}`);
            }
            break;
 
          case '"':
            if (!byteString) {
              return CBOR.String(s);
            }
            break;

          case '\'':
            if (byteString) {
              return CBOR.Bytes(CBOR.#addToHex(new TextEncoder().encode(s)));
            }
            break;
          
          default:
            if (c.charCodeAt(0) < 0x20) {
              this.parserError(`Unexpected control character: ${this.toReadableChar(c)}`);
            }
        }
        s += c;
      }
    }
  
    getBytes(b64) {
      let token = '';
      this.scanFor("'");
      while(true) {
        let c;
        switch (c = this.readChar()) {
          case '\'':
            return CBOR.Bytes(b64 ? 
              CBOR.#fromBase64(token.replace(/-/g, '+').replace(/_/g, '/'))
                                  :
              CBOR.#fromHex(token));
         
          case ' ':
          case '\r':
          case '\n':
          case '\t':
            continue;

          default:
            token += c;
        }
      }
    }

    readChar() {
      if (this.index >= this.cborText.length) {
        this.parserError("Unexpected EOF");
      }
      return this.cborText[this.index++];
    }

    scanNonSignficantData() {
      while (this.index < this.cborText.length) {
        switch (this.nextChar()) {
          case ' ':
          case '\n':
          case '\r':
          case '\t':
            this.readChar();
            continue;

          case '/':
            this.readChar();
            while (this.readChar() != '/') {
            }
            continue;

          case '#':
            this.readChar();
            while (this.index < this.cborText.length && this.readChar() != '\n') {
            }
            continue;

          default:
            return;
        }
      }
    }
  }

//////////////////////////////////
//    CBOR.fromDiagnostic()     //
//   CBOR.fromDiagnosticSeq()   //
//////////////////////////////////

  static fromDiagnostic(cborText) {
    return new CBOR.DiagnosticNotation(cborText, false).readSequenceToEOF()[0];
  }

  static fromDiagnosticSeq(cborText) {
    return new CBOR.DiagnosticNotation(cborText, true).readSequenceToEOF();
  }

//================================//
//    Internal Support Methods    //
//================================//

  static #CborPrinter = class {

    indentationLevel = 0;
    startOfLine = 0;
    buffer = '';

    constructor(prettyPrint) {
      this.prettyPrint = prettyPrint;
    }

    beginList(endChar) {
      this.indentationLevel++;
      this.buffer += endChar;
    }

    append(string) {
      this.buffer += string;
      return this;
    }

    space() {
      if (this.prettyPrint) {
        this.buffer += ' ';
      }
    }

    arrayFolding(array) {
      if (this.prettyPrint) {
        if (array.length == 0) {
          return false;
        }
        let arraysInArrays = true;
        for (let q = 0; q < array.length; q++) {
          if (!(array.get(q) instanceof CBOR.Array)) {
            arraysInArrays = false;
            break;
          }
        }
        if (arraysInArrays) {
            return true;
        }
        if (this.buffer.length - this.startOfLine + // Where we are standing at the moment.
          array.length +                            // space after comma.
          2 +                                       // [] 
          array.toDiagnostic(false).length > 70) {
          return true;
        }
      }
      return false;
    }

    newlineAndIndent() {
      if (this.prettyPrint) {
        this.startOfLine = this.buffer.length;
        this.buffer += '\n';
        for (let i = 0; i < this.indentationLevel; i++) {
          this.buffer += '  ';
        }
      }
    }

    endList(notEmpty, endChar) {
      this.indentationLevel--;
      if (notEmpty) {
        this.newlineAndIndent();
      }
      this.buffer += endChar;
    }
  }

  static #encodeTagAndN(majorType, n) {
    let modifier = n;
    let length = 0;
    if (n > 23) {
      modifier = 24;
      length = 1;
      let nextRange = 0x100;
      while (length < 8 && n >= nextRange) {
        modifier++;
        length <<= 1;
        nextRange *= nextRange;
      }
    }
    let encoded = new Uint8Array(length + 1);
    encoded[0] = majorType | modifier;
    while (length > 0) {
      encoded[length--] = n;
      n /= 256;
    }
    return encoded;
  }

  static #argTypeError(object, type) {
    CBOR.#error(object === undefined ? "Undefined argument" : `Argument is not a '${type}'`);
  }

  static #bytesCheck(byteArray) {
    if (byteArray instanceof Uint8Array) {
      return byteArray;
    }
    CBOR.#argTypeError(byteArray, 'Uint8Array');
  }

  static #typeCheck(object, type) {
    if (typeof object != type) {
      CBOR.#argTypeError(object, type);
    }
    return object;
  }

  static #createInt(value, limit) {
    value = CBOR.#unifiedInt(value);
    let cborInt = CBOR.Int(value);
    CBOR.#rangeCheck(value, limit);
    return cborInt;
  }

  static #rangeError(type, valueString) {
    CBOR.#error(`Value out of range for "${type}": ${valueString}`);
  }

  static #returnConverted(float16Flag, value, exact) {
    let type = CBOR.#boolCheck(float16Flag) ? "float16" : "float32";
    let converted;
    if (Number.isFinite(value)) {
      converted = Math.fround(value);
      let success;
      if (success = Number.isFinite(converted)) {
        if (float16Flag) {
          converted = Math.f16round(converted);
          success = Number.isFinite(converted);
        }
      }
      if (!success) {
        CBOR.#error(`${value} out of range for "${type}"`);
      }
      if (CBOR.#boolCheck(exact) && value != converted) {
        CBOR.#error(`${value} cannot be exactly represented by "${type}"`);
      }
    } else {
      converted = value;
    }
    return CBOR.Float(converted);
  }

  static #rangeCheck(value, limit) {
    let upper;
    if (limit < 0n) {
      upper = ~limit; // two's complement 
    } else if (limit) {
      upper = limit;
      limit = 0n;
    } else {
      upper = 9007199254740991n;
      limit = -9007199254740991n;
    }
    if (value < limit || value > upper) {
      if (limit < 0n && upper != 9007199254740991n) {
        upper++;
      }
      let bits = 0;
      while (upper) {
        upper >>= 1n;
        bits++;
      }
      CBOR.#rangeError((limit ? "Int" : "Uint") + bits, value.toString());
    }
  }

  static #unifiedInt(value) {
    return typeof value == 'bigint' ? value : BigInt(CBOR.#intCheck(value));
  }

  static #intCheck(value) {
    CBOR.#typeCheck(value, 'number');
    if (Number.isSafeInteger(value)) {
      return value;
    } else {
      CBOR.#error(`Invalid integer: ${value.toString()}`);
    }
  }

  static #boolCheck(value) {
    return CBOR.#typeCheck(value, 'boolean');
  }

  static #encodeIntegerOrTag(tag, value) {
    // Negative values only applies to integers.
    if (value < 0n) {
      value = ~value;
      tag = CBOR.#MT_NEGATIVE;
    }
    // Convert BigInt to Uint8Array (but with a twist).
    let byteArray = CBOR.#fromBigInt(value);
    let length = byteArray.length;
    // Prepare for "integer" encoding (1, 2, 4, 8).  Only 3, 5, 6, and 7 need an action.
    while (length < 8 && length > 2 && length != 4) {
      byteArray = CBOR.#addArrays(new Uint8Array([0]), byteArray);
      length++;
    }
    // Does this number qualify as a "bigint"?
    if (length <= 8) {
      // Apparently not, encode it as an "int".
      if (length == 1 && byteArray[0] <= 23) {
        return new Uint8Array([tag | byteArray[0]]);
      }
      let modifier = 24;
      while (length >>= 1) {
          modifier++;
      }
      return CBOR.#addArrays(new Uint8Array([tag | modifier]), byteArray);
    }
    // It is a "bigint".
    return CBOR.#addArrays(new Uint8Array([tag ? CBOR.#TAG_BIG_NEGATIVE : CBOR.#TAG_BIG_UNSIGNED]), 
                           CBOR.Bytes(byteArray).encode());
  }
  
  static #int16ToByteArray(int16) {
    return new Uint8Array([int16 / 256, int16 % 256]);
  }

  static #toHex(byteArray) {
    if (CBOR.#NATIVE_HEX_AND_B64) {
      return byteArray.toHex();
    }
    let hex = '';
    byteArray.forEach(byte => {
      hex += byte.toString(16).padStart(2, '0');
    });
    return hex;
  }

  // Makes "cbor.toHex()" work for the byte arrays that CBOR.js returns, also when
  // there is no built-in method. "Uint8Array" itself is not changed.
  static #addToHex(byteArray) {
    if (!CBOR.#NATIVE_HEX_AND_B64) {
      Object.defineProperty(byteArray, 'toHex', CBOR.#TO_HEX_PROPERTY);
    }
    return byteArray;
  }

  static #TO_HEX_PROPERTY = {
    value: function() {
      return CBOR.#toHex(this);
    },
    writable: true,
    configurable: true
  };

  static #fromHex(hex) {
    if (CBOR.#NATIVE_HEX_AND_B64) {
      return Uint8Array.fromHex(hex);
    }
    if (hex.length % 2 || /[^0-9a-fA-F]/.test(hex)) {
      throw new SyntaxError("Invalid hex string");
    }
    let result = new Uint8Array(hex.length / 2);
    for (let q = 0; q < result.length; q++) {
      result[q] = parseInt(hex.substring(q * 2, q * 2 + 2), 16);
    }
    return CBOR.#addToHex(result);
  }

  static #BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  static #fromBase64(b64) {
    if (CBOR.#NATIVE_HEX_AND_B64) {
      return Uint8Array.fromBase64(b64);
    }
    // Like the built-in method: whitespace is ignored and padding is optional,
    // but if there is padding, it must be complete.
    b64 = b64.replace(/[ \t\n\f\r]/g, '');
    let data = b64.length % 4 ? b64 : b64.replace(/={1,2}$/, '');
    if (data.length % 4 == 1 || /[^A-Za-z0-9+/]/.test(data)) {
      throw new SyntaxError("Invalid base64 string");
    }
    let result = new Uint8Array(Math.floor(data.length * 3 / 4));
    let bits = 0;
    let bitCount = 0;
    let index = 0;
    for (let q = 0; q < data.length; q++) {
      bits = ((bits << 6) | CBOR.#BASE64.indexOf(data[q])) & 0xffff;
      bitCount += 6;
      if (bitCount >= 8) {
        bitCount -= 8;
        result[index++] = bits >> bitCount;
      }
    }
    return CBOR.#addToHex(result);
  }

  static #twoHex(byte) {
    return CBOR.#toHex(new Uint8Array([byte]));
  }

  static #cborArgumentCheck(object) {
    if (object instanceof CBOR.#CborObject) {
      return object;
    }
    CBOR.#error(`Argument is not a CBOR.* object: ${object ? object.constructor.name : 'null'}`);
  }

  static #getInstant(date) {
    if (date instanceof Date) {
      return date.getTime();
    }
    CBOR.#error(`Argument is not a Date object: ${date}`);
  }

  static #checkArgs(list, expected)  {
    if (list.length != expected) {
      CBOR.#error(`Expected number of arguments: ${expected}`);
    }
  }

  static #epochCheck(epochMillis) {
    if (!Number.isFinite(epochMillis) ||
        epochMillis < 0 || epochMillis > 253402300799000 /* "9999-12-31T23:59:59Z" */) {
      CBOR.#error(`Epoch out of range: ${epochMillis}`);
    }
    return epochMillis;
  }

  static #dateCheck(time, instant) {
    if (time < 0 || time > 253402300799000) {
      CBOR.#error(`Date object out of range: ${instant.toISOString()}`);
    }
    return time;
  }

  static #millisCheck(time, millis) {
    return time % 1000 ? millis : false;
  }

  static #reversePayload(b51b0) {
    let reversed = 0n;
    let bitCount = 0;
    while (b51b0 > 0n) {
      bitCount++;
      reversed <<= 1n;
      if ((b51b0 & 1n) == 1n)
        reversed |= 1n;
      b51b0 >>= 1n;
    }
    return reversed << BigInt(52 - bitCount);
  }

  static #timeRound(time, millis) {
    if (!millis) {
      let reminder = time % 1000;
      if (time < 0) {
        if (reminder < -500) {
          time -= 1000;
        }
      } else {
        if (reminder >= 500) {
          time += 1000;
        }
      }
      time -= reminder;
    }
    return time;
  }

  static #addArrays(a, b) {
    let result = new Uint8Array(a.length + b.length);
    result.set(a);
    result.set(b, a.length);
    return result;
  }

  static #compareArrays(a, b) {
    let minIndex = Math.min(a.length, b.length);
    for (let i = 0; i < minIndex; i++) {
      let diff = a[i] - b[i];
      if (diff != 0) {
        return diff;
      }
    }
    return a.length - b.length;
  }

  static #toBigInt(byteArray) {
    let value = 0n;
    CBOR.#bytesCheck(byteArray).forEach(byte => {
      value <<= 8n;
      value += BigInt(byte);
    });
    return value;
  }

  static #fromBigInt(bigint) {
    if (bigint < 0n) {
      CBOR.#error(`Argument out of range: ${bigint}`);
    }
    let array = [];
    do {
      array.push(Number(bigint & 0xffn));
    } while (bigint >>= 8n);
    return new Uint8Array(array.reverse());
  }

//================================//
//     Public Support Methods     //
//================================//

  static createDateTime(instant, millis, utc) {
    let time = CBOR.#getInstant(instant);
    millis = CBOR.#millisCheck(time, millis);
    time = CBOR.#timeRound(CBOR.#dateCheck(time, instant), millis);
    let offset = instant.getTimezoneOffset();
    if (!utc) {
      time -= offset * 60000;
    }
    instant = new Date();
    instant.setTime(time);
    let dateTime = instant.toISOString();
    if (millis) {
      // Remove trailing zeros.
      dateTime = dateTime.substring(0, 23);
      let i = 22;
      while (dateTime.charAt(i) == '0') {
        dateTime = dateTime.substring(0, i--);
      }
    } else {
      dateTime = dateTime.substring(0, 19);
    }
    if (utc) {
      dateTime += 'Z';
    } else {
      if (offset >  0) {
        dateTime += '-';
      } else {
        dateTime += '+';
        offset = -offset;
      }
      dateTime += String(Math.floor(offset / 60)).padStart(2, "0") + ":" +
        String(Math.floor(offset % 60)).padStart(2, "0");
    }
    return CBOR.String(dateTime);
  }

  static createEpochTime(instant, millis) {
    let epochMillis = CBOR.#epochCheck(CBOR.#getInstant(instant));
    millis = CBOR.#millisCheck(epochMillis, millis);
    let epochSeconds = CBOR.#timeRound(epochMillis, millis) / 1000;
    return millis ? CBOR.Float(epochSeconds) : CBOR.Int(Math.floor(epochSeconds));
  }
}

module.exports = CBOR;
