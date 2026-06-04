const { RekognitionClient, DetectLabelsCommand, DetectTextCommand, RecognizeCelebritiesCommand } = require("@aws-sdk/client-rekognition");
const { S3Client, HeadObjectCommand, GetObjectCommand } = require("@aws-sdk/client-s3");
const { DynamoDBClient, PutItemCommand, GetItemCommand } = require("@aws-sdk/client-dynamodb");

const rekognition = new RekognitionClient({ region: "ap-south-1" });
const s3Client = new S3Client({ region: "ap-south-1" });
const dynamo = new DynamoDBClient({ region: "ap-south-1" });
const TABLE = process.env.TABLE_NAME;

const USELESS_TAGS = new Set([
  "Person","Face","Head","Adult","Female","Male","Body Part",
  "Text","Paper","Label","Symbol","Arm","Finger","Hand",
  "Driving License","Id Cards","Credit Card","Debit Card",
]);

async function alreadyProcessed(userId, imageId) {
  try {
    const result = await dynamo.send(new GetItemCommand({
      TableName: TABLE,
      Key: { userId: { S: userId }, imageId: { S: imageId } }
    }));
    return !!result.Item;
  } catch(e) { return false; }
}

async function getS3Metadata(bucket, key) {
  try {
    const result = await s3Client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return result.Metadata || {};
  } catch(e) { return {}; }
}

async function getImageBytes(bucket, key) {
  try {
    const response = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const chunks = [];
    for await (const chunk of response.Body) chunks.push(chunk);
    return Buffer.concat(chunks);
  } catch(e) { return null; }
}

function detectDocType(text) {
  const t = text.toLowerCase();
  if (t.includes("aadhaar") || t.includes("aadhar") || t.includes("uidai")) return "Aadhaar";
  if (t.includes("permanent account") || t.includes("income tax")) return "PAN Card";
  if (t.includes("driving") && t.includes("licen")) return "Driving Licence";
  if (t.includes("passport") && t.includes("republic")) return "Passport";
  if (t.includes("voter") || t.includes("election commission")) return "Voter ID";
  if (t.includes("resume") || t.includes("curriculum vitae") ||
      (t.includes("experience") && t.includes("education")) ||
      (t.includes("skills") && t.includes("education")) ||
      (t.includes("summary") && t.includes("experience"))) return "Resume";
  if (t.includes("invoice") || t.includes("gst") || t.includes("bill to")) return "Invoice";
  if (t.includes("certificate") && !t.includes("ssl")) return "Certificate";
  if (t.includes("salary") || t.includes("payslip") || t.includes("pay slip")) return "Salary Slip";
  if (t.includes("bank") && (t.includes("statement") || t.includes("account") ||
      t.includes("balance") || t.includes("transaction") || t.includes("ifsc"))) return "Bank Statement";
  if (t.includes("passbook") || t.includes("savings account")) return "Bank Passbook";
  if (t.includes("prescription") || t.includes("medicine") || t.includes("tablet")) return "Prescription";
  if (t.includes("admit card") || t.includes("hall ticket")) return "Admit Card";
  if (t.includes("marksheet") || t.includes("mark sheet")) return "Marksheet";
  if (t.includes("insurance") || t.includes("policy number")) return "Insurance";
  if (t.includes("cheque") || t.includes("pay to the order")) return "Cheque";
  if (t.includes("receipt") || t.includes("payment received")) return "Receipt";
  if (t.trim().length > 20) return "Document";
  return null;
}

exports.handler = async (event) => {
  for (const record of event.Records) {
    try {
      const bucket = record.s3.bucket.name;
      const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
      const parts = key.split("/");
      const userId = parts[1];
      const imageId = parts[2];
      const fileName = parts[3] || "";
      const fileExt = fileName.toLowerCase().split(".").pop();

      console.log("Processing:", fileName);

      const exists = await alreadyProcessed(userId, imageId);
      if (exists) {
        console.log("Already processed, skipping:", imageId);
        continue;
      }

      const metadata = await getS3Metadata(bucket, key);
      const isWebp = fileExt === "webp";
      const imageRef = isWebp
        ? { Bytes: await getImageBytes(bucket, key) }
        : { S3Object: { Bucket: bucket, Name: key } };

      if (isWebp && !imageRef.Bytes) {
        console.log("Could not read webp");
        continue;
      }

      const [rekLabels, rekText, rekCelebs] = await Promise.all([
        rekognition.send(new DetectLabelsCommand({
          Image: imageRef,
          MaxLabels: 50,
          MinConfidence: 70,
        })),
        rekognition.send(new DetectTextCommand({
          Image: imageRef
        })).catch(() => ({ TextDetections: [] })),
        rekognition.send(new RecognizeCelebritiesCommand({
          Image: imageRef
        })).catch(() => ({ CelebrityFaces: [] })),
      ]);

      const allLabels = rekLabels.Labels.map(l => l.Name);
      console.log("All labels:", allLabels);

      const cleanLabels = allLabels.filter(l => !USELESS_TAGS.has(l));
      console.log("Clean labels:", cleanLabels);

      const celebrities = (rekCelebs.CelebrityFaces || [])
        .filter(c => c.MatchConfidence >= 80)
        .map(c => c.Name);
      console.log("Celebrities:", celebrities);

      const allLines = rekText.TextDetections
        .filter(t => t.Type === "LINE")
        .map(t => t.DetectedText);
      const fullText = allLines.join(" ");
      console.log("Text:", fullText.substring(0, 200));

      const docType = detectDocType(fullText) ||
        (celebrities.length > 0 ? "Celebrity Photo" : "Photo");
      console.log("DocType:", docType);

      const finalTags = new Set(cleanLabels);

      if (celebrities.length > 0) {
        finalTags.add("Celebrity");
        celebrities.forEach(name => {
          finalTags.add(name);
          name.split(" ").filter(p => p.length > 2).forEach(p => finalTags.add(p));
        });
      }

      if (docType !== "Photo" && docType !== "Celebrity Photo") {
        finalTags.add(docType);
      }

      const uploadDate       = metadata.uploaddate || "";
      const uploadTime       = metadata.uploadtime || "";
      const uploadTimestamp  = metadata.uploadtimestamp || "";
      const uploadDay        = metadata.uploadday || "";
      const uploadMonth      = metadata.uploadmonth || "";
      const uploadYear       = metadata.uploadyear || "";
      const uploadIsoDate    = metadata.uploadisodate || "";
      const locationVillage  = metadata.locationvillage || "";
      const locationTown     = metadata.locationtown || "";
      const locationCity     = metadata.locationcity || "";
      const locationCounty   = metadata.locationcounty || "";
      const locationDistrict = metadata.locationdistrict || "";
      const locationState    = metadata.locationstate || "";
      const locationCountry  = metadata.locationcountry || "";
      const locationPincode  = metadata.locationpincode || "";
      const locationLocalArea= metadata.locationlocalarea || "";
      const locationDisplay  = metadata.locationdisplay || "";
      const latitude         = metadata.latitude || "";
      const longitude        = metadata.longitude || "";

      if (uploadMonth) finalTags.add(uploadMonth);
      if (uploadYear) finalTags.add(uploadYear);
      if (locationLocalArea) finalTags.add(locationLocalArea);
      if (locationDistrict) finalTags.add(locationDistrict);
      if (locationState) finalTags.add(locationState);

      const uniqueTags = [...finalTags].filter(Boolean);
      console.log("Final tags:", uniqueTags);

      await dynamo.send(new PutItemCommand({
        TableName: TABLE,
        Item: {
          userId:           { S: userId },
          imageId:          { S: imageId },
          s3Key:            { S: key },
          fileName:         { S: fileName },
          tags:             { SS: uniqueTags.length > 0 ? uniqueTags : ["Untagged"] },
          docType:          { S: docType },
          uploadDate:       { N: String(Date.now()) },
          uploadDateStr:    { S: uploadDate },
          uploadTime:       { S: uploadTime },
          uploadTimestamp:  { S: uploadTimestamp },
          uploadDay:        { S: uploadDay },
          uploadMonth:      { S: uploadMonth },
          uploadYear:       { S: uploadYear },
          uploadIsoDate:    { S: uploadIsoDate },
          locationVillage:  { S: locationVillage },
          locationTown:     { S: locationTown },
          locationCity:     { S: locationCity },
          locationCounty:   { S: locationCounty },
          locationDistrict: { S: locationDistrict },
          locationState:    { S: locationState },
          locationCountry:  { S: locationCountry },
          locationPincode:  { S: locationPincode },
          locationLocalArea:{ S: locationLocalArea },
          locationDisplay:  { S: locationDisplay },
          latitude:         { S: latitude },
          longitude:        { S: longitude },
          fullText:         { S: fullText.substring(0, 1000) },
          celebrities:      { S: JSON.stringify(celebrities) },
        },
      }));

      console.log("✅ Saved:", fileName, "→", docType, "tags:", uniqueTags);
    } catch (err) {
      console.error("Error:", err);
    }
  }
};
