export * from './application/media-service.js';
export { BlobgateStore, createBlobStore, loadStorageConfig, LocalDiskStorage, type StorageConfig } from './infrastructure/storage.js';
export { optimizeImageAsset } from './infrastructure/optimize.js';
export { createMediaStore } from './infrastructure/store.js';
export type { AssetKind, BlobStore, ImageColumns, ImageOptimizer, MediaStore } from './stores.js';
export { isImageReferenced, ownedImageKey, releaseImages } from './infrastructure/orphans.js';
export { keptAsUploaded, originalAsset } from './domain/original.js';
