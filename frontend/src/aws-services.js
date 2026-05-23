import axios from "axios";

const API = import.meta.env.VITE_API_URL;
const USER_ID = import.meta.env.VITE_USER_ID;

export async function uploadImage(file, onProgress) {
  const resizedBlob = await resizeImage(file, 2000);
  const { data } = await axios.get(`${API}/upload-url`, {
    params: { userId: USER_ID, fileName: file.name },
  });
  await axios.put(data.uploadUrl, resizedBlob, {
    headers: { "Content-Type": "image/jpeg" },
    onUploadProgress: (e) => {
      const pct = Math.round((e.loaded / e.total) * 100);
      if (onProgress) onProgress(pct);
    },
  });
  return { imageId: data.imageId, s3Key: data.s3Key };
}

export async function searchImages(query = "") {
  const { data } = await axios.post(`${API}/search`, {
    userId: USER_ID,
    query: query || undefined,
  });
  return data.items;
}

function resizeImage(file, maxPx) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(resolve, "image/jpeg", 0.85);
    };
    img.src = URL.createObjectURL(file);
  });
}
