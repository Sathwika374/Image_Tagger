const BUCKET = "image-tagger-sirivalli";
const REGION = "ap-south-1";

export function getImageUrl(s3Key) {
  const parts = s3Key.split("/");
  const encoded = parts.map(part => encodeURIComponent(part)).join("/");
  return `https://${BUCKET}.s3.${REGION}.amazonaws.com/${encoded}`;
}
