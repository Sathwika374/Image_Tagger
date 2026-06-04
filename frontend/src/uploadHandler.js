export function getFileError(file) {
  const ext = file.name.toLowerCase().split(".").pop();
  const supported = ["jpg","jpeg","png","gif","bmp","webp","heic","avif"];
  if (!supported.includes(ext) && !file.type.startsWith("image/")) {
    return `❌ .${ext} files are not supported. Please use JPG, PNG, or WEBP.`;
  }
  const maxSize = 10 * 1024 * 1024;
  if (file.size > maxSize) {
    return `❌ File too large (${(file.size/1024/1024).toFixed(1)}MB). Max size is 10MB.`;
  }
  return null;
}
