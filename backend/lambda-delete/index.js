const { S3Client, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { DynamoDBClient, DeleteItemCommand } = require("@aws-sdk/client-dynamodb");

const s3 = new S3Client({ region: "ap-south-1" });
const dynamo = new DynamoDBClient({ region: "ap-south-1" });
const TABLE = process.env.TABLE_NAME;
const BUCKET = process.env.BUCKET_NAME;

exports.handler = async (event) => {
  try {
    const body = JSON.parse(event.body || "{}");
    const { userId, imageId, s3Key } = body;

    if (!userId || !imageId || !s3Key) {
      return {
        statusCode: 400,
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({ error: "userId, imageId and s3Key required" })
      };
    }

    await s3.send(new DeleteObjectCommand({
      Bucket: BUCKET,
      Key: s3Key,
    }));
    console.log("Deleted from S3:", s3Key);

    await dynamo.send(new DeleteItemCommand({
      TableName: TABLE,
      Key: {
        userId:  { S: userId },
        imageId: { S: imageId },
      },
    }));
    console.log("Deleted from DynamoDB:", imageId);

    return {
      statusCode: 200,
      headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" },
      body: JSON.stringify({ success: true, message: "Image deleted successfully" }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ error: err.message })
    };
  }
};
