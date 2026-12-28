import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

// Images stay in memory as a Buffer and are streamed directly to Cloudinary.
// Nothing is written to disk.
const storage = multer.memoryStorage();

// Only allow the four image types listed in the requirements.
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

const fileFilter = (_req, file, cb) => {
  if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new ApiError(400, 'Invalid file type. Only JPEG, JPG, PNG, and WEBP images are accepted.'),
      false
    );
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB limit (supports modern camera photos)
  },
});

const CSV_MIME_TYPES = [
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
  'text/x-csv',
  'application/x-csv'
];

export const csvUpload = multer({
  storage,
  fileFilter: (_req, file, cb) => {
    const isCsvExt = file.originalname && file.originalname.toLowerCase().endsWith('.csv');
    if (CSV_MIME_TYPES.includes(file.mimetype) || isCsvExt) {
      cb(null, true);
    } else {
      cb(new ApiError(400, 'Invalid file type. Only .csv files are accepted.'), false);
    }
  },
  limits: {
    fileSize: 5 * 1024 * 1024 // 5 MB limit
  }
});

export default upload;
