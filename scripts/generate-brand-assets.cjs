const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const iconDirectory = path.join(root, "build", "icons");
const iconSizes = [16, 32, 48, 64, 128, 256, 512, 1024];

fs.mkdirSync(iconDirectory, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc & 1) === 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function insidePolygon(x, y, points) {
  let inside = false;
  for (
    let current = 0, previous = points.length - 1;
    current < points.length;
    previous = current, current += 1
  ) {
    const [currentX, currentY] = points[current];
    const [previousX, previousY] = points[previous];
    const crosses =
      currentY > y !== previousY > y &&
      x <
        ((previousX - currentX) * (y - currentY)) /
          (previousY - currentY) +
          currentX;
    if (crosses) {
      inside = !inside;
    }
  }
  return inside;
}

function blend(base, overlay, amount) {
  return base.map((channel, index) =>
    Math.round(channel * (1 - amount) + overlay[index] * amount),
  );
}

function renderPixels(width, height) {
  const pixels = Buffer.alloc(width * height * 4);
  const leftPage = [
    [0.17, 0.48],
    [0.48, 0.53],
    [0.48, 0.78],
    [0.17, 0.72],
  ];
  const rightPage = [
    [0.52, 0.53],
    [0.83, 0.48],
    [0.83, 0.72],
    [0.52, 0.78],
  ];
  const scale = Math.min(width, height);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      const v = y / height;
      const cornerX = Math.max(Math.abs(u - 0.5) - 0.41, 0);
      const cornerY = Math.max(Math.abs(v - 0.5) - 0.41, 0);
      const inRoundedCover = cornerX * cornerX + cornerY * cornerY <= 0.09 ** 2;
      const pixelOffset = (y * width + x) * 4;

      if (!inRoundedCover) {
        continue;
      }

      const grain =
        Math.sin(x * 0.17 + Math.sin(y * 0.13) * 2) * 2.2 +
        Math.sin(y * 0.21 + Math.cos(x * 0.08)) * 1.8;
      const vignette = Math.min(
        0.28,
        Math.hypot((u - 0.5) * 1.15, (v - 0.5) * 0.9) * 0.25,
      );
      let color = [133 + grain, 59 + grain * 0.66, 34 + grain * 0.42].map(
        (channel) => Math.round(channel * (1 - vignette)),
      );

      const borderDistance = Math.min(u, v, 1 - u, 1 - v);
      if (borderDistance < 0.035) {
        color = blend(color, [49, 25, 19], 0.85);
      } else if (borderDistance < 0.044) {
        color = blend(color, [210, 169, 99], 0.75);
      } else if (borderDistance < 0.052) {
        color = blend(color, [69, 34, 24], 0.7);
      }

      const crossVertical = u >= 0.482 && u <= 0.518 && v >= 0.2 && v <= 0.43;
      const crossHorizontal = u >= 0.405 && u <= 0.595 && v >= 0.265 && v <= 0.305;
      if (crossVertical || crossHorizontal) {
        color = [229, 198, 132];
      }

      const inLeftPage = insidePolygon(u, v, leftPage);
      const inRightPage = insidePolygon(u, v, rightPage);
      if (inLeftPage || inRightPage) {
        const pageEdge = v > 0.72 ? 0.18 : 0;
        color = blend([232, 215, 180], [135, 101, 69], pageEdge);
        const lineY = (v - 0.57) * scale;
        const pageLine = Math.abs(lineY - Math.round(lineY / (scale * 0.045)) * (scale * 0.045));
        if (v > 0.57 && v < 0.7 && pageLine < Math.max(0.7, scale * 0.003)) {
          color = blend(color, [179, 155, 119], 0.65);
        }
      }

      if (u >= 0.477 && u <= 0.523 && v >= 0.51 && v <= 0.79) {
        color = [90, 48, 31];
      }

      pixels[pixelOffset] = color[0];
      pixels[pixelOffset + 1] = color[1];
      pixels[pixelOffset + 2] = color[2];
      pixels[pixelOffset + 3] = 255;
    }
  }
  return pixels;
}

function createPng(width, height) {
  const pixels = renderPixels(width, height);
  const stride = width * 4;
  const scanlines = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (stride + 1);
    pixels.copy(scanlines, rowOffset + 1, y * stride, (y + 1) * stride);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlib.deflateSync(scanlines)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function createIco(png) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = 0;
  header[7] = 0;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

function createIcns(images) {
  const typeBySize = new Map([
    [128, "ic07"],
    [256, "ic08"],
    [512, "ic09"],
    [1024, "ic10"],
  ]);
  const chunks = [];
  for (const [size, type] of typeBySize) {
    const image = images.get(size);
    const chunk = Buffer.alloc(8);
    chunk.write(type, 0, "ascii");
    chunk.writeUInt32BE(image.length + 8, 4);
    chunks.push(chunk, image);
  }

  const payload = Buffer.concat(chunks);
  const header = Buffer.alloc(8);
  header.write("icns", 0, "ascii");
  header.writeUInt32BE(payload.length + 8, 4);
  return Buffer.concat([header, payload]);
}

function createInstallerBitmap(width, height) {
  const pixels = renderPixels(width, height);
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelData = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y += 1) {
    const sourceY = height - y - 1;
    for (let x = 0; x < width; x += 1) {
      const sourceOffset = (sourceY * width + x) * 4;
      const targetOffset = y * rowSize + x * 3;
      pixelData[targetOffset] = pixels[sourceOffset + 2];
      pixelData[targetOffset + 1] = pixels[sourceOffset + 1];
      pixelData[targetOffset + 2] = pixels[sourceOffset];
    }
  }

  const header = Buffer.alloc(54);
  header.write("BM", 0, "ascii");
  header.writeUInt32LE(header.length + pixelData.length, 2);
  header.writeUInt32LE(header.length, 10);
  header.writeUInt32LE(40, 14);
  header.writeInt32LE(width, 18);
  header.writeInt32LE(height, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(24, 28);
  header.writeUInt32LE(0, 30);
  header.writeUInt32LE(pixelData.length, 34);
  header.writeInt32LE(2835, 38);
  header.writeInt32LE(2835, 42);
  return Buffer.concat([header, pixelData]);
}

const images = new Map();
for (const size of iconSizes) {
  const image = createPng(size, size);
  images.set(size, image);
  fs.writeFileSync(path.join(iconDirectory, `${size}x${size}.png`), image);
}
fs.writeFileSync(path.join(iconDirectory, "icon.ico"), createIco(images.get(256)));
fs.writeFileSync(path.join(iconDirectory, "icon.icns"), createIcns(images));
fs.writeFileSync(
  path.join(root, "build", "installer-sidebar.bmp"),
  createInstallerBitmap(164, 314),
);
