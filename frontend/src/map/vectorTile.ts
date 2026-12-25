// Reads a vector tile (Mapbox Vector Tile 2.1): the shapes and names of a piece of the map

export interface Shape {
  type: number; // 1 point, 2 line, 3 area
  props: Record<string, string | number | boolean>;
  parts: number[][]; // Each part is x, y, x, y...
}
export interface TileLayer {
  extent: number;
  shapes: Shape[];
}

class Reader {
  pos = 0;
  private bytes: Uint8Array;
  private view: DataView;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get left() {
    return this.pos < this.bytes.length;
  }
  number() {
    let value = 0;
    let factor = 1;
    for (;;) {
      const byte = this.bytes[this.pos++];
      if (byte === undefined) throw new Error("Vector tile cut short");
      value += (byte & 127) * factor;
      if (byte < 128) return value;
      factor *= 128;
    }
  }
  block() {
    const size = this.number();
    this.pos += size;
    if (this.pos > this.bytes.length) throw new Error("Vector tile cut short");
    return this.bytes.subarray(this.pos - size, this.pos);
  }
  fixed(size: 4 | 8) {
    this.pos += size;
    return size === 4 ? this.view.getFloat32(this.pos - 4, true) : this.view.getFloat64(this.pos - 8, true);
  }
  skip(wire: number) {
    if (wire === 0) this.number();
    else if (wire === 1) this.pos += 8;
    else if (wire === 2) this.block();
    else if (wire === 5) this.pos += 4;
    else throw new Error("Not a vector tile");
  }
}

const decoder = new TextDecoder();
const zigzag = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);

// Calls `on` with each field; the ones it does not read are skipped
function fields(bytes: Uint8Array, on: (field: number, reader: Reader, wire: number) => boolean) {
  const reader = new Reader(bytes);
  while (reader.left) {
    const key = reader.number();
    if (!on(key >> 3, reader, key & 7)) reader.skip(key & 7);
  }
}

function readValue(bytes: Uint8Array) {
  let value: string | number | boolean = "";
  fields(bytes, (field, reader) => {
    if (field === 1) value = decoder.decode(reader.block());
    else if (field === 2) value = reader.fixed(4);
    else if (field === 3) value = reader.fixed(8);
    else if (field === 4 || field === 5) value = reader.number();
    else if (field === 6) value = zigzag(reader.number());
    else if (field === 7) value = reader.number() === 1;
    else return false;
    return true;
  });
  return value;
}

function readParts(bytes: Uint8Array) {
  const reader = new Reader(bytes);
  const parts: number[][] = [];
  let x = 0;
  let y = 0;
  while (reader.left) {
    const command = reader.number();
    const kind = command & 7;
    if (kind === 7) continue; // Areas are always closed when they are drawn
    for (let i = command >> 3; i > 0; i--) {
      x += zigzag(reader.number());
      y += zigzag(reader.number());
      if (kind === 1) parts.push([x, y]);
      else parts[parts.length - 1]?.push(x, y);
    }
  }
  return parts;
}

function readLayer(bytes: Uint8Array): TileLayer {
  const layer: TileLayer = { extent: 4096, shapes: [] };
  const keys: string[] = [];
  const values: (string | number | boolean)[] = [];
  const shapes: Uint8Array[] = [];
  fields(bytes, (field, reader) => {
    if (field === 2) shapes.push(reader.block());
    else if (field === 3) keys.push(decoder.decode(reader.block()));
    else if (field === 4) values.push(readValue(reader.block()));
    else if (field === 5) layer.extent = reader.number();
    else return false;
    return true;
  });
  for (const shape of shapes) {
    const read: Shape = { type: 0, props: {}, parts: [] };
    fields(shape, (field, reader) => {
      if (field === 2) {
        const tags = new Reader(reader.block());
        while (tags.left) read.props[keys[tags.number()]] = values[tags.number()];
      } else if (field === 3) read.type = reader.number();
      else if (field === 4) read.parts = readParts(reader.block());
      else return false;
      return true;
    });
    layer.shapes.push(read);
  }
  return layer;
}

export function readTile(bytes: Uint8Array, wanted: ReadonlySet<string>): Record<string, TileLayer> {
  const layers: Record<string, TileLayer> = {};
  fields(bytes, (field, reader) => {
    if (field !== 3) return false;
    const block = reader.block();
    let name = "";
    fields(block, (inner, layer) => {
      if (inner !== 1) return false;
      name = decoder.decode(layer.block());
      return true;
    });
    if (wanted.has(name)) layers[name] = readLayer(block);
    return true;
  });
  return layers;
}
