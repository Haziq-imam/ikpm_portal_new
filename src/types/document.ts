// A file kept in Cloudinary (or inline when Cloudinary is not configured).
export interface StoredFile {
  url: string; // Cloudinary secure_url (or data URL in local fallback mode)
  publicId?: string; // Cloudinary public_id
  resourceType?: string; // image | raw | video
  fileName: string;
  fileSize: number;
  fileType: string;
  storage: 'cloudinary' | 'local';
}
