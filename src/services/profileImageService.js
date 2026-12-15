import cloudinary from '../config/cloudinary.js';
import { config } from '../config/index.js';
import { ApiError } from '../utils/ApiError.js';

function ensureConfigured() {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new ApiError(500, 'Image upload is not configured', 'UPLOAD_NOT_CONFIGURED');
  }
}

export async function uploadProfileImage(buffer, userId) {
  ensureConfigured();
  if (!buffer || !buffer.length) throw new ApiError(400, 'No image data', 'NO_FILE');

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `${config.cloudinary.folder}/${userId}`,
        public_id: 'avatar',
        resource_type: 'image',
        overwrite: true,
        invalidate: true,
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        transformation: [
          { width: 512, height: 512, crop: 'fill', gravity: 'face:auto', quality: 'auto', fetch_format: 'auto' },
        ],
      },
      (error, result) => {
        if (error) return reject(new ApiError(502, 'Image upload failed', 'UPLOAD_FAILED', { message: error.message }));
        resolve({
          publicId: result.public_id,
          secureUrl: result.secure_url,
          format: result.format || null,
          width: result.width || null,
          height: result.height || null,
          bytes: result.bytes || null,
          version: result.version || null,
          uploadedAt: new Date(),
        });
      },
    );
    stream.end(buffer);
  });
}

export async function deleteProfileImage(publicId) {
  if (!publicId) return;
  ensureConfigured();
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
  } catch (e) {
    console.error('Cloudinary destroy failed:', e?.message || e);
  }
}
