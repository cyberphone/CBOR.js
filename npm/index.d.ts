// TypeScript declarations for the CBOR.js API.
// Documentation: https://cyberphone.github.io/CBOR.js/doc/

// Exists only in the type system. It makes "instanceof CBOR.Int" etc. narrow
// correctly, which it would not if the wrapper types had identical members.
declare const wrapperType: unique symbol;

declare namespace CBOR {

  /** The current API version. */
  const version: string;

  /** Thrown for encoding, decoding, and argument errors. */
  class Exception extends Error {
    constructor(message: string);
  }

  /**
   * Members shared by all CBOR wrapper objects.
   * A method that does not match the actual type, like `getString()` on a `CBOR.Int`,
   * throws a `CBOR.Exception`.
   */
  interface Wrapper {
    readonly [wrapperType]: string;

    /** Returns an integer in the range -0x80 to 0x7f. */
    getInt8(): number;
    /** Returns an integer in the range 0 to 0xff. */
    getUint8(): number;
    /** Returns an integer in the range -0x8000 to 0x7fff. */
    getInt16(): number;
    /** Returns an integer in the range 0 to 0xffff. */
    getUint16(): number;
    /** Returns an integer in the range -0x80000000 to 0x7fffffff. */
    getInt32(): number;
    /** Returns an integer in the range 0 to 0xffffffff. */
    getUint32(): number;
    /** Returns an integer in the range `Number.MIN_SAFE_INTEGER` to `Number.MAX_SAFE_INTEGER`. */
    getInt53(): number;
    /** Returns an integer in the signed 64-bit range. */
    getInt64(): bigint;
    /** Returns an integer in the unsigned 64-bit range. */
    getUint64(): bigint;
    /** Returns an integer in the signed 128-bit range. */
    getInt128(): bigint;
    /** Returns an integer in the unsigned 128-bit range. */
    getUint128(): bigint;
    /** Returns an integer of any size. */
    getBigInt(): bigint;

    /** Returns a floating-point number that fits float16. */
    getFloat16(): number;
    /** Returns a floating-point number that fits float32. */
    getFloat32(): number;
    /** Returns a floating-point number. */
    getFloat64(): number;
    /** Like `getFloat64()`, but also returns `NaN`, `Infinity`, and `-Infinity`. */
    getExtendedFloat64(): number;
    /** Returns a non-finite number expanded to 64 bits. */
    getNonFinite64(): bigint;

    getString(): string;
    getBytes(): Uint8Array;
    getBoolean(): boolean;
    /** Returns the value of a `CBOR.Simple`. */
    getSimple(): number;
    /** Returns `true` if the object is a `CBOR.Null`. */
    isNull(): boolean;

    /** Returns the time held by an ISO date/time string or a tag 0 object. */
    getDateTime(): Date;
    /** Returns the time held by an Epoch time number or a tag 1 object. */
    getEpochTime(): Date;

    /** Returns the object in deterministic CBOR encoding. */
    encode(): Uint8Array;
    /** Returns a copy of the object. */
    clone(): Wrapper;
    /** Returns `true` if `object` is a wrapper object with the same CBOR encoding. */
    equals(object: unknown): boolean;
    /** Returns the object in diagnostic notation. */
    toDiagnostic(prettyPrint: boolean): string;
    /** Same as `toDiagnostic(true)`. */
    toString(): string;
    /** Throws a `CBOR.Exception` if the object, or any object in it, has not been read. */
    checkForUnread(): this;
    /** Marks the object, and all objects in it, as read. */
    scan(): this;
  }

  interface Int extends Wrapper {
    readonly [wrapperType]: 'Int';
  }

  /** Each `create*()` method throws a `CBOR.Exception` if `value` is out of range. */
  const Int: {
    (value: number | bigint): Int;
    readonly prototype: Int;
    createInt8(value: number | bigint): Int;
    createUint8(value: number | bigint): Int;
    createInt16(value: number | bigint): Int;
    createUint16(value: number | bigint): Int;
    createInt32(value: number | bigint): Int;
    createUint32(value: number | bigint): Int;
    createInt53(value: number | bigint): Int;
    createInt64(value: number | bigint): Int;
    createUint64(value: number | bigint): Int;
    createInt128(value: number | bigint): Int;
    createUint128(value: number | bigint): Int;
  };

  interface Float extends Wrapper {
    readonly [wrapperType]: 'Float';
    /** Length in bytes of the IEEE 754 encoding: 2, 4, or 8. */
    readonly length: number;
  }

  const Float: {
    /** `value` must be finite. */
    (value: number): Float;
    readonly prototype: Float;
    /** Like `CBOR.Float()`, but also accepts `NaN`, `Infinity`, and `-Infinity`. */
    createExtendedFloat(value: number): Float | NonFinite;
    /** Converts `value` to float16. If `exact` is `true`, the conversion must be lossless. */
    createFloat16(value: number, exact: boolean): Float;
    /** Converts `value` to float32. If `exact` is `true`, the conversion must be lossless. */
    createFloat32(value: number, exact: boolean): Float;
  };

  interface NonFinite extends Wrapper {
    readonly [wrapperType]: 'NonFinite';
    /** Length in bytes of the IEEE 754 encoding: 2, 4, or 8. */
    readonly length: number;
    /** Returns the number in its most compact form. */
    getNonFinite(): bigint;
    /** Returns `true` for all variants of NaN. */
    isNaN(): boolean;
    /** Returns `true` for the default NaN, `Infinity`, and `-Infinity`. */
    isSimple(): boolean;
    /** Returns `true` if the sign bit is set. */
    getSign(): boolean;
    setSign(sign: boolean): this;
    /** Returns the payload, see `CBOR.NonFinite.createPayload()`. */
    getPayload(): bigint;
  }

  const NonFinite: {
    /** `value` must be a 16, 32, or 64-bit non-finite number in IEEE 754 encoding. */
    (value: bigint): NonFinite;
    readonly prototype: NonFinite;
    /** `payload` must be in the range 0 to 0x1fffffffffffff. */
    createPayload(payload: bigint): NonFinite;
  };

  interface String extends Wrapper {
    readonly [wrapperType]: 'String';
  }

  const String: {
    (textString: string): String;
    readonly prototype: String;
  };

  interface Bytes extends Wrapper {
    readonly [wrapperType]: 'Bytes';
  }

  const Bytes: {
    (byteString: Uint8Array): Bytes;
    readonly prototype: Bytes;
  };

  interface Boolean extends Wrapper {
    readonly [wrapperType]: 'Boolean';
  }

  const Boolean: {
    (value: boolean): Boolean;
    readonly prototype: Boolean;
  };

  interface Null extends Wrapper {
    readonly [wrapperType]: 'Null';
  }

  const Null: {
    (): Null;
    readonly prototype: Null;
  };

  interface Array extends Wrapper {
    readonly [wrapperType]: 'Array';
    /** Number of objects in the array. */
    readonly length: number;
    /** Appends `object` to the array. */
    add(object: Wrapper): this;
    get(index: number): Wrapper;
    /** Inserts `object` before `index`. If `index` is equal to `length`, `object` is appended. */
    insert(index: number, object: Wrapper): this;
    /** Replaces the object at `index` and returns the previous object. */
    update(index: number, object: Wrapper): Wrapper;
    /** Removes the object at `index` and returns it. */
    remove(index: number): Wrapper;
    /** Returns a JavaScript array holding the objects. */
    toArray(): Wrapper[];
    /** Returns the objects encoded as a CBOR sequence. */
    encodeAsSequence(): Uint8Array;
  }

  const Array: {
    (): Array;
    readonly prototype: Array;
  };

  interface Map extends Wrapper {
    readonly [wrapperType]: 'Map';
    /** Number of map entries. */
    readonly length: number;
    /** Adds a map entry. Throws a `CBOR.Exception` if `key` is already defined. */
    set(key: Wrapper, object: Wrapper): this;
    /** Calls `dynamic` with the map and returns the result, which permits chaining. */
    setDynamic<T>(dynamic: (map: this) => T): T;
    /** Returns the object for `key`. Throws a `CBOR.Exception` if `key` is not defined. */
    get(key: Wrapper): Wrapper;
    /** Returns the object for `key`, or `defaultObject` if `key` is not defined. */
    getConditionally<T extends Wrapper | null>(key: Wrapper, defaultObject: T): Wrapper | T;
    containsKey(key: Wrapper): boolean;
    /**
     * Replaces the object for `key` and returns the previous object.
     * If `key` is not defined, `existing` = `true` throws a `CBOR.Exception`,
     * while `existing` = `false` adds the entry and returns `null`.
     */
    update(key: Wrapper, object: Wrapper, existing: true): Wrapper;
    update(key: Wrapper, object: Wrapper, existing: boolean): Wrapper | null;
    /** Removes the entry for `key` and returns its object. */
    remove(key: Wrapper): Wrapper;
    /** Adds all entries of `map`. */
    merge(map: Map): this;
    getKeys(): Wrapper[];
    /** If `true`, `set()` requires that keys are provided in ascending (CBOR) order. */
    setSortingMode(preSortedKeys: boolean): this;
  }

  const Map: {
    (): Map;
    readonly prototype: Map;
  };

  interface Tag extends Wrapper {
    readonly [wrapperType]: 'Tag';
    /** Returns the tagged object. */
    get(): Wrapper;
    getTagNumber(): bigint;
    /** The object ID of a COTX tag. Throws a `CBOR.Exception` for other tags. */
    readonly cotxId: string;
    /** The wrapped object of a COTX tag. Throws a `CBOR.Exception` for other tags. */
    readonly cotxObject: Wrapper;
  }

  const Tag: {
    (tagNumber: number | bigint, object: Wrapper): Tag;
    readonly prototype: Tag;
    /** Tag 0: ISO date/time string. */
    readonly TAG_DATE_TIME: bigint;
    /** Tag 1: Epoch time. */
    readonly TAG_EPOCH_TIME: bigint;
    /** Tag 1010: COTX. */
    readonly TAG_COTX: bigint;
    /** Creates a COTX tag. */
    createCotxTag(id: string, object: Wrapper): Tag;
  };

  interface Simple extends Wrapper {
    readonly [wrapperType]: 'Simple';
  }

  const Simple: {
    /** `value` must be in the range 0 to 23 or 32 to 255. */
    (value: number): Simple;
    readonly prototype: Simple;
  };

  /** Created by `CBOR.initDecoder()`. */
  interface Decoder {
    /** Sets the maximum nesting level of arrays, maps, and tags. The default is 100. */
    setMaxNestingLevel(maxLevel: number): this;
    /** Returns the next object, or `null` at the end of the data in `CBOR.SEQUENCE_MODE`. */
    decodeWithOptions(): Wrapper | null;
    /** Returns the number of bytes read so far. */
    getByteCount(): number;
  }

  /** Decodes one CBOR object, which must use deterministic encoding. */
  function decode(cbor: Uint8Array): Wrapper;

  /** Creates a decoder. `options` are combined with `|`, 0 sets the default mode. */
  function initDecoder(cbor: Uint8Array, options: number): Decoder;

  /** Decoder option: accept a CBOR sequence. */
  const SEQUENCE_MODE: number;
  /** Decoder option: accept map keys in any order. */
  const LENIENT_MAP_DECODING: number;
  /** Decoder option: accept non-deterministic encoding of numbers. */
  const LENIENT_NUMBER_DECODING: number;

  /** Decodes one object in diagnostic notation. */
  function fromDiagnostic(cborText: string): Wrapper;
  /** Decodes zero or more comma-separated objects in diagnostic notation. */
  function fromDiagnosticSeq(cborText: string): Wrapper[];

  /** Creates an ISO date/time string object. */
  function createDateTime(instant: Date, millis: boolean, utc: boolean): String;
  /** Creates an Epoch time object: `CBOR.Float` if there are milliseconds, else `CBOR.Int`. */
  function createEpochTime(instant: Date, millis: boolean): Int | Float;
}

export = CBOR;
