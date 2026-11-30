// QR Model 2, byte mode, medium error correction. These symbol layouts cover local
// demo URLs and allow longer deployments with an explicit server origin.
const symbols = [
  { version: 5, total: 134, blocks: 2, ecc: 24, alignment: [6, 30] },
  { version: 8, total: 242, blocks: 4, ecc: 22, alignment: [6, 24, 42] },
  { version: 12, total: 466, blocks: 8, ecc: 22, alignment: [6, 32, 58] },
  { version: 20, total: 1085, blocks: 16, ecc: 26, alignment: [6, 34, 62, 90] },
  { version: 40, total: 3706, blocks: 49, ecc: 28, alignment: [6, 30, 58, 86, 114, 142, 170] },
];

type SymbolLayout = (typeof symbols)[number];

function bit(value: number, index: number): number {
  return (value >>> index) & 1;
}

function multiply(left: number, right: number): number {
  let product = 0;
  for (let index = 7; index >= 0; index--) {
    product = (product << 1) ^ (bit(product, 7) * 0x11d);
    product ^= bit(right, index) * left;
  }
  return product;
}

function errorCorrection(data: readonly number[], degree: number): number[] {
  // Generate the monic Reed–Solomon divisor over GF(256).
  let divisor = [1];
  let root = 1;
  for (let index = 0; index < degree; index++) {
    const next = [1];
    for (let coefficient = 1; coefficient <= divisor.length; coefficient++) {
      next.push((divisor[coefficient] ?? 0) ^ multiply(divisor[coefficient - 1] ?? 0, root));
    }
    divisor = next;
    root = multiply(root, 2);
  }
  const remainder = [...data, ...new Array<number>(degree).fill(0)];
  for (let index = 0; index < data.length; index++) {
    const lead = remainder[index] ?? 0;
    divisor.forEach((coefficient, offset) => {
      const position = index + offset;
      remainder[position] = (remainder[position] ?? 0) ^ multiply(coefficient, lead);
    });
  }
  return remainder.slice(data.length);
}

function interleave(blocks: readonly (readonly number[])[]): number[] {
  const output: number[] = [];
  const columns = Math.max(...blocks.map((block) => block.length));
  for (let column = 0; column < columns; column++) {
    for (const block of blocks) {
      const word = block[column];
      if (word !== undefined) output.push(word);
    }
  }
  return output;
}

function codewords(bytes: Uint8Array, symbol: SymbolLayout, countBits: number): number[] {
  const capacity = symbol.total - symbol.blocks * symbol.ecc;
  const data: number[] = [];
  let count = 0;
  function append(value: number, width: number): void {
    for (let position = width - 1; position >= 0; position--) {
      const index = Math.floor(count / 8);
      data[index] = (data[index] ?? 0) | (bit(value, position) << (7 - (count % 8)));
      count++;
    }
  }
  append(4, 4); // Byte mode.
  append(bytes.length, countBits);
  for (const byte of bytes) append(byte, 8);
  append(0, Math.min(4, capacity * 8 - count));
  while (data.length < capacity) {
    append(0, (8 - (count % 8)) % 8);
    append(0xec, 8);
    if (data.length < capacity) append(0x11, 8);
  }

  const blocks: number[][] = [];
  const correction: number[][] = [];
  const short = Math.floor(capacity / symbol.blocks);
  const shortCount = symbol.blocks - (capacity % symbol.blocks);
  let offset = 0;
  for (let index = 0; index < symbol.blocks; index++) {
    const length = short + Number(index >= shortCount);
    const block = data.slice(offset, offset + length);
    blocks.push(block);
    correction.push(errorCorrection(block, symbol.ecc));
    offset += length;
  }
  return [...interleave(blocks), ...interleave(correction)];
}

function bch(value: number, length: number, generator: number): number {
  let remainder = value;
  for (let step = 0; step < length; step++) {
    remainder <<= 1;
    if (bit(remainder, length)) remainder ^= generator;
  }
  return (value << length) | remainder;
}

function drawPattern(
  set: (x: number, y: number, dark: boolean) => void,
  x: number,
  y: number,
  radius: number,
): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      set(x + dx, y + dy, ring !== radius && ring !== radius - 2);
    }
  }
}

function drawMatrix(symbol: SymbolLayout, words: readonly number[]): boolean[][] {
  const side = symbol.version * 4 + 17;
  // Undefined cells are available for the data and its mask.
  const cells = Array.from({ length: side }, () =>
    new Array<boolean | undefined>(side).fill(undefined),
  );
  function set(x: number, y: number, dark: boolean): void {
    const row = cells[y];
    if (row && x >= 0 && x < side) row[x] = dark;
  }
  for (let index = 0; index < side; index++) {
    set(6, index, index % 2 === 0);
    set(index, 6, index % 2 === 0);
  }
  const last = side - 7;
  for (const x of symbol.alignment) {
    for (const y of symbol.alignment) {
      if ((x === 6 && (y === 6 || y === last)) || (x === last && y === 6)) continue;
      // Alignment has dark rings at distance zero and two.
      drawPattern(
        (px, py, light) => {
          set(px, py, !light);
        },
        x,
        y,
        2,
      );
    }
  }
  drawPattern(set, 3, 3, 4);
  drawPattern(set, 3, side - 4, 4);
  drawPattern(set, side - 4, 3, 4);

  // Error correction M (format indicator 00), checkerboard mask (indicator 000).
  const format = 0x5412;
  for (let index = 0; index < 6; index++) set(8, index, Boolean(bit(format, index)));
  set(8, 7, Boolean(bit(format, 6)));
  set(8, 8, Boolean(bit(format, 7)));
  set(7, 8, Boolean(bit(format, 8)));
  for (let index = 9; index < 15; index++) set(14 - index, 8, Boolean(bit(format, index)));
  for (let index = 0; index < 8; index++) set(side - 1 - index, 8, Boolean(bit(format, index)));
  for (let index = 8; index < 15; index++) set(8, side - 15 + index, Boolean(bit(format, index)));
  set(8, side - 8, true);
  if (symbol.version >= 7) {
    const version = bch(symbol.version, 12, 0x1f25);
    for (let index = 0; index < 18; index++) {
      const x = side - 11 + (index % 3);
      const y = Math.floor(index / 3);
      set(x, y, Boolean(bit(version, index)));
      set(y, x, Boolean(bit(version, index)));
    }
  }

  let position = 0;
  let upward = true;
  for (let right = side - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let row = 0; row < side; row++) {
      const y = upward ? side - 1 - row : row;
      for (const x of [right, right - 1]) {
        if (cells[y]?.[x] !== undefined) continue;
        const data = bit(words[Math.floor(position / 8)] ?? 0, 7 - (position % 8));
        set(x, y, Boolean(data ^ Number((x + y) % 2 === 0)));
        position++;
      }
    }
    upward = !upward;
  }
  return cells.map((row) => row.map(Boolean));
}

/** Render an invite URL as dark modules with a four-module quiet zone. */
export function inviteQr(
  link: string,
): { readonly size: number; readonly path: string } | undefined {
  const bytes = new TextEncoder().encode(link);
  const symbol = symbols.find(
    ({ version, total, blocks, ecc }) =>
      bytes.length * 8 + 4 + (version < 10 ? 8 : 16) <= (total - blocks * ecc) * 8,
  );
  if (!symbol) return undefined;
  const countBits = symbol.version < 10 ? 8 : 16;
  const matrix = drawMatrix(symbol, codewords(bytes, symbol, countBits));
  const dark: string[] = [];
  matrix.forEach((row, y) => {
    row.forEach((enabled, x) => {
      if (enabled) dark.push(`M${String(x + 4)} ${String(y + 4)}h1v1h-1z`);
    });
  });
  return { size: matrix.length + 8, path: dark.join("") };
}
