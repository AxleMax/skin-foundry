import {readPNG, writePNG} from './vendor/pngjs-7.0.0.js';

const size = 64;
const rgbaSize = size * size * 4;
const prefix = 'data:image/png;base64,';
const signature = [137, 80, 78, 71, 13, 10, 26, 10];

export function pngBytes(dataURL) {
  if (!dataURL.startsWith(prefix)) throw new Error('作品缺少 PNG 数据。');
  return Uint8Array.from(atob(dataURL.slice(prefix.length)), ch => ch.charCodeAt(0));
}

export function pngDataURL(bytes) {
  return prefix + btoa(String.fromCharCode(...bytes));
}

export function decodeSkinPNG(bytes) {
  if (bytes.length < 33 || !signature.every((byte, i) => bytes[i] === byte)) throw new Error('文件不是有效的 PNG。');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Check the declared size before decompressing any input.
  if (header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452 ||
      header.getUint32(16) !== size || header.getUint32(20) !== size) {
    throw new Error('本站的游戏输出必须是原生 64×64 PNG。');
  }
  try {
    const image = readPNG(bytes);
    if (image.width !== size || image.height !== size || image.data.length !== rgbaSize) throw new Error('Unexpected RGBA size');
    return new Uint8ClampedArray(image.data);
  } catch {
    throw new Error('PNG 像素无法解码，文件可能已损坏。');
  }
}

export function encodeSkinPNG(pixels) {
  if (pixels.length !== rgbaSize) throw new Error('PNG 编码需要 64×64 RGBA 像素。');
  const bytes = writePNG({width:size,height:size,data:new Uint8Array(pixels)});
  const actual = decodeSkinPNG(bytes);
  if (actual.some((byte, index) => byte !== pixels[index])) throw new Error('PNG 编码改变了 RGBA 像素。');
  return pngDataURL(bytes);
}
