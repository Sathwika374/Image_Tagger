export function resizeImage(file, maxPx = 2000) {
  return new Promise((resolve, reject) => {
    const ext = file.name.toLowerCase().split(".").pop();
    const supported = ["jpg","jpeg","png","gif","bmp","webp","heic","avif"];

    if (!supported.includes(ext) && !file.type.startsWith("image/")) {
      reject(new Error(`Unsupported file format: .${ext}. Please upload JPG, PNG, or WEBP files.`));
      return;
    }

    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("Failed to process image"));
            return;
          }
          const newName = file.name.replace(/\.(webp|heic|avif|bmp|gif)$/i, ".jpg");
          resolve(new File([blob], newName, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.88
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Cannot read file: ${file.name}. File may be corrupted.`));
    };

    img.src = url;
  });
}
