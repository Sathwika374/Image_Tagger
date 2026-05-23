const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { v4: uuidv4 } = require("uuid");

const s3 = new S3Client({ region: "ap-south-1" });
const BUCKET = process.env.BUCKET_NAME;

exports.handler = async (event) => {
  try {
    const q = event.queryStringParameters || {};
    const userId = q.userId || "anonymous";
    const fileName = q.fileName || "image.jpg";
    const imageId = uuidv4();
    const s3Key = `uploads/${userId}/${imageId}/${fileName}`;

    const command = new PutObjectCommand({
      Bucket: BUCKET,
      Key: s3Key,
      ContentType: "image/jpeg",
      Metadata: {
        userid:           userId,
        imageid:          imageId,
        filename:         fileName,
        uploaddate:       q.uploadDate || "",
        uploadtime:       q.uploadTime || "",
        uploadtimestamp:  q.uploadTimestamp || "",
        uploadday:        q.uploadDay || "",
        uploadmonth:      q.uploadMonth || "",
        uploadyear:       q.uploadYear || "",
        uploadisodate:    q.uploadIsoDate || "",
        locationvillage:  q.locationVillage || "",
        locationtown:     q.locationTown || "",
        locationcity:     q.locationCity || "",
        locationcounty:   q.locationCounty || "",
        locationdistrict: q.locationDistrict || "",
        locationstate:    q.locationState || "",
        locationcountry:  q.locationCountry || "",
        locationpincode:  q.locationPincode || "",
        locationlocalarea:q.locationLocalArea || "",
        locationdisplay:  q.locationDisplay || "",
        latitude:         q.latitude || "",
        longitude:        q.longitude || "",
      }
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });

    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ uploadUrl, imageId, s3Key }),
    };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
