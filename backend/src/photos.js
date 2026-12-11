import multer from 'multer';
import { invalid, missing } from './errors.js';

export const receivePhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 12, fieldSize: 4096 },
}).single('photo');

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function photo(file, required = false) {
  if (!file) {
    if (required) throw invalid('Tambahkan foto JPG atau PNG.');
    return null;
  }
  const bytes = file.buffer;
  const isPng = bytes.length >= 33 && bytes.subarray(0, 8).equals(png);
  const isJpg = bytes.length >= 12 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!isPng && !isJpg) throw invalid('Gunakan foto JPG atau PNG.');
  const mime = isPng ? 'image/png' : 'image/jpeg';
  const name = file.originalname.split(/[\\/]/).at(-1).replace(/[\x00-\x1f\x7f]/g, '').slice(0, 150);
  return { bytes, mime, name: name || (isPng ? 'foto.png' : 'foto.jpg') };
}

export function sendPhoto(res, row) {
  if (!row?.photo) throw missing('Foto tidak ditemukan.');
  res.set('Cache-Control', 'private, no-store').type(row.mime).send(row.photo);
}
