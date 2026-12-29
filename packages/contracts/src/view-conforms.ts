/** JSON columns are untyped in the schema, so only their presence is checked. */
type Serialized<Value> = unknown extends Value ? any : Value extends Date ? string : Value;
type OnTheWire<Row> = { [Key in keyof Row]: Serialized<Row[Key]> };

/** `true` when a stored row still satisfies a published view; otherwise says what differs. */
export type Conforms<Row, View> = keyof View extends keyof Row
  ? OnTheWire<Row> extends View
    ? true
    : ['type changed', OnTheWire<Row>]
  : ['missing columns', Exclude<keyof View, keyof Row>];

export type Expect<Check extends true> = Check;
