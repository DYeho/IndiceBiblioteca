import multer from 'multer';
import { validationError } from '../utils/errors.js';

/**
 * Photo upload for HU-008 (SPEC-003): field `photos`, 1 to 5 images of at most 5 MB each,
 * JPEG, PNG or WebP. Files are kept in memory (never written to disk) in `req.files`.
 * The type is decided by the first bytes of the file, not by the name or the declared type.
 */
export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const MESSAGES = {
  none: 'Seleccione al menos una fotografía.',
  tooMany: `Seleccione como máximo ${MAX_PHOTOS} fotografías.`,
  tooBig: 'Cada fotografía debe pesar como máximo 5 MB.',
  type: 'Solo se admiten imágenes JPEG, PNG o WebP.',
  invalid: 'Las fotografías no son válidas.',
};

function photosError(message) {
  return validationError(message, { photos: message });
}

export function isSupportedImage(buffer) {
  if (!Buffer.isBuffer(buffer)) return false;
  const jpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png =
    buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp =
    buffer.length >= 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP';
  return jpeg || png || webp;
}

function translateUploadError(error) {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') return photosError(MESSAGES.tooBig);
    if (error.code === 'LIMIT_FILE_COUNT') return photosError(MESSAGES.tooMany);
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      return photosError(error.field === 'photos' ? MESSAGES.tooMany : MESSAGES.invalid);
    }
  }
  // Broken multipart body (no boundary, cut off, too many fields or parts...).
  return photosError(MESSAGES.invalid);
}

export function createPhotosUpload() {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS, fields: 0, parts: MAX_PHOTOS + 1 },
  }).array('photos', MAX_PHOTOS);

  return function uploadPhotos(req, res, next) {
    parse(req, res, (error) => {
      if (error) return next(translateUploadError(error));

      const files = Array.isArray(req.files) ? req.files : [];
      // An empty file part (nothing chosen in the form) is the same as no photo.
      const photos = files.filter((file) => file.size > 0);
      if (photos.length === 0) return next(photosError(MESSAGES.none));
      if (!photos.every((file) => isSupportedImage(file.buffer))) return next(photosError(MESSAGES.type));

      req.photos = photos.map((file) => file.buffer);
      return next();
    });
  };
}
